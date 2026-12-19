package no.kristo.skjold.torden.ui

import android.Manifest
import android.content.pm.PackageManager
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
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Api
import kotlinx.coroutines.delay
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.TordenFeil

/* ---------------- Skjold Torden: stedslista ----------------
   «Vær» øverst med menyen, ett kort per sted med en liten himmel bak (navn, klokka, værtekst, temperatur og H/L), og
   søkefeltet nederst for å legge til steder (TVStedsliste.swift). Menyen har redigering, °C/°F, m/s eller km/t,
   Min posisjon, Bytt server og Logg ut. */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Stedsliste(lukk: () -> Unit, apne: (String) -> Unit, smal: Boolean = false, valgt: String? = null) {
    val omfang = rememberCoroutineScope()
    val kontekst = LocalContext.current
    val fokus = LocalFocusManager.current
    var sok by remember { mutableStateOf("") }
    var sokApen by remember { mutableStateOf(false) }
    val sokFokus = remember { FocusRequester() }
    var treff by remember { mutableStateOf<List<Sted>>(emptyList()) }
    var soker by remember { mutableStateOf(false) }
    var sokFeil by remember { mutableStateOf<String?>(null) }
    var rediger by remember { mutableStateOf(false) }
    var meny by remember { mutableStateOf(false) }

    val tillatelse = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) Torden.settPosisjon(true, kontekst) else Torden.vis("Appen fikk ikke lov til å bruke posisjonen.")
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

    LaunchedEffect(sokApen) { if (sokApen) sokFokus.requestFocus() }
    BackHandler(enabled = !smal || sokApen || rediger) {
        when {
            sokApen -> { sok = ""; sokApen = false; fokus.clearFocus() }
            rediger -> rediger = false
            else -> lukk()
        }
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
                    Box {
                        TonalKnapp(44.dp, "Meny", { meny = true }) { Text("•••", style = sora(14.sp, FontWeight.SemiBold)) }
                        if (meny) ModalBottomSheet(
                            onDismissRequest = { meny = false },
                            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                            containerColor = T.ark, contentColor = Color.White,
                        ) {
                            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)
                                .navigationBarsPadding().padding(bottom = 20.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Innstillinger", style = sora(24.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
                                    LukkKnapp { meny = false }
                                }
                                MenyGruppe("Steder") {
                                    MenyValg("Rediger lista", Glyf.LISTE) { meny = false; rediger = true }
                                    MenyValg("Min posisjon", Glyf.POSISJON, valgt = Torden.posisjonPa) {
                                        meny = false
                                        if (Torden.posisjonPa) Torden.settPosisjon(false, kontekst) else slaPaPosisjon()
                                    }
                                    MenyValg("Oppdater været", Glyf.KLOKKE) {
                                        meny = false
                                        Torden.sider.forEach { Torden.hent(it, tving = true) }
                                    }
                                }
                                MenyGruppe("Måleenheter") {
                                    MenyValg("Celsius", Glyf.TERMOMETER, valgt = !Torden.fahrenheit) { Torden.settFahrenheit(false) }
                                    MenyValg("Fahrenheit", Glyf.TERMOMETER, valgt = Torden.fahrenheit) { Torden.settFahrenheit(true) }
                                    HorizontalDivider(color = T.linje, modifier = Modifier.padding(horizontal = 12.dp))
                                    MenyValg("m/s", Glyf.VIND, valgt = !Torden.kmt) { Torden.settKmt(false) }
                                    MenyValg("km/t", Glyf.VIND, valgt = Torden.kmt) { Torden.settKmt(true) }
                                }
                                MenyGruppe("Skjold-konto") {
                                    Text(if (Torden.erLokal) "Bruker Torden uten server" else "Tilkoblet Torden-server",
                                        style = sora(13.sp, farge = T.dempet), modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp))
                                    if (Torden.erLokal) {
                                        MenyValg("Logg inn med Skjold", Glyf.HOYRE) { meny = false; Torden.tilInnlogging() }
                                    } else {
                                        MenyValg("Oppdater Torden-serveren", Glyf.KLOKKE) {
                                            meny = false
                                            omfang.launch {
                                                try {
                                                    val apps = Api.hentObjekt("/api/apps").getJSONArray("apps")
                                                    val lab = (0 until apps.length()).map { apps.getJSONObject(it) }
                                                        .first { it.optString("id") == "lab" }.getString("url")
                                                    require(lab.startsWith("https://"))
                                                    val side = android.net.Uri.parse(lab).buildUpon().path("/oppdater/torden").clearQuery().fragment(null).build()
                                                    kontekst.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, side))
                                                } catch (_: Exception) {
                                                    android.widget.Toast.makeText(kontekst, "Kunne ikke åpne Skjoldlab", android.widget.Toast.LENGTH_LONG).show()
                                                }
                                            }
                                        }
                                        MenyValg("Bytt server", Glyf.TIL_TOPPEN) { meny = false; Torden.byttServer() }
                                        MenyValg("Logg ut", Glyf.KRYSS, farge = T.rod) { meny = false; Torden.loggUt() }
                                    }
                                }
                            }
                        }
                    }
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
                        Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        if (!Torden.posisjonPa && !rediger) item("posisjon") {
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
                            Text("Min posisjon", style = sora(13.sp, FontWeight.SemiBold, T.dempet),
                                modifier = Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(start = 8.dp))
                        }
                        items(Torden.sider.filter { it.id == Sted.GPS }, key = { it.id }) { s ->
                            StedKort(s, rediger, smal, valgt == s.id, Modifier.widthIn(max = 640.dp).fillMaxWidth().animateItem()) { apne(s.id) }
                        }
                        if (Torden.sider.any { it.id != Sted.GPS }) item("steder-tittel") {
                            Text("Lagrede steder", style = sora(13.sp, FontWeight.SemiBold, T.dempet),
                                modifier = Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(start = 8.dp, top = 6.dp))
                        }
                        items(Torden.sider.filter { it.id != Sted.GPS }, key = { it.id }) { s ->
                            StedKort(s, rediger, smal, valgt == s.id, Modifier.widthIn(max = 640.dp).fillMaxWidth().animateItem()) { apne(s.id) }
                        }
                        if (Torden.steder.isEmpty()) item("tom") {
                            Text("Søk etter et sted for å legge det til.", style = sora(15.sp, farge = T.dempet), modifier = Modifier.padding(24.dp))
                        }
                        item("kilde") {
                            Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo.", style = sora(12.sp, farge = T.svak), modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                }
            }

            // Material-søkeknappen gir plass til lista helt til brukeren vil søke.
            if (!sokApen) {
                Box(Modifier.fillMaxWidth().padding(12.dp), contentAlignment = Alignment.Center) {
                    ExtendedFloatingActionButton(
                        onClick = { sokApen = true },
                        text = { Text("Søk etter sted", style = sora(15.sp, FontWeight.SemiBold, T.paGull)) },
                        icon = { GlyfIkon(Glyf.SOK, 20.dp, T.paGull) },
                        containerColor = MaterialTheme.colorScheme.primaryContainer,
                    )
                }
            } else Row(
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
private fun MenyGruppe(tittel: String, innhold: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(tittel, style = sora(13.sp, FontWeight.SemiBold, T.gullLys), modifier = Modifier.padding(horizontal = 8.dp))
        Column(Modifier.fillMaxWidth().kort(radius = 26.dp).padding(5.dp)) { innhold() }
    }
}

