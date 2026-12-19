package xyz.imlarp.gram

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

enum class Section(val title: Int) {
    Home(R.string.home), Explore(R.string.explore), Notifications(R.string.alerts),
    Chats(R.string.chats), Contacts(R.string.contacts), Settings(R.string.settings),
}

@Composable
fun GramHome(model: GramModel) {
    val detail = model.detail
    val profile = model.profileTarget
    if (profile != null && (detail == null || !model.postFromProfile)) {
        ProfileScreen(model, profile)
        return
    }
    if (model.active != null) {
        Conversations(model)
        return
    }
    if (detail != null) {
        PostDetail(model, detail)
        return
    }

    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            if (model.section == Section.Chats) Conversations(model)
            else Column(Modifier.widthIn(max = 620.dp).fillMaxSize().padding(horizontal = 16.dp).screenEntrance(model.section)) {
                SectionHeader(model)
                ErrorLine(model)
                when (model.section) {
                    Section.Home -> Feed(model)
                    Section.Explore -> People(model, searchable = true)
                    Section.Notifications -> Alerts(model)
                    Section.Contacts -> People(model, searchable = false)
                    Section.Settings -> Settings(model)
                    Section.Chats -> Unit
                }
            }
        }
        NavigationBar(model)
    }
}

@Composable
private fun SectionHeader(model: GramModel) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(model.section.title), Modifier.weight(1f), style = MaterialTheme.typography.headlineMedium)
        if (model.busy) CircularProgressIndicator(Modifier.padding(15.dp).size(18.dp), strokeWidth = 2.dp)
        else if (model.section != Section.Explore) RefreshButton { model.refresh() }
    }
}

@Composable
internal fun RefreshButton(onClick: () -> Unit) {
    val label = stringResource(R.string.refresh)
    val tint = MaterialTheme.colorScheme.onSurfaceVariant
    IconButton(onClick, modifier = Modifier.semantics { contentDescription = label }) {
        Canvas(Modifier.size(21.dp)) {
            val unit = size.width / 24
            val stroke = 1.8f * unit
            drawArc(tint, -45f, 294f, false, Offset(4 * unit, 4 * unit),
                Size(16 * unit, 16 * unit), style = Stroke(stroke, cap = StrokeCap.Round))
            drawLine(tint, Offset(18 * unit, 7 * unit), Offset(21 * unit, 7 * unit), stroke, StrokeCap.Round)
            drawLine(tint, Offset(21 * unit, 7 * unit), Offset(21 * unit, 3 * unit), stroke, StrokeCap.Round)
        }
    }
}

@Composable
private fun NavigationBar(model: GramModel) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)
            .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(24.dp))
            .border(1.dp, GramLine, RoundedCornerShape(24.dp)).padding(4.dp),
        horizontalArrangement = Arrangement.Center,
    ) {
        Section.entries.forEach { section ->
            val active = model.section == section
            val tint by animateColorAsState(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                tween(160), label = "navigationIcon")
            val tile by animateColorAsState(if (active) GramSelection else Color.Transparent, tween(160), label = "navigationTile")
            Column(
                Modifier.weight(1f).height(54.dp)
                    .clip(RoundedCornerShape(19.dp)).background(tile)
                    .semantics { selected = active }
                    .clickable(role = Role.Tab, enabled = !model.busy, onClick = { model.selectSection(section) }),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
            ) {
                NavigationIcon(section, tint)
                Text(stringResource(section.title), color = tint, style = MaterialTheme.typography.labelSmall,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp))
            }
        }
    }
}

