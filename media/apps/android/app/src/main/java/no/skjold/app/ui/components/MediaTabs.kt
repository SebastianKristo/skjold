package no.skjold.app.ui.components

import androidx.compose.foundation.border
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
        horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        labels.forEachIndexed { index, label ->
            val active = selected == index
            Text(label, color = color.copy(alpha = if (active) 1f else 0.83f),
                fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold,
                modifier = Modifier.clip(CircleShape)
                    .then(if (active) Modifier.border(1.dp, color.copy(alpha = 0.32f), CircleShape) else Modifier)
                    .selectable(active, role = Role.Tab) { onSelect(index) }
                    .padding(horizontal = 14.dp, vertical = 9.dp))
        }
    }
}
