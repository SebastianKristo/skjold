package no.kristo.skjold.torden.ui

import no.kristo.skjold.torden.data.Innloggingslag
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import no.kristo.skjold.login.Domene
import androidx.compose.foundation.layout.BoxWithConstraints
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Api
import no.kristo.skjold.torden.data.Konto
import no.kristo.skjold.torden.data.OppsettKode
import no.kristo.skjold.torden.data.SkjoldInnlogging
import no.kristo.skjold.torden.data.Protokoll
import no.kristo.skjold.torden.data.Tilstand
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.TordenFeil

/* ---------------- Skjold Torden: oppsett og innlogging ----------------
   Skjermene følger Studio-fasiten (Skjold-OS/Studio/Innlogging.html): et rolig ark i lyst eller mørkt, værscenen øverst,
   tittel, felt og kapselknapper. «Velg innlogging» har Logg inn med Skjold, Finn eller bytt server, Glemt passordet?
   og Fortsett lokalt. «Finn eller bytt server» åpner «Finn din Skjold Cloud» (ui/Velkomst.kt), og «Bruk lokal server»
   der åpner siden for egen Torden-server: adresse, brukernavn, passord, protokoll og port. «Hvordan vil du logge inn?» er kontovalgene.
   «Velkommen tilbake» er innloggingen på en kjent server. «Opprett konto» er oppsettet av en ny server
   («Sett opp med Skjold» med kode mot Skjold Cloud, eller konto med passord). Funksjonene er de samme som før. */

/** Skjold-merket: fem avrundede staver. */
@Composable
fun SkjoldMerke(hoyde: Dp = 18.dp, farge: Color = T.gullLys) {
    val bredde = hoyde * (169.12f / 117.65f)
    Canvas(Modifier.size(bredde, hoyde)) {
        val sk = size.height / 117.65f
        val staver = listOf(0f to 58.82f, 36.76f to 88.24f, 73.53f to 117.65f, 110.29f to 88.24f, 147.06f to 58.82f)
        for ((x, h) in staver) drawRoundRect(farge, Offset(x * sk, 0f), Size(22.06f * sk, h * sk), CornerRadius(11.03f * sk))
    }
}

