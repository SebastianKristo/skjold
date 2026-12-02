package no.skjold.app.screens.party

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.GlassIconButton
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.LargeTitle
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.SmallActionButton
import no.skjold.app.ui.components.fadeToBackground
import no.skjold.app.ui.Motion
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyItem
import no.skjold.core.party.PartyRoom
import no.skjold.core.party.PartySession
import no.skjold.core.util.episodeCode
import no.skjold.core.util.episodeName
import no.skjold.core.util.formatRuntime
import androidx.compose.animation.core.animateFloatAsState

/**
 * Rommet: koden og invitasjonen (Del via Android, Kopier kode), hvem som er her (krone på verten), det som vises
 * («Start» / «Se med»), forslag og stemmer («Alle stemmer»), søk for å velge eller foreslå, «Forlat rommet» og
 * «Avslutt for alle». Når verten trykker Start, går alle på denne siden rett til avspilleren.
 */
@Composable
fun PartyRoomScreen(code: String, navigator: Navigator) {
    val graph = Skjold.graph
    var session by remember(code) { mutableStateOf(graph.party.session(code)) }
    var joinError by remember(code) { mutableStateOf<String?>(null) }
    LaunchedEffect(code) {
        try {
            session = graph.party.join(code)
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            if (session == null) joinError = e.userMessage()
        }
    }
    val s = session
    when {
        joinError != null -> RoomGone(stringResource(R.string.party_cannot_join), joinError.orEmpty(), navigator)
        s == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                CircularProgressIndicator(color = Skj.colors.accent, strokeWidth = 3.dp)
                Text(stringResource(R.string.party_joining), color = Skj.colors.secondaryLabel)
            }
        }
        else -> Room(s, navigator)
    }
}

