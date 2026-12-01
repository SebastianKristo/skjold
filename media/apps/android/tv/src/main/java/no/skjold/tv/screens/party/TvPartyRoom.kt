package no.skjold.tv.screens.party

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.HowToVote
import androidx.compose.material.icons.rounded.PlayArrow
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyRoom
import no.skjold.core.party.PartySession
import no.skjold.core.party.PartySuggestion
import no.skjold.core.util.episodeCode
import no.skjold.core.util.subtitleLine
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.CenterText
import no.skjold.tv.screens.TvAvatar
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvBackdrop
import no.skjold.tv.ui.TvButton
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvClock
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.TvIconButton
import no.skjold.tv.ui.TvImg
import no.skjold.tv.ui.TvImage
import no.skjold.tv.ui.TvPlexMono
import no.skjold.tv.ui.entranceOnce

/**
 * Rommet på TV: det som vises med Start / Se med, forslag og stemmer («Alle stemmer»), søk med skjermtastaturet,
 * og til høyre QR-koden (invitasjonen på nettet) så venner kan bli med fra telefonen, koden, hvem som er her og
 * «Forlat rommet» / «Avslutt for alle». Når verten trykker Start, går TV-en rett til avspilleren.
 */
@Composable
fun TvPartyRoomScreen(code: String, navigator: TvNavigator) {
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
    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        val s = session
        when {
            joinError != null -> TvRoomGone(stringResource(R.string.party_cannot_join), joinError.orEmpty(), navigator)
            s == null -> CenterText(stringResource(R.string.party_joining))
            else -> TvRoom(s, navigator)
        }
    }
}

@Composable
private fun TvRoomGone(title: String, text: String, navigator: TvNavigator) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        delay(60)
        runCatching { focus.requestFocus() }
    }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        TvPartyPanel(Modifier.width(560.dp)) {
            TvPartyEyebrow(stringResource(R.string.party_eyebrow))
            Text(title, style = MaterialTheme.typography.headlineMedium, color = TvColors.label)
            Text(text, style = MaterialTheme.typography.bodyLarge, color = TvColors.secondaryLabel)
            TvButton(stringResource(R.string.party_back_to_start), onClick = { navigator.back() }, accent = true, modifier = Modifier.focusRequester(focus))
        }
    }
}