@Composable
fun InnloggingBakgrunn(varm: Boolean) {
    val pa = animasjonerPa()
    val puls = rememberInfiniteTransition(label = "puster")
    val k by puls.animateFloat(0f, 1f, infiniteRepeatable(tween(4000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "k")
    val v = if (pa) k else 0.5f
    Canvas(Modifier.fillMaxSize().background(T.bunn)) {
        val h = minOf(size.height * 0.6f, 520.dp.toPx())
        val s = 1f + 0.04f * v
        val a = 0.7f + 0.3f * v
        drawRect(Brush.radialGradient(listOf(T.indigo.copy(alpha = 0.55f * a), Color.Transparent), center = Offset(0f, 0f),
            radius = maxOf(size.width * 0.8f, 280.dp.toPx()) * s), size = Size(size.width, h * s))
        drawRect(Brush.radialGradient(listOf(T.gull.copy(alpha = (if (varm) 0.55f else 0.38f) * a), Color.Transparent), center = Offset(size.width, 0f),
            radius = maxOf(size.width * (if (varm) 0.8f else 0.65f), 260.dp.toPx()) * s), size = Size(size.width, h * s))
    }
}

/**
 * Innlogging, oppsett og «Velkommen tilbake» etter Studio-fasiten (Skjold-OS/Studio/Innlogging.html), i lyst og mørkt.
 * [tilbake] går til velkomsten fra «Velg innlogging». [start] er siden som vises først uten kjent server
 * («start» eller «lokal»). [skjoldServer] åpner «Finn din Skjold Cloud» (F5), og [par] starter «Logg inn med Skjold»
 * med kode (F1). Uten [harDomene] går kontovalgene til domenefeltet først.
 */
@Composable
fun InnloggingSkjerm(
    tilbake: (() -> Unit)? = null, start: String = "start", skjoldServer: (() -> Unit)? = null,
    par: (() -> Unit)? = null, harDomene: Boolean = true,
) {
    val steg = Torden.tilstand
    val o = Torden.oppstart
    val scope = rememberCoroutineScope()
    val kontekst = LocalContext.current

    var adresse by remember { mutableStateOf(Konto.adresse.ifEmpty { Konto.forrigeAdresse }.removePrefix("https://").removePrefix("http://")) }
    var protokoll by remember { mutableStateOf(Protokoll.AUTO) }
    var port by remember { mutableStateOf("") }
    var avansert by remember { mutableStateOf(false) }
    var navn by remember { mutableStateOf("") }
    var brukernavn by remember { mutableStateOf("") }
    var passord by remember { mutableStateOf("") }
    var feil by remember { mutableStateOf(Torden.melding) }
    var jobber by remember { mutableStateOf(false) }
    var skjoldJobb by remember { mutableStateOf<Job?>(null) }
    var medPassord by remember { mutableStateOf(false) }
    var kode by remember { mutableStateOf<OppsettKode?>(null) }
    var kobler by remember { mutableStateOf(false) }
    var sjekk by remember { mutableStateOf<Job?>(null) }

    val kanSkjoldOppsett = o?.skjold == true || o?.skjoldOppsett == true
    val skjoldModus = steg == Tilstand.OPPSETT && kanSkjoldOppsett && !medPassord

    fun stoppKobling() { sjekk?.cancel(); sjekk = null; kobler = false; kode = null }

    DisposableEffect(steg) { onDispose { sjekk?.cancel() } }

    fun startSkjold(finn: Boolean, metode: Innloggingslag.Metode = Innloggingslag.Metode.VALG) {
        if (skjoldJobb != null || jobber) return
        feil = null
        skjoldJobb = scope.launch(start = CoroutineStart.LAZY) {
            try {
                Innloggingslag.loggInnMedSkjold(kontekst, finn, metode)?.let { u -> u.feil?.let { feil = u.detalj ?: innloggingsmelding(it) } }
            } finally { skjoldJobb = null }
        }
        skjoldJobb?.start()
    }

    // Sidene i fasiten: «start» er hovedsiden for tilstanden, «server» er «Finn din Skjold Cloud», «metoder» er kontovalgene.
    var side by remember(steg) { mutableStateOf(if (steg == Tilstand.SERVER) start else "start") }
    val tittel = when {
        side == "metoder" -> "Hvordan vil du logge inn?"
        steg == Tilstand.SERVER && side == "lokal" -> "Bruk lokal server"
        steg == Tilstand.OPPSETT && kobler -> "Sett opp med Skjold"
        steg == Tilstand.OPPSETT && !skjoldModus -> "Opprett konto"
        steg == Tilstand.OPPSETT -> "Sett opp Skjold Torden"
        steg == Tilstand.INNLOGGING -> "Velkommen tilbake"
        else -> "Velg innlogging"
    }
    val undertekst = when {
        side == "metoder" -> "Velg metode. Innloggingen skjer i et sikkert systemvindu."
        steg == Tilstand.SERVER && side == "lokal" -> "Koble rett til Torden-serveren din, uten Skjold-konto."
        steg == Tilstand.OPPSETT && kobler -> "Godkjenn serveren med Skjold-kontoen din. Du blir administrator her."
        steg == Tilstand.OPPSETT && skjoldModus -> "Serveren er ny. Koble den til Skjold-kontoen din. Ingen nøkkel å lime inn."
        steg == Tilstand.OPPSETT -> "Lag administratoren først. Andre brukere legger du til etterpå."
        steg == Tilstand.INNLOGGING -> "Skriv inn brukernavn og passord for å fortsette."
        else -> "Velg hvordan du vil koble til Skjold Torden."
    }
    val kanFortsette = when (steg) {
        Tilstand.OPPSETT -> brukernavn.isNotEmpty() && passord.length >= 8
        Tilstand.INNLOGGING -> brukernavn.isNotEmpty() && passord.isNotEmpty()
        else -> adresse.isNotBlank()
    }

    fun fortsett() {
        if (!kanFortsette || jobber || skjoldJobb != null) return
        jobber = true; feil = null
        scope.launch {
            try {
                val u = when (steg) {
                    Tilstand.SERVER -> Innloggingslag.kobleLokal(adresse, protokoll, port, brukernavn, passord)
                    Tilstand.INNLOGGING -> Innloggingslag.loggInnLokal(brukernavn, passord)
                    Tilstand.OPPSETT -> Innloggingslag.opprettAdministrator(navn, brukernavn, passord)
                    else -> null
                }
                feil = u?.feil?.let { u.detalj ?: innloggingsmelding(it) }
                if (steg != Tilstand.OPPSETT) passord = ""
            } finally { jobber = false }
        }
    }

    fun avbrytMed(t: String) { kobler = false; kode = null; feil = t }

    fun startKobling() {
        if (kobler) return
        feil = null; kobler = true; kode = null
        scope.launch {
            try {
                val k = Torden.startSkjoldOppsett()
                kode = k
                k.lenke?.let { runCatching { kontekst.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(it))) } }
                sjekk?.cancel()
                sjekk = scope.launch {
                    while (true) {
                        delay(2500)
                        val ny = try { Torden.sjekkSkjoldOppsett() } catch (e: TordenFeil) {
                            if (e.status == 409) { stoppKobling(); Torden.start(); return@launch }
                            continue
                        }
                        kode = ny
                        when (ny.tilstand) {
                            "pending" -> continue
                            "koblet" -> {
                                if (!ny.klar) continue
                                Torden.oppdaterOppstart()
                                kobler = false
                                startSkjold(false)
                            }
                            "expired" -> avbrytMed("Koden gikk ut før den ble godkjent. Prøv igjen.")
                            "denied" -> avbrytMed("Koblingen ble avvist i Skjold Cloud.")
                            "error" -> avbrytMed(ny.feil?.takeIf { it.isNotEmpty() } ?: "Skjold Cloud avviste koden.")
                            else -> avbrytMed("Koden er borte. Prøv igjen.")
                        }
                        return@launch
                    }
                }
            } catch (e: TordenFeil) {
                kobler = false
                if (e.status == 409) { Torden.start(); return@launch }
                feil = e.melding
            }
        }
    }

    fun skjoldTrykk() {
        if (skjoldJobb != null || jobber) return
        if (steg == Tilstand.OPPSETT && o?.skjold != true && o?.skjoldOppsett == true) startKobling() else startSkjold(steg == Tilstand.SERVER)
    }

    BackHandler(enabled = skjoldJobb != null || side != "start" || steg != Tilstand.SERVER) {
        if (skjoldJobb != null) skjoldJobb?.cancel() else if (side != "start") { feil = null; side = "start" } else { stoppKobling(); Innloggingslag.byttServer() }
    }

    val f = studioFarger()
    val tilbakeTrykk: (() -> Unit)? = when {
        skjoldJobb != null -> ({ skjoldJobb?.cancel() })
        side != "start" -> ({ feil = null; side = "start" })
        steg != Tilstand.SERVER -> ({ stoppKobling(); Innloggingslag.byttServer() })
        else -> tilbake
    }

    Box(Modifier.fillMaxSize().background(f.ark)) {
        BoxWithConstraints(
            Modifier.fillMaxSize().windowInsetsPadding(androidx.compose.foundation.layout.WindowInsets.safeDrawing).imePadding(),
        ) {
            val delt = maxWidth >= 680.dp && androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.35f
            val flate = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(22.dp, if (delt) 32.dp else 12.dp)
            val intro: @Composable () -> Unit = {
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (tilbakeTrykk != null) {
                        Box(
                            Modifier.size(48.dp).background(f.felt, CircleShape).clip(CircleShape)
                                .clickable(role = Role.Button, onClickLabel = "Tilbake", onClick = tilbakeTrykk)
                                .semantics { contentDescription = "Tilbake" },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = f.tekst) }
                    }
                    Vaerscene()
                    Text(tittel, style = sora(28.sp, FontWeight.SemiBold, f.tekst).copy(letterSpacing = (-1).sp, lineHeight = 33.sp),
                        modifier = Modifier.semantics { heading() })
                    Text(undertekst, style = sora(15.sp, farge = f.dempet).copy(lineHeight = 22.sp))
                }
            }
            val skjema: @Composable () -> Unit = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (steg != Tilstand.SERVER) {
                        Row(
                            Modifier.background(f.felt, CircleShape).heightIn(min = 34.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(Modifier.size(8.dp).background(T.gronn, CircleShape))
                            Text(Konto.adresse.removePrefix("https://").removePrefix("http://"), style = mono(13.sp, f.tekst), maxLines = 1)
                        }
                    }
                    val finn = steg == Tilstand.SERVER
                    when {
                        // «Hvordan vil du logge inn?» Hvert valg åpner sikker systeminnlogging. Passordet er aldri innom appen.
                        side == "metoder" -> {
                            Valgknapp("Bruk passnøkkel", f) { startSkjold(finn, Innloggingslag.Metode.PASSNOKKEL) }
                            Valgknapp("Skann QR-kode", f) { startSkjold(finn, Innloggingslag.Metode.QR) }
                            Tekstknapp("Bruk passord og kode", f.tekst) { startSkjold(finn, Innloggingslag.Metode.PASSORD) }
                        }
                        skjoldModus -> if (kobler) KodePanel(kode, kontekst, f) { stoppKobling(); scope.launch { Torden.avbrytSkjoldOppsett() } } else {
                            Kontoknapp("Sett opp med Skjold", f, laster = skjoldJobb != null) { skjoldTrykk() }
                            Sekundaerknapp("Opprett konto med passord", f) { medPassord = true; feil = null }
                            Text("Med Skjold blir du administrator med Skjold-kontoen din, og «Logg inn med Skjold» settes opp av seg selv.",
                                style = sora(13.sp, farge = f.dempet))
                        }
                        steg == Tilstand.OPPSETT -> {
                            Felt(Icons.Filled.Person, "Fullt navn", navn, { navn = it }, feil != null, f, kapital = true) { fortsett() }
                            Felt(Icons.Filled.Edit, "Brukernavn", brukernavn, { brukernavn = it }, feil != null, f) { fortsett() }
                            Felt(Icons.Filled.Lock, "Passord (minst 8 tegn)", passord, { passord = it }, feil != null, f, hemmelig = true) { fortsett() }
                        }
                        steg == Tilstand.INNLOGGING -> {
                            Felt(Icons.Filled.Person, "Brukernavn", brukernavn, { brukernavn = it }, feil != null, f) { fortsett() }
                            Felt(Icons.Filled.Lock, "Passord", passord, { passord = it }, feil != null, f, hemmelig = true) { fortsett() }
                        }
                        side == "lokal" -> {
                            Felt(Icons.Filled.Home, "Serveradresse", adresse, { adresse = it }, feil != null, f, tastatur = KeyboardType.Uri) { fortsett() }
                            Felt(Icons.Filled.Person, "Brukernavn", brukernavn, { brukernavn = it }, false, f) { fortsett() }
                            Felt(Icons.Filled.Lock, "Passord", passord, { passord = it }, false, f, hemmelig = true) { fortsett() }
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button) { avansert = !avansert },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Protokoll og port", style = sora(14.sp, farge = f.dempet), modifier = Modifier.weight(1f))
                                Text(if (avansert) "▴" else "▾", style = sora(14.sp, farge = f.dempet))
                            }
                            AnimatedVisibility(avansert) {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Segmenter(Protokoll.entries.map { it.navn }, Protokoll.entries.indexOf(protokoll), f) { protokoll = Protokoll.entries[it] }
                                    Felt(Icons.Filled.Settings, "Port (valgfri)", port, { port = it.filter(Char::isDigit) }, false, f, tastatur = KeyboardType.Number) { fortsett() }
                                    Text("Auto prøver HTTPS, så HTTP, så port 8282.", style = sora(12.sp, farge = f.dempet))
                                }
                            }
                        }
                        else -> {
                            Valgknapp("Logg inn med Skjold", f) { feil = null; if (par != null) par() else side = "metoder" }
                            Valgknapp("Flere innloggingsvalg", f) { feil = null; if (!harDomene && skjoldServer != null) skjoldServer() else side = "metoder" }
                            Valgknapp("Finn eller bytt server", f) { feil = null; if (skjoldServer != null) skjoldServer() else side = "lokal" }
                            Valgknapp("Glemt passordet?", f) { if (!harDomene && skjoldServer != null) skjoldServer() else startSkjold(true, Innloggingslag.Metode.GLEMT) }
                            Valgknapp("Fortsett lokalt", f) { skjoldJobb?.cancel(); stoppKobling(); Innloggingslag.fortsettLokalt() }
                        }
                    }
                    if (skjoldJobb != null) Sekundaerknapp("Avbryt innlogging", f) { skjoldJobb?.cancel() }
                    feil?.let { melding ->
                        Row(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Filled.Info, null, tint = T.rod, modifier = Modifier.size(18.dp))
                            Text(melding, style = sora(14.sp, FontWeight.SemiBold, T.rod))
                        }
                    }
                    val skjemaside = side != "metoder" && !skjoldModus && (steg != Tilstand.SERVER || side == "lokal")
                    if (skjemaside) {
                        val tekst = when (steg) { Tilstand.OPPSETT -> "Opprett konto"; Tilstand.INNLOGGING -> "Logg inn"; else -> "Koble til" }
                        Box(Modifier.alpha(if (kanFortsette) 1f else 0.55f)) {
                            Hovedknapp(tekst, f.hoved, f.paHoved, jobber) { fortsett() }
                        }
                    }
                    if (steg == Tilstand.SERVER && side == "lokal" && skjoldServer != null) {
                        Tekstknapp("Tilbake til Skjold Cloud", f.tekst) { feil = null; skjoldServer() }
                    }
                    if (steg == Tilstand.INNLOGGING && side == "start") {
                        Text("Glemt passordet? Spør administratoren av serveren.", style = sora(13.sp, farge = f.dempet))
                        if (o?.skjold == true) Kontoknapp("Logg inn med Skjold", f, laster = skjoldJobb != null) { feil = null; side = "metoder" }
                        Tekstknapp("Andre innloggingsvalg", f.tekst) { stoppKobling(); Innloggingslag.byttServer() }
                    }
                    if (steg == Tilstand.OPPSETT && kanSkjoldOppsett && medPassord) {
                        Tekstknapp("Sett opp med Skjold i stedet", f.tekst) { medPassord = false; feil = null }
                    }
                    if (steg == Tilstand.SERVER && side == "start") {
                        Text("Uten innlogging henter Torden været rett fra MET Norway, og stedene lagres bare på denne enheten.",
                            style = sora(12.sp, farge = f.dempet))
                    }
                    Text("Data fra MET Norway (CC BY 4.0)", style = sora(12.sp, farge = f.dempet), modifier = Modifier.padding(top = 6.dp))
                }
            }
            if (delt) {
                val bredde = minOf(460.dp, (maxWidth - 44.dp - 36.dp) / 2)
                Row(flate, horizontalArrangement = Arrangement.spacedBy(36.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(bredde)) { intro() }
                    Box(Modifier.width(bredde)) { skjema() }
                }
            } else {
                Column(flate, horizontalAlignment = Alignment.CenterHorizontally) {
                    Column(Modifier.widthIn(max = 460.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                        intro()
                        skjema()
                    }
                }
            }
        }
    }
}

