package no.skjold.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import no.skjold.app.cast.CastButton
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.profiles.ProfileMenuButton
import no.skjold.app.ui.theme.Skj

/**
 * Hvor mye av bunnen fanelinjen dekker (telefon: den flytende navigasjonslinjen og systemlinjen under). Sider som vises
 * under fanelinjen legger dette til nederst i innholdet, så det siste kortet kan rulles fram. 0 når linjen er skjult
 * (nettbrett: fanene står øverst).
 */
val LocalBottomChrome = compositionLocalOf { 0.dp }

/** Plassen nederst på en side: fanelinjen når den vises, ellers systemlinjen, pluss [extra]. */
@Composable
fun bottomChromePadding(extra: Dp = 24.dp): Dp {
    val bar = LocalBottomChrome.current
    val system = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    return (if (bar > 0.dp) bar else system) + extra
}

/**
 * Toppraden på telefonsidene (iOS: PhoneHeader): tittelen eller Skjold-logoen til venstre, knappene til høyre (Cast,
 * favoritter og profilbildet). 38 dp høy, med midten rett under statuslinjen.
 */
@Composable
fun PhoneHeader(
    navigator: Navigator,
    modifier: Modifier = Modifier,
    actions: Boolean = true,
    showFavorites: Boolean = true,
    leading: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(horizontal = Skj.gutter)
            .heightIn(min = 38.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, content = leading)
        Spacer(Modifier.width(8.dp))
        if (actions) HeaderActions(navigator, showFavorites = showFavorites)
    }
}

/**
 * Knappene oppe til høyre (iOS: PhoneHeaderActions): serveraktivitet for administratorer, Cast (når Chromecast finnes), favoritter og profilbildet med menyen
 * (Bytt profil, Direkte-TV, Se sammen, Nedlastinger, Innstillinger …). Søk står ikke her: telefonen har søk som egen
 * knapp ved den flytende linjen (13.12.2026), og nettbrettet har søk ved fanekapselen.
 */
@Composable
fun HeaderActions(
    navigator: Navigator,
    modifier: Modifier = Modifier,
    showFavorites: Boolean = true,
    showAvatar: Boolean = true,
    // Søk har egen knapp: i den flytende linjen på telefon og ved fanekapselen på nettbrett
    showSearch: Boolean = false,
) {
    val c = Skj.colors
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(0.dp)) {
        ServerActivityButton()
        CastButton()
        if (showSearch) {
            IconButton(onClick = { navigator.search() }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Rounded.Search, contentDescription = "Søk", tint = c.label, modifier = Modifier.size(24.dp))
            }
        }
        if (showFavorites) {
            IconButton(onClick = { navigator.favorites() }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Rounded.Bookmark, contentDescription = "Favoritter", tint = c.label, modifier = Modifier.size(22.dp))
            }
        }
        if (showAvatar) {
            Box(Modifier.padding(start = 10.dp)) {
                ProfileMenuButton(navigator)
            }
        }
    }
}