@Composable
private fun NavigationIcon(section: Section, color: Color) {
    Canvas(Modifier.size(20.dp)) {
        val step = size.width / 24
        val bold = 1.6f * step
        fun point(x: Int, y: Int) = Offset(x * step, y * step)
        fun line(x: Int, y: Int, x2: Int, y2: Int) = drawLine(color, point(x, y), point(x2, y2), bold, StrokeCap.Round)
        fun polygon(vararg xy: Pair<Int, Int>) {
            val path = Path().apply {
                moveTo(xy[0].first * step, xy[0].second * step)
                xy.drop(1).forEach { (x, y) -> lineTo(x * step, y * step) }
                close()
            }
            drawPath(path, color, style = Stroke(bold))
        }
        when (section) {
            Section.Home -> polygon(3 to 10, 12 to 3, 21 to 10, 21 to 20, 15 to 20, 15 to 14, 9 to 14, 9 to 20, 3 to 20)
            Section.Explore -> {
                drawCircle(color, 7 * step, point(10, 10), style = Stroke(bold))
                line(15, 15, 21, 21)
            }
            Section.Notifications -> {
                polygon(5 to 17, 7 to 14, 8 to 7, 12 to 4, 16 to 7, 17 to 14, 19 to 17)
                line(10, 21, 14, 21)
            }
            Section.Chats -> {
                polygon(3 to 4, 21 to 4, 21 to 17, 10 to 17, 6 to 21, 6 to 17, 3 to 17)
                line(7, 10, 17, 10)
            }
            Section.Contacts -> {
                drawCircle(color, 4 * step, point(12, 7), style = Stroke(bold))
                drawArc(color, 180f, 180f, false, point(4, 13), Size(16 * step, 16 * step), style = Stroke(bold))
            }
            Section.Settings -> {
                line(4, 6, 20, 6)
                line(4, 12, 20, 12)
                line(4, 18, 20, 18)
                listOf(8 to 6, 15 to 12, 10 to 18).forEach { (x, y) -> drawCircle(color, 2.2f * step, point(x, y)) }
            }
        }
    }
}

@Composable
private fun Feed(model: GramModel) {
    var composing by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable { mutableStateOf("") }
    var photos by rememberSaveable { mutableStateOf(arrayListOf<Uri>()) }
    val resolver = LocalContext.current.contentResolver
    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(4)) { selected ->
        if (selected.isNotEmpty()) photos = ArrayList(selected.take(4))
    }
    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, CircleShape).border(1.dp, GramLine, CircleShape).padding(4.dp)) {
        listOf(R.string.for_you, R.string.following).forEachIndexed { index, label ->
            val selected = model.followingFeed == (index == 1)
            val segment by animateColorAsState(if (selected) GramSelection else Color.Transparent, tween(160), label = "feedTab")
            TextButton(onClick = { if (!selected) model.pickFeed(index == 1) }, enabled = !model.busy,
                modifier = Modifier.weight(1f).background(segment, CircleShape).semantics { this.selected = selected }) {
                Text(stringResource(label), color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
    Box(Modifier.fillMaxSize()) {
        val posts = model.posts
        when {
            posts == null && model.busy -> FeedLoading()
            posts?.isEmpty() == true -> EmptyLine(R.string.no_posts)
            posts != null -> LazyColumn(contentPadding = PaddingValues(top = 10.dp, bottom = 76.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                items(posts, key = { it.id }) { post -> PostCard(post, model) { model.openPost(post) } }
            }
        }
        val newPost = stringResource(R.string.new_post)
        FloatingActionButton(onClick = { model.clearError(); composing = true }, modifier = Modifier.align(Alignment.BottomEnd).padding(6.dp)
            .semantics { contentDescription = newPost },
            shape = CircleShape, containerColor = MaterialTheme.colorScheme.primary) {
            Text("+", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onPrimary,
                modifier = Modifier.clearAndSetSemantics {})
        }
    }
    if (composing) AlertDialog(
        onDismissRequest = { if (!model.busy) composing = false },
        title = { Text(stringResource(R.string.new_post)) },
        text = {
            Column {
                OutlinedTextField(draft, { draft = it.take(4096) }, label = { Text(stringResource(R.string.write_post)) },
                    modifier = Modifier.fillMaxWidth(), minLines = 3, maxLines = 6, enabled = !model.busy)
                TextButton(enabled = !model.busy, onClick = {
                    pickPhotos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }) { Text(stringResource(R.string.add_photos)) }
                if (photos.isNotEmpty()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.photos_selected, photos.size), Modifier.weight(1f))
                        TextButton(enabled = !model.busy, onClick = { photos = arrayListOf() }) {
                            Text(stringResource(R.string.remove_photos))
                        }
                    }
                }
                ErrorLine(model)
            }
        },
        confirmButton = {
            TextButton(enabled = !model.busy && (draft.isNotBlank() || photos.isNotEmpty()), onClick = {
                model.publish(draft.trim(), resolver, photos) {
                    draft = ""
                    photos = arrayListOf()
                    composing = false
                }
            }) { Text(stringResource(R.string.publish)) }
        },
        dismissButton = { TextButton(onClick = { composing = false }, enabled = !model.busy) { Text(stringResource(R.string.cancel)) } },
    )
}

@Composable
private fun FeedLoading() {
    Column(Modifier.padding(top = 12.dp).clearAndSetSemantics {}, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        repeat(4) {
            Surface(color = MaterialTheme.colorScheme.surface, shape = RoundedCornerShape(22.dp)) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Spacer(Modifier.size(36.dp).background(GramLine, CircleShape))
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Spacer(Modifier.fillMaxWidth(0.40f).height(10.dp).background(GramLine, CircleShape))
                            Spacer(Modifier.fillMaxWidth(0.24f).height(7.dp).background(GramLine, CircleShape))
                        }
                    }
                    listOf(0.42f, 1f, 0.72f).forEach { width ->
                        Spacer(Modifier.fillMaxWidth(width).height(9.dp).background(GramLine, CircleShape))
                    }
                }
            }
        }
    }
}

