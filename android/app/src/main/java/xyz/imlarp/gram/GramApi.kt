package xyz.imlarp.gram

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.RequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import okio.BufferedSink

data class Conversation(
    val id: String,
    val title: String,
    val kind: String,
    val encrypted: Boolean,
    val preview: String,
    val canPublish: Boolean,
    val channelHandle: String?,
    val inviteCode: String?,
    val unread: Int,
    val avatarUrl: String?,
    val peer: Person?,
)
data class ChatMessage(
    val id: String, val content: String, val mine: Boolean, val service: Boolean,
    val imageUrl: String?, val attachmentName: String?,
)

private fun JSONObject.conversation(): Conversation {
    val kind = optString("kind")
    val encrypted = optBoolean("is_secret") || kind == "secret"
    return Conversation(
        getString("id"), getString("title"), kind, encrypted,
        if (encrypted) "" else optString("last_message"), optBoolean("can_publish"),
        (opt("channel_handle") as? String)?.takeIf { optBoolean("is_public") }, opt("invite_code") as? String,
        optInt("unread_count"), stringOrNull("avatar_url"), (optJSONObject("peer") ?: optJSONObject("participant"))?.person(),
    )
}

sealed interface SignInResult {
    data object SignedIn : SignInResult
    data object AuthenticatorRequired : SignInResult
    data class VerifyEmail(val id: String, val maskedAddress: String) : SignInResult
}

class ApiFailure(val status: Int, override val message: String?) : IOException(message)

private class SessionCookies : CookieJar {
    private val cookies = mutableListOf<Cookie>()

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val now = System.currentTimeMillis()
        for (cookie in cookies) {
            if (cookie.name !in setOf("gram_access", "gram_refresh")) continue
            this.cookies.removeAll { it.name == cookie.name && it.path == cookie.path && it.domain == cookie.domain }
            if (cookie.expiresAt > now) this.cookies.add(cookie)
        }
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        cookies.removeAll { it.expiresAt <= System.currentTimeMillis() }
        return cookies.filter { it.matches(url) }
    }

    @Synchronized
    fun clear() = cookies.clear()

    @Synchronized
    fun access() = cookies.firstOrNull { it.name == "gram_access" }?.value
}

class GramApi {
    private val origin = BuildConfig.API_ORIGIN.toHttpUrl()
    private val cookies = SessionCookies()
    private val refreshLock = Mutex()
    private val client = OkHttpClient.Builder()
        .cookieJar(cookies)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    suspend fun signIn(identifier: String, password: String, code: String): SignInResult =
        request("api/auth/login", JSONObject().put("identifier", identifier).put("password", password).put("two_factor_code", code)) { response ->
            if (response.code == 428) return@request SignInResult.AuthenticatorRequired
            authResult(response)
        }

    suspend fun register(email: String, password: String, username: String, name: String): SignInResult = request(
        "api/auth/register", JSONObject().put("email", email).put("password", password)
            .put("username", username).put("display_name", name),
        read = ::authResult,
    )

    private fun authResult(response: Response): SignInResult {
        val data = JSONObject(responseText(response))
        if (data.optBoolean("requires_email_code")) {
            if (data.optString("delivery") == "failed") throw ApiFailure(503, null)
            return SignInResult.VerifyEmail(data.getString("challenge_id"), data.getString("masked_email"))
        }
        data.getJSONObject("user")
        return SignInResult.SignedIn
    }

    suspend fun verifyEmail(challenge: String, code: String) {
        request("api/auth/email/verify", JSONObject().put("challenge_id", challenge).put("code", code)) { responseText(it) }
    }

    suspend fun conversations(): List<Conversation> = authenticated("api/chats") { response ->
        val entries = JSONArray(responseText(response))
        List(entries.length()) { entries.getJSONObject(it).conversation() }
    }

    suspend fun directChat(username: String): Conversation = createConversation(
        "api/chats/direct/${usernamePath(username)}", JSONObject(),
    )

    suspend fun createGroup(title: String, members: List<String>, public: Boolean): Conversation = createConversation(
        "api/chats/groups", JSONObject().put("title", title).put("members", JSONArray(members)).put("is_public", public),
    )

    suspend fun createChannel(title: String, description: String, public: Boolean, handle: String): Conversation = createConversation(
        "api/chats/channels", JSONObject().put("title", title).put("description", description)
            .put("is_public", public).apply { if (public) put("handle", handle) },
    )

    private suspend fun createConversation(path: String, body: JSONObject): Conversation = authenticated(path, body) {
        JSONObject(responseText(it)).conversation()
    }

