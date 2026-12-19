package xyz.imlarp.gram

import android.content.Intent
import android.content.ContentResolver
import android.net.Uri
import android.os.Bundle
import java.io.IOException
import java.util.UUID
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import androidx.lifecycle.ViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.runtime.LaunchedEffect

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val preferences = getSharedPreferences("startup", MODE_PRIVATE)
        setContent {
            val model: GramModel = viewModel()
            var welcome by remember { mutableStateOf(!preferences.getBoolean("seen_welcome", false)) }
            MaterialTheme(colorScheme = gramColors, typography = gramType) {
                Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
                    Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).imePadding()) {
                        when {
                            welcome -> Welcome {
                                preferences.edit { putBoolean("seen_welcome", true) }
                                welcome = false
                            }
                            model.signedIn -> GramHome(model)
                            else -> SignIn(model) { welcome = true }
                        }
                    }
                }
            }
        }
    }
}

class GramModel : ViewModel() {
    private val api = GramApi()
    var signedIn by mutableStateOf(false)
        private set
    var authenticator by mutableStateOf(false)
        private set
    var challenge by mutableStateOf<SignInResult.VerifyEmail?>(null)
        private set
    var chats by mutableStateOf(emptyList<Conversation>())
        private set
    var active by mutableStateOf<Conversation?>(null)
        private set
    var messages by mutableStateOf(emptyList<ChatMessage>())
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var errorResource by mutableStateOf<Int?>(null)
        private set
    var section by mutableStateOf(Section.Home)
        private set
    var account by mutableStateOf<Person?>(null)
        private set
    var balance by mutableStateOf<Int?>(null)
        private set
    var profileTarget by mutableStateOf<Person?>(null)
        private set
    var profile by mutableStateOf<Profile?>(null)
        private set
    var profilePosts by mutableStateOf<List<FeedPost>?>(null)
        private set
    var followingFeed by mutableStateOf(false)
        private set
    var posts by mutableStateOf<List<FeedPost>?>(null)
        private set
    var detail by mutableStateOf<FeedPost?>(null)
        private set
    var comments by mutableStateOf(emptyList<FeedComment>())
        private set
    var people by mutableStateOf<List<Person>?>(null)
        private set
    var alerts by mutableStateOf<List<GramAlert>?>(null)
        private set
    var settings by mutableStateOf<AccountPreferences?>(null)
        private set

    fun signIn(identifier: String, password: String, code: String) = perform {
        completeAuth(api.signIn(identifier.trim(), password, code.trim()))
    }

    fun register(email: String, password: String, username: String, name: String) = perform {
        completeAuth(api.register(email.trim(), password, username.trim().removePrefix("@"), name.trim()))
    }

    private suspend fun completeAuth(result: SignInResult) {
        when (result) {
            SignInResult.SignedIn -> finishSignIn()
            SignInResult.AuthenticatorRequired -> authenticator = true
            is SignInResult.VerifyEmail -> challenge = result
        }
    }

    fun verify(code: String) = perform {
        val current = challenge ?: return@perform
        api.verifyEmail(current.id, code)
        finishSignIn()
    }

    private suspend fun finishSignIn() {
        authenticator = false
        challenge = null
        signedIn = true
        account = api.self()
        posts = api.feed(false)
    }

    fun selectSection(next: Section) = perform {
        active = null
        detail = null
        clearProfile()
        if (next != section && (next == Section.Contacts || next == Section.Explore)) people = null
        section = next
        reloadSection()
    }

    private suspend fun reloadSection() {
        when (section) {
            Section.Home -> posts = api.feed(followingFeed)
            Section.Explore -> Unit
            Section.Notifications -> alerts = api.alerts()
            Section.Chats -> chats = api.conversations()
            Section.Contacts -> {
                val me = account ?: api.self().also { account = it }
                people = api.contacts(me.username)
            }
            Section.Settings -> {
                account = api.self()
                balance = api.balance()
                settings = api.preferences()
            }
        }
    }

    fun pickFeed(following: Boolean) = perform {
        if (following != followingFeed) posts = null
        followingFeed = following
        reloadSection()
    }

    fun publish(text: String, resolver: ContentResolver, images: List<Uri>, onPublished: () -> Unit) = perform {
        val urls = images.map { api.uploadPostImage(resolver, it) }
        val posted = api.publish(text, urls)
        posts = listOf(posted) + posts.orEmpty().filterNot { it.id == posted.id }
        onPublished()
    }

