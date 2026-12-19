package xyz.imlarp.gram

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

private enum class SetupKind(val title: Int) {
    Direct(R.string.new_chat), Group(R.string.new_group), Channel(R.string.new_channel),
}

private val channelHandlePattern = Regex("[a-z][a-z0-9_]{4,31}")

@Composable
internal fun ChatSetup(model: GramModel, onClose: () -> Unit) {
    var kind by remember { mutableStateOf<SetupKind?>(null) }
    var details by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<Person>?>(null) }
    var selected by remember { mutableStateOf<List<Person>>(emptyList()) }
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var public by remember { mutableStateOf(false) }
    var handle by remember { mutableStateOf("") }

    fun back() {
        if (model.busy) return
        model.clearError()
        when {
            details && kind == SetupKind.Group -> details = false
            kind == null -> onClose()
            else -> {
                kind = null
                details = false
                query = ""
                results = null
                selected = emptyList()
                title = ""
                description = ""
                public = false
                handle = ""
            }
        }
    }

    Dialog(onDismissRequest = ::back, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            Modifier.padding(horizontal = 16.dp).widthIn(max = 480.dp).fillMaxWidth(),
            shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surface,
        ) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(kind?.title ?: R.string.start_conversation), Modifier.weight(1f),
                        style = MaterialTheme.typography.titleLarge)
                    TextButton(onClick = ::back, enabled = !model.busy) {
                        Text(stringResource(if (kind == null) R.string.cancel else R.string.back))
                    }
                }
                if (model.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    when {
                        kind == null -> SetupKind.entries.forEach { option ->
                            Column(Modifier.fillMaxWidth().clickable {
                                kind = option
                                details = option == SetupKind.Channel
                            }.padding(vertical = 9.dp)) {
                                Text(stringResource(option.title), style = MaterialTheme.typography.titleMedium)
                                Text(stringResource(when (option) {
                                    SetupKind.Direct -> R.string.new_chat_hint
                                    SetupKind.Group -> R.string.new_group_hint
                                    SetupKind.Channel -> R.string.new_channel_hint
                                }), color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        details -> {
                            val channel = kind == SetupKind.Channel
                            OutlinedTextField(title, { title = it.take(100) }, Modifier.fillMaxWidth(),
                                label = { Text(stringResource(R.string.conversation_title)) },
                                singleLine = true, enabled = !model.busy)
                            if (channel) OutlinedTextField(description, { description = it.take(500) }, Modifier.fillMaxWidth(),
                                label = { Text(stringResource(R.string.channel_description)) }, maxLines = 4, enabled = !model.busy)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = public, onCheckedChange = { public = it }, enabled = !model.busy)
                                Text(stringResource(if (channel) R.string.public_channel else R.string.group_invite))
                            }
                            if (channel && public) OutlinedTextField(
                                handle, { handle = it.lowercase().trim().take(32) }, Modifier.fillMaxWidth(),
                                label = { Text(stringResource(R.string.channel_handle)) },
                                supportingText = { Text(stringResource(R.string.channel_handle_hint)) },
                                singleLine = true, enabled = !model.busy,
                            )
                        }
                        else -> {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(query, {
                                    query = it.take(60)
                                    results = null
                                }, Modifier.weight(1f), label = { Text(stringResource(R.string.find_people)) },
                                    singleLine = true, enabled = !model.busy)
                                TextButton(enabled = query.isNotBlank() && !model.busy,
                                    onClick = { model.findChatPeople(query.trim().removePrefix("@")) { results = it } }) {
                                    Text(stringResource(R.string.search))
                                }
                            }
                            if (kind == SetupKind.Group && selected.isNotEmpty()) {
                                Text(stringResource(R.string.selected_members, selected.size), style = MaterialTheme.typography.labelLarge)
                                Text(selected.joinToString { "@${it.username}" }, maxLines = 2, overflow = TextOverflow.Ellipsis,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (results?.isEmpty() == true) Text(stringResource(R.string.no_people))
                            results.orEmpty().forEach { person ->
                                val checked = selected.any { it.id == person.id }
                                fun choose() {
                                    if (kind == SetupKind.Direct) model.message(person)
                                    else if (checked) selected = selected.filterNot { it.id == person.id }
                                    else if (selected.size < 200) selected = selected + person
                                }
                                Row(Modifier.fillMaxWidth().clickable(enabled = !model.busy, onClick = ::choose).padding(vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(person.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("@${person.username}", color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    if (kind == SetupKind.Group) Checkbox(checked, onCheckedChange = null)
                                }
                            }
                        }
                    }
                    ErrorLine(model)
                }
                if (details) Button(
                    onClick = {
                        if (kind == SetupKind.Group) model.createGroup(title.trim(), selected, public)
                        else model.createChannel(title.trim(), description.trim(), public, handle)
                    },
                    enabled = !model.busy && title.isNotBlank() &&
                        (kind != SetupKind.Channel || !public || channelHandlePattern.matches(handle)),
                    modifier = Modifier.align(Alignment.End),
                ) { Text(stringResource(R.string.create)) }
                else if (kind == SetupKind.Group) Button(
                    onClick = { model.clearError(); details = true },
                    enabled = !model.busy && selected.isNotEmpty(), modifier = Modifier.align(Alignment.End),
                ) { Text(stringResource(R.string.next_step)) }
            }
        }
    }
}
