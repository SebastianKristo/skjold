package no.skjold.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.ui.Alignment
import no.skjold.app.nav.navigationAccent
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.theme.Skj

@Composable
fun MediaTabs(labels: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val color = Skj.colors.label
    Row(modifier.horizontalScroll(rememberScrollState()).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(20.dp)) {
        labels.forEachIndexed { index, label ->
            val active = selected == index
            Column(Modifier.width(IntrinsicSize.Max).widthIn(min = 48.dp)
                .selectable(active, role = Role.Tab) { onSelect(index) },
                horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.heightIn(min = 45.dp), contentAlignment = Alignment.Center) {
                    Text(label, color = if (active) color else Skj.colors.secondaryLabel,
                        fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
                }
                val accent = if (Skj.tablet) navigationAccent() else Skj.colors.accent
                Spacer(Modifier.fillMaxWidth().height(3.dp).clip(CircleShape)
                    .then(if (active) Modifier.background(accent) else Modifier))
            }
        }
    }
}