@Composable
private fun KodePanel(kode: OppsettKode?, kontekst: android.content.Context, f: StudioFarger, avbryt: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.fillMaxWidth().heightIn(min = 92.dp).background(f.felt, RoundedCornerShape(20.dp)), contentAlignment = Alignment.Center) {
            when {
                kode?.tilstand == "koblet" -> Text("Koblet", style = sora(24.sp, FontWeight.SemiBold, T.gronn))
                !kode?.kode.isNullOrEmpty() -> Text(kode!!.kode!!, style = mono(34.sp, f.tekst).copy(letterSpacing = 4.sp))
                else -> CircularProgressIndicator(color = f.tekst)
            }
        }
        val lenke = kode?.lenke
        if (kode?.tilstand == "pending" && lenke != null) {
            Kontoknapp("Godkjenn i Skjold Cloud", f) { runCatching { kontekst.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(lenke))) } }
            Text("Åpne ${Uri.parse(lenke).host ?: "Skjold Cloud"}/koble og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.",
                style = sora(13.sp, farge = f.dempet))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            CircularProgressIndicator(Modifier.size(16.dp), color = f.tekst, strokeWidth = 2.dp)
            Text(if (kode?.tilstand == "koblet") "Koblet. Fortsetter med «Logg inn med Skjold» …" else "Venter på godkjenning …", style = sora(14.sp, farge = f.dempet))
        }
        if (kode?.tilstand != "koblet") Sekundaerknapp("Avbryt", f, avbryt)
    }
}