@Composable
private fun TvRoom(session: PartySession, navigator: TvNavigator) {
    val graph = Skjold.graph
    val snap by session.state.collectAsState()
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var confirmEnd by remember { mutableStateOf(false) }
    val mainFocus = remember { FocusRequester() }
    val code = session.code

    fun act(key: String, block: suspend () -> Unit) {
        if (busy != null) return
        busy = key
        scope.launch {
            try {
                block()
                message = null
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                message = e.userMessage()
            } finally {
                busy = null
            }
        }
    }

    val room = snap.room
    fun watch(r: PartyRoom) {
        val item = r.item ?: return
        navigator.playParty(item.id, session.expectedPosition(r), code)
    }
    // «Start»: TV-en går rett til avspilleren.
    var seenSeq by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(room?.playback?.seq) {
        val r = room ?: return@LaunchedEffect
        val prev = seenSeq
        seenSeq = r.playback.seq
        if (prev != null && prev != r.playback.seq && r.started && r.playback.action == "start") watch(r)
    }
    LaunchedEffect(room != null) {
        if (room != null) {
            delay(120)
            runCatching { mainFocus.requestFocus() }
        }
    }
    LaunchedEffect(confirmEnd) {
        if (confirmEnd) {
            delay(4_000)
            confirmEnd = false
        }
    }

    val closed = snap.closed
    if (closed != null) return TvRoomGone(stringResource(R.string.party_closed_title), closed, navigator)
    if (snap.error != null) return TvRoomGone(stringResource(R.string.party_gone_title), snap.error.orEmpty(), navigator)
    if (room == null) return CenterText(stringResource(R.string.loading))

    val item = room.item
    val vote = room.isVote
    val hostName = room.host?.name ?: stringResource(R.string.party_host_fallback)
    val inviteUrl = graph.party.inviteUrl(code)

    Box(Modifier.fillMaxSize()) {
        // Bakgrunnen: det som vises, dempet.
        if (item != null) TvBackdrop(TvImg.backdrop(item.toSummary()), Modifier.fillMaxSize(), strongLeft = true)
        Row(Modifier.fillMaxSize().entranceOnce()) {
            LazyColumn(
                Modifier.weight(1f).fillMaxHeight(),
                contentPadding = PaddingValues(start = TvGutter, end = 32.dp, top = 36.dp, bottom = 48.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                item("head") {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        TvPartyEyebrow(stringResource(if (vote) R.string.party_eyebrow_vote else R.string.party_eyebrow_host))
                        Text(
                            item?.displayTitle ?: stringResource(R.string.party_pick_title),
                            style = MaterialTheme.typography.displaySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = TvColors.label,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (item != null) {
                            val line = item.line()
                            if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.titleMedium, color = TvColors.label.copy(alpha = 0.8f))
                        }
                        Text(
                            when {
                                room.isHost && vote -> stringResource(R.string.party_lead_host_vote)
                                room.isHost && room.started -> stringResource(R.string.party_lead_host_started)
                                room.isHost -> stringResource(R.string.party_lead_host)
                                vote -> stringResource(R.string.party_lead_vote)
                                else -> stringResource(R.string.party_lead_member, hostName)
                            },
                            style = MaterialTheme.typography.bodyLarge,
                            color = TvColors.secondaryLabel,
                        )
                    }
                }
                item("actions") {
                    Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        val status = when {
                            item == null -> null
                            !room.started -> stringResource(R.string.party_status_ready)
                            room.playback.playing -> stringResource(R.string.party_status_playing)
                            else -> stringResource(R.string.party_status_paused)
                        }
                        when {
                            item != null && room.started -> TvButton(
                                stringResource(R.string.party_watch), onClick = { watch(room) }, icon = Icons.Rounded.PlayArrow, accent = true,
                                modifier = Modifier.focusRequester(mainFocus),
                            )
                            item != null && room.isHost -> TvButton(
                                if (busy == "start") "…" else stringResource(R.string.party_start),
                                onClick = { act("start") { session.startPlayback(0.0) } },
                                icon = Icons.Rounded.PlayArrow, accent = true,
                                modifier = Modifier.focusRequester(mainFocus),
                            )
                            item != null -> Text(stringResource(R.string.party_waiting_start), style = MaterialTheme.typography.titleMedium, color = TvColors.secondaryLabel)
                            !room.isHost && !vote -> Text(stringResource(R.string.party_waiting_host, hostName), style = MaterialTheme.typography.titleMedium, color = TvColors.secondaryLabel)
                        }
                        if (status != null) TvPartyTag(status.uppercase(), gold = room.started && room.playback.playing)
                    }
                }
                message?.let { m -> item("message") { Text(m, style = MaterialTheme.typography.bodyLarge, color = TvColors.accentLight) } }
                if (vote) {
                    item("suggestions") {
                        TvSuggestions(room, busy, onVote = { s ->
                            act("vote:${s.item.id}") { session.vote(if (s.mine) null else s.item.id) }
                        }, onRemove = { s ->
                            act("rm:${s.item.id}") { session.removeSuggestion(s.item.id) }
                        }, onWinner = { act("winner") { session.startWinner() } })
                    }
                }
                if (room.isHost || vote) {
                    item("picker") {
                        TvPartyPicker(
                            title = stringResource(if (vote) R.string.party_suggest_title else R.string.party_find_title),
                            firstFocus = if (item == null) mainFocus else null,
                            onPick = { hit ->
                                act("pick:${hit.id}") {
                                    val id = graph.party.playableFor(hit.id, hit.type) ?: throw IllegalStateException("Fant ingen episode å se")
                                    if (vote) session.suggest(id) else session.setItem(id)
                                }
                            },
                        )
                    }
                }
            }

            // Høyre: invitasjonen og hvem som er her.
            LazyColumn(
                Modifier
                    .width(420.dp)
                    .fillMaxHeight()
                    .background(TvColors.panel),
                contentPadding = PaddingValues(start = 28.dp, end = 32.dp, top = 28.dp, bottom = 40.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item("clock") { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) { TvClock() } }
                item("qr") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(R.string.party_scan), style = MaterialTheme.typography.titleMedium, color = TvColors.label)
                        TvQrCard(inviteUrl, stringResource(R.string.party_qr_description))
                        Text(stringResource(R.string.party_scan_text), style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel)
                        Text(inviteUrl.substringAfter("://"), style = MaterialTheme.typography.bodySmall, color = TvColors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
                item("code") {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        TvPartyEyebrow(stringResource(R.string.party_code_label).uppercase())
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(code.take(4), fontFamily = TvPlexMono, fontSize = 40.sp, letterSpacing = 5.sp, color = TvColors.label)
                            Spacer(Modifier.width(12.dp))
                            Text(code.drop(4), fontFamily = TvPlexMono, fontSize = 40.sp, letterSpacing = 5.sp, color = TvColors.accent)
                        }
                    }
                }
                item("members-title") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.party_in_room), style = MaterialTheme.typography.titleMedium, color = TvColors.label)
                        Spacer(Modifier.width(8.dp))
                        TvPartyTag(room.members.size.toString())
                    }
                }
                items(room.members, key = { it.id }) { m ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TvAvatar(m.name, m.avatarUrl, m.avatar, 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Text(
                            if (m.id == room.you) "${m.name} ${stringResource(R.string.party_you)}" else m.name,
                            style = MaterialTheme.typography.bodyLarge,
                            color = if (m.online) TvColors.label else TvColors.secondaryLabel,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (m.isHost) TvPartyTag(stringResource(R.string.party_host), gold = true, icon = PartyIcons.Crown)
                        if (!m.online) {
                            Spacer(Modifier.width(6.dp))
                            TvPartyTag(stringResource(R.string.party_away))
                        }
                    }
                }
                item("buttons") {
                    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        TvButton(stringResource(R.string.party_leave), onClick = {
                            act("leave") {
                                graph.party.leave(session)
                                navigator.back()
                            }
                        })
                        if (room.isHost) {
                            TvButton(
                                stringResource(if (confirmEnd) R.string.party_end_confirm else R.string.party_end),
                                onClick = {
                                    if (!confirmEnd) {
                                        confirmEnd = true
                                    } else {
                                        act("end") {
                                            graph.party.end(session)
                                            navigator.back()
                                        }
                                    }
                                },
                                icon = Icons.Rounded.Close,
                                selected = confirmEnd,
                            )
                        }
                        Text(stringResource(R.string.party_fine), style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel)
                    }
                }
            }
        }
    }
}

