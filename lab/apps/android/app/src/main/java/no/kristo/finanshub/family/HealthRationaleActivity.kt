package no.kristo.finanshub.family

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.finanshub.ui.designsystem.HomelabType
import no.kristo.finanshub.ui.designsystem.DsPalette

/** Health Connect viser denne når brukeren spør hvorfor FinansHub vil lese helsedata. */
class HealthRationaleActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            // Prompt 85: kant-til-kant er påtvunget fra Android 15 – hold innholdet unna systemfeltene, og la siden rulle så
            // «Lukk» kan nås med stor skrift.
            Column(Modifier.fillMaxSize().background(DsPalette.PapirLys.surface).systemBarsPadding().verticalScroll(rememberScrollState()).padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Spacer(Modifier.height(40.dp))
                Text("Helse i Skjoldlab", color = DsPalette.PapirLys.textPrimary, fontSize = HomelabType.title2.fontSize, fontWeight = FontWeight.Medium)
                Text(
                    "Skjoldlab leser bare de typene du slår på under Innstillinger → Husstand → Helse og posisjon: skritt, puls og hvilepuls, " +
                        "søvn, og aktivitet og trening (aktive kalorier og treningsøkter), for i dag og de siste 7 dagene. Et sammendrag sendes " +
                        "til din egen Skjoldlab-server hvert 15. minutt, og vises bare for familien på serveren. Ingenting sendes til andre. " +
                        "Slår du av «Del helsedata», stopper synken og serveren sletter helsedataene dine.",
                    color = DsPalette.PapirLys.textPrimary, fontSize = HomelabType.callout.fontSize,
                )
                Button(onClick = { finish() }) { Text("Lukk") }
            }
        }
    }
}
