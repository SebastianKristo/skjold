package no.kristo.skjold.torden.ui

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
   Samme mal som de andre Skjold-appene (InnloggingView.swift): svart bakgrunn med pustende glød øverst (indigo til venstre,
   Skjold-gull til høyre, varmere på innloggingen), Skjold-merket øverst til venstre, stor tung tittel og skjemaet nederst.
   Felt med ikon foran, rød ramme og rød feillinje med ⓘ, «Avanserte valg» (protokoll Auto/HTTPS/HTTP og port), hvit
   kapselknapp, rund tilbakeknapp og serverbrikke på innloggingen. «Logg inn med Skjold» vises bare når serveren støtter
   det. Oppsettet: «Sett opp med Skjold» øverst (kode mot Skjold Cloud), «Lag konto med passord» under. */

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

@Composable
fun InnloggingSkjerm() {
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

    fun startSkjold(finn: Boolean, metode: String = "valg") {
        if (skjoldJobb != null || jobber) return
        feil = null
        skjoldJobb = scope.launch(start = CoroutineStart.LAZY) {
            try {
                if (finn) {
                    val funnet = SkjoldInnlogging.finnServer(kontekst, metode)
                    Torden.koble(funnet, Protokoll.HTTPS, "")?.let { throw TordenFeil(it) }
                    if (Torden.tilstand == Tilstand.KLAR) return@launch
                }
                SkjoldInnlogging.loggInn(kontekst, if (finn) "" else metode)
            } catch (_: CancellationException) {
                // Innlogging er valgfri.
            } catch (e: TordenFeil) {
                feil = e.melding
            } finally { skjoldJobb = null }
        }
        skjoldJobb?.start()
    }

    val tittel = when {
        steg == Tilstand.OPPSETT && kobler -> "Sett opp med Skjold"
        steg == Tilstand.OPPSETT && !skjoldModus && kanSkjoldOppsett -> "Lag administratoren"
        steg == Tilstand.OPPSETT -> "Sett opp Skjold Torden"
        steg == Tilstand.INNLOGGING -> "Logg inn"
        else -> "Logg inn med Skjold"
    }
    val undertekst = when {
        steg == Tilstand.OPPSETT && kobler -> "Godkjenn serveren med Skjold-kontoen din. Du blir administrator her."
        steg == Tilstand.OPPSETT && skjoldModus -> "Serveren er ny. Koble den til Skjold-kontoen din. Ingen nøkkel å lime inn."
        steg == Tilstand.OPPSETT -> "Lag administratoren først. Andre brukere legger du til etterpå."
        steg == Tilstand.INNLOGGING -> "Været for stedene dine, fra din egen server."
        else -> "Finn Torden-serveren med Skjold-kontoen din, eller koble til med en egen serveradresse."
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
                when (steg) {
                    Tilstand.SERVER -> { feil = Torden.koble(adresse, protokoll, port); passord = "" }
                    Tilstand.INNLOGGING -> try { Torden.loggInn(brukernavn.trim(), passord) } catch (e: TordenFeil) { feil = e.melding; passord = "" }
                    Tilstand.OPPSETT -> try { Torden.settOpp(navn, brukernavn.trim(), passord) } catch (e: TordenFeil) { feil = e.melding }
                    else -> {}
                }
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

    BackHandler(enabled = skjoldJobb != null || steg != Tilstand.SERVER) {
        if (skjoldJobb != null) skjoldJobb?.cancel() else Torden.byttServer()
    }

    Box(Modifier.fillMaxSize()) {
        InnloggingBakgrunn(varm = steg == Tilstand.INNLOGGING)
        androidx.compose.foundation.Image(
            painter = androidx.compose.ui.res.painterResource(no.kristo.skjold.torden.R.drawable.fjord),
            contentDescription = null,
            modifier = Modifier.matchParentSize(),
            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
            alpha = 0.45f,
        )
        BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
            val delt = maxWidth >= 680.dp && androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.35f
            val kant = if (delt) 24.dp else 24.dp
            val luft = if (delt) 32.dp else 24.dp
            val flate = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(kant, luft)
            val intro: @Composable () -> Unit = {
                Column(horizontalAlignment = Alignment.Start, verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (steg != Tilstand.SERVER) {
                            TonalKnapp(44.dp, "Tilbake til serveradressen", { if (skjoldJobb != null) skjoldJobb?.cancel() else Torden.byttServer() }) {
                                Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Color.White)
                            }
                        }
                        SkjoldMerke(20.dp)
                        Column {
                            Text("SKJOLD", style = mono(11.sp, T.dempet).copy(letterSpacing = 2.4.sp))
                            Text("Torden", style = sora(17.sp, FontWeight.SemiBold))
                        }
                    }
                    if (!delt) Spacer(Modifier.height(90.dp))
                    Text(tittel, style = sora(40.sp, FontWeight.SemiBold).copy(lineHeight = 46.sp))
                    Text(undertekst, style = sora(16.sp, farge = T.dempet))
                }
            }
            val skjema: @Composable () -> Unit = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    if (steg != Tilstand.SERVER) {
                        Row(
                            Modifier.tonalFlate(CircleShape).height(34.dp).padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(Modifier.size(8.dp).background(T.gronn, CircleShape))
                            Text(Konto.adresse.removePrefix("https://").removePrefix("http://"), style = mono(13.sp), maxLines = 1)
                        }
                    }
                    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        when {
                            skjoldModus -> if (kobler) KodePanel(kode, kontekst) { stoppKobling(); scope.launch { Torden.avbrytSkjoldOppsett() } } else {
                                SkjoldKnapp("Sett opp med Skjold", laster = skjoldJobb != null) { skjoldTrykk() }
                                Text("eller", style = sora(13.sp, farge = T.svak))
                                KantKnapp("Lag konto med passord") { medPassord = true; feil = null }
                                Text("Med Skjold blir du administrator med Skjold-kontoen din, og «Logg inn med Skjold» settes opp av seg selv.",
                                    style = sora(13.sp, farge = T.svak), modifier = Modifier.fillMaxWidth())
                            }
                            steg == Tilstand.OPPSETT -> {
                                Felt(Icons.Filled.Person, "Ditt navn", navn, { navn = it }, feil != null, kapital = true) { fortsett() }
                                Felt(Icons.Filled.Edit, "Brukernavn", brukernavn, { brukernavn = it }, feil != null) { fortsett() }
                                Felt(Icons.Filled.Lock, "Passord (minst 8 tegn)", passord, { passord = it }, feil != null, hemmelig = true) { fortsett() }
                            }
                            steg == Tilstand.INNLOGGING -> {
                                if (o?.skjold == true) {
                                    SkjoldKnapp("Logg inn med Skjold", innlogging = true, laster = skjoldJobb != null) { skjoldTrykk() }
                                FjordValg { startSkjold(steg == Tilstand.SERVER, it) }
                                androidx.compose.material3.TextButton(onClick = {
                                    Domene.velg(kontekst as? android.app.Activity, Domene.hent(kontekst)) { }
                                }) { Text("Endre Skjold-domene") }
                                    Text("eller med brukernavn og passord", style = sora(13.sp, farge = T.svak))
                                }
                                Felt(Icons.Filled.Person, "Brukernavn", brukernavn, { brukernavn = it }, feil != null) { fortsett() }
                                Felt(Icons.Filled.Lock, "Passord", passord, { passord = it }, feil != null, hemmelig = true) { fortsett() }
                            }
                            else -> {
                                SkjoldKnapp("Logg inn med Skjold", innlogging = true, laster = skjoldJobb != null) { skjoldTrykk() }
                                FjordValg { startSkjold(steg == Tilstand.SERVER, it) }
                                androidx.compose.material3.TextButton(onClick = {
                                    Domene.velg(kontekst as? android.app.Activity, Domene.hent(kontekst)) { }
                                }) { Text("Endre Skjold-domene") }
                                Text("eller med serveradresse", style = sora(13.sp, farge = T.svak))
                                Felt(Icons.Filled.Home, "Serveradresse", adresse, { adresse = it }, feil != null, tastatur = KeyboardType.Uri) { fortsett() }
                                Row(Modifier.fillMaxWidth().trykk { avansert = !avansert }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Filled.Settings, null, tint = T.dempet, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text("Avanserte valg", style = sora(14.sp, farge = T.dempet))
                                    Spacer(Modifier.weight(1f))
                                    Text(if (avansert) "▴" else "▾", style = sora(14.sp, farge = T.dempet))
                                }
                                AnimatedVisibility(avansert) {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Segmenter(Protokoll.entries.map { it.navn }, Protokoll.entries.indexOf(protokoll)) { protokoll = Protokoll.entries[it] }
                                        Felt(Icons.Filled.Settings, "Port (valgfri)", port, { port = it.filter(Char::isDigit) }, false, tastatur = KeyboardType.Number) { fortsett() }
                                        Text("Auto prøver HTTPS, så HTTP, så port 8282.", style = sora(12.sp, farge = T.svak))
                                    }
                                }
                            }
                        }
                        if (skjoldJobb != null) KantKnapp("Avbryt innlogging") { skjoldJobb?.cancel() }
                        feil?.let { f ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Filled.Info, null, tint = T.rod, modifier = Modifier.size(18.dp))
                                Text(f, style = sora(14.sp, farge = T.rod))
                            }
                        }
                        if (!skjoldModus) {
                            Box(
                                Modifier.fillMaxWidth().heightIn(min = 54.dp).alpha(if (kanFortsette) 1f else 0.55f)
                                    .background(Color.White, CircleShape).trykk { fortsett() },
                                contentAlignment = Alignment.Center,
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    if (jobber) CircularProgressIndicator(Modifier.size(18.dp), color = T.bunn, strokeWidth = 2.dp)
                                    Text(when (steg) { Tilstand.OPPSETT -> "Fortsett"; Tilstand.INNLOGGING -> "Logg inn"; else -> "Koble til" },
                                        style = sora(17.sp, FontWeight.SemiBold, T.bunn))
                                }
                            }
                        }
                        if (steg == Tilstand.INNLOGGING) {
                            Text("Glemt passordet? Spør administratoren av serveren.", style = sora(13.sp, farge = T.svak), modifier = Modifier.fillMaxWidth())
                        }
                        if (steg == Tilstand.OPPSETT && kanSkjoldOppsett && medPassord) {
                            Text("Sett opp med Skjold i stedet", style = sora(14.sp, farge = T.gullLys), modifier = Modifier.trykk { medPassord = false; feil = null })
                        }
                    }
                    // Innloggingen er et valg: uten den henter appen været selv, og stedene lagres på enheten.
                    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(
                            Modifier.fillMaxWidth().heightIn(min = 50.dp).tonalFlate(CircleShape).trykk { skjoldJobb?.cancel(); stoppKobling(); Torden.brukUtenInnlogging() },
                            contentAlignment = Alignment.Center,
                        ) { Text("Bruk uten innlogging", style = sora(15.sp, FontWeight.SemiBold)) }
                        Text("Uten innlogging henter Torden været rett fra MET Norway, og stedene lagres bare på denne enheten. Logg inn for å synke stedene og bruke Glimt.",
                            style = sora(12.sp, farge = T.dempet))
                    }
                    Text("Data fra MET Norway (CC BY 4.0)", style = sora(12.sp, farge = T.svak), modifier = Modifier.padding(top = 6.dp))
                }
            }
            if (delt) {
                val bredde = minOf(460.dp, (maxWidth - kant * 2 - 36.dp) / 2)
                val form = RoundedCornerShape(28.dp)
                Row(flate, horizontalArrangement = Arrangement.spacedBy(36.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(bredde), contentAlignment = Alignment.CenterStart) { intro() }
                    Box(Modifier.width(bredde).background(Color.White.copy(alpha = 0.08f), form)
                        .border(1.dp, Color.White.copy(alpha = 0.2f), form).padding(if (bredde < 360.dp) 12.dp else 22.dp),
                        contentAlignment = Alignment.Center) { skjema() }
                }
            } else {
                Column(flate, horizontalAlignment = Alignment.Start, verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    intro()
                    skjema()
                }
            }
        }
    }
}