@Composable
internal fun PostCard(post: FeedPost, model: GramModel, open: (() -> Unit)? = null) {
    val shape = RoundedCornerShape(22.dp)
    var showPhotos by rememberSaveable(post.id) { mutableStateOf(!post.sensitive) }
    Surface(Modifier.border(1.dp, GramLine, shape), color = MaterialTheme.colorScheme.surface, shape = shape) {
        Column(Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 14.dp, bottom = 5.dp)) {
            PersonLabel(post.author, model, onClick = if (model.profileTarget == null) {
                { model.openProfile(post.author) }
            } else null)
            if (post.text.isNotBlank()) Text(post.text, Modifier.padding(top = 12.dp, bottom = 7.dp), style = MaterialTheme.typography.bodyLarge)
            if (post.images.isNotEmpty() && !showPhotos) {
                TextButton(onClick = { showPhotos = true }) { Text(stringResource(R.string.reveal_photos)) }
            }
            if (showPhotos) for ((index, url) in post.images.withIndex()) {
                GramRemoteImage(
                    model, url, stringResource(R.string.post_photo, index + 1),
                    Modifier.padding(top = 8.dp).fillMaxWidth().aspectRatio(1.65f).clip(RoundedCornerShape(12.dp)),
                )
            }
            HorizontalDivider(Modifier.padding(top = 5.dp), color = GramLine)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(enabled = !model.busy, onClick = { model.toggleLike(post) }) {
                    val color by animateColorAsState(if (post.liked) Color(0xFFFF8795) else MaterialTheme.colorScheme.onSurfaceVariant,
                        tween(160), label = "like")
                    Text(stringResource(if (post.liked) R.string.liked_count else R.string.like_count, post.likes), color = color)
                }
                if (open != null) TextButton(enabled = !model.busy, onClick = open) {
                    Text(stringResource(R.string.comment_count, post.comments))
                }
            }
        }
    }
}