    suspend fun messages(id: String): List<ChatMessage> = authenticated("api/chats/${UUID.fromString(id)}/messages") { response ->
        val entries = JSONArray(responseText(response))
        List(entries.length()) { index ->
            val item = entries.getJSONObject(index)
            item.message()
        }
    }

    suspend fun sendMessage(id: String, draft: String, deliveryId: UUID): ChatMessage = authenticated(
        "api/chats/${UUID.fromString(id)}/messages",
        JSONObject().put("content", draft).put("client_message_id", deliveryId.toString()),
    ) { response ->
        JSONObject(responseText(response)).message()
    }

    private fun JSONObject.message() = ChatMessage(
        getString("id"), optString("content"), optBoolean("is_mine"), optBoolean("service"),
        stringOrNull("media_url")?.takeIf { optString("media_kind", "image") in setOf("image", "null") },
        stringOrNull("file_name"),
    )

    suspend fun uploadPostImage(resolver: ContentResolver, uri: Uri): String {
        val mime = resolver.getType(uri)?.takeIf { it.startsWith("image/") } ?: "application/octet-stream"
        val file = object : RequestBody() {
            override fun contentType() = mime.toMediaType()
            override fun writeTo(sink: BufferedSink) {
                resolver.openInputStream(uri)?.use { input ->
                    val buffer = ByteArray(8192)
                    var total = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                        if (total > MAX_UPLOAD) throw ApiFailure(413, null)
                        sink.write(buffer, 0, read)
                    }
                } ?: throw IOException("Could not read the selected image")
            }
        }
        val multipart = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", "image", file).build()
        return withSession {
            exchange(origin.resolve("/api/feed/media")!!, multipart, "POST") { response ->
                JSONObject(responseText(response)).getString("url")
            }
        }
    }

    suspend fun image(path: String): Bitmap? {
        val url = origin.resolve(path)?.takeIf {
            it.isHttps && it.host == origin.host && it.port == origin.port && it.encodedPath.startsWith("/media/")
        } ?: return null
        return withSession {
            exchange(url) { response ->
                if (response.code == 401) throw ApiFailure(401, null)
                if (!response.isSuccessful || response.body.contentType()?.type != "image") return@exchange null
                val source = response.body.source()
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeStream(source.peek().inputStream(), null, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@exchange null
                val options = BitmapFactory.Options()
                while (maxOf(bounds.outWidth, bounds.outHeight) / options.inSampleSize.coerceAtLeast(1) > 1600) {
                    options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
                }
                BitmapFactory.decodeStream(source.inputStream(), null, options)
            }
        }
    }

    suspend fun signOut() {
        try {
            request("api/auth/logout", JSONObject()) { responseText(it) }
        } finally {
            cookies.clear()
        }
    }

    internal suspend fun <T> authenticated(
        path: String, body: JSONObject? = null, query: Pair<String, String>? = null, verb: String = "POST",
        read: (Response) -> T,
    ): T = withSession { request(path, body, query, verb, read) }

    private suspend fun <T> withSession(action: suspend () -> T): T {
        val access = cookies.access()
        try {
            return action()
        } catch (error: ApiFailure) {
            if (error.status != 401) throw error
        }
        refreshLock.withLock {
            if (cookies.access() == access || cookies.access() == null) {
                request("api/auth/refresh", JSONObject()) { responseText(it) }
            }
        }
        return action()
    }

    private suspend fun <T> request(
        path: String, body: JSONObject? = null, query: Pair<String, String>? = null, verb: String = "POST",
        read: (Response) -> T,
    ): T {
        val url = origin.newBuilder().addPathSegments(path).apply {
            if (query != null) addQueryParameter(query.first, query.second)
        }.build()
        return exchange(url, body?.toString()?.toRequestBody("application/json".toMediaType()), verb, read)
    }

    private suspend fun <T> exchange(
        url: HttpUrl, body: RequestBody? = null, verb: String = "GET", read: (Response) -> T,
    ): T = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(url)
            .header("Accept", "application/json")
            .header("User-Agent", "GRAM Android/${BuildConfig.VERSION_NAME}")
            .apply { if (body != null) method(verb, body) }
            .build()
        client.newCall(request).execute().use(read)
    }

    internal fun responseText(response: Response): String {
        val body = response.body.string()
        if (!response.isSuccessful) {
            val detail = runCatching { JSONObject(body).opt("detail") as? String }.getOrNull()
            throw ApiFailure(response.code, detail)
        }
        return body
    }

    private companion object {
        const val MAX_UPLOAD = 16L * 1024 * 1024
    }
}
