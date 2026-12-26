package no.skjold.app.nav

import no.skjold.app.ui.Motion
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.BrandWordmark
import no.skjold.app.ui.components.HeaderActions
import no.skjold.app.ui.components.MediaLogo
import no.skjold.app.ui.theme.Skj

/** En fane i navigasjonslinjen: ruten, teksten og ikonet (tynne ikoner som i iOS-appen). */
data class NavTab(val route: String, val label: String, val icon: ImageVector)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
val PhoneBarHeight = FloatingToolbarDefaults.ContainerSize + FloatingToolbarDefaults.ScreenOffset

private val TabButtonSize = 48.dp
// Material 3 measures the expanded FAB at 56 dp with an internal 8 dp gap.
private val SearchSpace = 56.dp + 8.dp

@Composable
internal fun navigationAccent() = if (Skj.colors.isDark) Color(0xFFFFAB9C) else Color(0xFF942F22)

/** Felles flytende navigasjon for telefon, Fold og nettbrett. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FloatingNavBar(
    tabs: List<NavTab>,
    selected: String,
    collapsed: Boolean,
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
    val accent = navigationAccent()
    val container = scheme.surfaceContainer
    BoxWithConstraints(
        modifier.fillMaxWidth().then(
            if (bottom) Modifier.navigationBarsPadding().padding(bottom = FloatingToolbarDefaults.ScreenOffset)
            else Modifier,
        ),
        contentAlignment = Alignment.Center,
    ) {
        val inset = 4.dp
        val available = (maxWidth - (if (bottom) SearchSpace else 56.dp) - inset * 2 - 3.dp).coerceAtLeast(0.dp)
        val iconSpace = 26.dp
        // Reserve the active icon once. Measure all labels at the actual font scale.
        val layout = layouts.firstOrNull { (_, widths) ->
            widths.fold(iconSpace) { total, w -> total + maxOf(TabButtonSize, w + 6.dp) } <= available
        }
        val padding = layout?.let { (_, widths) ->
            val used = widths.fold(iconSpace) { total, w -> total + maxOf(TabButtonSize, w + 6.dp) }
            minOf(14.dp, 3.dp + (available - used) / (2 * tabs.size))
        }
        val activeLabelFits = available >= TabButtonSize * (tabs.size - 1) + layouts.last().second.max() + iconSpace + 12.dp
        val iconTabWidth = minOf(TabButtonSize, available / tabs.size)
        val colors = FloatingToolbarDefaults.standardFloatingToolbarColors(
            toolbarContainerColor = container,
            toolbarContentColor = scheme.onSurfaceVariant,
        )
        val searchButton: @Composable () -> Unit = {
            FloatingToolbarDefaults.StandardFloatingActionButton(
                onClick = { tap(onSearch) },
                modifier = if (bottom) Modifier else Modifier.size(48.dp),
                shape = CircleShape,
                containerColor = container,
                contentColor = scheme.onSurface,
            ) {
                Icon(Icons.Rounded.Search, contentDescription = "Søk", modifier = Modifier.size(24.dp))
            }
        }
        val destinations: @Composable () -> Unit = {
            Row(Modifier.selectableGroup(), verticalAlignment = Alignment.CenterVertically) {
                tabs.forEach { tab ->
                    val active = tab.route == current.route
                    if (!collapsed || active) {
                        val selectedTab = active && tab.route == selected
                        val showText = layout != null || (active && (activeLabelFits || collapsed))
                        val tint by animateColorAsState(
                            if (selectedTab) accent else scheme.onSurfaceVariant, Motion.tab(), label = "fanetekst",
                        )
                        val fill by animateColorAsState(
                            if (selectedTab) accent.copy(alpha = 0.15f) else Color.Transparent, Motion.tab(), label = "fane",
                        )
                        Row(
                            Modifier.height(if (bottom) TabButtonSize else 40.dp)
                                .then(if (showText) Modifier.widthIn(min = TabButtonSize, max = available.coerceAtLeast(TabButtonSize))
                                      else Modifier.width(iconTabWidth.coerceAtLeast(1.dp)))
                                .clip(CircleShape).background(fill)
                                .selectable(selected = selectedTab, role = Role.Tab) {
                                    tap { if (collapsed) onExpand() else onTab(tab) }
                                }
                                .padding(horizontal = if (showText) padding ?: 6.dp else 0.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (active || !showText) {
                                Icon(tab.icon, if (showText) null else tab.label, tint = tint,
                                    modifier = Modifier.size(if (showText) 20.dp else 24.dp))
                                if (showText) Spacer(Modifier.width(6.dp))
                            }
                            if (showText) Text(tab.label, style = layout?.first ?: layouts.last().first,
                                color = tint, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }
        }
        if (bottom) {
            HorizontalFloatingToolbar(
                expanded = true,
                modifier = Modifier.height(FloatingToolbarDefaults.ContainerSize).animateContentSize(),
                colors = colors,
                contentPadding = PaddingValues(horizontal = inset),
                floatingActionButton = searchButton,
            ) { destinations() }
        } else {
            // Varianten med innebygd FAB måler alltid 64 dp. Bruk samme M3-knapp ved siden av.
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                HorizontalFloatingToolbar(
                    expanded = true,
                    modifier = Modifier.height(48.dp),
                    colors = colors,
                    contentPadding = PaddingValues(horizontal = inset),
                ) { destinations() }
                searchButton()
            }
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
            slideOutVertically(tween(no.skjold.app.ui.Motion.EXIT, easing = no.skjold.app.ui.Motion.EaseOut)) { it / 2 },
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
    onTab: (NavTab) -> Unit,
    onSearch: () -> Unit,
    navigator: Navigator,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(top = 6.dp, bottom = 6.dp),
    ) {
        val narrow = maxWidth < 1100.dp
        val startInset = if (narrow) 16.dp else Skj.gutter - 6.dp
        Row(
            Modifier
                .fillMaxWidth()
                .padding(start = startInset, end = if (narrow) 16.dp else 24.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            if (narrow) {
                // Første trekant starter 40 av 600 enheter inn i logoen. Hold fanene i ro.
                val logoHeight = 24.dp
                val logoInset = logoHeight * (40f / 600f)
                MediaLogo(logoHeight, Modifier.offset(x = Skj.gutter - startInset - logoInset))
            } else {
                BrandWordmark(20.dp)
            }
            FloatingNavBar(
                tabs = tabs,
                selected = selected,
                collapsed = false,
                onTab = onTab,
                onSearch = onSearch,
                onExpand = {},
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
            HeaderActions(navigator, showFavorites = selected != Routes.HOME)
        }
    }
}
