package no.kristo.skjold.huske.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.launch
import no.kristo.felles.nett.HttpFeil
import no.kristo.skjold.huske.HuskeApi
import no.kristo.skjold.huske.HuskeVm
import no.kristo.skjold.huske.Oppdatering
import no.kristo.skjold.huske.Steder
import no.kristo.skjold.huske.Varsler
import org.json.JSONObject

private val EARLY = listOf("none" to "Når tiden kommer", "5m" to "5 min før", "15m" to "15 min før", "30m" to "30 min før", "1h" to "1 time før", "1d" to "1 dag før")
private val UTSETT = listOf("10m" to "10 min", "15m" to "15 min", "30m" to "30 min", "1h" to "1 time", "3h" to "3 timer", "kveld" to "I kveld", "morgen" to "I morgen", "neste-uke" to "Neste uke")
private val STEDTYPER = listOf("home" to "Hjem", "work" to "Jobb", "store" to "Butikk", "cabin" to "Hytte")

/** Innstillinger: konto, varsler (kanaler, tillatelser, standarder), steder for stedsvarsler, oppdateringer. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Innstillinger(vm: HuskeVm, onLukk: () -> Unit) {
    val f = H.f
    val ctx = LocalContext.current
    val inn = vm.innstillinger
    var oppfrisk by remember { mutableIntStateOf(0) }
    val varselTillatelse = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { oppfrisk++ }
    val stedTillatelse = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { oppfrisk++; vm.oppdaterGeofencer() }
    val bakgrunnTillatelse = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { oppfrisk++; vm.oppdaterGeofencer() }
    var nyttSted by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.clip(RoundedCornerShape(50)).clickable(onClick = onLukk).padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Ikon(Ik.tilbake, f.goldText, storrelse = 18.dp, strek = 2.4f); Spacer(Modifier.width(4.dp)); Text("Huske", style = H.knapp, color = f.goldText)
            }
        }
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp)) {
            Column(Modifier.widthIn(max = 640.dp)) {
                Text("Innstillinger", style = H.tittel, color = f.ink)
                Spacer(Modifier.height(8.dp))

                // Konto
                Overskrift("Konto")
                Kort {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Profil(vm.oversikt?.me?.initials ?: "?") {}
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(vm.okt?.name ?: "", style = H.knapp, color = f.ink)
                            Text(vm.okt?.server?.substringAfter("://") ?: "", style = H.mono, color = f.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Kapsel("Logg ut") { vm.loggUt() }
                    }
                }

                // Varsler
                Overskrift("Varsler")
                Kort {
                    key(oppfrisk) {
                        val kanVise = Varsler.kanVise(ctx)
                        Linje("Varsler på denne enheten", if (kanVise) "Påminnelser kommer med Utsett og Ferdig, også uten nett." else "Slått av. Trykk for å slå på.") {
                            if (!kanVise) {
                                if (Build.VERSION.SDK_INT >= 33) varselTillatelse.launch(Manifest.permission.POST_NOTIFICATIONS)
                                else ctx.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
                            }
                        }
                        if (Build.VERSION.SDK_INT >= 31) {
                            val am = ctx.getSystemService(AlarmManager::class.java)
                            val eksakt = am?.canScheduleExactAlarms() == true
                            Linje("Varsler på minuttet", if (eksakt) "På" else "Av: varslene kan komme noen minutter for sent. Trykk for å slå på.") {
                                if (!eksakt) runCatching { ctx.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + ctx.packageName))) }
                            }
                        }
                    }
                    if (inn != null) {
                        Bryter("Varsle i appene", "Telefon, nettbrett og klokke", inn.app) { vm.lagreInnstillinger(JSONObject().put("channels", JSONObject().put("app", it))) }
                        Bryter("Varsle i nettleseren", "Web-push på huske-siden", inn.web) { vm.lagreInnstillinger(JSONObject().put("channels", JSONObject().put("web", it))) }
                        if (inn.haAvailable) Bryter("Varsle via Home Assistant", null, inn.ha) { vm.lagreInnstillinger(JSONObject().put("channels", JSONObject().put("ha", it))) }
                    }
                }
                if (inn != null) {
                    Overskrift("Standard varsel")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        EARLY.forEach { (id, t) -> Kapsel(t, aktiv = inn.defaultEarly == id) { vm.lagreInnstillinger(JSONObject().put("defaultEarly", id)) } }
                    }
                    Overskrift("Utsett varer")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        UTSETT.forEach { (id, t) -> Kapsel(t, aktiv = inn.snoozeDefault == id) { vm.lagreInnstillinger(JSONObject().put("snoozeDefault", id)) } }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Kapsel("Send et prøvevarsel", Ik.bjelle) { vm.provevarsel() }

                // Steder
                Overskrift("Steder")
                Kort {
                    key(oppfrisk) {
                        val forgrunn = Steder.harForgrunn(ctx)
                        val alt = Steder.harTilgang(ctx)
                        Linje("Stedsvarsler", when {
                            alt -> "På. Huske varsler når du kommer til eller drar fra et sted, også når appen er lukket."
                            forgrunn -> "Trenger posisjon «Tillat hele tiden». Trykk for å slå på."
                            else -> "Av. Trykk for å slå på."
                        }) {
                            when {
                                !forgrunn -> stedTillatelse.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                                !alt && Build.VERSION.SDK_INT >= 29 -> bakgrunnTillatelse.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                            }
                        }
                    }
                    vm.steder.forEach { s ->
                        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                            Ikon(Ik.sted, f.muted, storrelse = 18.dp)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(s.name, style = H.brod, color = f.ink)
                                Text(listOfNotNull(STEDTYPER.find { it.first == s.place }?.second, "${s.radius} m").joinToString(" · "), style = H.mono, color = f.muted)
                            }
                            Box(Modifier.size(36.dp).clip(CircleShape).clickable { vm.slettSted(s.id) }, contentAlignment = Alignment.Center) { Ikon(Ik.soppel, f.muted, storrelse = 16.dp) }
                        }
                    }
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { if (Steder.harForgrunn(ctx)) nyttSted = true else stedTillatelse.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
                        .padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Ikon(Ik.pluss, f.goldText, storrelse = 16.dp); Spacer(Modifier.width(12.dp)); Text("Legg til der jeg er nå", style = H.knapp, color = f.goldText)
                    }
                }

                // Google Tasks (via serveren)
                GoogleKort(vm)

                // Oppdateringer
                vm.okt?.let { okt ->
                    val scope = rememberCoroutineScope()
                    var henter by remember { mutableStateOf(false) }
                    var melding by remember { mutableStateOf("Bekreft som administrator i Skjoldlab.") }
                    Overskrift("Server")
                    Kort {
                        Linje("Skjold Huske", melding, null)
                        Kapsel(if (henter) "Henter …" else "Oppdater serveren") {
                            if (!henter) scope.launch {
                                henter = true
                                try {
                                    val side = HuskeApi(okt).oppdateringsside()
                                    ctx.startActivity(Intent(Intent.ACTION_VIEW, side))
                                    melding = "Bekreft som administrator i Skjoldlab."
                                } catch (_: Exception) {
                                    melding = "Kunne ikke åpne Skjoldlab. Sjekk tilkoblingen i Skjold Cloud."
                                } finally { henter = false }
                            }
                        }
                    }
                }
                Overskrift("Appen")
                Kort { OppdateringKort() }
                Spacer(Modifier.height(40.dp))
            }
        }
    }
    if (nyttSted) NyttStedArk(vm) { nyttSted = false }
}

/**
 * Google Tasks: synken går på serveren, så appen viser bare status og kobler til. «Koble til» åpner Google i nettleseren
 * (POST /api/google/start), og status hentes på nytt når du kommer tilbake. Listene velges på web. Skjules mot Skjoldlab.
 */