@Composable
private fun RoomGone(title: String, text: String, navigator: Navigator) {
    val c = Skj.colors
    Column(Modifier.fillMaxSize()) {
        LargeTitle(stringResource(R.string.party_title)) {
            GlassIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), onClick = { navigator.back() })
        }
        Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
            PartyCard(Modifier.widthIn(max = 460.dp)) {
                PartyCardIcon(Icons.Rounded.Groups)
                Text(title, style = MaterialTheme.typography.titleLarge, color = c.label)
                Text(text, style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
                PartyCapsule(stringResource(R.string.party_back_to_start), onClick = { navigator.party() }, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun Room(session: PartySession, navigator: Navigator) {
    val graph = Skjold.graph
    val snap by session.state.collectAsState()
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    var busy by remember { mutableStateOf<String?>(null) }
    var confirmEnd by remember { mutableStateOf(false) }
    val code = session.code

    fun act(key: String, block: suspend () -> Unit) {
        busy = key
        scope.launch {
            try {
                block()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                snackbar.showSnackbar(e.userMessage())
            } finally {
                busy = null
            }
        }
    }

    fun watch(r: PartyRoom) {
        val item = r.item ?: return
        navigator.playParty(item.id, session.expectedPosition(r), code)
    }

    // «Start» (verten, eller en avstemning med flertall): alle på denne siden går til avspilleren.
    val room = snap.room
    var seenSeq by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(room?.playback?.seq) {
        val r = room ?: return@LaunchedEffect
        val prev = seenSeq
        seenSeq = r.playback.seq
        if (prev != null && prev != r.playback.seq && r.started && r.playback.action == "start") watch(r)
    }

    val closed = snap.closed
    if (closed != null) return RoomGone(stringResource(R.string.party_closed_title), closed, navigator)
    if (snap.error != null && room == null) return RoomGone(stringResource(R.string.party_gone_title), snap.error.orEmpty(), navigator)
    if (snap.error != null) return RoomGone(stringResource(R.string.party_gone_title), snap.error.orEmpty(), navigator)
    if (room == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Skj.colors.accent) }
        return
    }

    val c = Skj.colors
    val host = room.host
    val hostName = host?.name ?: stringResource(R.string.party_host_fallback)
    val vote = room.isVote
    val canPick = room.isHost || vote
    val wide = LocalConfiguration.current.screenWidthDp >= 840
    val copied = stringResource(R.string.party_code_copied)
    val inviteUrl = graph.party.inviteUrl(code)
    val shareText = stringResource(R.string.party_share_text, inviteUrl, PartyCode.display(code))
    val shareTitle = stringResource(R.string.party_share_invite)

    val main: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            val item = room.item
            if (item != null) {
                NowShowing(item, room, busy == "start", onStart = { act("start") { session.startPlayback(0.0) } }, onWatch = { watch(room) })
            } else {
                PartyCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Movie, null, tint = c.secondaryLabel, modifier = Modifier.size(28.dp))
                        Spacer(Modifier.width(14.dp))
                        Column {
                            Text(
                                stringResource(if (canPick) R.string.party_pick_title else R.string.party_waiting_host),
                                style = MaterialTheme.typography.titleMedium,
                                color = c.label,
                            )
                            Text(
                                when {
                                    room.isHost -> stringResource(R.string.party_empty_host)
                                    vote -> stringResource(R.string.party_empty_vote)
                                    else -> stringResource(R.string.party_empty_member, hostName)
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = c.secondaryLabel,
                            )
                        }
                    }
                }
            }
            if (vote) Suggestions(room, busy, onVote = { s ->
                act("vote:${s.item.id}") { session.vote(if (s.mine) null else s.item.id) }
            }, onRemove = { s ->
                act("rm:${s.item.id}") { session.removeSuggestion(s.item.id) }
            }, onWinner = { act("winner") { session.startWinner() } })
            if (canPick) {
                Picker(
                    label = stringResource(if (vote) R.string.party_suggest else if (item != null) R.string.party_switch else R.string.party_pick),
                    title = stringResource(if (vote) R.string.party_suggest_title else R.string.party_find_title),
                    onPick = { id -> if (vote) session.suggest(id) else session.setItem(id) },
                    onError = { msg -> scope.launch { snackbar.showSnackbar(msg) } },
                )
            }
        }
    }
    val side: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            // Invitasjonen.
            PartyCard(Modifier.fillMaxWidth()) {
                PartyEyebrow(stringResource(R.string.party_code_label).uppercase())
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(code.take(4), fontFamily = PlexMonoFamily, fontSize = 34.sp, letterSpacing = 4.sp, color = c.label)
                    Spacer(Modifier.width(10.dp))
                    Text(code.drop(4), fontFamily = PlexMonoFamily, fontSize = 34.sp, letterSpacing = 4.sp, color = c.accent)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PartyCapsule(shareTitle, icon = Icons.Rounded.Share, onClick = {
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, shareText)
                            putExtra(Intent.EXTRA_SUBJECT, shareTitle)
                        }
                        runCatching { context.startActivity(Intent.createChooser(send, shareTitle)) }
                    })
                    PartyCapsule(stringResource(R.string.party_copy_code), icon = Icons.Rounded.ContentCopy, white = false, onClick = {
                        clipboard.setText(AnnotatedString(code))
                        scope.launch { snackbar.showSnackbar(copied) }
                    })
                }
                Text(inviteUrl, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            // Hvem som er her.
            PartyCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.party_in_room), style = MaterialTheme.typography.titleMedium, color = c.label)
                    Spacer(Modifier.width(8.dp))
                    PartyTag(room.members.size.toString())
                }
                room.members.forEach { m ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 36.dp)
                        Spacer(Modifier.width(12.dp))
                        Text(
                            if (m.id == room.you) "${m.name} ${stringResource(R.string.party_you)}" else m.name,
                            style = MaterialTheme.typography.bodyLarge,
                            color = if (m.online) c.label else c.secondaryLabel,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (m.isHost) PartyTag(stringResource(R.string.party_host), gold = true, icon = PartyIcons.Crown)
                        if (!m.online) {
                            Spacer(Modifier.width(6.dp))
                            PartyTag(stringResource(R.string.party_away))
                        }
                        if (room.isHost && !m.isHost) {
                            Spacer(Modifier.width(6.dp))
                            SmallActionButton(
                                stringResource(R.string.party_make_host),
                                onClick = { act("host:${m.id}") { session.makeHost(m.id) } },
                                accent = false,
                                busy = busy == "host:${m.id}",
                            )
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PartyCapsule(stringResource(R.string.party_leave), white = false, busy = busy == "leave", onClick = {
                    act("leave") {
                        graph.party.leave(session)
                        navigator.party(replaceRoom = true)
                    }
                })
                if (room.isHost) PartyCapsule(stringResource(R.string.party_end), danger = true, onClick = { confirmEnd = true })
            }
            Text(stringResource(R.string.party_fine), style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel)
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            LargeTitle(stringResource(R.string.party_title)) {
                GlassIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), onClick = { navigator.back() })
            }
            Column(
                Modifier
                    .padding(horizontal = Skj.gutter)
                    .padding(bottom = 40.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    PartyEyebrow(stringResource(if (vote) R.string.party_eyebrow_vote else R.string.party_eyebrow_host))
                    Text(
                        room.item?.displayTitle ?: stringResource(R.string.party_pick_title),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = c.label,
                    )
                    Text(
                        when {
                            room.isHost && vote -> stringResource(R.string.party_lead_host_vote)
                            room.isHost && room.started -> stringResource(R.string.party_lead_host_started)
                            room.isHost -> stringResource(R.string.party_lead_host)
                            vote -> stringResource(R.string.party_lead_vote)
                            else -> stringResource(R.string.party_lead_member, hostName)
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = c.secondaryLabel,
                    )
                }
                if (wide) {
                    Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                        Box(Modifier.weight(1.6f)) { main() }
                        Box(Modifier.weight(1f)) { side() }
                    }
                } else {
                    main()
                    side()
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }

    if (confirmEnd) {
        AlertDialog(
            onDismissRequest = { confirmEnd = false },
            title = { Text(stringResource(R.string.party_end_confirm)) },
            text = { Text(stringResource(R.string.party_end_confirm_text)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmEnd = false
                    act("end") {
                        graph.party.end(session)
                        navigator.party(replaceRoom = true)
                    }
                }) { Text(stringResource(R.string.party_end), color = Color(0xFFFF8A80)) }
            },
            dismissButton = { TextButton(onClick = { confirmEnd = false }) { Text(stringResource(R.string.party_cancel)) } },
        )
    }
}

