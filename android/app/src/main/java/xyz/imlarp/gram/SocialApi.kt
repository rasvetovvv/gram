package xyz.imlarp.gram

import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

data class Person(val id: String, val username: String, val name: String, val avatarUrl: String?)
data class Profile(
    val person: Person, val bio: String, val coverUrl: String?,
    val followers: Int, val following: Int, val posts: Int, val canViewContent: Boolean, val canMessage: Boolean,
)
data class FeedPost(
    val id: String, val author: Person, val text: String, val liked: Boolean, val likes: Int, val comments: Int,
    val images: List<String>, val sensitive: Boolean,
)
data class FeedComment(val id: String, val author: Person, val text: String)
data class GramAlert(val id: String, val text: String, val read: Boolean)
data class AccountPreferences(val online: Boolean, val privateAccount: Boolean, val messageAlerts: Boolean)

internal fun JSONObject.stringOrNull(key: String) = (opt(key) as? String)?.takeIf(String::isNotBlank)
internal fun JSONObject.person() = Person(getString("id"), getString("username"), getString("display_name"), stringOrNull("avatar_url"))
private fun JSONObject.profile() = Profile(
    person(), optString("bio"), stringOrNull("cover_url"), optInt("followers_count"), optInt("following_count"),
    optInt("posts_count"), optBoolean("can_view_content", true), !optBoolean("is_blocked") && !optBoolean("blocked_me"),
)
private fun JSONObject.post(): FeedPost {
    val urls = optJSONArray("image_urls")
    val images = List(urls?.length() ?: 0) { urls?.opt(it) as? String }.filterNotNull()
    return FeedPost(
        getString("id"), getJSONObject("author").person(), optString("content"), optBoolean("is_liked"),
        optInt("likes_count"), optInt("comments_count"),
        images.ifEmpty { listOfNotNull(stringOrNull("image_url") ?: stringOrNull("media_url")) },
        optBoolean("sensitive"),
    )
}
private fun JSONObject.preferences() = AccountPreferences(getBoolean("show_online"), getBoolean("private_account"), getBoolean("notify_messages"))
private fun <T> JSONArray.mapObjects(transform: (JSONObject) -> T): List<T> = List(length()) { transform(getJSONObject(it)) }
internal fun usernamePath(username: String): String {
    require(Regex("[A-Za-z0-9_]{3,32}").matches(username))
    return username
}

suspend fun GramApi.self(): Person = authenticated("api/users/me") { JSONObject(responseText(it)).person() }

suspend fun GramApi.profile(username: String): Profile = authenticated("api/users/${usernamePath(username)}") {
    JSONObject(responseText(it)).profile()
}

suspend fun GramApi.updateProfile(name: String, bio: String): Profile =
    authenticated("api/users/me", JSONObject().put("display_name", name).put("bio", bio), verb = "PATCH") {
        JSONObject(responseText(it)).profile()
    }

suspend fun GramApi.profilePosts(username: String): List<FeedPost> =
    authenticated("api/feed", query = "author" to username) { JSONArray(responseText(it)).mapObjects(JSONObject::post) }

suspend fun GramApi.feed(following: Boolean): List<FeedPost> = authenticated(
    "api/feed", query = "mode" to if (following) "following" else "for_you",
) { JSONArray(responseText(it)).mapObjects(JSONObject::post) }

suspend fun GramApi.publish(text: String, images: List<String>): FeedPost = authenticated(
    "api/feed", JSONObject().put("content", text).put("image_urls", JSONArray(images)),
) {
    JSONObject(responseText(it)).post()
}

suspend fun GramApi.post(id: String): FeedPost = authenticated("api/feed/${UUID.fromString(id)}") { JSONObject(responseText(it)).post() }

suspend fun GramApi.like(id: String): FeedPost = authenticated("api/feed/${UUID.fromString(id)}/like", JSONObject()) {
    JSONObject(responseText(it)).post()
}

suspend fun GramApi.comments(id: String): List<FeedComment> = authenticated("api/feed/${UUID.fromString(id)}/comments") {
    JSONArray(responseText(it)).mapObjects { row -> FeedComment(row.getString("id"), row.getJSONObject("author").person(), row.getString("content")) }
}

suspend fun GramApi.comment(id: String, text: String) {
    authenticated("api/feed/${UUID.fromString(id)}/comments", JSONObject().put("content", text)) { responseText(it) }
}

suspend fun GramApi.search(text: String): List<Person> = authenticated("api/search", query = "q" to text) {
    JSONObject(responseText(it)).getJSONArray("people").mapObjects(JSONObject::person)
}

suspend fun GramApi.contacts(username: String): List<Person> = authenticated("api/users/${usernamePath(username)}/following") {
    JSONArray(responseText(it)).mapObjects(JSONObject::person)
}

suspend fun GramApi.alerts(): List<GramAlert> = authenticated("api/notifications") {
    JSONArray(responseText(it)).mapObjects { row -> GramAlert(row.getString("id"), row.getString("text"), row.getBoolean("is_read")) }
}

suspend fun GramApi.readAlert(id: String) {
    authenticated("api/notifications/${UUID.fromString(id)}/read", JSONObject()) { responseText(it) }
}

suspend fun GramApi.preferences(): AccountPreferences = authenticated("api/users/me/settings") { JSONObject(responseText(it)).preferences() }

suspend fun GramApi.setPreference(name: String, value: Boolean): AccountPreferences = authenticated(
    "api/users/me/settings", JSONObject().put(name, value), verb = "PATCH",
) { JSONObject(responseText(it)).preferences() }

suspend fun GramApi.balance(): Int = authenticated("api/stars/wallet") { JSONObject(responseText(it)).getInt("balance") }