@Composable
private fun KodePanel(kode: OppsettKode?, kontekst: android.content.Context, avbryt: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.fillMaxWidth().heightIn(min = 92.dp).tonalFlate(RoundedCornerShape(20.dp)), contentAlignment = Alignment.Center) {
            when {
                kode?.tilstand == "koblet" -> Text("Koblet", style = sora(24.sp, FontWeight.SemiBold, T.gronn))
                !kode?.kode.isNullOrEmpty() -> Text(kode!!.kode!!, style = mono(34.sp, T.gullLys).copy(letterSpacing = 4.sp))
                else -> CircularProgressIndicator(color = Color.White)
            }
        }
        val lenke = kode?.lenke
        if (kode?.tilstand == "pending" && lenke != null) {
            SkjoldKnapp("Godkjenn i Skjold Cloud") { runCatching { kontekst.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(lenke))) } }
            Text("Åpne ${Uri.parse(lenke).host ?: "Skjold Cloud"}/koble og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.",
                style = sora(13.sp, farge = T.svak))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            CircularProgressIndicator(Modifier.size(16.dp), color = T.gullLys, strokeWidth = 2.dp)
            Text(if (kode?.tilstand == "koblet") "Koblet. Fortsetter med «Logg inn med Skjold» …" else "Venter på godkjenning …", style = sora(14.sp, farge = T.dempet))
        }
        if (kode?.tilstand != "koblet") KantKnapp("Avbryt", avbryt)
    }
}