@Composable
private fun TvSuggestions(
    room: PartyRoom,
    busy: String?,
    onVote: (PartySuggestion) -> Unit,
    onRemove: (PartySuggestion) -> Unit,
    onWinner: () -> Unit,
) {
    TvPartyPanel(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.party_suggestions), style = MaterialTheme.typography.titleLarge, color = TvColors.label)
                Text(stringResource(R.string.party_suggestions_hint, room.majority, room.members.size), style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel)
            }
            if (room.isHost && room.suggestions.isNotEmpty()) {
                TvButton(if (busy == "winner") "…" else stringResource(R.string.party_start_leader), onClick = onWinner, icon = Icons.Rounded.PlayArrow)
            }
        }
        if (room.suggestions.isEmpty()) Text(stringResource(R.string.party_no_suggestions), style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel)
        room.suggestions.forEach { s ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                val summary = s.item.toSummary()
                TvImage(TvImg.poster(summary, 160), s.item.displayTitle, Modifier.width(54.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(16.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(s.item.displayTitle, style = MaterialTheme.typography.titleMedium, color = TvColors.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val line = s.item.line()
                    if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel, maxLines = 1)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TvVoteBar(s.votes.size.toFloat() / room.members.size.coerceAtLeast(1), Modifier.weight(1f))
                        Spacer(Modifier.width(10.dp))
                        Text(pluralStringResource(R.plurals.party_votes, s.votes.size, s.votes.size), style = MaterialTheme.typography.labelMedium, color = TvColors.secondaryLabel)
                    }
                }
                Spacer(Modifier.width(16.dp))
                TvButton(
                    if (busy == "vote:${s.item.id}") "…" else stringResource(if (s.mine) R.string.party_voted else R.string.party_vote),
                    onClick = { onVote(s) },
                    icon = if (s.mine) Icons.Rounded.Check else Icons.Rounded.HowToVote,
                    selected = s.mine,
                    modifier = Modifier.width(150.dp),
                )
                if (room.isHost || s.by == room.you) {
                    Spacer(Modifier.width(10.dp))
                    TvIconButton(Icons.Rounded.Close, stringResource(R.string.party_delete), onClick = { onRemove(s) }, size = 44.dp)
                }
            }
        }
    }
}

