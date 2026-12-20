package no.skjold.app.nav

import androidx.compose.animation.animateColorAsState
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.text.TextStyle
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.BrandWordmark
import no.skjold.app.ui.components.HeaderActions
import no.skjold.app.ui.components.MediaLogo
import no.skjold.app.ui.components.SkjoldYellow
import no.skjold.app.screens.profiles.ProfileMenuButton
import no.skjold.app.ui.theme.Skj

/** En fane i navigasjonslinjen: ruten, teksten og ikonet (tynne ikoner som i iOS-appen). */
data class NavTab(val route: String, val label: String, val icon: ImageVector)

/**
 * Plassen den flytende linjen tar nederst på telefon (over systemlinjen): verktøylinjen er 64 høy
 * (FloatingToolbarDefaults.ContainerSize) og står 16 over kanten (FloatingToolbarDefaults.ScreenOffset).
 */
val PhoneBarHeight = 80.dp

/** Høyden på selve kapselen (Material 3 Expressive: FloatingToolbarDefaults.ContainerSize, 64). */
private val ToolbarHeight = 64.dp

/** Avstanden fra skjermkanten (Material 3 Expressive: 16). */
private val ToolbarOffset = 16.dp

/** Felles flytende navigasjon for telefon, Fold og nettbrett. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FloatingNavBar(
    tabs: List<NavTab>,
    selected: String,
    collapsed: Boolean,
    searchSelected: Boolean,
    onTab: (NavTab) -> Unit,
    onSearch: () -> Unit,
    onExpand: () -> Unit,
    modifier: Modifier = Modifier,
    bottom: Boolean = false,
) {
    val scheme = MaterialTheme.colorScheme
    val view = androidx.compose.ui.platform.LocalView.current
    fun tap(action: () -> Unit) {
        view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK)
        action()
    }
    val current = tabs.firstOrNull { it.route == selected } ?: tabs.firstOrNull() ?: return
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer()
    val labelStyle = LocalTextStyle.current.copy(fontSize = 14.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold)
    // Reserver plass til den bredeste etiketten slik at søk aldri skyves ut ved fanebytte.
    val layouts = remember(tabs, labelStyle, measurer, density) {
        listOf(14, 13, 12).map { size ->
            val style = labelStyle.copy(fontSize = size.sp)
            val widths = tabs.map {
                with(density) { measurer.measure(it.label, style = style, maxLines = 1).size.width.toDp() }
            }
            style to widths
        }
    }
    BoxWithConstraints(
        if (bottom) modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = ToolbarOffset)
        else modifier,
    ) {
        val iconWidth = 16.dp + TabButtonSize * tabs.size + 8.dp + FabSize
        // Sett av plass til søk, mellomrom, kapselkant og ett ikon før vi fordeler resten.
        val available = maxWidth - FabSize - 8.dp - 8.dp - 26.dp - 12.dp
        val layout = if (bottom) layouts.firstOrNull { (_, widths) ->
            widths.fold(0.dp) { sum, width -> sum + maxOf(TabButtonSize, width + 6.dp) } <= available
        } else null
        val tabPadding = layout?.let { (_, widths) ->
            val used = widths.fold(0.dp) { sum, width -> sum + maxOf(TabButtonSize, width + 6.dp) }
            minOf(14.dp, 3.dp + (available - used) / (2 * tabs.size))
        }
        val margin = if (bottom) minOf(6.dp, ((maxWidth - iconWidth) / 2).coerceAtLeast(0.dp)) else 0.dp
        val showLabel = maxWidth >= margin * 2 + iconWidth + 12.dp + layouts.first().second.max()
        val container = if (bottom) scheme.surfaceContainer else scheme.surfaceContainerHigh
        Row(
            Modifier.fillMaxWidth().padding(horizontal = margin),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HorizontalFloatingToolbar(
                expanded = !collapsed,
                colors = FloatingToolbarDefaults.standardFloatingToolbarColors(
                    toolbarContainerColor = container,
                    toolbarContentColor = scheme.onSurfaceVariant,
                ),
                contentPadding = PaddingValues(horizontal = if (bottom) 4.dp else 8.dp),
                expandedShadowElevation = 6.dp,
                collapsedShadowElevation = 6.dp,
                modifier = Modifier.height(if (bottom) FabSize else ToolbarHeight).selectableGroup(),
            ) {
                tabs.forEach { tab ->
                    val isSelected = tab.route == current.route && !searchSelected
                    if (layout != null && tabPadding != null) {
                        val active = tab.route == current.route
                        AnimatedVisibility(visible = active || !collapsed, enter = fadeIn() + expandHorizontally(),
                            exit = fadeOut() + shrinkHorizontally()) {
                            PhoneTab(tab, active, isSelected, layout.first, tabPadding) {
                                tap { if (collapsed) onExpand() else onTab(tab) }
                            }
                        }
                    } else if (tab.route == current.route) {
                        SelectedTab(
                            tab = tab,
                            emphasized = isSelected,
                            showLabel = showLabel,
                            labelStyle = labelStyle,
                            onClick = { tap { if (collapsed) onExpand() else onTab(tab) } },
                        )
                    } else {
                        AnimatedVisibility(
                            visible = !collapsed,
                            enter = fadeIn(tween(no.skjold.app.ui.Motion.ENTER)) +
                                expandHorizontally(tween(no.skjold.app.ui.Motion.ENTER, easing = no.skjold.app.ui.Motion.EaseOut)),
                            exit = fadeOut(tween(no.skjold.app.ui.Motion.EXIT)) +
                                shrinkHorizontally(tween(no.skjold.app.ui.Motion.EXIT, easing = no.skjold.app.ui.Motion.EaseIn)),
                        ) {
                            ToolbarTab(tab) { tap { onTab(tab) } }
                        }
                    }
                }
            }
            SearchFab(selected = searchSelected, onClick = { tap(onSearch) }, containerColor = container)
        }
    }
}

@Composable
private fun PhoneTab(
    tab: NavTab,
    active: Boolean,
    selected: Boolean,
    style: TextStyle,
    padding: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    val accent = if (Skj.colors.isDark) Color(0xFFFFAB9C) else Color(0xFF942F22)
    val background by animateColorAsState(if (selected) accent.copy(alpha = 0.15f) else Color.Transparent, label = "fane")
    val tint by animateColorAsState(if (selected) accent else scheme.onSurfaceVariant, label = "fanetekst")
    Row(
        Modifier.height(TabButtonSize).widthIn(min = TabButtonSize)
            .clip(CircleShape).background(background)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .padding(horizontal = padding),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (active) {
            Icon(tab.icon, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(tab.label, style = style, color = tint, maxLines = 1, softWrap = false)
    }
}

/** Bredden på en fane som bare viser ikonet (tett ikonknapp, så den valgte fanen får plass til teksten). */
private val TabButtonSize = 48.dp

