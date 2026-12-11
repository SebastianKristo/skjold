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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.HourglassTop
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.ThumbUp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormInlineHeader
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.screens.settings.SheetAction
import no.skjold.app.screens.settings.SkjoldActionSheet
import no.skjold.app.screens.settings.SkjoldLoading
import no.skjold.app.screens.settings.SkjoldLoadingBox
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.app.ui.theme.SoraFamily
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
    // «Se sammen» er alltid mørk, som på iOS.
    SkjoldTheme("dark") {
        Box(Modifier.fillMaxSize().background(Skj.colors.background)) {
            when {
                joinError != null -> RoomGone(stringResource(R.string.party_cannot_join), joinError.orEmpty(), navigator)
                s == null -> Column(Modifier.fillMaxSize()) {
                    PartyHeader(navigator)
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            SkjoldLoading()
                            Text(stringResource(R.string.party_joining), color = Skj.colors.secondaryLabel)
                        }
                    }
                }
                else -> Room(s, navigator)
            }
        }
    }
}

/** Toppfeltet: «Se sammen» i midten og rund tilbakeknapp (iOS: inline tittel). */
@Composable
private fun PartyHeader(navigator: Navigator) {
    FormInlineHeader(
        stringResource(R.string.party_title),
        leading = { HeaderIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), { navigator.back() }) },
    )
}

@Composable
private fun RoomGone(title: String, text: String, navigator: Navigator) {
    Column(Modifier.fillMaxSize()) {
        PartyHeader(navigator)
        Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
            PartyCard(Modifier.widthIn(max = 460.dp), padding = 30.dp) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    PartyCardIcon(Icons.Rounded.Groups)
                    Text(title, fontFamily = SoraFamily, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = Color.White, textAlign = TextAlign.Center)
                    Text(text, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.68f), textAlign = TextAlign.Center)
                    PartyCapsule(stringResource(R.string.party_back_to_start), onClick = { navigator.party() })
                }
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
        Column(Modifier.fillMaxSize()) {
            PartyHeader(navigator)
            SkjoldLoadingBox()
        }
        return
    }

    val c = Skj.colors
    val host = room.host
    val hostName = host?.name ?: stringResource(R.string.party_host_fallback)
    val vote = room.isVote
    val canPick = room.isHost || vote
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    val copied = stringResource(R.string.party_code_copied)
    val inviteUrl = graph.party.inviteUrl(code)
    val shareText = stringResource(R.string.party_share_text, inviteUrl, PartyCode.display(code))
    val shareTitle = stringResource(R.string.party_share_invite)

    val main: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(24.dp)) {
            val item = room.item
            if (item != null) {
                NowShowing(item, room, busy == "start", onStart = { act("start") { session.startPlayback(0.0) } }, onWatch = { watch(room) })
            } else {
                PartyCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Movie, null, tint = Color.White.copy(alpha = 0.6f), modifier = Modifier.size(28.dp))
                        Spacer(Modifier.width(14.dp))
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                stringResource(if (canPick) R.string.party_pick_title else R.string.party_waiting_host),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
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
        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
            // Invitasjonen: romkoden, «Del invitasjon» og «Kopier kode».
            PartyCard(Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.party_code_label), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 12.sp, color = Color.White.copy(alpha = 0.6f))
                Text(
                    PartyCode.display(code),
                    fontFamily = PlexMonoFamily,
                    fontWeight = FontWeight.Medium,
                    fontSize = 34.sp,
                    color = Brand.goldLight,
                    modifier = Modifier.semantics { contentDescription = "Romkode " + code.toList().joinToString(" ") },
                )
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PartyCapsule(shareTitle, icon = Icons.Rounded.Share, compact = true, onClick = {
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, shareText)
                            putExtra(Intent.EXTRA_SUBJECT, shareTitle)
                        }
                        runCatching { context.startActivity(Intent.createChooser(send, shareTitle)) }
                    })
                    PartyCapsule(stringResource(R.string.party_copy_code), icon = Icons.Rounded.ContentCopy, white = false, compact = true, onClick = {
                        clipboard.setText(AnnotatedString(code))
                        scope.launch { snackbar.showSnackbar(copied) }
                    })
                }
                Text(inviteUrl, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.45f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            // Hvem som er her.
            PartyCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.party_in_room), fontFamily = SoraFamily, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Spacer(Modifier.width(8.dp))
                    Text(room.members.size.toString(), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 13.sp, color = Color.White.copy(alpha = 0.6f))
                }
                room.members.forEach { m ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.alpha(if (m.online) 1f else 0.45f)) { ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 34.dp) }
                        Spacer(Modifier.width(12.dp))
                        Text(
                            if (m.id == room.you) "${m.name} ${stringResource(R.string.party_you)}" else m.name,
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Medium,
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (m.isHost) PartyTag(stringResource(R.string.party_host), gold = true, icon = PartyIcons.Crown)
                        if (!m.online) {
                            Spacer(Modifier.width(6.dp))
                            Text(stringResource(R.string.party_away), style = MaterialTheme.typography.labelMedium, color = Color.White.copy(alpha = 0.45f))
                        }
                        if (room.isHost && !m.isHost) {
                            var menu by remember { mutableStateOf(false) }
                            Box {
                                IconButton(onClick = { menu = true }, modifier = Modifier.size(36.dp)) {
                                    if (busy == "host:${m.id}") {
                                        SkjoldLoading(size = 22.dp)
                                    } else {
                                        Icon(Icons.Rounded.MoreHoriz, "Valg for ${m.name}", tint = Color.White.copy(alpha = 0.6f))
                                    }
                                }
                                SkjoldMenu(expanded = menu, onDismiss = { menu = false }) {
                                    SkjoldMenuItem(stringResource(R.string.party_make_host), {
                                        menu = false
                                        act("host:${m.id}") { session.makeHost(m.id) }
                                    }, icon = PartyIcons.Crown)
                                }
                            }
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PartyCapsule(stringResource(R.string.party_leave), white = false, compact = true, busy = busy == "leave", onClick = {
                    act("leave") {
                        graph.party.leave(session)
                        navigator.party(replaceRoom = true)
                    }
                })
                if (room.isHost) PartyCapsule(stringResource(R.string.party_end), danger = true, compact = true, onClick = { confirmEnd = true })
            }
            Text(stringResource(R.string.party_fine), style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.45f))
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            PartyHeader(navigator)
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                Modifier
                    .align(Alignment.CenterHorizontally)
                    .widthIn(max = 1060.dp)
                    .padding(horizontal = Skj.gutter)
                    .padding(top = 12.dp, bottom = 48.dp)
                    .navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(24.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    PartyEyebrow(stringResource(if (vote) R.string.party_eyebrow_vote else R.string.party_eyebrow_host))
                    Text(
                        room.item?.displayTitle ?: stringResource(R.string.party_pick_title),
                        fontFamily = SoraFamily,
                        fontSize = 32.sp,
                        lineHeight = 38.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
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
                        color = Color.White.copy(alpha = 0.68f),
                    )
                }
                if (wide) {
                    Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                        Box(Modifier.weight(1f)) { main() }
                        Box(Modifier.width(340.dp)) { side() }
                    }
                } else {
                    main()
                    side()
                }
            }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }

    if (confirmEnd) {
        SkjoldActionSheet(
            title = stringResource(R.string.party_end_confirm),
            message = stringResource(R.string.party_end_confirm_text),
            actions = listOf(
                SheetAction(stringResource(R.string.party_end), destructive = true) {
                    act("end") {
                        graph.party.end(session)
                        navigator.party(replaceRoom = true)
                    }
                },
            ),
            onDismiss = { confirmEnd = false },
            cancelText = stringResource(R.string.party_cancel),
        )
    }
}

