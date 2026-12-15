package no.kristo.skjold.ikoner

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Skjold-merkevaren: gull på nesten svart, Sora. */
private object Farge {
    val Bakgrunn = Color(0xFF0B0B0C)
    val Flate = Color(0xFF141416)
    val Tekst = Color(0xFFF2EFE8)
    val Dempet = Color(0xFF9B978E)
    val Gull = Color(0xFFD9A441)
}

private val Sora = FontFamily(
    Font(R.font.sora_regular, FontWeight.Normal),
    Font(R.font.sora_semibold, FontWeight.SemiBold),
)

/** Ett ikon i pakken: drawable-navnet, navnet folk ser og ressursen. */
data class Ikon(val navn: String, val tittel: String, val id: Int)

class MainActivity : ComponentActivity() {

    /** Launcheren ber om ett ikon (Nova, Lawnchair og andre: «Rediger» på et ikon). */
    private val velger: Boolean
        get() = intent?.action in setOf(
            "org.adw.launcher.icons.ACTION_PICK_ICON",
            Intent.ACTION_GET_CONTENT,
            Intent.ACTION_PICK,
        )

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val ikoner = lesIkoner()
        setContent {
            Skjerm(
                ikoner = ikoner,
                velger = velger,
                onVelg = { ikon -> if (velger) svar(ikon) },
                onBruk = { bruk() },
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    /** Lista lages av ikoner/lag.mjs (res/values/ikoner.xml), i samme rekkefølge som drawable.xml. */
    private fun lesIkoner(): List<Ikon> {
        val navn = resources.getStringArray(R.array.ikon_navn)
        val titler = resources.getStringArray(R.array.ikon_titler)
        return navn.mapIndexedNotNull { i, n ->
            @Suppress("DiscouragedApi")
            val id = resources.getIdentifier(n, "drawable", packageName)
            if (id == 0) null else Ikon(n, titler.getOrElse(i) { n }, id)
        }
    }

    /** Gir ikonet tilbake til launcheren som spurte. */
    private fun svar(ikon: Ikon) {
        val svar = Intent()
        val bilde = BitmapFactory.decodeResource(resources, ikon.id)
        if (bilde != null) svar.putExtra("icon", bilde)
        svar.putExtra("android.intent.extra.shortcut.ICON_RESOURCE", Intent.ShortcutIconResource.fromContext(this, ikon.id))
        svar.data = Uri.parse("android.resource://$packageName/${ikon.id}")
        svar.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        setResult(Activity.RESULT_OK, svar)
        finish()
    }

    /** Prøver Nova, Lawnchair og Smart Launcher. Gir false hvis ingen av dem kunne ta imot. */
    private fun bruk(): Boolean {
        val pakke = packageName
        val forsok = listOf(
            Intent("com.teslacoilsw.launcher.APPLY_ICON_THEME")
                .setPackage("com.teslacoilsw.launcher")
                .putExtra("com.teslacoilsw.launcher.extra.ICON_THEME_TYPE", "GO")
                .putExtra("com.teslacoilsw.launcher.extra.ICON_THEME_PACKAGE", pakke),
            Intent("app.lawnchair.APPLY_ICONS").setPackage("app.lawnchair").putExtra("packageName", pakke),
            Intent("ch.deletescape.lawnchair.APPLY_ICONS").putExtra("packageName", pakke),
            Intent("ginlemon.smartlauncher.setGSLTHEME").putExtra("package", pakke),
        )
        for (i in forsok) {
            try {
                startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (e: ActivityNotFoundException) {
                continue
            } catch (e: SecurityException) {
                continue
            }
        }
        return false
    }
}

@Composable
private fun Skjerm(ikoner: List<Ikon>, velger: Boolean, onVelg: (Ikon) -> Unit, onBruk: () -> Boolean) {
    var visHjelp by remember { mutableStateOf(false) }
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 96.dp),
        modifier = Modifier
            .fillMaxSize()
            .background(Farge.Bakgrunn)
            .safeDrawingPadding(),
        contentPadding = PaddingValues(16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column(Modifier.padding(bottom = 12.dp)) {
                Text(
                    "SKJOLD",
                    style = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, letterSpacing = 3.sp, color = Farge.Gull),
                )
                Text(
                    if (velger) "Velg et ikon" else "Ikoner",
                    style = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, color = Farge.Tekst),
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "${ikoner.size} ikoner for Skjold-appene, tegnet i en enkel, flat stil.",
                    style = TextStyle(fontFamily = Sora, fontSize = 14.sp, lineHeight = 20.sp, color = Farge.Dempet),
                )
                if (!velger) {
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = { if (!onBruk()) visHjelp = true },
                        colors = ButtonDefaults.buttonColors(containerColor = Farge.Gull, contentColor = Farge.Bakgrunn),
                        shape = RoundedCornerShape(50),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Bruk i launcher", style = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 15.sp))
                    }
                }
            }
        }
        items(ikoner, key = { it.navn }) { ikon ->
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .clip(RoundedCornerShape(16.dp))
                    .background(Farge.Flate)
                    .clickable { onVelg(ikon) }
                    .padding(vertical = 12.dp, horizontal = 6.dp),
            ) {
                Image(painterResource(ikon.id), contentDescription = ikon.tittel, modifier = Modifier.size(56.dp))
                Spacer(Modifier.height(8.dp))
                Text(
                    ikon.tittel.removePrefix("Skjold "),
                    style = TextStyle(fontFamily = Sora, fontSize = 12.sp, color = Farge.Tekst),
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
    if (visHjelp) {
        AlertDialog(
            onDismissRequest = { visHjelp = false },
            confirmButton = { TextButton(onClick = { visHjelp = false }) { Text("OK", color = Farge.Gull) } },
            title = { Text("Velg pakken i launcheren", fontFamily = Sora) },
            text = {
                Text(
                    "Fant ingen launcher som kan ta imot pakken direkte.\n\n" +
                        "Lawnchair: Innstillinger → Utseende → Ikonstil → Skjold Ikoner.\n" +
                        "Nova: Nova-innstillinger → Utseende → Ikonstil → Ikontema.\n" +
                        "Niagara og Smart Launcher: Innstillinger → Ikonpakke.\n\n" +
                        "Ett og ett ikon: hold på ikonet → Rediger → Skjold Ikoner.",
                    fontFamily = Sora,
                )
            },
            containerColor = Farge.Flate,
            titleContentColor = Farge.Tekst,
            textContentColor = Farge.Dempet,
        )
    }
}