    suspend fun loadImage(url: String) = api.image(url)

    fun openProfile(person: Person) = perform {
        profileTarget = person
        profile = null
        profilePosts = null
        loadProfile(person.username)
    }

    private suspend fun loadProfile(username: String) {
        profile = api.profile(username)
        profilePosts = try {
            api.profilePosts(username)
        } catch (failure: ApiFailure) {
            if (failure.status != 403) throw failure
            null
        }
    }

    fun retryProfile() = perform { profileTarget?.let { loadProfile(it.username) } }

    fun editProfile(name: String, bio: String, onSaved: () -> Unit) = perform {
        val saved = api.updateProfile(name, bio)
        account = saved.person
        profileTarget = saved.person
        profile = saved
        onSaved()
    }

    fun closeProfile() {
        if (busy) return
        clearProfile()
        clearError()
    }

    private fun clearProfile() {
        profileTarget = null
        profile = null
        profilePosts = null
    }

    fun openPost(post: FeedPost) = perform {
        postFromProfile = profileTarget != null
        detail = post
        comments = emptyList()
        comments = api.comments(post.id)
    }

    fun closePost() {
        if (!busy) {
            detail = null
            postFromProfile = false
            clearError()
        }
    }

    var postFromProfile by mutableStateOf(false)
        private set

    fun toggleLike(post: FeedPost) = perform { updatePost(api.like(post.id)) }

    fun comment(text: String, sent: () -> Unit) = perform {
        val post = detail ?: return@perform
        api.comment(post.id, text)
        sent()
        comments = api.comments(post.id)
        updatePost(api.post(post.id))
    }

    private fun updatePost(post: FeedPost) {
        posts = posts?.map { if (it.id == post.id) post else it }
        profilePosts = profilePosts?.map { if (it.id == post.id) post else it }
        if (detail?.id == post.id) detail = post
    }

    fun search(query: String) = perform { people = api.search(query.trim()) }

    fun markRead(alert: GramAlert) = perform {
        api.readAlert(alert.id)
        alerts = alerts?.map { if (it.id == alert.id) it.copy(read = true) else it }
    }

    fun setPreference(name: String, value: Boolean) = perform { settings = api.setPreference(name, value) }

    fun message(person: Person) = perform { openCreated(api.directChat(person.username)) }

    fun findChatPeople(query: String, found: (List<Person>) -> Unit) = perform {
        val me = account ?: api.self().also { account = it }
        found(api.search(query).filter { it.id != me.id })
    }

    fun createGroup(title: String, members: List<Person>, public: Boolean) = perform {
        openCreated(api.createGroup(title, members.map(Person::username), public))
    }

    fun createChannel(title: String, description: String, public: Boolean, handle: String) = perform {
        openCreated(api.createChannel(title, description, public, handle))
    }

    private suspend fun openCreated(chat: Conversation) {
        section = Section.Chats
        detail = null
        postFromProfile = false
        clearProfile()
        chats = listOf(chat) + chats.filterNot { it.id == chat.id }
        active = chat
        messages = emptyList()
        loadMessages(chat)
    }

    fun resetVerification() {
        if (busy) return
        authenticator = false
        challenge = null
        clearError()
    }

    fun refresh() = perform {
        val chat = active
        if (chat == null) reloadSection()
        else if (!chat.encrypted) loadMessages(chat)
    }

    private suspend fun loadMessages(chat: Conversation) {
        messages = api.messages(chat.id)
        chats = chats.map { if (it.id == chat.id) it.copy(unread = 0) else it }
    }

    suspend fun refreshVisibleChats() {
        if (busy || section != Section.Chats || profileTarget != null) return
        val chat = active
        if (chat?.encrypted == true) return
        try {
            if (chat == null) {
                val latest = api.conversations()
                if (!busy && section == Section.Chats && active == null) chats = latest
            } else {
                val latest = api.messages(chat.id)
                if (!busy && active?.id == chat.id) messages = latest
            }
        } catch (_: IOException) {
            // A transient background refresh can retry on the next interval.
        } catch (_: org.json.JSONException) {
            // Keep the last successfully loaded view.
        }
    }

