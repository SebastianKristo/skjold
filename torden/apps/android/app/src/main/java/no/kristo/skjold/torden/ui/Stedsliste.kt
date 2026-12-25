package no.kristo.skjold.torden.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.FloatingActionButton
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.zIndex
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.delay
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.TordenFeil

/* ---------------- Skjold Torden: stedslista ----------------
   «Vær» øverst med menyen, ett kort per sted med en liten himmel bak (navn, klokka, værtekst, temperatur og H/L), og
   søkefeltet nederst for å legge til steder (TVStedsliste.swift). Menyen har redigering, °C/°F, m/s eller km/t,
   Min posisjon, Bytt server og Logg ut. */

/** Åpner appens side i systeminnstillingene, der tillatelsen til posisjon endres. */
fun apnePosisjonsinnstillinger(c: Context) {
    val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.packageName, null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { c.startActivity(i) }.onFailure { Torden.vis("Fikk ikke åpnet Innstillinger.") }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Stedsliste(lukk: () -> Unit, apne: (String) -> Unit, smal: Boolean = false, valgt: String? = null) {
    val kontekst = LocalContext.current
    val fokus = LocalFocusManager.current
    var sok by remember { mutableStateOf("") }
    var sokApen by remember { mutableStateOf(false) }
    val sokFokus = remember { FocusRequester() }
    var treff by remember { mutableStateOf<List<Sted>>(emptyList()) }
    var soker by remember { mutableStateOf(false) }
    var sokFeil by remember { mutableStateOf<String?>(null) }
    var rediger by remember { mutableStateOf(false) }
    var side by remember { mutableStateOf("steder") }

    val tillatelse = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) Torden.settPosisjon(true, kontekst) else {
            // Etter gjentatte avslag viser ikke Android dialogen igjen. Raden i lista åpner Innstillinger.
            Torden.posisjonAvslatt = true
            Torden.vis("Appen fikk ikke lov til å bruke posisjonen.")
        }
    }
    fun slaPaPosisjon() {
        val har = ContextCompat.checkSelfPermission(kontekst, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (har) Torden.settPosisjon(true, kontekst) else tillatelse.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
    }

    LaunchedEffect(sok) {
        val q = sok.trim()
        if (q.length < 2) { treff = emptyList(); sokFeil = null; soker = false; return@LaunchedEffect }
        delay(350)
        soker = true
        try {
            treff = Torden.sok(q)
            sokFeil = if (treff.isEmpty()) "Fant ingen steder som heter «$q»." else null
        } catch (e: TordenFeil) {
            sokFeil = e.melding
        }
        soker = false
    }

    LaunchedEffect(sokApen, side) { if (sokApen && side == "steder") sokFokus.requestFocus() }
    BackHandler(enabled = !smal || sokApen || rediger || side != "steder") {
        when {
            side != "steder" -> side = "steder"
            sokApen -> { sok = ""; sokApen = false; fokus.clearFocus() }
            rediger -> rediger = false
            else -> lukk()
        }
    }

    if (side != "steder") {
        AndroidInnstillinger(side == "profil", { side = "steder" }, { side = "innstillinger" },
            { side = "steder"; rediger = true }, {
                if (Torden.posisjonPa && !Torden.posisjonAvslatt) Torden.settPosisjon(false, kontekst) else slaPaPosisjon()
            })
        return
    }

    Box(Modifier.fillMaxSize().background(T.bunn)) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Torden", style = sora(if (smal) 30.sp else 36.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
                if (rediger) {
                    Box(Modifier.height(40.dp).tonalFlate(CircleShape).trykk { rediger = false }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                        Text("Ferdig", style = sora(15.sp, FontWeight.SemiBold))
                    }
                } else {
                    TonalKnapp(44.dp, "Innstillinger", { side = "innstillinger" }) { GlyfIkon(Glyf.PRIKKER, 20.dp) }
                    Spacer(Modifier.width(6.dp))
                    SkjoldProfilKnapp { side = "profil" }
                    // I den brede visningen står lista fast ved siden av værsiden, uten lukkeknapp.
                    if (!smal) {
                        Spacer(Modifier.width(8.dp))
                        TonalKnapp(44.dp, "Lukk lista", lukk) { Text("✕", style = sora(16.sp, FontWeight.SemiBold)) }
                    }
                }
            }

            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (sok.trim().length >= 2) {
                    Treffliste(treff, soker, sokFeil) { s ->
                        fokus.clearFocus()
                        val finnes = Torden.steder.firstOrNull { it.lat != null && s.lat != null && kotlin.math.abs(it.lat - s.lat) < 0.01 && kotlin.math.abs((it.lon ?: 0.0) - (s.lon ?: 0.0)) < 0.01 }
                        sok = ""; sokApen = false
                        if (finnes != null) apne(finnes.id) else Torden.leggTil(s) { id -> if (id != null) apne(id) }
                    }
                } else {
                    LazyColumn(
                        Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 18.dp, bottom = if (sokApen) 12.dp else 92.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        if (Torden.posisjonAvslatt && !rediger) item("posisjon-av") {
                            Row(
                                Modifier.widthIn(max = 640.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color.White.copy(alpha = 0.07f))
                                    .trykk { apnePosisjonsinnstillinger(kontekst) }.padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                GlyfIkon(Glyf.POSISJON, 18.dp, T.gullLys)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text("Posisjon er slått av", style = sora(16.sp, FontWeight.SemiBold))
                                    Text("Gi Torden tilgang for å se været der du er. Trykk for å åpne Innstillinger.", style = sora(13.sp, farge = T.dempet))
                                }
                            }
                        } else if (!Torden.posisjonPa && !rediger) item("posisjon") {
                            Row(
                                Modifier.widthIn(max = 640.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color.White.copy(alpha = 0.07f))
                                    .trykk { slaPaPosisjon() }.padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                GlyfIkon(Glyf.POSISJON, 18.dp, T.gullLys)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text("Vis været der du er", style = sora(16.sp, FontWeight.SemiBold))
                                    Text("Slå på Min posisjon", style = sora(13.sp, farge = T.dempet))
                                }
                            }
                        }
                        if (Torden.sider.any { it.id == Sted.GPS }) item("posisjon-tittel") {
                            StedsGruppe("Min posisjon", Glyf.POSISJON)
                        }
                        items(Torden.sider.filter { it.id == Sted.GPS }, key = { it.id }) { s ->
                            StedKort(s, rediger, smal, (valgt ?: Torden.valgt) == s.id, Modifier.widthIn(max = 640.dp).fillMaxWidth().animateItem()) { apne(s.id) }
                        }
                        if (Torden.sider.any { it.id != Sted.GPS }) item("steder-tittel") {
                            StedsGruppe("Lagrede steder", Glyf.KART)
                        }
                        items(Torden.sider.filter { it.id != Sted.GPS }, key = { it.id }) { s ->
                            StedKort(s, rediger, smal, (valgt ?: Torden.valgt) == s.id, Modifier.widthIn(max = 640.dp).fillMaxWidth().animateItem()) { apne(s.id) }
                        }
                        if (Torden.steder.isEmpty()) item("tom") {
                            Text("Søk etter et sted for å legge det til.", style = sora(15.sp, farge = T.dempet), modifier = Modifier.padding(24.dp))
                        }
                        item("kilde") {
                            Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo.", style = sora(12.sp, farge = T.svak), modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                }
                if (!sokApen) FloatingActionButton(
                    onClick = { sokApen = true },
                    shape = RoundedCornerShape(22.dp), containerColor = T.gullLys, contentColor = T.paGull,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(18.dp).size(64.dp)
                        .semantics { contentDescription = "Søk etter nye steder" },
                ) { GlyfIkon(Glyf.SOK, 28.dp, T.paGull) }
            }
            if (sokApen) Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp).height(50.dp).tonalFlate(RoundedCornerShape(25.dp))
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                GlyfIkon(Glyf.SOK, 20.dp, T.dempet)
                Spacer(Modifier.width(10.dp))
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (sok.isEmpty()) Text("Søk etter et sted", style = sora(16.sp, farge = T.svak))
                    BasicTextField(
                        value = sok, onValueChange = { sok = it }, singleLine = true,
                        textStyle = sora(16.sp), cursorBrush = SolidColor(T.gullLys),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        modifier = Modifier.fillMaxWidth().focusRequester(sokFokus),
                    )
                }
                TonalKnapp(48.dp, "Lukk søk", { sok = ""; sokApen = false; fokus.clearFocus() }) { GlyfIkon(Glyf.KRYSS, 14.dp) }
            }
        }
    }
}