@Composable
private fun PostDetail(model: GramModel, post: FeedPost) {
    var draft by remember(post.id) { mutableStateOf("") }
    BackHandler { model.closePost() }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp).screenEntrance(post.id)) {
        TextButton(onClick = model::closePost, enabled = !model.busy) { Text(stringResource(R.string.back)) }
        ErrorLine(model)
        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item { PostCard(post, model) }
            items(model.comments, key = { it.id }) { comment ->
                Column(Modifier.fillMaxWidth().padding(10.dp)) {
                    PersonLabel(comment.author, model, onClick = if (model.profileTarget == null) {
                        { model.openProfile(comment.author) }
                    } else null)
                    Text(comment.text, Modifier.padding(top = 8.dp))
                }
                HorizontalDivider()
            }
        }
        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(draft, { draft = it.take(1000) }, Modifier.weight(1f), label = { Text(stringResource(R.string.comment)) }, maxLines = 3)
            TextButton(enabled = !model.busy && draft.isNotBlank(), onClick = { model.comment(draft.trim()) { draft = "" } }) {
                Text(stringResource(R.string.send))
            }
        }
    }
}

@Composable
private fun People(model: GramModel, searchable: Boolean) {
    var query by remember { mutableStateOf("") }
    if (searchable) Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(query, { query = it.take(80) }, Modifier.weight(1f), label = { Text(stringResource(R.string.find_people)) }, singleLine = true)
        TextButton(enabled = !model.busy && query.trim().isNotEmpty(), onClick = { model.search(query) }) { Text(stringResource(R.string.search)) }
    }
    val people = model.people
    if (people == null && searchable && !model.busy) EmptyLine(R.string.search_hint)
    else if (people?.isEmpty() == true) EmptyLine(if (searchable) R.string.no_people else R.string.no_contacts)
    LazyColumn(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        items(people.orEmpty(), key = { it.id }) { person ->
            Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { PersonLabel(person, model) { model.openProfile(person) } }
                if (person.id != model.account?.id) TextButton(onClick = { model.message(person) }, enabled = !model.busy) {
                    Text(stringResource(R.string.message))
                }
            }
            HorizontalDivider()
        }
    }
}

@Composable
internal fun PersonLabel(person: Person, model: GramModel, onClick: (() -> Unit)? = null) {
    val action = if (onClick == null) Modifier else Modifier.clickable(enabled = !model.busy, onClick = onClick)
    Row(action, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        GramPersonAvatar(model, person.name, person.avatarUrl, 40.dp)
        Column {
            Text(person.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("@${person.username}", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Alerts(model: GramModel) {
    if (model.alerts?.isEmpty() == true) EmptyLine(R.string.no_alerts)
    LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        items(model.alerts.orEmpty(), key = { it.id }) { alert ->
            Text(alert.text, Modifier.fillMaxWidth()
                .background(if (alert.read) MaterialTheme.colorScheme.surface else Color(0xFF2A2340), RoundedCornerShape(12.dp))
                .clickable(enabled = !alert.read && !model.busy, onClickLabel = stringResource(R.string.mark_read)) { model.markRead(alert) }
                .padding(13.dp))
        }
    }
}

@Composable
private fun Settings(model: GramModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        model.account?.let { account -> item {
            Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(22.dp)).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                PersonLabel(account, model)
                TextButton(onClick = { model.openProfile(account) }, enabled = !model.busy) {
                    Text(stringResource(R.string.open_profile))
                }
                model.balance?.let { balance ->
                    Text(stringResource(R.string.star_balance, balance), Modifier.background(Color(0xFF342713), CircleShape)
                        .padding(horizontal = 12.dp, vertical = 7.dp), color = GramStars)
                }
            }
        } }
        model.settings?.let { preferences ->
            item { Preference(R.string.private_account, "private_account", preferences.privateAccount, model) }
            item { Preference(R.string.show_online, "show_online", preferences.online, model) }
            item { Preference(R.string.message_alerts, "notify_messages", preferences.messageAlerts, model) }
        }
        item { Button(onClick = { model.signOut() }, enabled = !model.busy, modifier = Modifier.padding(vertical = 14.dp)) { Text(stringResource(R.string.sign_out)) } }
    }
}

@Composable
private fun Preference(label: Int, key: String, value: Boolean, model: GramModel) {
    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(label), Modifier.weight(1f))
        Switch(value, { model.setPreference(key, it) }, enabled = !model.busy)
    }
}

@Composable
private fun EmptyLine(label: Int) {
    Text(stringResource(label), Modifier.padding(horizontal = 8.dp, vertical = 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
}
