package no.skjold.app.nav

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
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
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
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

/** Høyden på den flytende navigasjonslinjen på telefon (Material 3 Expressive: 64). */
val PhoneBarHeight = 64.dp

/** Avstanden fra linjen til systemlinjen under. */
val PhoneBarBottomMargin = 8.dp

/**
 * Telefon (iOS: den flytende fanelinjen i Liquid Glass på iPhone): en flytende, avrundet Material 3 Expressive-linje
 * (egen rad i Material 3 Expressive-stil) med de fem fanene, og en egen søkeknapp til høyre. Når siden rulles nedover krymper linjen til
 * én rund knapp med fanen du står på (trykk for å få den tilbake), som på iPhone; søkeknappen blir stående.
 */
@Composable
fun PhoneNavBar(
    tabs: List<NavTab>,
    selected: String,
    collapsed: Boolean,
    onExpand: () -> Unit,
    onTab: (NavTab) -> Unit,
    onSearch: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = Skj.colors
    val container = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.97f)
    Row(
        modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = 16.dp, end = 16.dp, bottom = PhoneBarBottomMargin),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            AnimatedContent(
                targetState = collapsed,
                transitionSpec = {
                    (fadeIn(tween(220)) + scaleIn(tween(260), initialScale = 0.9f)) togetherWith fadeOut(tween(140)) using
                        SizeTransform(clip = false)
                },
                contentAlignment = Alignment.CenterStart,
                label = "fanelinje",
            ) { small ->
                if (small) {
                    val tab = tabs.firstOrNull { it.route == selected } ?: tabs.first()
                    Surface(
                        onClick = onExpand,
                        shape = CircleShape,
                        color = container,
                        shadowElevation = 8.dp,
                        modifier = Modifier
                            .size(PhoneBarHeight)
                            .semantics { contentDescription = "${tab.label}. Vis fanene" },
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(tab.icon, null, tint = SkjoldYellow.highlight, modifier = Modifier.size(26.dp))
                        }
                    }
                } else {
                    Surface(
                        shape = CircleShape,
                        color = container,
                        contentColor = c.label,
                        shadowElevation = 8.dp,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        // Egen rad i stedet for ShortNavigationBar: på telefonen viste den bare «Hjem» (de andre fanene
                        // forsvant). Samme utseende: ikon i en tonal pille når fanen er valgt, og teksten under.
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .height(PhoneBarHeight)
                                .padding(horizontal = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            tabs.forEach { tab ->
                                PhoneBarItem(tab, tab.route == selected, Modifier.weight(1f)) { onTab(tab) }
                            }
                        }
                    }
                }
            }
        }
        // Søk: en egen rund knapp ved siden av fanelinjen, som på iPhone (iOS 26)
        FloatingActionButton(
            onClick = onSearch,
            shape = CircleShape,
            containerColor = container,
            contentColor = c.label,
            elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 6.dp, pressedElevation = 8.dp),
            modifier = Modifier.size(PhoneBarHeight),
        ) {
            Icon(Icons.Rounded.Search, contentDescription = "Søk", modifier = Modifier.size(26.dp))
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

/** Én fane i telefonlinjen: ikonet i en tonal pille når fanen er valgt (gult), teksten under. */
@Composable
private fun PhoneBarItem(tab: NavTab, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val c = Skj.colors
    val tint = if (selected) SkjoldYellow.highlight else c.label
    val pill by animateColorAsState(
        if (selected) c.label.copy(alpha = if (c.isDark) 0.12f else 0.08f) else Color.Transparent,
        label = "fanepille",
    )
    Column(
        modifier
            .fillMaxHeight()
            .clip(RoundedCornerShape(20.dp))
            .selectable(selected = selected, role = Role.Tab, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            Modifier
                .size(width = 52.dp, height = 30.dp)
                .clip(CircleShape)
                .background(pill),
            contentAlignment = Alignment.Center,
        ) {
            Icon(tab.icon, contentDescription = null, tint = tint, modifier = Modifier.size(24.dp))
        }
        Spacer(Modifier.height(3.dp))
        BarLabel(tab.label, tint)
    }
}

/** Etiketten under ikonet: én linje, litt mindre når den ikke får plass. */
@Composable
private fun BarLabel(text: String, color: Color) {
    val base = LocalTextStyle.current
    var size by remember(text) { mutableStateOf(12f) }
    Text(
        text,
        color = color,
        maxLines = 1,
        softWrap = false,
        overflow = if (size > 9f) TextOverflow.Clip else TextOverflow.Ellipsis,
        style = base.copy(fontSize = size.sp, letterSpacing = 0.sp, fontWeight = FontWeight.Medium),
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
