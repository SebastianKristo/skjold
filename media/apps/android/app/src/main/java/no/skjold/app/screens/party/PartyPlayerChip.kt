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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.FilledTonalButton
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.R
import no.skjold.app.ui.Motion
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.trykkbar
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
 * «Se sammen»-brikken i avspillerens toppfelt (som på iPhone og iPad): prikk for takt, «Se sammen», avatarene, høyde 36.
 * Trykk viser koden, takten, regelen, hvem som ser på (krone for verten, «Borte»), «Til rommet» og «Slutt å følge» i en
 * Material 3 Expressive-meny i stedet for glass.
 */
@Composable
fun PartyPlayerChip(room: PartyRoom, state: PartySyncState, onRoom: () -> Unit, onStopFollowing: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val dot by animateColorAsState(syncColor(state), Motion.micro(), label = "sync-dot")
    val title = stringResource(R.string.party_title)
    val people = pluralStringResource(R.plurals.party_people, room.members.size, room.members.size)
    val label = syncLabel(state)
    Box {
        Row(
            Modifier
                .height(36.dp)
                .clip(CircleShape)
                .background(Color.Black.copy(alpha = 0.35f))
                .border(0.5.dp, Color.White.copy(alpha = 0.18f), CircleShape)
                .trykkbar(onClickLabel = title) { open = !open }
                .semantics(mergeDescendants = true) { contentDescription = "$title, $people, $label" }
                .padding(start = 12.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            Row {
                room.members.take(4).forEachIndexed { i, m ->
                    ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 22.dp, modifier = Modifier.offset(x = (-6 * i).dp))
                }
                if (room.members.size > 4) {
                    Text("+${room.members.size - 4}", style = MaterialTheme.typography.labelSmall, color = Color.White, modifier = Modifier.offset(x = (-18).dp))
                }
            }
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            shape = RoundedCornerShape(24.dp),
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        ) {
            Column(Modifier.width(320.dp).padding(horizontal = 18.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(displayCode(room.code), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 18.sp, color = Brand.goldLight, modifier = Modifier.weight(1f))
                    Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
                    Spacer(Modifier.width(6.dp))
                    Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Color.White)
                }
                Text(partyRule(room), style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.6f))
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    room.members.forEach { m ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            ProfileAvatarView(m.name, m.avatarUrl, m.avatar, size = 26.dp)
                            Text(
                                if (m.id == room.you) "${m.name} ${stringResource(R.string.party_you)}" else m.name,
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            if (m.isHost) Icon(PartyIcons.Crown, contentDescription = stringResource(R.string.party_host), tint = Brand.goldLight, modifier = Modifier.size(14.dp))
                            if (!m.online) Text(stringResource(R.string.party_away), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.6f))
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = { open = false; onRoom() },
                        contentPadding = PaddingValues(horizontal = 14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
                    ) {
                        Icon(Icons.Rounded.Groups, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.party_to_room), fontWeight = FontWeight.SemiBold)
                    }
                    FilledTonalButton(onClick = { open = false; onStopFollowing() }, contentPadding = PaddingValues(horizontal = 14.dp)) {
                        Text(stringResource(R.string.party_stop_following), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

private fun displayCode(code: String) = no.skjold.core.party.PartyCode.display(code)

/** Kort beskjed øverst i avspilleren («Bare verten kan spole i dette rommet»), glir ned og forsvinner. */
@Composable
fun PartyNotice(text: String?, modifier: Modifier = Modifier, icon: ImageVector? = Icons.Rounded.Groups) {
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
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                .border(0.5.dp, Color.White.copy(alpha = 0.10f), RoundedCornerShape(16.dp))
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) {
                Icon(icon, null, tint = Brand.gold, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
            }
            Text(last.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = Color.White)
        }
    }
}
