package no.skjold.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text

/** One entry in the side menu. [section] = small heading shown above it when the menu is open. */
data class TvMenuEntry(
    val key: String,
    val label: String,
    val icon: ImageVector? = null,
    val section: String? = null,
    /** Custom leading content (the profile avatar) instead of [icon]. */
    val leading: (@Composable (Boolean) -> Unit)? = null,
    val onClick: () -> Unit,
)

/**
 * Skjold's collapsible side menu for TV (NavigationDrawer pattern, own look): a slim translucent pill of icons on the
 * left that opens into a glass panel with labels when it gets focus. Content fills the whole screen underneath;
 * ← from the leftmost card enters the menu (on the selected entry), → returns to the last focused card.
 *
 * @param menuFocus attach-point for «Back → open the menu» (focuses the selected entry).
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
    // Menyen åpnes med en myk fjær; dimmingen og etikettene toner i takt med den.
    val scrim by animateFloatAsState(if (open) 1f else 0f, if (open) Motion.enter() else Motion.exit(), label = "menu-scrim")
    // Entering the menu (← from the content) always lands on the selected entry.
    LaunchedEffect(open) {
        if (open) runCatching { menuFocus.requestFocus() }
    }

    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize()) { content() }

        // Dim the content while the menu is open.
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = scrim }
                .background(Brush.horizontalGradient(0f to Color.Black.copy(alpha = 0.85f), 0.45f to Color.Black.copy(alpha = 0.45f), 1f to Color.Transparent)),
        )

        val shape = RoundedCornerShape(28.dp)
        Column(
            Modifier
                .align(Alignment.CenterStart)
                .padding(start = 16.dp, top = 24.dp, bottom = 24.dp)
                .then(if (open) Modifier.fillMaxHeight() else Modifier)
                .animateContentSize(Motion.spring())
                .width(if (open) 272.dp else 56.dp)
                .background(if (open) TvColors.panel else TvColors.chip, shape)
                .border(1.dp, TvColors.panelBorder, shape)
                .padding(vertical = 10.dp, horizontal = 6.dp)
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
            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
        ) {
            entries.forEachIndexed { index, entry ->
                if (entry.section != null) {
                    if (open && entry.section.isNotBlank()) {
                        Text(
                            entry.section.uppercase(),
                            style = MaterialTheme.typography.labelSmall,
                            color = TvColors.secondaryLabel,
                            modifier = Modifier.padding(start = 14.dp, top = 12.dp, bottom = 4.dp),
                        )
                    } else {
                        Box(Modifier.padding(vertical = 6.dp, horizontal = 10.dp).fillMaxWidth().height(1.dp).background(TvColors.separator))
                    }
                }
                val selected = entry.key == selectedKey
                TvMenuItem(
                    entry = entry,
                    open = open,
                    selected = selected,
                    modifier = Modifier
                        .then(if (selected) Modifier.focusRequester(menuFocus) else Modifier)
                        .focusProperties {
                            if (index == 0) up = FocusRequester.Cancel
                            if (index == entries.lastIndex) down = FocusRequester.Cancel
                        },
                )
            }
        }
    }
}

@Composable
private fun TvMenuItem(entry: TvMenuEntry, open: Boolean, selected: Boolean, modifier: Modifier = Modifier) {
    var focused by remember { mutableStateOf(false) }
    Surface(
        onClick = entry.onClick,
        modifier = modifier
            .fillMaxWidth()
            .height(if (entry.leading != null) 52.dp else 44.dp)
            .onFocusChanged { focused = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Color.White.copy(alpha = 0.14f) else Color.Transparent,
            contentColor = if (selected) TvColors.label else TvColors.label.copy(alpha = 0.78f),
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.dp, Color.Transparent), shape = CircleShape),
        ),
    ) {
        Row(
            Modifier
                .fillMaxSize()
                .padding(start = if (entry.leading != null) 4.dp else 10.dp, end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (entry.leading != null) {
                entry.leading.invoke(focused)
            } else if (entry.icon != null) {
                TvIcon(entry.icon, if (selected && !focused) TvColors.accentLight else LocalContentColor.current, Modifier.size(24.dp))
            }
            AnimatedVisibility(
                visible = open,
                enter = fadeIn(Motion.enter(delayMillis = 60)) + slideInHorizontally(Motion.enter(delayMillis = 60)) { -it / 6 },
                exit = fadeOut(tween(Motion.MICRO - 60, easing = Motion.EaseIn)),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Spacer(Modifier.width(14.dp))
                    Text(
                        entry.label,
                        style = if (entry.leading != null) MaterialTheme.typography.titleSmall else MaterialTheme.typography.titleMedium,
                        color = LocalContentColor.current,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
