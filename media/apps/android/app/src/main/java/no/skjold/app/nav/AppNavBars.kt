package no.skjold.app.nav

import androidx.compose.animation.animateColorAsState
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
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

/**
 * Telefon: flytende verktøylinje etter Material 3 Expressive («Floating toolbar», m3.material.io/components/toolbars og
 * material-components-android/docs/components/FloatingToolbar.md). Fanene står i en kapsel som flyter over siden, 16 fra
 * kanten, med søk som egen knapp ved siden av (verktøylinje med FAB). Den valgte fanen er fylt i Skjold-gull med ikon
 * og tekst; de andre er bare ikoner. Når siden rulles nedover trekker kapselen seg sammen til den valgte fanen
 * (`collapsed`), og den folder seg ut igjen når du ruller opp eller trykker på den.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PhoneNavBar(
    tabs: List<NavTab>,
    selected: String,
    collapsed: Boolean,
    searchSelected: Boolean,
    onTab: (NavTab) -> Unit,
    onSearch: () -> Unit,
    onExpand: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scheme = MaterialTheme.colorScheme
    val current = tabs.firstOrNull { it.route == selected } ?: tabs.firstOrNull() ?: return
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = ToolbarOffset, end = ToolbarOffset, bottom = ToolbarOffset),
    ) {
        // Teksten på den valgte fanen får bare plass når skjermen er bred nok; ellers bare ikonet i den fylte pillen.
        val others = tabs.size - 1
        val longest = tabs.maxOf { it.label.length }
        val needed = 16.dp + others * TabButtonSize + (24.dp + 8.dp + (longest * 7.6f).dp + 28.dp) + 8.dp + FabSize
        val showLabel = maxWidth >= needed
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HorizontalFloatingToolbar(
                expanded = !collapsed,
                colors = FloatingToolbarDefaults.standardFloatingToolbarColors(
                    toolbarContainerColor = scheme.surfaceContainerHigh,
                    toolbarContentColor = scheme.onSurfaceVariant,
                ),
                contentPadding = PaddingValues(horizontal = 8.dp),
                expandedShadowElevation = 6.dp,
                collapsedShadowElevation = 6.dp,
                modifier = Modifier.height(ToolbarHeight).selectableGroup(),
            ) {
                tabs.forEach { tab ->
                    val isSelected = tab.route == current.route && !searchSelected
                    if (tab.route == current.route) {
                        SelectedTab(
                            tab = tab,
                            emphasized = isSelected,
                            showLabel = showLabel,
                            onClick = { if (collapsed) onExpand() else onTab(tab) },
                        )
                    } else {
                        AnimatedVisibility(
                            visible = !collapsed,
                            enter = fadeIn(tween(no.skjold.app.ui.Motion.ENTER)) +
                                expandHorizontally(tween(no.skjold.app.ui.Motion.ENTER, easing = no.skjold.app.ui.Motion.EaseOut)),
                            exit = fadeOut(tween(no.skjold.app.ui.Motion.EXIT)) +
                                shrinkHorizontally(tween(no.skjold.app.ui.Motion.EXIT, easing = no.skjold.app.ui.Motion.EaseIn)),
                        ) {
                            ToolbarTab(tab) { onTab(tab) }
                        }
                    }
                }
            }
            SearchFab(selected = searchSelected, onClick = onSearch)
        }
    }
}

/** Bredden på en fane som bare viser ikonet (tett ikonknapp, så den valgte fanen får plass til teksten). */
private val TabButtonSize = 44.dp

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
private fun SelectedTab(tab: NavTab, emphasized: Boolean, showLabel: Boolean, onClick: () -> Unit) {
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
            BarLabel(tab.label, content, selected = true, startSize = 14f)
        }
    }
}

/**
 * Søk som egen knapp ved siden av kapselen (Material 3 Expressive: verktøylinje med FAB). FAB på 56 med avrundede
 * hjørner (16); gull når søk er åpent.
 */
@Composable
private fun SearchFab(selected: Boolean, onClick: () -> Unit) {
    val scheme = MaterialTheme.colorScheme
    val container by animateColorAsState(
        if (selected) SkjoldYellow.highlight else scheme.surfaceContainerHighest,
        label = "søkeknapp",
    )
    val content by animateColorAsState(if (selected) Color(0xFF1A1405) else scheme.onSurface, label = "søkeikon")
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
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

/** Etiketten under ikonet: én linje, litt mindre når den ikke får plass. */
@Composable
private fun BarLabel(text: String, color: Color, selected: Boolean = false, startSize: Float = 12f) {
    val base = LocalTextStyle.current
    var size by remember(text, startSize) { mutableStateOf(startSize) }
    Text(
        text,
        color = color,
        maxLines = 1,
        softWrap = false,
        overflow = if (size > 9f) TextOverflow.Clip else TextOverflow.Ellipsis,
        style = base.copy(fontSize = size.sp, letterSpacing = 0.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium),
        onTextLayout = { layout -> if (layout.hasVisualOverflow && size > 9f) size -= 0.5f },
    )
}

/**
 * Nettbrett (iOS: systemets flytende fanelinje øverst på iPad): Skjold-logoen til venstre, fanekapselen i midten (fanene
 * som tekst, den valgte i en mørk kapsel med gul tekst, søk til slutt) og Cast, favoritter og profilbildet til høyre –
 * alt på én rad. Fanene er Material 3 Expressive-vippeknapper (`ToggleButton`) i en tonal, flytende kapsel.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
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
        val capsule: @Composable (Modifier) -> Unit = { m ->
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.97f),
                contentColor = c.label,
                shadowElevation = 6.dp,
                modifier = m,
            ) {
                Row(
                    Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    val colors = ToggleButtonDefaults.toggleButtonColors(
                        containerColor = Color.Transparent,
                        contentColor = c.label,
                        checkedContainerColor = c.label.copy(alpha = if (c.isDark) 0.14f else 0.08f),
                        checkedContentColor = SkjoldYellow.highlight,
                    )
                    tabs.forEach { tab ->
                        ToggleButton(
                            checked = tab.route == selected && !searchSelected,
                            onCheckedChange = { onTab(tab) },
                            colors = colors,
                            elevation = null,
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            modifier = Modifier.height(40.dp),
                        ) {
                            Text(tab.label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        }
                    }
                    ToggleButton(
                        checked = searchSelected,
                        onCheckedChange = { onSearch() },
                        colors = colors,
                        elevation = null,
                        contentPadding = PaddingValues(horizontal = 12.dp),
                        modifier = Modifier.height(40.dp),
                    ) {
                        Icon(Icons.Rounded.Search, contentDescription = "Søk", modifier = Modifier.size(22.dp))
                    }
                }
            }
        }
        Row(
            Modifier
                .fillMaxWidth()
                .padding(start = Skj.gutter - 6.dp, end = if (narrow) 16.dp else 24.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            if (narrow) MediaLogo(24.dp) else BrandWordmark(20.dp)
            capsule(Modifier.weight(1f, fill = false).padding(horizontal = 12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.97f),
                    contentColor = c.label,
                    shadowElevation = 6.dp,
                ) {
                    // Cast og favoritter i én kapsel, profilbildet for seg (iOS: ikonkapselen og profilbildet)
                    HeaderActions(navigator, Modifier.padding(horizontal = 4.dp), showAvatar = false)
                }
                Spacer(Modifier.width(if (narrow) 8.dp else 12.dp))
                ProfileMenuButton(navigator)
            }
        }
    }
}