    fun open(chat: Conversation) {
        if (busy) return
        clearError()
        messages = emptyList()
        active = chat
        if (!chat.encrypted) refresh()
    }

    fun close() {
        if (busy) return
        clearError()
        active = null
        messages = emptyList()
    }

    fun signOut() = perform {
        try {
            api.signOut()
        } finally {
            clearSession()
        }
    }

    fun send(draft: String, deliveryId: UUID, sent: () -> Unit) = perform {
        val chat = active ?: return@perform
        if (chat.encrypted || chat.kind == "channel" && !chat.canPublish) return@perform
        val message = api.sendMessage(chat.id, draft, deliveryId)
        if (messages.none { it.id == message.id }) messages = messages + message
        sent()
    }

    internal fun clearError() {
        error = null
        errorResource = null
    }

    private fun clearSession() {
        signedIn = false
        section = Section.Home
        account = null
        balance = null
        followingFeed = false
        clearProfile()
        posts = null
        detail = null
        postFromProfile = false
        comments = emptyList()
        people = null
        alerts = null
        settings = null
        active = null
        chats = emptyList()
        messages = emptyList()
    }

    private fun perform(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        clearError()
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: ApiFailure) {
                if (failure.status == 401 && signedIn) clearSession()
                error = failure.message
                if (error == null) errorResource = when {
                    failure.status == 413 -> R.string.image_too_large
                    signedIn -> R.string.network_error
                    else -> R.string.login_error
                }
            } catch (_: Exception) {
                errorResource = R.string.network_error
            } finally {
                busy = false
            }
        }
    }
}

@Composable
private fun SignIn(model: GramModel, onBack: () -> Unit) {
    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var registering by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var accepted by remember { mutableStateOf(false) }
    val challenge = model.challenge
    val context = LocalContext.current
    fun back() {
        if (model.busy) return
        if (challenge != null || model.authenticator) {
            model.resetVerification()
            code = ""
        } else if (registering) {
            registering = false
            password = ""
            model.clearError()
        } else onBack()
    }
    BackHandler { back() }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier.widthIn(max = 440.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TextButton(onClick = { back() }, enabled = !model.busy) { Text(stringResource(R.string.back)) }
            Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
            val title = if (registering) R.string.register_account else R.string.sign_in
            Text(stringResource(title), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            if (challenge != null) {
                Text(stringResource(R.string.login_email_description, challenge.maskedAddress), color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else if (!registering) {
                Text(stringResource(R.string.sign_in_description), color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (challenge == null) {
                OutlinedTextField(identifier, { identifier = it.take(254) }, Modifier.fillMaxWidth(),
                    label = { Text(stringResource(if (registering) R.string.email_address else R.string.login_identifier)) },
                    singleLine = true, enabled = !model.busy)
                if (registering) {
                    OutlinedTextField(username, { username = it.take(32) }, Modifier.fillMaxWidth(),
                        label = { Text(stringResource(R.string.username)) }, singleLine = true, enabled = !model.busy)
                    OutlinedTextField(name, { name = it.take(80) }, Modifier.fillMaxWidth(),
                        label = { Text(stringResource(R.string.display_name)) }, singleLine = true, enabled = !model.busy)
                }
                OutlinedTextField(password, { password = it.take(128) }, Modifier.fillMaxWidth(), label = { Text(stringResource(R.string.login_password)) }, singleLine = true, enabled = !model.busy,
                    supportingText = if (registering) ({ Text(stringResource(R.string.password_minimum)) }) else null,
                    visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                if (registering) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = accepted, onCheckedChange = { accepted = it }, enabled = !model.busy)
                        Text(stringResource(R.string.accept_terms), Modifier.clickable(enabled = !model.busy) { accepted = !accepted })
                    }
                    Row {
                        for ((label, path) in listOf(R.string.terms to "/terms", R.string.privacy to "/privacy")) {
                            TextButton(onClick = {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.API_ORIGIN + path))
                                runCatching { context.startActivity(intent) }
                            }) { Text(stringResource(label)) }
                        }
                    }
                }
            }
            if (challenge != null || model.authenticator) {
                OutlinedTextField(code, { value -> code = if (challenge == null) value.take(32) else value.filter(Char::isDigit).take(6) }, Modifier.fillMaxWidth(),
                    label = { Text(stringResource(if (challenge == null) R.string.login_totp else R.string.login_email_code)) }, singleLine = true, enabled = !model.busy,
                    keyboardOptions = KeyboardOptions(keyboardType = if (challenge != null) KeyboardType.Number else KeyboardType.Ascii))
            }
            ErrorLine(model)
            val valid = when {
                challenge != null -> code.length == 6
                registering -> '@' in identifier && password.length >= 10 && name.isNotBlank() && accepted &&
                    Regex("[A-Za-z][A-Za-z0-9_]{2,31}").matches(username.trim().removePrefix("@"))
                else -> identifier.trim().length >= 3 && password.isNotEmpty() && (!model.authenticator || code.isNotBlank())
            }
            Button(modifier = Modifier.fillMaxWidth().height(50.dp), enabled = valid && !model.busy, onClick = {
                when {
                    challenge != null -> model.verify(code)
                    registering -> model.register(identifier, password, username, name)
                    else -> model.signIn(identifier, password, code)
                }
                code = ""
            }) {
                Text(stringResource(if (challenge != null) R.string.login_verify else title))
            }
            if (!registering && challenge == null && !model.authenticator) {
                TextButton(enabled = !model.busy, onClick = {
                    model.clearError()
                    password = ""
                    registering = true
                }) { Text(stringResource(R.string.register_account)) }
            }
        }
    }
}