@Composable
private fun GoogleKort(vm: HuskeVm) {
    val f = H.f
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val okt = vm.okt ?: return
    var s by remember { mutableStateOf<JSONObject?>(null) }
    var finnes by remember { mutableStateOf(true) }
    var melding by remember { mutableStateOf<String?>(null) }
    var opptatt by remember { mutableStateOf(false) }
    fun hent() = scope.launch {
        runCatching { HuskeApi(okt).googleStatus() }
            .onSuccess { s = it; finnes = true }
            .onFailure { e -> if (e is HttpFeil && e.status == 404) finnes = false else melding = e.message }
    }
    LifecycleResumeEffect(okt) { hent(); onPauseOrDispose { } }
    fun gjor(blokk: suspend (HuskeApi) -> Unit) = scope.launch {
        opptatt = true; melding = null
        runCatching { blokk(HuskeApi(okt)) }.onFailure { melding = it.message }
        opptatt = false
    }
    if (!finnes) return
    Overskrift("Google Tasks")
    Kort {
        val st = s
        when {
            st == null -> Linje("Google Tasks", melding ?: "Henter status …", null)
            !st.optBoolean("koblet") && !st.optBoolean("klientKlar") ->
                Linje("Ikke satt opp", "Administratoren må legge inn Google-klienten på serveren først (Innstillinger på web).", null)
            !st.optBoolean("koblet") -> {
                Linje("Synk med Google Tasks", "Tittel, notat, dato, ferdig, rekkefølge og underoppgaver synkes begge veier. Klokkeslett, prioritet og flagg blir i Huske.", null)
                Row(Modifier.padding(vertical = 6.dp)) {
                    Kapsel(if (opptatt) "Åpner Google …" else "Koble til Google Tasks", aktiv = true) {
                        if (!opptatt) gjor { a -> val url = a.googleStart(); ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    }
                }
            }
            else -> {
                val feil = st.optString("feil").takeIf { st.has("feil") && !st.isNull("feil") && it.isNotBlank() }
                val sist = st.optString("sistSynket").takeIf { st.has("sistSynket") && !st.isNull("sistSynket") }
                Linje("Koblet til Google Tasks", when {
                    st.optBoolean("synker") -> "Synker …"
                    feil != null -> "Feil: $feil"
                    sist != null -> "Sist synket " + osloTid(sist)
                    else -> "Venter på første synk"
                }, null)
                val k = st.optJSONArray("koblinger")
                if (k != null) for (i in 0 until k.length()) k.optJSONObject(i)?.let { x ->
                    Text("${x.optString("googleNavn")}  ↔  ${x.optString("listeNavn")}", style = H.liten, color = f.muted, modifier = Modifier.padding(vertical = 2.dp))
                }
                Text("Velg hvilke lister som synkes i Innstillinger på web.", style = H.liten, color = f.muted, modifier = Modifier.padding(top = 6.dp))
                Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Kapsel(if (opptatt) "Synker …" else "Synk nå", aktiv = true) { if (!opptatt) gjor { a -> s = a.googleSynk(); vm.hent() } }
                    Kapsel("Koble fra") { if (!opptatt) gjor { a -> s = a.googleKobleFra() } }
                }
            }
        }
        melding?.let { if (s != null) Text(it, style = H.liten, color = f.muted, modifier = Modifier.padding(bottom = 6.dp)) }
    }
}

