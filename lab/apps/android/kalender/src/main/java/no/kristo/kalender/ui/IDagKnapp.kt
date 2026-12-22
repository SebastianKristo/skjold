package no.kristo.kalender.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import no.kristo.kalender.LocalK
import no.kristo.kalender.today
import java.time.LocalDate

@Composable
internal fun TodayButton(anchor: LocalDate, onClick: () -> Unit) {
    val k = LocalK.current
    val day by produceState(today()) {
        while (true) {
            delay(60_000)
            value = today()
        }
    }
    val active = anchor == day
    val shape = RoundedCornerShape(12.dp)
    Box(Modifier.size(48.dp).semantics { contentDescription = "I dag" }.tap("I dag", onClick = onClick),
        contentAlignment = Alignment.Center) {
        Box(Modifier.offset(x = 3.dp).size(40.dp).background(k.mut.copy(alpha = .25f), shape))
        Box(Modifier.size(44.dp).shadow(2.dp, shape)
            .background(if (active) todayBrush() else SolidColor(k.chip), shape),
            contentAlignment = Alignment.Center) {
            Tx(day.dayOfMonth.toString(), man(19.sp, FontWeight.ExtraBold, if (active) Color.White else k.ink))
        }
    }
}