/** Søkeknappen ved siden av kapselen (Material 3: FAB, 56). */
private val FabSize = 56.dp

/** En fane som ikke er valgt: bare ikonet, teksten leses opp. */
@Composable
private fun ToolbarTab(tab: NavTab, onClick: () -> Unit) {
    Box(
        Modifier
            .size(TabButtonSize)
            .clip(CircleShape)
            .selectable(selected = false, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = tab.label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(tab.icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(24.dp))
    }
}

/**
 * Den valgte fanen: en fylt pille i Skjold-gull med ikonet og teksten (som den fremhevede knappen i Material 3
 * Expressive). Står søk åpent, blir pillen tonal i stedet, så det er tydelig hvor du kom fra.
 */
@Composable
private fun SelectedTab(tab: NavTab, emphasized: Boolean, showLabel: Boolean, labelStyle: androidx.compose.ui.text.TextStyle, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val container by animateColorAsState(
        if (emphasized) SkjoldYellow.highlight else scheme.onSurface.copy(alpha = 0.10f),
        label = "valgt fane",
    )
    val content by animateColorAsState(
        if (emphasized) Color(0xFF1A1405) else scheme.onSurface,
        label = "valgt fanetekst",
    )
    Row(
        Modifier
            .height(48.dp)
            .clip(CircleShape)
            .background(container)
            .selectable(selected = emphasized, role = Role.Tab, onClick = onClick)
            .semantics { contentDescription = tab.label }
            .padding(horizontal = if (showLabel) 14.dp else 12.dp)
            .animateContentSize(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(tab.icon, contentDescription = null, tint = content, modifier = Modifier.size(24.dp))
        if (showLabel) {
            Spacer(Modifier.width(8.dp))
            Text(tab.label, color = content, style = labelStyle, maxLines = 1, softWrap = false)
        }
    }
}

/** Rund søkeknapp ved siden av fanene. */
@Composable
private fun SearchFab(selected: Boolean, onClick: () -> Unit, containerColor: Color) {
    val scheme = MaterialTheme.colorScheme
    val container by animateColorAsState(
        if (selected) SkjoldYellow.highlight else containerColor,
        label = "søkeknapp",
    )
    val content by animateColorAsState(if (selected) Color(0xFF1A1405) else scheme.onSurface, label = "søkeikon")
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = container,
        contentColor = content,
        shadowElevation = 6.dp,
        modifier = Modifier
            .size(FabSize)
            .semantics { contentDescription = "Søk" },
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(26.dp))
        }
    }
}