@Composable
fun SkjoldKnapp(tekst: String, laster: Boolean = false, innlogging: Boolean = false, handling: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = 52.dp).background(if (innlogging) gullFlate else SolidColor(Color.White), CircleShape).trykk { if (!laster) handling() }, contentAlignment = Alignment.Center) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (laster) CircularProgressIndicator(Modifier.size(16.dp), color = T.paGull, strokeWidth = 2.dp) else SkjoldMerke(16.dp, T.paGull)
            Text(tekst, style = sora(16.sp, FontWeight.SemiBold, T.paGull))
        }
    }
}

@Composable
fun KantKnapp(tekst: String, handling: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 54.dp).border(1.dp, Color.White.copy(alpha = 0.22f), CircleShape).trykk(handling),
        contentAlignment = Alignment.Center,
    ) { Text(tekst, style = sora(17.sp, FontWeight.Normal)) }
}

@Composable
fun Segmenter(valg: List<String>, valgt: Int, endre: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().height(40.dp).tonalFlate(RoundedCornerShape(12.dp)).padding(3.dp)) {
        valg.forEachIndexed { i, t ->
            Box(
                Modifier.weight(1f).fillMaxSize().background(if (i == valgt) Color.White.copy(alpha = 0.22f) else Color.Transparent, RoundedCornerShape(9.dp))
                    .trykk { endre(i) },
                contentAlignment = Alignment.Center,
            ) { Text(t, style = sora(14.sp, if (i == valgt) FontWeight.SemiBold else FontWeight.Normal)) }
        }
    }
}