@Composable
private fun StedsGruppe(tittel: String, ikon: Glyf) {
    Row(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(start = 8.dp, top = 8.dp, bottom = 3.dp),
        horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically) {
        GlyfIkon(ikon, 20.dp, T.dempet)
        Text(tittel, style = sora(16.sp, FontWeight.SemiBold, T.dempet))
    }
}

@Composable
private fun Treffliste(treff: List<Sted>, soker: Boolean, feil: String?, velg: (Sted) -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp)) {
        if (soker && treff.isEmpty()) item { CircularProgressIndicator(Modifier.padding(24.dp).size(28.dp), color = Color.White) }
        feil?.let { f -> item { Text(f, style = sora(15.sp, farge = T.dempet), modifier = Modifier.padding(8.dp)) } }
        items(treff) { s ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp).heightIn(min = 64.dp).kort(radius = 24.dp)
                .trykk { velg(s) }.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                FeltIkon(Glyf.POSISJON, T.gullLys, 38.dp)
                Column(Modifier.weight(1f)) {
                    Text(s.navn, style = sora(17.sp, FontWeight.SemiBold))
                    if (s.region.isNotEmpty()) Text(s.region, style = sora(13.sp, farge = T.dempet), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Chevron()
            }
        }
    }
}

@Composable
private fun StedKort(s: Sted, rediger: Boolean, smal: Boolean, valgt: Boolean, modifier: Modifier, apne: () -> Unit) {
    val w = Torden.vaer[s.id]
    LaunchedEffect(s.id) { Torden.hent(s) }
    val form = RoundedCornerShape(25.dp)
    val varsler = no.kristo.skjold.torden.data.Ekstra.aktive(w?.lat ?: s.lat, w?.lon ?: s.lon)
    // Dra for å flytte (mens lista redigeres): bruk faktisk korthøyde, også med større tekst.
    var dra by remember { mutableStateOf(0f) }
    val tetthet = androidx.compose.ui.platform.LocalDensity.current.density
    var steg by remember(tetthet) { mutableStateOf(106f * tetthet) }
    Row(modifier.onSizeChanged { steg = it.height + 10f * tetthet }.graphicsLayer { translationY = dra }
        .zIndex(if (dra != 0f) 1f else 0f), verticalAlignment = Alignment.CenterVertically) {
        if (rediger && s.id != Sted.GPS) {
            Box(Modifier.size(32.dp).background(T.rod, CircleShape).trykk { Torden.fjern(s) }, contentAlignment = Alignment.Center) {
                Text("−", style = sora(18.sp, FontWeight.SemiBold))
            }
            Spacer(Modifier.width(10.dp))
        }
        Row(Modifier.weight(1f).heightIn(min = 100.dp).valgtRamme(valgt, 25.dp).clip(form)
            .background(if (varsler.isNotEmpty()) T.fareTone else if (valgt) T.skyTone else T.kort, form).trykk { if (!rediger) apne() }.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!rediger) {
                Box(Modifier.size(if (smal) 47.dp else 60.dp).background(T.kortMork, RoundedCornerShape(18.dp)), contentAlignment = Alignment.Center) {
                    w?.let { AnimertSymbol(it.code, it.isDay, if (smal) 29.dp else 36.dp) } ?: GlyfIkon(Glyf.SKY, 28.dp, T.svak)
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(if (s.id == Sted.GPS) s.navn else w?.stedNavn ?: s.navn, style = sora(17.sp, FontWeight.SemiBold),
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(w?.let { F.beskrivelse(it.code) } ?: "Henter været …", style = sora(13.sp, farge = T.dempet),
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (w != null) Text("H ${F.gradValgfri(w.hi)} · L ${F.gradValgfri(w.lo)}", style = sora(12.sp, farge = T.dempet))
                if (s.id != Sted.GPS && !rediger) Text(F.klokkeNaa(), style = sora(11.sp, farge = T.dempet))
                varsler.firstOrNull()?.let { v ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        FareTrekant(Fare.farge(v.nivaa), 12.dp)
                        Text("Farevarsel", style = sora(12.sp, FontWeight.SemiBold, Fare.farge(v.nivaa)))
                    }
                }
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(w?.let { F.grad(it.temp) } ?: "–", style = sora(30.sp, FontWeight.SemiBold))
            }
        }
        if (rediger && s.id != Sted.GPS) {
            Spacer(Modifier.width(8.dp))
            // Håndtaket: dra opp eller ned. Pilene gjør det samme med trykk.
            Column(
                Modifier.pointerInput(s.id) {
                    detectDragGestures(
                        onDrag = { e, d ->
                            e.consume()
                            dra += d.y
                            if (dra > steg / 2) { Torden.flytt(s, opp = false); dra -= steg }
                            if (dra < -steg / 2) { Torden.flytt(s, opp = true); dra += steg }
                        },
                        onDragEnd = { dra = 0f }, onDragCancel = { dra = 0f },
                    )
                },
                verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(Modifier.size(34.dp).tonalFlate(CircleShape).trykk { Torden.flytt(s, opp = true) }, contentAlignment = Alignment.Center) { Text("▲", style = sora(12.sp)) }
                Text("≡", style = sora(18.sp, FontWeight.SemiBold, T.dempet))
                Box(Modifier.size(34.dp).tonalFlate(CircleShape).trykk { Torden.flytt(s, opp = false) }, contentAlignment = Alignment.Center) { Text("▼", style = sora(12.sp)) }
            }
        }
    }
}