/** Hovedvalget: Skjold-merket og teksten i en kapsel. */
@Composable
private fun Kontoknapp(tekst: String, f: StudioFarger, laster: Boolean = false, handling: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).background(f.hoved, CircleShape).clip(CircleShape)
            .clickable(enabled = !laster, role = Role.Button, onClick = handling).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (laster) CircularProgressIndicator(Modifier.size(16.dp), color = f.paHoved, strokeWidth = 2.dp) else Kontomerke(16.dp, f.paHoved)
        Spacer(Modifier.width(10.dp))
        Text(tekst, style = sora(16.sp, FontWeight.SemiBold, f.paHoved))
    }
}

/** Et valg på «Velg innlogging»: hele raden er knappen, med pil til høyre. */
@Composable
private fun Valgknapp(tekst: String, f: StudioFarger, handling: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 58.dp).background(f.felt, RoundedCornerShape(18.dp)).clip(RoundedCornerShape(18.dp))
            .clickable(role = Role.Button, onClick = handling).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(tekst, style = sora(16.sp, FontWeight.SemiBold, f.tekst), modifier = Modifier.weight(1f))
        Text("→", style = sora(16.sp, farge = f.dempet))
    }
}

@Composable
private fun Sekundaerknapp(tekst: String, f: StudioFarger, handling: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).background(f.felt, CircleShape).clip(CircleShape).clickable(role = Role.Button, onClick = handling),
        contentAlignment = Alignment.Center,
    ) { Text(tekst, style = sora(16.sp, FontWeight.SemiBold, f.tekst)) }
}

