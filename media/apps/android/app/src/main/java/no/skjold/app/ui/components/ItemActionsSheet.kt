package no.skjold.app.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.detail.ExpressiveSheet
import no.skjold.core.Skjold
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType

// Holde-inne-menyen på kortene, med samme valg og rekkefølge som kontekstmenyen i iOS-appen (ItemContextMenuModifier i
// Components.swift), som Material 3 Expressive-ark: avspilling, gå til, sett/usett, favoritter og – i radene på
// biblioteksidene – «Fjern fra Fortsett å se» og «Fjern fra Nylig sett».

/** Radene i «Anbefalt» som viser det brukeren har sett («Nylig sett» og «Nylig sette episoder»). */
val WatchedRowKeys: Set<String> = setOf("watched", "watched-episodes")

/**
 * @param rowKey nøkkelen til raden kortet står i (`continue`, `watched` …), null utenfor biblioteksidene.
 * @param scope lever lenger enn arket, så handlingen fullføres etter at arket er lukket.
 * @param onChanged noe er endret på serveren (sett, favoritt, Fortsett å se): last radene på nytt.
 * @param onHiddenFromWatched tittelen er fjernet fra «Nylig sett»: ta den ut av raden med en gang.
 */
@Composable
fun ItemActionsSheet(
    item: ItemSummary,
    navigator: Navigator,
    scope: CoroutineScope,
    onDismiss: () -> Unit,
    rowKey: String? = null,
    onChanged: () -> Unit = {},
    onHiddenFromWatched: (ItemSummary) -> Unit = {},
) {
    val repo = Skjold.graph.repo
    val ud = item.userData
    val isMedia = item.type == ItemType.MOVIE || item.type == ItemType.EPISODE
    val resumable = isMedia && !ud.played && ud.position > 0
    val run: (suspend () -> Unit) -> Unit = { block ->
        onDismiss()
        scope.launch {
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Som i iOS-appen: valget er stille; radene lastes på nytt neste gang
            }
        }
    }
    ExpressiveSheet(title = item.title, onDismiss = onDismiss) {
        if (isMedia) {
            ActionRow(if (resumable) "Fortsett" else "Spill av", Icons.Rounded.PlayArrow) { onDismiss(); navigator.play(item.id) }
            if (resumable) ActionRow("Spill fra start", Icons.Rounded.SkipPrevious) { onDismiss(); navigator.play(item.id, start = 0.0) }
        }
        val showId = item.showId
        if (item.type == ItemType.EPISODE && showId != null) {
            ActionRow("Gå til serien", Icons.Outlined.Tv) { onDismiss(); navigator.detail(showId) }
        }
        if (item.type == ItemType.EPISODE) {
            ActionRow("Gå til episoden", Icons.Outlined.PlayCircle) { onDismiss(); navigator.detail(item.id) }
        } else {
            ActionRow("Vis detaljer", Icons.Outlined.Info) { onDismiss(); navigator.detail(item.id) }
        }
        HorizontalDivider(Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
        ActionRow(
            if (ud.played) "Marker som usett" else "Marker som sett",
            if (ud.played) Icons.Outlined.RadioButtonUnchecked else Icons.Rounded.CheckCircle,
        ) { run { repo.setPlayed(item.id, !ud.played); onChanged() } }
        ActionRow(
            if (ud.favorite) "Fjern fra favoritter" else "Legg til i favoritter",
            if (ud.favorite) Icons.Outlined.FavoriteBorder else Icons.Rounded.Favorite,
        ) { run { repo.setFavorite(item.id, !ud.favorite); onChanged() } }
        // Bare radene endres; sett-merket og historikken står som før
        if (rowKey == "continue" && isMedia && !ud.played) {
            ActionRow("Fjern fra Fortsett å se", Icons.Rounded.Close, destructive = true) {
                run { repo.hideResume(item.id); onChanged() }
            }
        }
        if (rowKey != null && rowKey in WatchedRowKeys) {
            ActionRow("Fjern fra Nylig sett", Icons.Outlined.VisibilityOff, destructive = true) {
                run { repo.hideWatched(item.id); onHiddenFromWatched(item) }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun ActionRow(label: String, icon: ImageVector, destructive: Boolean = false, onClick: () -> Unit) {
    val color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 24.dp)
            .height(56.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(16.dp))
        Text(label, style = MaterialTheme.typography.bodyLarge, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