@Composable
private fun MenyValg(tekst: String, ikon: Glyf, valgt: Boolean? = null, farge: Color = Color.White, handling: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(20.dp))
        .background(if (valgt == true) T.skyTone else Color.Transparent)
        .semantics { if (valgt != null) selected = valgt }
        .trykk(handling).padding(horizontal = 10.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        FeltIkon(ikon, if (farge == Color.White) feltAksent(ikon) else farge)
        Text(tekst, style = sora(15.sp, FontWeight.Medium, farge), modifier = Modifier.weight(1f))
        if (valgt == true) GlyfIkon(Glyf.HAKE, 18.dp, T.gullLys)
        else if (valgt == null) Chevron(T.dempet)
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
    val form = RoundedCornerShape(32.dp)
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
        Row(Modifier.weight(1f).heightIn(min = 96.dp).valgtRamme(valgt, 32.dp).clip(form)
            .background(if (varsler.isNotEmpty()) T.fareTone else if (valgt) T.skyTone else T.kort, form).trykk { if (!rediger) apne() }.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!rediger) {
                val valg = remember(w) { SkyValg.fra(w) }
                Box(Modifier.size(if (smal) 42.dp else 50.dp).clip(CircleShape), contentAlignment = Alignment.Center) {
                    Himmel(valg, Modifier.fillMaxSize(), pause = true, kort = true)
                    w?.let { AnimertSymbol(it.code, it.isDay, 27.dp) }
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(if (s.id == Sted.GPS) s.navn else w?.stedNavn ?: s.navn, style = sora(17.sp, FontWeight.SemiBold),
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(w?.let { F.beskrivelse(it.code) } ?: "Henter været …", style = sora(13.sp, farge = T.dempet),
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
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
                Text(w?.let { "H:${F.gradValgfri(it.hi)} L:${F.gradValgfri(it.lo)}" } ?: "", style = sora(11.sp, farge = T.dempet))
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