@Composable
private fun Segmenter(valg: List<String>, valgt: Int, f: StudioFarger, endre: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().height(48.dp).background(f.felt, RoundedCornerShape(14.dp)).padding(3.dp)) {
        valg.forEachIndexed { i, t ->
            Box(
                Modifier.weight(1f).fillMaxSize().background(if (i == valgt) f.ark else Color.Transparent, RoundedCornerShape(11.dp))
                    .clip(RoundedCornerShape(11.dp)).clickable(role = Role.Tab) { endre(i) },
                contentAlignment = Alignment.Center,
            ) { Text(t, style = sora(14.sp, if (i == valgt) FontWeight.SemiBold else FontWeight.Normal, f.tekst)) }
        }
    }
}

@Composable
private fun Felt(
    ikon: ImageVector, tittel: String, verdi: String, endre: (String) -> Unit, feil: Boolean, f: StudioFarger,
    hemmelig: Boolean = false, kapital: Boolean = false, tastatur: KeyboardType = KeyboardType.Text, ferdig: () -> Unit,
) {
    val form = RoundedCornerShape(16.dp)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).background(f.felt, form)
            .then(if (feil) Modifier.border(1.4.dp, T.rod, form) else Modifier).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(ikon, null, tint = f.dempet, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f)) {
            if (verdi.isEmpty()) Text(tittel, style = sora(16.sp, farge = f.dempet))
            BasicTextField(
                value = verdi, onValueChange = endre, singleLine = true, textStyle = sora(16.sp, farge = f.tekst), cursorBrush = SolidColor(f.aksent),
                visualTransformation = if (hemmelig) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(
                    capitalization = if (kapital) KeyboardCapitalization.Words else KeyboardCapitalization.None, autoCorrectEnabled = false,
                    keyboardType = if (hemmelig) KeyboardType.Password else tastatur, imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { ferdig() }),
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = tittel },
            )
        }
    }
}