/** Det som vises: bildet med statuspillen øverst til venstre, tittel, linje og «Start» / «Se med». */
@Composable
private fun NowShowing(item: PartyItem, room: PartyRoom, starting: Boolean, onStart: () -> Unit, onWatch: () -> Unit) {
    val shape = RoundedCornerShape(24.dp)
    val summary = remember(item) { item.toSummary() }
    val playing = room.started && room.playback.playing
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surfaceContainer, shape)
            .border(1.dp, Color.White.copy(alpha = 0.08f), shape),
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f)) {
            SkjoldImage(Img.backdrop(summary, 960) ?: Img.thumb(summary, 960), item.displayTitle, Modifier.fillMaxSize())
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.75f))),
            )
            val status = when {
                !room.started -> stringResource(R.string.party_status_ready)
                room.playback.playing -> stringResource(R.string.party_status_playing)
                else -> stringResource(R.string.party_status_paused)
            }
            Row(
                Modifier
                    .padding(14.dp)
                    .clip(CircleShape)
                    .background(if (playing) Brand.gold.copy(alpha = 0.35f) else Color.Black.copy(alpha = 0.45f))
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (playing) LiveDot(true)
                Text(status, fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 12.sp, color = Color.White)
            }
        }
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(item.displayTitle, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = Color.White)
            val line = item.line()
            if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.65f))
            Spacer(Modifier.height(8.dp))
            when {
                room.started -> PartyCapsule(stringResource(R.string.party_watch), icon = Icons.Rounded.PlayArrow, onClick = onWatch)
                room.isHost -> PartyCapsule(stringResource(R.string.party_start), icon = Icons.Rounded.PlayArrow, busy = starting, onClick = onStart)
                else -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.HourglassTop, null, tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(18.dp))
                    Text(stringResource(R.string.party_waiting_start), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.7f))
                }
            }
        }
    }
}

