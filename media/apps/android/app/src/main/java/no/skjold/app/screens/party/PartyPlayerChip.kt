package no.skjold.app.screens.party

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.R
import no.skjold.app.ui.Motion
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.core.party.PartyRoom
import no.skjold.player.PartySyncState

@Composable
fun syncLabel(state: PartySyncState): String = stringResource(
    when (state) {
        PartySyncState.Synced -> R.string.party_sync_synced
        PartySyncState.Catching -> R.string.party_sync_catching
        PartySyncState.Paused -> R.string.party_sync_paused
        PartySyncState.Waiting -> R.string.party_sync_waiting
    },
)

fun syncColor(state: PartySyncState): Color = when (state) {
    PartySyncState.Synced -> Brand.green
    PartySyncState.Catching -> Brand.gold
    PartySyncState.Paused -> Color.White.copy(alpha = 0.7f)
    PartySyncState.Waiting -> Color.White.copy(alpha = 0.4f)
}

/** Hva du får gjøre i rommet (kort forklaring). */
@Composable
fun partyRule(room: PartyRoom): String = when {
    room.isHost -> stringResource(R.string.party_rule_host)
    room.isVote -> stringResource(R.string.party_rule_vote)
    else -> stringResource(R.string.party_rule_member, room.host?.name ?: stringResource(R.string.party_host_fallback))
}

/**
 * «Se sammen»-brikken i avspillerens toppfelt: prikk for takt, «Se sammen», avatarene. Trykk viser koden, regelen,
 * hvem som ser på, «Til rommet» og «Slutt å følge».
 */
@Composable
fun PartyPlayerChip(room: PartyRoom, state: PartySyncState, onRoom: () -> Unit, onStopFollowing: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val dot by animateColorAsState(syncColor(state), Motion.micro(), label = "sync-dot")
    Box {
        Row(
            Modifier
                .clip(CircleShape)
                .background(Color.Black.copy(alpha = 0.45f))
                .border(0.5.dp, Color.White.copy(alpha = 0.18f), CircleShape)
                .clickable { open = true }
                .padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.party_title), style = MaterialTheme.typography.labelMedium, color = Color.White)
            Spacer(Modifier.width(8.dp))
            room.members.take(4).forEachIndexed { i, m ->
                ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 22.dp, modifier = Modifier.offset(x = (-6 * i).dp))
            }
            if (room.members.size > 4) {
                Text("+${room.members.size - 4}", style = MaterialTheme.typography.labelSmall, color = Color.White, modifier = Modifier.offset(x = (-18).dp))
            }
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            Column(Modifier.widthIn(min = 260.dp, max = 320.dp).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(displayCode(room.code), fontFamily = PlexMonoFamily, fontSize = 18.sp, letterSpacing = 2.sp, modifier = Modifier.weight(1f))
                    Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
                    Spacer(Modifier.width(6.dp))
                    Text(syncLabel(state), style = MaterialTheme.typography.labelMedium)
                }
                Text(partyRule(room), style = MaterialTheme.typography.bodySmall)
                room.members.forEach { m ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 26.dp)
                        Spacer(Modifier.width(10.dp))
                        Text(
                            if (m.id == room.you) "${m.name} ${stringResource(R.string.party_you)}" else m.name,
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (m.isHost) PartyTag(stringResource(R.string.party_host), gold = true, icon = PartyIcons.Crown)
                        if (!m.online) PartyTag(stringResource(R.string.party_away))
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PartyCapsule(stringResource(R.string.party_to_room), icon = Icons.Rounded.Groups, white = false, onClick = { open = false; onRoom() })
                    PartyCapsule(stringResource(R.string.party_stop_following), white = false, onClick = { open = false; onStopFollowing() })
                }
                Text(pluralStringResource(R.plurals.party_people, room.members.size, room.members.size), style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

private fun displayCode(code: String) = no.skjold.core.party.PartyCode.display(code)

/** Kort beskjed øverst i avspilleren («Bare verten kan spole i dette rommet»), glir ned og forsvinner. */
@Composable
fun PartyNotice(text: String?, modifier: Modifier = Modifier) {
    val reduced = rememberReducedMotion()
    var last by remember { mutableStateOf(text) }
    if (text != null) last = text
    AnimatedVisibility(
        text != null,
        enter = if (reduced) fadeIn(tween(Motion.MICRO)) else fadeIn(Motion.enter()) + slideInVertically(Motion.enter()) { -it },
        exit = if (reduced) fadeOut(tween(Motion.MICRO)) else fadeOut(Motion.exit()) + slideOutVertically(Motion.exit()) { -it },
        modifier = modifier,
    ) {
        Row(
            Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(Color(0xE61C1C20))
                .border(0.5.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(16.dp))
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Groups, null, tint = Brand.gold, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(10.dp))
            Text(last.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = Color.White)
        }
    }
}
