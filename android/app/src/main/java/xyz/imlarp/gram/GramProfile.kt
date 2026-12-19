package xyz.imlarp.gram

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.io.IOException

@Composable
internal fun ProfileScreen(model: GramModel, target: Person) {
    val profile = model.profile
    val person = profile?.person ?: target
    val own = person.id == model.account?.id
    var editing by rememberSaveable(target.id) { mutableStateOf(false) }
    BackHandler { model.closeProfile() }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 620.dp).fillMaxSize().padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = model::closeProfile, enabled = !model.busy) { Text(stringResource(R.string.back)) }
                Text(stringResource(R.string.profile_title), Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                if (model.busy) CircularProgressIndicator(Modifier.padding(10.dp).size(18.dp), strokeWidth = 2.dp)
                else RefreshButton(model::retryProfile)
            }
            ErrorLine(model)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item {
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                            .background(MaterialTheme.colorScheme.surface).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        profile?.coverUrl?.let {
                            GramRemoteImage(model, it, null, Modifier.fillMaxWidth().height(126.dp).clip(RoundedCornerShape(12.dp)))
                        }
                        PersonLabel(person, model)
                        if (profile != null) {
                            if (profile.bio.isNotBlank()) Text(profile.bio)
                            Text(
                                listOf(
                                    stringResource(R.string.profile_followers, profile.followers),
                                    stringResource(R.string.profile_following, profile.following),
                                    stringResource(R.string.profile_posts, profile.posts),
                                ).joinToString("  ·  "),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            if (own) {
                                TextButton(enabled = !model.busy, onClick = { model.clearError(); editing = true }) {
                                    Text(stringResource(R.string.edit_profile))
                                }
                            } else if (profile.canMessage) {
                                TextButton(enabled = !model.busy, onClick = { model.message(person) }) {
                                    Text(stringResource(R.string.message))
                                }
                            }
                        }
                    }
                }
                val posts = model.profilePosts
                if (posts == null && profile != null && !profile.canViewContent) item {
                    Text(stringResource(R.string.profile_posts_hidden), Modifier.padding(12.dp))
                }
                if (posts?.isEmpty() == true) item {
                    Text(stringResource(R.string.no_posts), Modifier.padding(12.dp))
                }
                items(posts.orEmpty(), key = { it.id }) { post ->
                    PostCard(post, model) { model.openPost(post) }
                }
            }
        }
    }
    if (editing && profile != null) {
        var name by rememberSaveable(person.id) { mutableStateOf(person.name) }
        var bio by rememberSaveable(person.id) { mutableStateOf(profile.bio) }
        AlertDialog(
            onDismissRequest = { if (!model.busy) editing = false },
            title = { Text(stringResource(R.string.edit_profile)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(name, { name = it.take(80) }, label = { Text(stringResource(R.string.display_name)) },
                        singleLine = true, enabled = !model.busy)
                    OutlinedTextField(bio, { bio = it.take(560) }, label = { Text(stringResource(R.string.profile_bio)) },
                        minLines = 2, maxLines = 5, enabled = !model.busy)
                    ErrorLine(model)
                }
            },
            confirmButton = {
                TextButton(enabled = name.isNotBlank() && !model.busy, onClick = {
                    model.editProfile(name.trim(), bio.trim()) { editing = false }
                }) { Text(stringResource(R.string.apply_profile)) }
            },
            dismissButton = {
                TextButton(enabled = !model.busy, onClick = { editing = false }) { Text(stringResource(R.string.cancel)) }
            },
        )
    }
}

@Composable
internal fun GramPersonAvatar(model: GramModel, name: String, url: String?, size: Dp) {
    Box(Modifier.size(size)) {
        GramAvatar(name, size, accent = true)
        if (url != null) GramRemoteImage(model, url, null, Modifier.fillMaxSize().clip(CircleShape))
    }
}

@Composable
internal fun GramRemoteImage(model: GramModel, url: String, description: String?, modifier: Modifier) {
    val bitmap by produceState<Bitmap?>(null, model, url) {
        value = null
        value = try {
            model.loadImage(url)
        } catch (_: IOException) {
            null
        }
    }
    bitmap?.let {
        Image(it.asImageBitmap(), description, modifier, contentScale = ContentScale.Crop)
    }
}
