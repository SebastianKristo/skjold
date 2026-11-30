package no.skjold.tv.screens.party

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyRoom
import no.skjold.player.PartySyncState
import no.skjold.tv.R
import no.skjold.tv.screens.TvAvatar
import no.skjold.tv.ui.Motion
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvPlexMono
import no.skjold.tv.ui.rememberReducedMotion

@Composable
private fun syncLabel(state: PartySyncState): String = stringResource(
    when (state) {
        PartySyncState.Synced -> R.string.party_sync_synced
        PartySyncState.Catching -> R.string.party_sync_catching
        PartySyncState.Paused -> R.string.party_sync_paused
        PartySyncState.Waiting -> R.string.party_sync_waiting
    },
)

private fun syncColor(state: PartySyncState): Color = when (state) {
    PartySyncState.Synced -> TvColors.success
    PartySyncState.Catching -> TvColors.accent
    PartySyncState.Paused -> Color.White.copy(alpha = 0.7f)
    PartySyncState.Waiting -> Color.White.copy(alpha = 0.4f)
}

/**
 * «Se sammen»-brikken i TV-spilleren (øverst til høyre mens kontrollene vises): takt, koden, hvem som ser på og hva
 * du får gjøre. Ikke fokuserbar – Tilbake forlater spilleren, rommet finnes under «Se sammen» i menyen.
 */
@Composable
fun TvPartyChip(room: PartyRoom, state: PartySyncState, modifier: Modifier = Modifier) {
    val dot by animateColorAsState(syncColor(state), Motion.micro(), label = "sync-dot")
    val rule = when {
        room.isHost -> stringResource(R.string.party_rule_host)
        room.isVote -> stringResource(R.string.party_rule_vote)
        else -> stringResource(R.string.party_rule_member, room.host?.name ?: stringResource(R.string.party_host_fallback))
    }
    Column(
        modifier
            .widthIn(max = 420.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(TvColors.panel)
            .border(1.dp, TvColors.panelBorder, RoundedCornerShape(22.dp))
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            androidx.compose.foundation.layout.Box(Modifier.size(10.dp).clip(CircleShape).background(dot))
            Spacer(Modifier.width(10.dp))
            Text(stringResource(R.string.party_title), style = MaterialTheme.typography.titleSmall, color = TvColors.label)
            Spacer(Modifier.width(10.dp))
            Text(PartyCode.display(room.code), fontFamily = TvPlexMono, fontSize = 15.sp, letterSpacing = 1.5.sp, color = TvColors.accentLight)
            Spacer(Modifier.width(12.dp))
            room.members.take(5).forEachIndexed { i, m ->
                TvAvatar(m.name, m.avatarUrl, m.avatar, 26.dp, Modifier.offset(x = (-8 * i).dp))
            }
            if (room.members.size > 5) {
                Text("+${room.members.size - 5}", style = MaterialTheme.typography.labelMedium, color = TvColors.label, modifier = Modifier.offset(x = (-32).dp))
            }
        }
        Text("${syncLabel(state)} · $rule", style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel)
    }
}

/** Kort beskjed øverst («Bare verten kan spole i dette rommet»). */
@Composable
fun TvPartyNotice(text: String?, modifier: Modifier = Modifier) {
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
                .clip(CircleShape)
                .background(TvColors.glassStrong)
                .border(1.dp, TvColors.panelBorder, CircleShape)
                .padding(horizontal = 22.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TvIcon(Icons.Rounded.Groups, TvColors.accent, Modifier.size(20.dp))
            Spacer(Modifier.width(10.dp))
            Text(last.orEmpty(), style = MaterialTheme.typography.titleSmall, color = TvColors.label)
        }
    }
}