@Composable
private fun NowShowing(item: PartyItem, room: PartyRoom, starting: Boolean, onStart: () -> Unit, onWatch: () -> Unit) {
    val c = Skj.colors
    val shape = RoundedCornerShape(20.dp)
    val summary = remember(item) { item.toSummary() }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(c.glass, shape)
            .border(0.5.dp, c.separator, shape),
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f)) {
            SkjoldImage(Img.backdrop(summary, 960) ?: Img.thumb(summary, 960), item.displayTitle, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().fadeToBackground(c.background.copy(alpha = 0.9f), 0.45f))
        }
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val status = when {
                !room.started -> stringResource(R.string.party_status_ready)
                room.playback.playing -> stringResource(R.string.party_status_playing)
                else -> stringResource(R.string.party_status_paused)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                LiveDot(room.started && room.playback.playing)
                Spacer(Modifier.width(8.dp))
                Text(status.uppercase(), fontFamily = PlexMonoFamily, fontSize = 12.sp, letterSpacing = 1.2.sp, color = c.accent)
            }
            Text(item.displayTitle, style = MaterialTheme.typography.titleLarge, color = c.label)
            val line = item.line()
            if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
            Spacer(Modifier.height(6.dp))
            when {
                room.started -> PartyCapsule(stringResource(R.string.party_watch), icon = Icons.Rounded.PlayArrow, onClick = onWatch)
                room.isHost -> PartyCapsule(stringResource(R.string.party_start), icon = Icons.Rounded.PlayArrow, busy = starting, onClick = onStart)
                else -> Text(stringResource(R.string.party_waiting_start), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
            }
        }
    }
}

/** Gull prikk som puster svakt mens rommet spiller (stille når animasjoner er av). */
@Composable
private fun LiveDot(live: Boolean) {
    val c = Skj.colors
    val reduced = rememberReducedMotion()
    var pulse by remember { mutableStateOf(false) }
    LaunchedEffect(live, reduced) {
        if (!live || reduced) {
            pulse = false
            return@LaunchedEffect
        }
        while (true) {
            pulse = !pulse
            delay(900)
        }
    }
    val alpha by animateFloatAsState(if (pulse) 0.45f else 1f, androidx.compose.animation.core.tween(800, easing = Motion.EaseOut), label = "live-dot")
    Box(
        Modifier
            .size(8.dp)
            .clip(CircleShape)
            .background(if (live) c.accent.copy(alpha = alpha) else c.secondaryLabel),
    )
}