/** Hvit prikk som puster svakt mens rommet spiller (stille når animasjoner er av). */
@Composable
private fun LiveDot(live: Boolean) {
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
            .size(7.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = alpha)),
    )
}

/** «Forslag» (Alle stemmer): én stemme hver, stolpe for andelen, «Stem» / «Stemt» og ✕ for å fjerne. */
@Composable
private fun Suggestions(
    room: PartyRoom,
    busy: String?,
    onVote: (no.skjold.core.party.PartySuggestion) -> Unit,
    onRemove: (no.skjold.core.party.PartySuggestion) -> Unit,
    onWinner: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.party_suggestions), fontFamily = SoraFamily, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = Color.White, modifier = Modifier.weight(1f))
            if (room.isHost && room.suggestions.isNotEmpty()) {
                PartyCapsule(stringResource(R.string.party_start_leader), onClick = onWinner, white = false, compact = true, busy = busy == "winner")
            }
        }
        Text(
            stringResource(R.string.party_suggestions_hint, room.majority, room.members.size),
            style = MaterialTheme.typography.bodySmall,
            color = Color.White.copy(alpha = 0.55f),
        )
        if (room.suggestions.isEmpty()) {
            Text(stringResource(R.string.party_no_suggestions), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.5f))
        }
        room.suggestions.forEach { s ->
            val summary = remember(s.item) { s.item.toSummary() }
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(if (s.mine) Brand.gold.copy(alpha = 0.10f) else MaterialTheme.colorScheme.surfaceContainer)
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SkjoldImage(Img.poster(summary, 120), s.item.displayTitle, Modifier.width(52.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(s.item.displayTitle, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val line = s.item.line()
                    if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.6f), maxLines = 1)
                    // Stemmestolpe: andelen av rommet som har stemt.
                    val share = s.votes.size.toFloat() / room.members.size.coerceAtLeast(1)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).height(5.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.14f))) {
                            Box(Modifier.fillMaxWidth(share.coerceIn(0f, 1f)).height(5.dp).clip(CircleShape).background(Brand.goldLight))
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(pluralStringResource(R.plurals.party_votes, s.votes.size, s.votes.size), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.7f))
                    }
                }
                Spacer(Modifier.width(10.dp))
                PartyCapsule(
                    stringResource(if (s.mine) R.string.party_voted else R.string.party_vote),
                    onClick = { onVote(s) },
                    icon = if (s.mine) Icons.Rounded.Check else Icons.Rounded.ThumbUp,
                    white = s.mine,
                    compact = true,
                    busy = busy == "vote:${s.item.id}",
                )
                if (room.isHost || s.by == room.you) {
                    Box(
                        Modifier
                            .padding(start = 4.dp)
                            .size(30.dp)
                            .clip(CircleShape)
                            .clickable { onRemove(s) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, stringResource(R.string.party_remove_suggestion), tint = Color.White.copy(alpha = 0.6f), modifier = Modifier.size(16.dp))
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
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, fontFamily = SoraFamily, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
        // Søkefeltet som kapsel (iOS): forstørrelsesglass, tekst og lasteindikator.
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 46.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                .border(1.dp, Color.White.copy(alpha = 0.12f), CircleShape)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Search, null, tint = Color.White.copy(alpha = 0.55f), modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(10.dp))
            val hint = stringResource(R.string.party_search_hint)
            BasicTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = Color.White),
                cursorBrush = SolidColor(Brand.goldLight),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search, autoCorrectEnabled = false),
                modifier = Modifier.weight(1f).padding(vertical = 12.dp),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (query.isEmpty()) Text(hint, style = MaterialTheme.typography.bodyLarge, color = Color.White.copy(alpha = 0.45f), maxLines = 1)
                        inner()
                    }
                },
            )
            if (loading) SkjoldLoading(size = 22.dp)
        }
        val list = results
        if (list != null && list.isEmpty() && !loading) {
            Text(stringResource(R.string.party_no_match, query.trim()), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.55f))
        }
        list.orEmpty().forEach { hit ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                SkjoldImage(Img.poster(hit, 120), hit.title, Modifier.width(46.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        if (hit.type == ItemType.EPISODE) hit.showTitle ?: hit.title else hit.title,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val line = when (hit.type) {
                        ItemType.EPISODE -> listOfNotNull(hit.episodeCode(), hit.episodeName()).joinToString(" · ")
                        ItemType.SHOW -> stringResource(R.string.party_next_episode)
                        else -> listOfNotNull(hit.year?.toString(), formatRuntime(hit.runtime)).joinToString(" · ")
                    }
                    if (line.isNotBlank()) Text(line, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.6f), maxLines = 1)
                }
                Spacer(Modifier.width(10.dp))
                PartyCapsule(label, busy = busy == hit.id, enabled = busy == null || busy == hit.id, white = false, compact = true, onClick = {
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
