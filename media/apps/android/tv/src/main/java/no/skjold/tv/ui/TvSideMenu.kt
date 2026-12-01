package no.skjold.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Glow
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Surface
import androidx.tv.material3.Text

/**
 * Ett valg i sidemenyen. [section] = overskrift over valget når menyen er åpen («BIBLIOTEK», «MER»); tom tekst gir bare
 * en tynn strek. [selectedIcon] er den fylte varianten for siden som er valgt (som SF Symbols «house.fill»).
 */
data class TvMenuEntry(
    val key: String,
    val label: String,
    val icon: ImageVector? = null,
    val section: String? = null,
    val selectedIcon: ImageVector? = null,
    /** Profilraden: avataren i stedet for [icon], og [subtitle] («Bytt profil») under navnet. */
    val leading: (@Composable (Boolean) -> Unit)? = null,
    val subtitle: String? = null,
    val onClick: () -> Unit,
)

/** Målene fra Apple TV (TVMenuMetrics i TVNavigation.swift), i dp (pt / 2). */
private object MenuMetrics {
    val collapsedWidth = 46.dp
    val expandedWidth = 220.dp
    val rowHeight = 32.dp
    val profileHeight = 35.dp
    val leading = 20.dp
}

/**
 * Sidemenyen som på Apple TV: en smal glasskapsel med ikoner til venstre, midt på skjermen. Når fokus går inn i den,
 * folder den seg ut til et glasspanel med profilen øverst, Søk, Hjem, «BIBLIOTEK» (Filmer, Serier, Favoritter),
 * «MER» (For deg, Kalender, Se sammen) og Innstillinger, og siden bak dempes. Valgt side har gull ikon og et lite gull
 * merke; fokus gir en hvit kapsel. ← fra kortet lengst til venstre går inn på valgt side, → går tilbake til kortet som
 * sist hadde fokus.
 *
 * @param menuFocus festepunkt for «Tilbake → åpne menyen» (fokuserer valgt side).
 */
@Composable
fun TvSideMenuScaffold(
    entries: List<TvMenuEntry>,
    selectedKey: String,
    menuFocus: FocusRequester,
    memory: TvFocusMemory,
    onMenuFocusChanged: (Boolean) -> Unit = {},
    content: @Composable () -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    val reduced = rememberReducedMotion()
    // Menyen åpnes med en myk fjær uten synlig sprett; dimmingen toner i takt med den.
    val scrim by animateFloatAsState(if (open) 1f else 0f, if (open) Motion.enter() else Motion.exit(), label = "menu-scrim")
    val width by animateDpAsState(
        if (open) MenuMetrics.expandedWidth else MenuMetrics.collapsedWidth,
        if (reduced) tween(0) else Motion.spring(),
        label = "menu-width",
    )
    // Entering the menu (← from the content) always lands on the selected entry.
    LaunchedEffect(open) {
        if (open) runCatching { menuFocus.requestFocus() }
    }

    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize()) { content() }

        // Demper siden bak den åpne menyen (1100 pt bred gradient).
        Box(
            Modifier
                .fillMaxHeight()
                .width(550.dp)
                .graphicsLayer { alpha = scrim }
                .background(
                    Brush.horizontalGradient(
                        0f to Color.Black.copy(alpha = 0.82f),
                        0.55f to Color.Black.copy(alpha = 0.45f),
                        1f to Color.Transparent,
                    ),
                ),
        )

        val corner = if (open) 19.dp else MenuMetrics.collapsedWidth / 2
        val shape = RoundedCornerShape(corner)
        Column(
            Modifier
                .align(Alignment.CenterStart)
                .padding(start = MenuMetrics.leading)
                .width(width)
                .shadow(if (open) 20.dp else 9.dp, shape, clip = false, ambientColor = Color.Black, spotColor = Color.Black)
                .tvGlass(shape, strong = true)
                .padding(horizontal = if (open) 10.dp else 7.dp, vertical = if (open) 13.dp else 8.dp)
                .onFocusChanged {
                    if (it.hasFocus != open) {
                        open = it.hasFocus
                        onMenuFocusChanged(it.hasFocus)
                    }
                }
                .onPreviewKeyEvent { e ->
                    if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                    when (e.key) {
                        Key.DirectionRight -> memory.restore()
                        Key.DirectionLeft -> true
                        else -> false
                    }
                }
                .focusGroup(),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            entries.forEachIndexed { index, entry ->
                if (entry.section != null) MenuSection(entry.section, open)
                val selected = entry.key == selectedKey
                TvMenuRow(
                    entry = entry,
                    open = open,
                    selected = selected,
                    modifier = Modifier
                        .then(if (selected) Modifier.focusRequester(menuFocus) else Modifier)
                        .focusProperties {
                            if (index == 0) up = FocusRequester.Cancel
                            if (index == entries.lastIndex) down = FocusRequester.Cancel
                        }
                        .then(if (entry.leading != null) Modifier.padding(bottom = 5.dp) else Modifier),
                )
            }
        }
    }
}