@Composable
private fun Felt(
    ikon: ImageVector, tittel: String, verdi: String, endre: (String) -> Unit, feil: Boolean,
    hemmelig: Boolean = false, kapital: Boolean = false, tastatur: KeyboardType = KeyboardType.Text, ferdig: () -> Unit,
) {
    val form = RoundedCornerShape(16.dp)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 54.dp).background(Color.White.copy(alpha = 0.07f), form)
            .border(if (feil) 1.4.dp else 0.8.dp, if (feil) T.rod else Color.White.copy(alpha = 0.14f), form).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(ikon, null, tint = T.svak, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f)) {
            if (verdi.isEmpty()) Text(tittel, style = sora(16.sp, farge = T.svak))
            BasicTextField(
                value = verdi, onValueChange = endre, singleLine = true, textStyle = sora(16.sp), cursorBrush = SolidColor(T.gullLys),
                visualTransformation = if (hemmelig) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(
                    capitalization = if (kapital) KeyboardCapitalization.Words else KeyboardCapitalization.None, autoCorrectEnabled = false,
                    keyboardType = if (hemmelig) KeyboardType.Password else tastatur, imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { ferdig() }),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}



@androidx.compose.runtime.Composable
private fun FjordValg(velg: (String) -> Unit) {
    val apen = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    androidx.compose.foundation.layout.Box {
        androidx.compose.material3.TextButton(onClick = { apen.value = true }) {
            androidx.compose.material3.Text("Flere valg for Skjold-konto")
        }
        androidx.compose.material3.DropdownMenu(expanded = apen.value, onDismissRequest = { apen.value = false }) {
            listOf("passkey" to "Passkey", "qr" to "QR-kode", "passord" to "Passord", "reset" to "Glemt Skjold-passordet?").forEach { (id, navn) ->
                androidx.compose.material3.DropdownMenuItem(
                    text = { androidx.compose.material3.Text(navn) },
                    onClick = { apen.value = false; velg(id) },
                )
            }
        }
    }
}
