package no.skjold.app.screens.profiles

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CloudDownload
import androidx.compose.material.icons.outlined.DownloadForOffline
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.LiveTv
import androidx.compose.material.icons.outlined.ManageAccounts
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.Canvas
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.livetv.LiveTvScreen
import no.skjold.app.screens.settings.FormSheet
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldMenuDivider
import no.skjold.app.screens.settings.SkjoldMenuHeader
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold

/**
 * Profilbildet oppe til høyre med profilmenyen, som på iPhone og iPad (`avatar`-menyen i PhoneScreens.swift):
 * navnet øverst, «Bytt profil», «Direkte-TV» (telefon: åpnes som et ark, fanelinjen er full), «Se sammen»,
 * «Nedlastinger» og «Innstillinger». Android har i tillegg Kalender, «Søk og last ned» og «Forespørsler» (administratorer)
 * under en skillelinje. Menyen er Material 3 Expressive (SkjoldMenu) i stedet for iOS-menyen i glass.
 */
@Composable
fun ProfileMenuButton(navigator: Navigator, modifier: Modifier = Modifier) {
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    val online by graph.connectivity.online.collectAsStateWithLifecycle()
    val user = session.user
    val phone = LocalConfiguration.current.screenWidthDp < 600
    var open by remember { mutableStateOf(false) }
    var liveSheet by remember { mutableStateOf(false) }
    Box(modifier) {
        Box(
            Modifier
                .size(40.dp)
                .clip(CircleShape)
                .clickable { open = true }
                .semantics { contentDescription = "Profil" },
        ) {
            val linked = user?.showsSkjoldRing == true
            if (linked) {
                Canvas(Modifier.size(40.dp)) {
                    val stroke = 2.dp.toPx()
                    val diameter = size.minDimension - stroke
                    ringColors.forEachIndexed { index, color ->
                        drawArc(color, index * 72f - 122.5f, 65f, false,
                            Offset(stroke / 2, stroke / 2), Size(diameter, diameter), style = Stroke(stroke))
                    }
                }
            }
            ProfileAvatarView(
                name = user?.displayName ?: "?",
                avatarUrl = user?.avatarUrl,
                avatar = user?.avatar,
                size = if (linked) 33.dp else 40.dp,
                modifier = Modifier.align(Alignment.Center).border(0.5.dp, Skj.colors.separator, CircleShape),
            )
        }
        // Frakoblet: liten gullprikk oppe til høyre (iOS: `!model.network.isConnected`).
        if (!online) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(Skj.colors.accent),
            )
        }
        SkjoldMenu(expanded = open, onDismiss = { open = false }) {
            if (user != null) SkjoldMenuHeader(user.displayName, if (user.isKid) "Barneprofil" else null)
            if (session.profilesEnabled && session.householdDevice != false) {
                SkjoldMenuItem("Bytt profil", icon = Icons.Outlined.ManageAccounts, onClick = { open = false; navigator.switchProfile() })
            }
            // Direkte-TV: bare når serveren har kanaler. Telefon: som et ark (fanelinjen har fem faner).
            if (session.liveTvEnabled) {
                SkjoldMenuItem("Direkte-TV", icon = Icons.Outlined.LiveTv, onClick = {
                    open = false
                    if (phone) liveSheet = true else navigator.liveTv()
                })
            }
            SkjoldMenuItem("Se sammen", icon = Icons.Outlined.Groups, onClick = { open = false; navigator.party() })
            SkjoldMenuItem("Nedlastinger", icon = Icons.Outlined.DownloadForOffline, onClick = { open = false; navigator.downloads() })
            SkjoldMenuItem("Innstillinger", icon = Icons.Outlined.Settings, onClick = { open = false; navigator.settings() })
            // Det Android har i tillegg.
            SkjoldMenuDivider()
            SkjoldMenuItem("Kalender", icon = Icons.Outlined.CalendarMonth, onClick = { open = false; navigator.calendar() })
            if (session.arr != null) {
                SkjoldMenuItem("Søk og last ned", icon = Icons.Outlined.CloudDownload, onClick = { open = false; navigator.search() })
                if (session.isAdmin) {
                    SkjoldMenuItem("Forespørsler", icon = Icons.Outlined.Inbox, onClick = { open = false; navigator.requests() })
                }
            }
        }
    }
    if (liveSheet) {
        FormSheet(onDismiss = { liveSheet = false }, containerColor = Skj.colors.background) { close ->
            LiveTvScreen(navigator, initialTab = 0, onDone = close)
        }
    }
}


private val ringColors = listOf(
    Color(0xFFF0C46A), Color(0xFFE0705A), Color(0xFFB04A9A), Color(0xFF7A8CFF), Color(0xFF5FB3A1),
)