/** «BIBLIOTEK» / «MER» med strek når menyen er åpen; en kort strek når den er lukket. */
@Composable
private fun MenuSection(title: String, open: Boolean) {
    if (open && title.isNotBlank()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 7.dp, end = 7.dp, top = 8.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                title.uppercase(),
                style = tvMono(8.5.sp, tracking = 0.1.em),
                color = TvColors.accentLight.copy(alpha = 0.85f),
                maxLines = 1,
            )
            Spacer(Modifier.width(6.dp))
            Box(Modifier.weight(1f).height(1.dp).background(Color.White.copy(alpha = 0.12f)))
        }
    } else {
        Box(Modifier.fillMaxWidth().padding(vertical = 5.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.then(if (open) Modifier.fillMaxWidth() else Modifier.width(14.dp)).height(1.dp).background(Color.White.copy(alpha = 0.14f)))
        }
    }
}

/** Rad i menyen: hvit kapsel i fokus, gull ikon (og et lite gull merke) for siden som er valgt. */
@Composable
private fun TvMenuRow(entry: TvMenuEntry, open: Boolean, selected: Boolean, modifier: Modifier = Modifier) {
    var focused by remember { mutableStateOf(false) }
    val isProfile = entry.leading != null
    val fg = when {
        focused -> Color.Black
        selected -> TvColors.accentLight
        else -> Color.White.copy(alpha = 0.82f)
    }
    Box(modifier.fillMaxWidth()) {
        Surface(
            onClick = entry.onClick,
            modifier = Modifier
                .fillMaxWidth()
                .height(if (isProfile) MenuMetrics.profileHeight else MenuMetrics.rowHeight)
                .onFocusChanged { focused = it.isFocused },
            shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f, pressedScale = 0.96f),
            colors = ClickableSurfaceDefaults.colors(
                containerColor = if (selected && open) TvColors.accent.copy(alpha = 0.16f) else Color.Transparent,
                contentColor = fg,
                focusedContainerColor = Color.White,
                focusedContentColor = Color.Black,
                pressedContainerColor = Color.White,
                pressedContentColor = Color.Black,
            ),
            glow = ClickableSurfaceDefaults.glow(focusedGlow = Glow(elevationColor = Color.Black.copy(alpha = 0.3f), elevation = 6.dp)),
        ) {
            Row(
                Modifier
                    .fillMaxSize()
                    .padding(horizontal = if (isProfile && !open) 0.dp else 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = if (open) Arrangement.Start else Arrangement.Center,
            ) {
                if (isProfile) {
                    entry.leading?.invoke(focused)
                } else {
                    val icon = if (selected) entry.selectedIcon ?: entry.icon else entry.icon
                    Box(Modifier.width(18.dp), contentAlignment = Alignment.Center) {
                        if (icon != null) TvIcon(icon, fg, Modifier.size(15.dp))
                    }
                }
                AnimatedVisibility(
                    visible = open,
                    enter = fadeIn(Motion.enter(delayMillis = 60)) + slideInHorizontally(Motion.enter(delayMillis = 60)) { -it / 6 },
                    exit = fadeOut(tween(Motion.MICRO - 60, easing = Motion.EaseIn)),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Spacer(Modifier.width(if (isProfile) 9.dp else 11.dp))
                        if (isProfile) {
                            Column(Modifier.weight(1f, fill = false)) {
                                Text(entry.label, style = TextStyle(fontFamily = TvSora, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold), color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (entry.subtitle != null) Text(entry.subtitle, style = tvMono(8.5.sp), color = fg.copy(alpha = 0.6f), maxLines = 1)
                            }
                            Spacer(Modifier.width(6.dp))
                            TvIcon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, fg.copy(alpha = 0.6f), Modifier.size(14.dp))
                        } else {
                            Text(entry.label, style = TextStyle(fontFamily = TvSora, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold), color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
        // Lite gull merke foran valgt side (ikke i fokus).
        if (selected && !focused && !isProfile) {
            Box(
                Modifier
                    .align(Alignment.CenterStart)
                    .offset(x = if (open) 1.dp else (-4).dp)
                    .size(width = 2.dp, height = 11.dp)
                    .clip(CircleShape)
                    .background(TvColors.accentLight),
            )
        }
    }
}