/** ISO-tidspunkt fra serveren → «14. des. 10:42» i Oslo-tid. */
private fun osloTid(iso: String): String = runCatching {
    java.time.format.DateTimeFormatter.ofPattern("d. MMM HH:mm", java.util.Locale.forLanguageTag("nb-NO"))
        .format(java.time.Instant.parse(iso).atZone(java.time.ZoneId.of("Europe/Oslo")))
}.getOrDefault(iso)

@Composable
private fun OppdateringKort() {
    val f = H.f
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val fase = Oppdatering.fase
    Linje("Skjold Huske ${Oppdatering.versjon(ctx)}", when (fase) {
        "sjekker" -> "Ser etter oppdateringer …"
        "ingen" -> "Du har den nyeste versjonen."
        "ny", "klar" -> "Versjon ${Oppdatering.ny?.versjon} er klar."
        "laster" -> "Laster ned …"
        "installerer" -> "Installerer …"
        "feil" -> Oppdatering.melding
        else -> "Oppdateres fra Skjold Torget."
    }, null)
    if (fase == "laster") LinearProgressIndicator(progress = { Oppdatering.andel }, color = f.gold, trackColor = f.line, modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp))
    Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        when (fase) {
            "ny" -> Kapsel("Last ned", aktiv = true) { scope.launch { if (Oppdatering.lastNed(ctx)) Oppdatering.installer(ctx) } }
            "klar" -> Kapsel("Installer", aktiv = true) { scope.launch { Oppdatering.installer(ctx) } }
            "sjekker", "laster", "installerer" -> {}
            else -> Kapsel("Se etter oppdatering") { scope.launch { Oppdatering.sjekk(ctx) } }
        }
    }
}

