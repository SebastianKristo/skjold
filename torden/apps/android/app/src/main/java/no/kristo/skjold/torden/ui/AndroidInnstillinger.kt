package no.kristo.skjold.torden.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.skjold.torden.data.Api
import no.kristo.skjold.torden.data.Torden
import java.net.HttpURLConnection
import java.net.URI
import java.io.ByteArrayOutputStream

private val ring = listOf(Color(0xFFF0C46A), Color(0xFFE0705A), Color(0xFFB04A9A), Color(0xFF7A8CFF), Color(0xFF5FB3A1))

/** Bare serverens virkelige Skjold Cloud-profil får den felles Skjold-ringen. */
@Composable
fun SkjoldProfilKnapp(apne: () -> Unit) {
    Box(Modifier.size(50.dp).clip(CircleShape).semantics { contentDescription = "Skjold-profil" }.trykk(apne), contentAlignment = Alignment.Center) {
        SkjoldAvatar(42)
    }
}

@Composable
private fun SkjoldAvatar(dp: Int) {
    val profil = Torden.oppstart
    val cloud = !Torden.erLokal && profil?.viaSkjold == true && profil.innlogget
    val url = profil?.brukerBilde?.takeIf { cloud }
    val bilde by produceState<Bitmap?>(null, url) {
        value = null
        if (!url.isNullOrBlank()) value = withContext(Dispatchers.IO) { lastBilde(url) }
    }
    Box(Modifier.size(dp.dp), contentAlignment = Alignment.Center) {
        if (cloud) Canvas(Modifier.matchParentSize()) {
            val strek = 2.5.dp.toPx()
            ring.forEachIndexed { i, c ->
                drawArc(c, -122.5f + 72f * i, 65f, false,
                    topLeft = androidx.compose.ui.geometry.Offset(strek, strek),
                    size = androidx.compose.ui.geometry.Size(size.width - 2 * strek, size.height - 2 * strek),
                    style = Stroke(strek))
            }
        }
        Box(Modifier.fillMaxSize().padding(if (cloud) 5.dp else 0.dp).clip(CircleShape).background(T.kontroll), contentAlignment = Alignment.Center) {
            val bitmap = bilde
            if (bitmap != null) Image(bitmap.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else if (!Torden.erLokal && profil?.innlogget == true && !profil.brukerNavn.isNullOrBlank()) {
                Text(profil.brukerNavn.trim().take(1).uppercase(), style = sora((dp * .38f).sp, FontWeight.SemiBold))
            } else SkjoldMerke((dp * .44f).dp)
        }
    }
}

private fun lastBilde(adresse: String): Bitmap? {
    var c: HttpURLConnection? = null
    return try {
        val u = URI(adresse)
        if (u.scheme != "https" || u.host.isNullOrBlank() || u.userInfo != null) return null
        c = u.toURL().openConnection() as HttpURLConnection
        c.instanceFollowRedirects = false; c.connectTimeout = 4000; c.readTimeout = 5000
        if (c.responseCode != 200 || c.contentType?.startsWith("image/") != true) return null
        val b = c.inputStream.use { inn ->
            val ut = ByteArrayOutputStream()
            val blokk = ByteArray(8192)
            while (true) {
                val n = inn.read(blokk); if (n < 0) break
                if (ut.size() + n > 2 * 1024 * 1024) return null
                ut.write(blokk, 0, n)
            }
            ut.toByteArray()
        }
        val maal = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, maal)
        if (maal.outWidth <= 0 || maal.outHeight <= 0 || maxOf(maal.outWidth, maal.outHeight) > 16000) return null
        val skala = Integer.highestOneBit(maxOf(1, maxOf(maal.outWidth, maal.outHeight) / 160))
        BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = skala })
    } catch (_: Exception) { null } finally { c?.disconnect() }
}