@Composable
private fun Suggestions(
    room: PartyRoom,
    busy: String?,
    onVote: (no.skjold.core.party.PartySuggestion) -> Unit,
    onRemove: (no.skjold.core.party.PartySuggestion) -> Unit,
    onWinner: () -> Unit,
) {
    val c = Skj.colors
    PartyCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.party_suggestions), style = MaterialTheme.typography.titleMedium, color = c.label)
                Text(
                    stringResource(R.string.party_suggestions_hint, room.majority, room.members.size),
                    style = MaterialTheme.typography.bodySmall,
                    color = c.secondaryLabel,
                )
            }
            if (room.isHost && room.suggestions.isNotEmpty()) {
                SmallActionButton(stringResource(R.string.party_start_leader), onClick = onWinner, busy = busy == "winner")
            }
        }
        if (room.suggestions.isEmpty()) {
            Text(stringResource(R.string.party_no_suggestions), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
        }
        room.suggestions.forEach { s ->
            val summary = remember(s.item) { s.item.toSummary() }
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (s.mine) c.accent.copy(alpha = 0.10f) else Color.Transparent)
                    .padding(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SkjoldImage(Img.poster(summary, 120), s.item.displayTitle, Modifier.width(44.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(s.item.displayTitle, style = MaterialTheme.typography.titleSmall, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val line = s.item.line()
                    if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1)
                    // Stemmestolpe: andelen av rommet som har stemt.
                    val share = s.votes.size.toFloat() / room.members.size.coerceAtLeast(1)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).height(4.dp).clip(CircleShape).background(c.separator)) {
                            Box(Modifier.fillMaxWidth(share.coerceIn(0f, 1f)).height(4.dp).clip(CircleShape).background(c.accent))
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(pluralStringResource(R.plurals.party_votes, s.votes.size, s.votes.size), style = MaterialTheme.typography.labelSmall, color = c.secondaryLabel)
                    }
                }
                Spacer(Modifier.width(10.dp))
                SmallActionButton(
                    stringResource(if (s.mine) R.string.party_voted else R.string.party_vote),
                    onClick = { onVote(s) },
                    accent = !s.mine,
                    busy = busy == "vote:${s.item.id}",
                )
                if (room.isHost || s.by == room.you) {
                    Box(
                        Modifier
                            .padding(start = 4.dp)
                            .size(34.dp)
                            .clip(CircleShape)
                            .clickable { onRemove(s) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, stringResource(R.string.party_remove_suggestion), tint = c.secondaryLabel, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}

/** Søk i biblioteket etter en film eller en episode (serier bruker neste episode). */
@Composable
private fun Picker(label: String, title: String, onPick: suspend (String) -> Unit, onError: (String) -> Unit) {
    val graph = Skjold.graph
    val c = Skj.colors
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<ItemSummary>?>(null) }
    var loading by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf<String?>(null) }
    val noEpisode = stringResource(R.string.party_no_episode)
    LaunchedEffect(query) {
        val q = query.trim()
        if (q.length < 2) {
            results = null
            loading = false
            return@LaunchedEffect
        }
        loading = true
        delay(300)
        results = try {
            val r = graph.repo.search(q)
            (r.movies + r.shows + r.episodes).take(18)
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            emptyList()
        }
        loading = false
    }
    PartyCard(Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = c.label)
        TextField(
            value = query,
            onValueChange = { query = it },
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, null, tint = c.secondaryLabel) },
            trailingIcon = if (loading) ({ CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(18.dp)) }) else null,
            placeholder = { Text(stringResource(R.string.party_search_hint)) },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            shape = RoundedCornerShape(14.dp),
            colors = TextFieldDefaults.colors(
                focusedContainerColor = c.glass,
                unfocusedContainerColor = c.glass,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
                cursorColor = c.accent,
                focusedTextColor = c.label,
                unfocusedTextColor = c.label,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        val list = results
        if (list != null && list.isEmpty() && !loading) {
            Text(stringResource(R.string.party_no_match, query.trim()), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
        }
        list.orEmpty().forEach { hit ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                SkjoldImage(Img.poster(hit, 120), hit.title, Modifier.width(40.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        if (hit.type == ItemType.EPISODE) hit.showTitle ?: hit.title else hit.title,
                        style = MaterialTheme.typography.titleSmall,
                        color = c.label,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val line = when (hit.type) {
                        ItemType.EPISODE -> listOfNotNull(hit.episodeCode(), hit.episodeName()).joinToString(" · ")
                        ItemType.SHOW -> stringResource(R.string.party_next_episode)
                        else -> listOfNotNull(hit.year?.toString(), formatRuntime(hit.runtime)).joinToString(" · ")
                    }
                    if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1)
                }
                Spacer(Modifier.width(10.dp))
                SmallActionButton(label, busy = busy == hit.id, accent = false, onClick = {
                    busy = hit.id
                    scope.launch {
                        try {
                            val id = graph.party.playableFor(hit.id, hit.type) ?: throw IllegalStateException(noEpisode)
                            onPick(id)
                            query = ""
                            results = null
                        } catch (e: Throwable) {
                            if (e is kotlinx.coroutines.CancellationException) throw e
                            onError(if (e is IllegalStateException) e.message ?: noEpisode else e.userMessage())
                        } finally {
                            busy = null
                        }
                    }
                })
            }
        }
    }
}