/** Nytt sted fra der du er nå (posisjonen fra telefonen): navn, type og radius. */
@OptIn(ExperimentalLayoutApi::class)
@SuppressLint("MissingPermission")
@Composable
private fun NyttStedArk(vm: HuskeVm, onLukk: () -> Unit) {
    val f = H.f
    val ctx = LocalContext.current
    var navn by remember { mutableStateOf("") }
    var type by remember { mutableStateOf<String?>("home") }
    var radius by remember { mutableIntStateOf(150) }
    var pos by remember { mutableStateOf<Pair<Double, Double>?>(null) }
    var feil by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        runCatching {
            LocationServices.getFusedLocationProviderClient(ctx).getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener { l -> if (l != null) pos = l.latitude to l.longitude else feil = "Fant ikke posisjonen. Prøv igjen ute." }
                .addOnFailureListener { feil = "Fant ikke posisjonen." }
        }.onFailure { feil = "Fant ikke posisjonen." }
    }
    Ark("Nytt sted", feil ?: pos?.let { "Her: %.5f, %.5f".format(it.first, it.second) } ?: "Finner posisjonen …", "Lagre stedet", navn.isNotBlank() && pos != null,
        { pos?.let { vm.nyttSted(navn.trim(), it.first, it.second, radius, type) } }, onLukk) {
        Tekstfelt(navn, { navn = it.take(60) }, "Navn, f.eks. «Hjemme»", H.brod,
            Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(14.dp)).background(f.surfaceRaised).padding(horizontal = 14.dp, vertical = 15.dp), sendVedFerdig = true)
        Smaoverskrift("Brukes for", modifier = Modifier.padding(top = 16.dp, bottom = 8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            STEDTYPER.forEach { (id, t) -> Kapsel(t, aktiv = type == id) { type = id; if (navn.isBlank()) navn = t } }
            Kapsel("Annet", aktiv = type == null) { type = null }
        }
        Smaoverskrift("Radius", modifier = Modifier.padding(top = 16.dp, bottom = 8.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(100, 150, 300, 500, 1000).forEach { r -> Kapsel("$r m", aktiv = radius == r) { radius = r } }
        }
    }
}

@Composable
private fun Overskrift(t: String) = Smaoverskrift(t, modifier = Modifier.padding(top = 22.dp, bottom = 8.dp))

@Composable
private fun Kort(innhold: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(H.f.surface).padding(horizontal = 16.dp, vertical = 8.dp)) { innhold() }
}

@Composable
private fun Linje(tittel: String, tekst: String?, onClick: (() -> Unit)?) {
    val f = H.f
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(vertical = 10.dp)) {
        Text(tittel, style = H.brod, color = f.ink)
        if (tekst != null) Text(tekst, style = H.liten, color = f.muted, modifier = Modifier.padding(top = 2.dp))
    }
}

@Composable
private fun Bryter(tittel: String, tekst: String?, paa: Boolean, onEndre: (Boolean) -> Unit) {
    val f = H.f
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(tittel, style = H.brod, color = f.ink)
            if (tekst != null) Text(tekst, style = H.liten, color = f.muted)
        }
        Switch(paa, onEndre, colors = SwitchDefaults.colors(checkedTrackColor = f.goldFill, checkedThumbColor = f.onGold, uncheckedTrackColor = f.surfaceRaised, uncheckedBorderColor = f.line))
    }
}