/** Linjen glir inn nedenfra på fanesidene og ut når du går lenger inn (detaljsiden, spilleren). */
@Composable
fun AnimatedPhoneBar(visible: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(tween(no.skjold.app.ui.Motion.ENTER)) +
            slideInVertically(tween(no.skjold.app.ui.Motion.ENTER, easing = no.skjold.app.ui.Motion.EaseOut)) { it / 2 },
        exit = fadeOut(tween(no.skjold.app.ui.Motion.EXIT)) +
            slideOutVertically(tween(no.skjold.app.ui.Motion.EXIT, easing = no.skjold.app.ui.Motion.EaseIn)) { it / 2 },
        modifier = modifier,
    ) {
        content()
    }
}

/** På store skjermer deler den flytende linjen plass med logo og profilhandlinger. */
@Composable
fun TabletTabBar(
    tabs: List<NavTab>,
    selected: String,
    searchSelected: Boolean,
    onTab: (NavTab) -> Unit,
    onSearch: () -> Unit,
    navigator: Navigator,
    modifier: Modifier = Modifier,
) {
    val c = Skj.colors
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(top = 6.dp, bottom = 6.dp),
    ) {
        val narrow = maxWidth < 1100.dp
        Row(
            Modifier
                .fillMaxWidth()
                .padding(start = if (narrow) 16.dp else Skj.gutter - 6.dp, end = if (narrow) 16.dp else 24.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            if (narrow) MediaLogo(24.dp) else BrandWordmark(20.dp)
            FloatingNavBar(
                tabs = tabs,
                selected = selected,
                collapsed = false,
                searchSelected = searchSelected,
                onTab = onTab,
                onSearch = onSearch,
                onExpand = {},
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.97f),
                    contentColor = c.label,
                    shadowElevation = 6.dp,
                ) {
                    // Cast og favoritter i én kapsel, profilbildet for seg (iOS: ikonkapselen og profilbildet)
                    HeaderActions(navigator, Modifier.padding(horizontal = 4.dp), showFavorites = selected != Routes.HOME || searchSelected, showAvatar = false)
                }
                Spacer(Modifier.width(if (narrow) 8.dp else 12.dp))
                ProfileMenuButton(navigator)
            }
        }
    }
}