@Composable
internal fun ErrorLine(model: GramModel) {
    val message = model.error ?: model.errorResource?.let { stringResource(it) }
    if (message != null) Text(message, color = MaterialTheme.colorScheme.error)
}

@Composable
internal fun Conversations(model: GramModel) {
    val active = model.active
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle, active?.id) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                delay(8_000)
                model.refreshVisibleChats()
            }
        }
    }
    val shareTitle = stringResource(R.string.share_invite)
    var settingUp by remember { mutableStateOf(false) }
    var draft by remember(active?.id) { mutableStateOf("") }
    var deliveryId by remember(active?.id) { mutableStateOf(UUID.randomUUID()) }
    BackHandler(enabled = active != null) { model.close() }
    Box(Modifier.fillMaxSize().background(if (active == null) MaterialTheme.colorScheme.background else GramChatCanvas),
        contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 680.dp).fillMaxSize().padding(horizontal = 16.dp).screenEntrance(active?.id ?: Section.Chats)) {
            val barShape = RoundedCornerShape(24.dp)
            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp).then(if (active == null) Modifier else Modifier
                .background(GramChatIncoming, barShape).border(1.dp, GramLine, barShape).padding(end = 5.dp)),
                verticalAlignment = Alignment.CenterVertically) {
                if (active != null) TextButton(onClick = model::close, enabled = !model.busy) { Text(stringResource(R.string.back)) }
                if (active != null) GramPersonAvatar(model, active.title, active.avatarUrl ?: active.peer?.avatarUrl, 34.dp)
                val profile = active?.peer
                val chatTitleClick = if (profile == null) Modifier else Modifier.clickable(enabled = !model.busy) { model.openProfile(profile) }
                Text(active?.title ?: stringResource(R.string.chats), modifier = Modifier.weight(1f).then(chatTitleClick).padding(start = if (active != null) 8.dp else 0.dp),
                    style = if (active == null) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleMedium,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (active == null) Button(onClick = {
                    model.clearError()
                    settingUp = true
                }, enabled = !model.busy) { Text(stringResource(R.string.new_conversation)) }
                if (active?.encrypted != true && !model.busy) RefreshButton { model.refresh() }
            }
            val sharePath = active?.channelHandle?.let { "/ch/$it" } ?: active?.inviteCode?.let { "/join/$it" }
            if (sharePath != null) TextButton(onClick = {
                val share = Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, BuildConfig.API_ORIGIN + sharePath)
                context.startActivity(Intent.createChooser(share, shareTitle))
            }) { Text(shareTitle) }
            if (active == null) HorizontalDivider(color = GramLine)
            ErrorLine(model)
            if (model.busy) CircularProgressIndicator(Modifier.padding(12.dp).size(22.dp), strokeWidth = 2.dp)
            if (active == null) {
                if (model.chats.isEmpty() && !model.busy && model.error == null && model.errorResource == null) {
                    Text(stringResource(R.string.no_chats), Modifier.padding(vertical = 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                LazyColumn(contentPadding = PaddingValues(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(model.chats, key = { it.id }) { chat ->
                        val shape = RoundedCornerShape(18.dp)
                        Row(Modifier.fillMaxWidth().clip(shape)
                            .background(if (chat.unread > 0) MaterialTheme.colorScheme.surface else Color.Transparent)
                            .clickable(enabled = !model.busy) { model.open(chat) }.padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            GramPersonAvatar(model, chat.title, chat.avatarUrl ?: chat.peer?.avatarUrl, 48.dp)
                            Column(Modifier.weight(1f)) {
                                Text(chat.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                val detail = when {
                                    chat.encrypted -> stringResource(R.string.encrypted_chat)
                                    chat.preview.isNotBlank() -> chat.preview
                                    chat.kind == "channel" -> stringResource(R.string.channel)
                                    else -> ""
                                }
                                if (detail.isNotEmpty()) Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            if (chat.unread > 0) {
                                Text(if (chat.unread > 99) "99+" else chat.unread.toString(), Modifier
                                    .background(MaterialTheme.colorScheme.primary, CircleShape).padding(horizontal = 8.dp, vertical = 3.dp),
                                    color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                }
            } else if (active.encrypted) {
                Text(stringResource(R.string.encrypted_unavailable), Modifier.padding(vertical = 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                if (model.messages.isEmpty() && !model.busy && model.error == null && model.errorResource == null) {
                    Text(stringResource(R.string.no_messages), Modifier.padding(vertical = 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                LazyColumn(reverseLayout = true, verticalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.weight(1f)) {
                    items(model.messages.asReversed(), key = { it.id }) { message ->
                        ChatBubble(message, model)
                    }
                    item { Spacer(Modifier.height(8.dp)) }
                }
                if (active.kind != "channel" || active.canPublish) {
                    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(draft, {
                            draft = it.take(2000)
                            deliveryId = UUID.randomUUID()
                        }, Modifier.weight(1f), placeholder = { Text(stringResource(R.string.message)) }, shape = RoundedCornerShape(22.dp),
                            maxLines = 4, enabled = !model.busy)
                        val sendName = stringResource(R.string.send)
                        val sendTint = if (draft.isNotBlank() && !model.busy) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
                        FilledIconButton(onClick = { model.send(draft.trim(), deliveryId) { draft = ""; deliveryId = UUID.randomUUID() } },
                            enabled = draft.isNotBlank() && !model.busy, modifier = Modifier.size(48.dp).semantics { contentDescription = sendName }) {
                            Canvas(Modifier.size(20.dp)) {
                                val path = Path().apply {
                                    moveTo(size.width, size.height / 2)
                                    lineTo(0f, 0f)
                                    lineTo(size.width * 0.23f, size.height / 2)
                                    lineTo(0f, size.height)
                                    close()
                                }
                                drawPath(path, sendTint)
                            }
                        }
                    }
                }
            }
        }
    }
    if (settingUp && active == null) ChatSetup(model) { settingUp = false }
}

@Composable
private fun ChatBubble(message: ChatMessage, model: GramModel) {
    val alignment = when {
        message.service -> Alignment.Center
        message.mine -> Alignment.CenterEnd
        else -> Alignment.CenterStart
    }
    val tint = when {
        message.service -> GramSelection
        message.mine -> GramChatOutgoing
        else -> GramChatIncoming
    }
    Box(Modifier.fillMaxWidth(), contentAlignment = alignment) {
        Column(Modifier.widthIn(max = 460.dp)
            .background(tint, if (message.service) CircleShape else RoundedCornerShape(16.dp))
            .padding(horizontal = 13.dp, vertical = 8.dp)) {
            message.imageUrl?.let { url ->
                GramRemoteImage(model, url, stringResource(R.string.message_photo),
                    Modifier.widthIn(max = 250.dp).fillMaxWidth().aspectRatio(1.4f).clip(RoundedCornerShape(10.dp)))
            }
            message.attachmentName?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
            if (message.content.isNotBlank()) {
                Text(message.content, style = if (message.service) MaterialTheme.typography.labelMedium else MaterialTheme.typography.bodyLarge)
            } else if (message.imageUrl == null && message.attachmentName == null) {
                Text(stringResource(R.string.message_attachment), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}