@Composable
fun AndroidInnstillinger(profilSide: Boolean, tilbake: () -> Unit, innstillinger: () -> Unit, rediger: () -> Unit, posisjon: () -> Unit) {
    val kontekst = LocalContext.current
    val scope = rememberCoroutineScope()
    var velger by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().background(T.bunn).statusBarsPadding().navigationBarsPadding()) {
        Box(Modifier.padding(12.dp)) { TonalKnapp(48.dp, "Tilbake", tilbake) { GlyfIkon(Glyf.HOYRE, 22.dp, rotasjon = 180f) } }
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(if (profilSide) "Skjold-profil" else "Innstillinger", style = sora(32.sp, FontWeight.SemiBold), modifier = Modifier.padding(vertical = 14.dp))
            if (profilSide) {
                Row(Modifier.fillMaxWidth().kort(radius = 26.dp).padding(16.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    SkjoldAvatar(58)
                    Column(Modifier.weight(1f)) {
                        Text(Torden.oppstart?.brukerNavn?.takeIf { !Torden.erLokal } ?: "Skjold Torden", style = sora(19.sp, FontWeight.SemiBold))
                        Text(if (Torden.erLokal) "Brukes uten server" else if (Torden.oppstart?.viaSkjold == true) "Skjold Cloud" else "Torden-server",
                            style = sora(13.sp, farge = T.dempet))
                    }
                }
                Innstilling("Innstillinger", "Vær, enheter og steder", innstillinger)
                GruppeTittel("Konto")
                if (Torden.erLokal) Innstilling("Logg inn med Skjold", "Synkroniser steder via din server") { Torden.tilInnlogging() }
                else {
                    Innstilling("Oppdater Torden-serveren", "Åpne Skjoldlab") {
                        scope.launch {
                            try {
                                val apps = Api.hentObjekt("/api/apps").getJSONArray("apps")
                                val lab = (0 until apps.length()).map { apps.getJSONObject(it) }.first { it.optString("id") == "lab" }.getString("url")
                                require(lab.startsWith("https://"))
                                val u = android.net.Uri.parse(lab).buildUpon().path("/oppdater/torden").clearQuery().fragment(null).build()
                                kontekst.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, u))
                            } catch (_: Exception) { Torden.vis("Kunne ikke åpne Skjoldlab.") }
                        }
                    }
                    Innstilling("Bytt server", null) { no.kristo.skjold.torden.data.Innloggingslag.byttServer() }
                    Innstilling("Logg ut", null) { no.kristo.skjold.torden.data.Innloggingslag.loggUt() }
                }
            } else {
                GruppeTittel("Generelt")
                Innstilling("Temperatur", if (Torden.fahrenheit) "Fahrenheit (°F)" else "Celsius (°C)") { velger = "temperatur" }
                Innstilling("Vindhastighet", if (Torden.kmt) "Kilometer i timen (km/t)" else "Meter per sekund (m/s)") { velger = "vind" }
                GruppeTittel("Steder")
                Row(Modifier.fillMaxWidth().heightIn(min = 72.dp), verticalAlignment = Alignment.CenterVertically) {
                    // Uten tillatelse står bryteren av, og teksten åpner systeminnstillingene.
                    val avslatt = Torden.posisjonAvslatt
                    Column(Modifier.weight(1f).then(if (avslatt) Modifier.trykk { apnePosisjonsinnstillinger(kontekst) } else Modifier)) {
                        Text("Min posisjon", style = sora(18.sp, FontWeight.Medium))
                        Text(if (avslatt) "Torden har ikke tilgang. Trykk for å åpne Innstillinger." else "Vis været der du befinner deg",
                            style = sora(13.sp, farge = T.dempet))
                    }
                    Switch(checked = Torden.posisjonPa && !avslatt, onCheckedChange = { posisjon() })
                }
                Innstilling("Rediger steder", "Endre rekkefølge og fjern steder", rediger)
                Innstilling("Oppdater været", null) { Torden.sider.forEach { Torden.hent(it, tving = true) } }
                GruppeTittel("Værsammendrag")
                Text(if (Torden.oppstart?.kiSammendrag == true && !Torden.erLokal) "KI via din Torden-server" else "Lokalt sammendrag av værdata. Ollama kan aktiveres på Torden-serveren.",
                    style = sora(14.sp, farge = T.dempet), modifier = Modifier.padding(vertical = 8.dp))
            }
            Spacer(Modifier.height(20.dp))
        }
    }
    if (velger.isNotEmpty()) {
        val temp = velger == "temperatur"
        AlertDialog(onDismissRequest = { velger = "" }, title = { Text(if (temp) "Temperatur" else "Vindhastighet") },
            text = { Column {
                val alternativer = if (temp) listOf("Celsius (°C)", "Fahrenheit (°F)") else listOf("Meter per sekund (m/s)", "Kilometer i timen (km/t)")
                alternativer.forEachIndexed { i, t ->
                    val valgt = (if (temp) Torden.fahrenheit else Torden.kmt) == (i == 1)
                    val velg = { if (temp) Torden.settFahrenheit(i == 1) else Torden.settKmt(i == 1); velger = "" }
                    Row(Modifier.fillMaxWidth().trykk(velg), verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(selected = valgt, onClick = velg)
                        Text(t)
                    }
                }
            } }, confirmButton = { TextButton(onClick = { velger = "" }) { Text("Lukk") } })
    }
}

@Composable private fun GruppeTittel(s: String) {
    Text(s, style = sora(14.sp, FontWeight.SemiBold, T.gullLys), modifier = Modifier.padding(top = 12.dp))
}

@Composable private fun Innstilling(navn: String, tekst: String?, handling: () -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).trykk(handling).heightIn(min = 64.dp).padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(navn, style = sora(18.sp, FontWeight.Medium))
            if (tekst != null) Text(tekst, style = sora(13.sp, farge = T.dempet))
        }
        GlyfIkon(Glyf.HOYRE, 15.dp, T.dempet)
    }
}