/** Søk med skjermtastaturet (a–å, 0–9); treff vises som plakater. Serier bruker neste episode. */
@Composable
private fun TvPartyPicker(title: String, firstFocus: FocusRequester?, onPick: (ItemSummary) -> Unit) {
    val graph = Skjold.graph
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<ItemSummary>?>(null) }
    var searching by remember { mutableStateOf(false) }
    LaunchedEffect(query) {
        val q = query.trim()
        if (q.length < 2) {
            results = null
            searching = false
            return@LaunchedEffect
        }
        searching = true
        delay(300)
        results = try {
            val r = graph.repo.search(q)
            (r.movies + r.shows + r.episodes).take(18)
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            emptyList()
        }
        searching = false
    }
    val space = stringResource(R.string.key_space)
    TvPartyPanel(
        Modifier
            .fillMaxWidth()
            .onPreviewKeyEvent { e ->
                if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                val native = e.nativeKeyEvent
                if (native.keyCode == android.view.KeyEvent.KEYCODE_DEL) {
                    query = query.dropLast(1)
                    return@onPreviewKeyEvent true
                }
                val ch = native.unicodeChar
                if (ch != 0 && (Character.isLetterOrDigit(ch) || ch == ' '.code)) {
                    if (query.length < 40) query += String(Character.toChars(ch)).lowercase()
                    true
                } else {
                    false
                }
            },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.titleLarge, color = TvColors.label)
            Spacer(Modifier.width(18.dp))
            Text(
                query.ifEmpty { stringResource(R.string.party_search_hint) },
                style = MaterialTheme.typography.titleLarge,
                color = if (query.isEmpty()) TvColors.secondaryLabel else TvColors.accentLight,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (searching) Text(stringResource(R.string.searching), style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel)
        }
        TvPartyKeyboard(
            keys = "abcdefghijklmnopqrstuvwxyzæøå0123456789".map { it.toString() },
            perRow = 13,
            onKey = { if (query.length < 40) query += it },
            onDelete = { query = query.dropLast(1) },
            firstFocus = firstFocus,
            deleteLabel = stringResource(R.string.party_delete),
            extra = {
                TvPartyKey(space, onClick = { if (query.isNotEmpty() && query.length < 40) query += " " }, width = 110.dp)
            },
        )
        val list = results
        when {
            list == null -> Unit
            list.isEmpty() && !searching -> Text(stringResource(R.string.party_no_match, query.trim()), style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel)
            else -> LazyRow(
                contentPadding = PaddingValues(top = 8.dp, bottom = 8.dp, end = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                items(list, key = { it.id }) { hit ->
                    TvArtCard(
                        hit,
                        onClick = { onPick(hit) },
                        style = TvCardStyle.Poster,
                        showTitle = true,
                        caption = if (hit.type == ItemType.EPISODE) listOfNotNull(hit.showTitle, hit.episodeCode()).joinToString(" · ") else hit.subtitleLine(),
                    )
                }
            }
        }
    }
}
