package no.kristo.skjold.butikk.ui.studio

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.kjerne.Innlogging
import no.kristo.skjold.butikk.kjerne.Innlogging.Feil
import no.kristo.skjold.butikk.kjerne.Innlogging.Tilstand
import no.kristo.skjold.butikk.kjerne.Paring
import no.kristo.skjold.butikk.kjerne.Plassholder
import no.kristo.skjold.butikk.ui.rememberHaptikk
import no.kristo.skjold.butikk.ui.roligBevegelse
import org.json.JSONObject

/**
 * Sidene i Studio-inngangen. Navnene følger sidene i Skjold-OS/Studio/Innlogging.html (i parentes) og lagres over
 * rotasjon og prosessdød, så ikke gi dem nye navn uten grunn.
 */
private enum class Side {
    Velkomst,   // Velkomst.html
    Start,      // start: «Velg innlogging»
    Server,     // server: «Finn din Skjold Cloud»
    Konto,      // cloud: «Logg inn med Skjold»
    Kode,       // waiting: koden som godkjennes i Skjold OS
    Registrer,  // register: «Opprett konto»
    Glemt,      // reset: «Glemt passordet?»
    Tilkoblet,  // resume: «Velkommen tilbake»
    Oppsett,    // setup: «Utforsk»
    Valg,       // prefs: «Oppdateringer»
}

private const val LAGER = "studio-entry-v5"
private const val NOKKEL = "Torget"
private val UTFORSK = listOf("Nye apper", "Kategorier")
private val OPPDATERING = listOf("Spør først", "Automatisk")

/** Hver feil fra innloggingslaget har sin egen melding (kontraktens punkt 6). Tekstene eies av skjermene. */
internal fun feilmelding(feil: Feil): String = when (feil) {
    Feil.AVSLAATT -> "Innloggingen ble avslått. Prøv igjen."
    Feil.UTLOPT -> "Forespørselen er utløpt. Start på nytt."
    Feil.FEIL_KODE -> "Feil kode. Start på nytt og skriv koden du ser i Torget."
    Feil.INGEN_KONTAKT -> "Ingen kontakt med serveren. Sjekk domenet, sertifikatet og nettet."
    Feil.IKKE_TILGANG -> "Denne serveren har ikke Torget som tjeneste ennå."
    Feil.FOR_MANGE_FORSOK -> "For mange forsøk. Vent litt og prøv igjen."
    Feil.UGYLDIG_ADRESSE -> "Skriv et domene uten sti, for eksempel sky.eksempel.no."
    Feil.UGYLDIG_SVAR -> "Serveren svarte med noe Torget ikke forstår. Sjekk at domenet er en Skjold OS-installasjon."
    Feil.LAGRING -> "Kunne ikke lagre tilgangen sikkert på enheten."
    Feil.FEIL_UTSTEDER -> "Serveren har en annen sertifikatutsteder enn den du godkjente. Torget sendte ingenting. Logg inn på nytt med kode hvis du selv har byttet den."
}

/**
 * Studio-inngangen til Torget: velkomst, valg av innlogging, servervalg, paring med Skjold OS, kontoopprettelse og
 * glemt passord (begge i Skjold OS), gjenopptakelse, utlogging og oppsett. Torget har ingen demo på Android
 * (INNLOGGING.md punkt 9). Tegnet i Compose etter Skjold-OS/Studio (Velkomst.html og Innlogging.html), ikke som nettside.
 *
 * Fasiten er en nettdemo der e-post, passord og koder skrives på siden. I appen skrives aldri passord: innloggingen
 * skjer i Skjold OS i nettleseren, og appen får en tilgang som bare gjelder Torget.
 *
 * Kontoen er frivillig. Katalogen, installasjon, signaturkontroll og oppdatering virker uten, og bruker den aldri.
 * [aapen] er sann når brukeren åpner inngangen selv fra forsiden. [onLukk] kalles når den skal bort.
 */
@Composable
internal fun StudioInngang(innlogging: Innlogging, butikk: Butikk, aapen: Boolean, onLukk: () -> Unit) {
    val ctx = LocalContext.current
    val lager = remember { ctx.getSharedPreferences(LAGER, Context.MODE_PRIVATE) }
    var forste by remember { mutableStateOf(!lager.contains(NOKKEL)) }
    // Tilbake fra velkomsten første gang skjuler inngangen til neste oppstart, uten å lagre noe.
    var skjult by remember { mutableStateOf(false) }
    if ((!forste || skjult) && !aapen) return

    // Oppstart, velkomst og innlogging følger systemets lyse eller mørke tema.
    val mork = isSystemInDarkTheme()
    // Alt som gjelder kontoen kommer fra innloggingslaget. Skjermene gjør ingen nettverkskall selv.
    val tilstand by innlogging.tilstand.collectAsState()
    val feilkode by innlogging.feil.collectAsState()
    val venter by innlogging.arbeider.collectAsState()
    val innlogget = tilstand is Tilstand.Innlogget
    var side by rememberSaveable { mutableStateOf(if (innlogging.tilstand.value is Tilstand.Innlogget) Side.Tilkoblet else Side.Velkomst) }
    var utforsk by rememberSaveable { mutableStateOf<String?>(null) }
    var oppdatering by rememberSaveable { mutableStateOf<String?>(null) }
    var domene by rememberSaveable { mutableStateOf(innlogging.domene ?: "") }
    var etterServer by rememberSaveable { mutableStateOf(Side.Konto) }
    var nettleserfeil by rememberSaveable { mutableStateOf(false) }
    val haptikk = rememberHaptikk()
    val fokus = LocalFocusManager.current
    val feil = if (nettleserfeil) "Kunne ikke åpne nettleseren." else feilkode?.let(::feilmelding) ?: ""

    // Sidene følger tilstanden i laget: koden vises mens laget venter, og innlogging fører til «Velkommen tilbake».
    LaunchedEffect(tilstand) {
        when {
            tilstand is Tilstand.Venter -> side = Side.Kode
            tilstand is Tilstand.Innlogget && side in setOf(Side.Kode, Side.Konto) -> { haptikk.suksess(); side = Side.Tilkoblet }
            side == Side.Kode -> side = Side.Konto
            tilstand !is Tilstand.Innlogget && side == Side.Tilkoblet -> side = Side.Velkomst
        }
    }

    // Feil utsteder kan komme rett etter utlogging, når velkomsten vises. Den skal alltid sees, så siden med
    // innloggingen og varselet åpnes.
    LaunchedEffect(feilkode) {
        if (feilkode == Feil.FEIL_UTSTEDER && side !in setOf(Side.Konto, Side.Kode)) side = Side.Konto
    }

    // Når inngangen åpnes og på velkomsten leses domenet på nytt, også det de andre Skjold-appene deler.
    LaunchedEffect(side == Side.Velkomst) { innlogging.oppfrisk(); if (domene.isEmpty()) domene = innlogging.domene ?: "" }

    Systemfelt(lyseIkonerNede = mork)

    fun gaa(til: Side) {
        innlogging.nullstillFeil(); nettleserfeil = false; side = til
    }

    /** Til en side som trenger en server. Mangler den, spør «Finn din Skjold Cloud» først (afterDomain i fasiten). */
    fun medServer(til: Side) {
        if (innlogging.domene == null) { etterServer = til; gaa(Side.Server) } else gaa(til)
    }

    fun lukk() {
        innlogging.avbryt(); innlogging.nullstillFeil(); nettleserfeil = false
        side = if (innlogging.tilstand.value is Tilstand.Innlogget) Side.Tilkoblet else Side.Velkomst
        skjult = true
        onLukk()
    }

    /** Ferdig med inngangen: valgene lagres på enheten, og oppdateringsvalget styrer «Automatisk oppdatering». */
    fun fullfor() {
        if (forste) {
            lager.edit().putString(NOKKEL, JSONObject().put("app", NOKKEL).putOpt("setup", utforsk).putOpt("prefs", oppdatering).toString()).apply()
            forste = false
        }
        oppdatering?.let { butikk.automatisk = it == OPPDATERING[1] }
        lukk()
    }

    /** Inn i appen. Første gang går veien om de to oppsettsidene (setup → prefs → done i fasiten). */
    fun videre() {
        if (forste) gaa(Side.Oppsett) else fullfor()
    }

    fun aapne(lenke: String?) {
        lenke ?: return
        nettleserfeil = runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(lenke)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isFailure
    }

    fun lagreDomene() {
        if (!innlogging.velgDomene(domene)) return
        fokus.clearFocus()
        gaa(etterServer)
        etterServer = Side.Konto
    }

    fun koble() {
        nettleserfeil = false
        if (innlogging.domene == null) medServer(Side.Konto) else innlogging.loggInn()
    }

    /** «Tilbake» på siden og tilbakeknappen på telefonen gjør det samme. */
    fun tilbake() {
        when (side) {
            Side.Velkomst, Side.Tilkoblet -> lukk()
            Side.Start -> gaa(Side.Velkomst)
            // Uten domene finnes ingen innloggingsvalg å gå tilbake til.
            Side.Server -> { etterServer = Side.Konto; gaa(if (innlogging.domene == null) Side.Velkomst else Side.Start) }
            Side.Konto, Side.Registrer, Side.Glemt -> gaa(Side.Start)
            Side.Kode -> innlogging.avbryt()
            Side.Oppsett -> gaa(if (innlogget) Side.Tilkoblet else Side.Velkomst)
            Side.Valg -> side = Side.Oppsett
        }
    }
    BackHandler { tilbake() }

    val rolig = roligBevegelse()
    AnimatedContent(
        targetState = side == Side.Velkomst,
        transitionSpec = { fadeIn(tween(if (rolig) 0 else 220)) togetherWith fadeOut(tween(if (rolig) 0 else 160)) },
        modifier = Modifier.fillMaxSize(),
        label = "inngang",
    ) { velkomst ->
        if (velkomst) {
            Velkomst(
                mork = mork,
                // Skyveknappen går til «Logg inn med Skjold», om «Finn din Skjold Cloud» når ingen server er valgt.
                onLoggInn = { medServer(Side.Konto) },
                // Uten domene kommer domenefeltet først, også på vei til innloggingsvalgene.
                onAndre = { medServer(Side.Start) },
            )
            return@AnimatedContent
        }
        val stil = remember(mork) { StudioStil(mork) }
        StudioSide(
            stil = stil,
            fot = "Skjold · Valgene lagres på denne enheten",
            onHjem = { innlogging.avbryt(); if (!innlogget) gaa(Side.Velkomst) },
        ) {
            // .entry>div: ny side kommer inn med 6 px løft og toning på 220 ms.
            val lofte = with(LocalDensity.current) { 6.dp.roundToPx() }
            AnimatedContent(
                targetState = side,
                transitionSpec = {
                    if (rolig) fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                    else (fadeIn(tween(220)) + slideInVertically(tween(220)) { lofte }) togetherWith fadeOut(tween(90))
                },
                label = "side",
            ) { naa ->
                val vert = innlogging.domene ?: ""
                Column {
                    if (naa != Side.Velkomst) {
                        Tilbakeknapp(stil) { tilbake() }
                        Spacer(Modifier.height(14.dp))
                    }
                    when (naa) {
                        Side.Start -> {
                            Sidetittel(stil, "Velg innlogging", "Velg hvordan du vil koble til Skjold Torget.")
                            Valgkort(stil, "Logg inn med Skjold", null, null) { medServer(Side.Konto) }
                            Spacer(Modifier.height(10.dp))
                            Valgkort(stil, "Finn eller bytt server", null, null) { etterServer = Side.Start; gaa(Side.Server) }
                            Spacer(Modifier.height(10.dp))
                            Valgkort(stil, "Opprett konto", null, null) { medServer(Side.Registrer) }
                            Spacer(Modifier.height(10.dp))
                            Valgkort(stil, "Glemt passordet?", null, null) { medServer(Side.Glemt) }
                        }
                        Side.Server -> {
                            Sidetittel(stil, "Finn din Skjold Cloud", "Skriv inn adressen du fikk av servereieren.")
                            Tekstfelt(stil, "Skjold-domene", domene, "sky.eksempel.no", { domene = it.removePrefix(Plassholder.SKJEMA); innlogging.nullstillFeil() }, ::lagreDomene, forstavelse = Plassholder.SKJEMA)
                            Spacer(Modifier.height(10.dp))
                            Hovedknapp(stil, "Fortsett", ::lagreDomene, pil = true)
                            Varsel(stil, feil)
                            Spacer(Modifier.height(6.dp))
                            // Fasiten har «Bruk lokal server» her. Torget har ingen egen server, men virker uten konto.
                            Tekstknapp(stil, "Fortsett uten Skjold-konto") { videre() }
                        }
                        Side.Konto -> {
                            Sidetittel(stil, "Logg inn med Skjold", "Fortsett til Skjold Torget på $vert.")
                            Hovedknapp(stil, if (venter) "Kobler til …" else "Fortsett", ::koble, aktiv = !venter, pil = !venter, merke = true)
                            Varsel(stil, feil)
                            if (feilkode == Feil.IKKE_TILGANG) {
                                Spacer(Modifier.height(10.dp))
                                Valgkort(stil, "Åpne Skjold OS i nettleseren", vert, null) { aapne(innlogging.nettleser()) }
                                Spacer(Modifier.height(10.dp))
                                Valgkort(stil, "Fortsett uten Skjold-konto", null, null) { videre() }
                            }
                            Spacer(Modifier.height(6.dp))
                            Tekstknapp(stil, "Opprett konto") { gaa(Side.Registrer) }
                            Tekstknapp(stil, "Glemt passordet?") { gaa(Side.Glemt) }
                        }
                        Side.Kode -> {
                            val gjeldende = tilstand as? Tilstand.Venter
                            Sidetittel(stil, "Skriv koden i Skjold OS", "Åpne Skjold OS, logg inn og skriv inn koden du ser her. Kom så tilbake til Torget.")
                            if (gjeldende != null) {
                                Kodefelt(stil, gjeldende.kode)
                                var igjen by remember { mutableLongStateOf(gjeldende.utloper - SystemClock.elapsedRealtime()) }
                                LaunchedEffect(gjeldende.utloper) {
                                    while (true) {
                                        igjen = gjeldende.utloper - SystemClock.elapsedRealtime()
                                        delay(500)
                                    }
                                }
                                Text(
                                    "Gyldig i ${Paring.nedtelling(igjen)}",
                                    Modifier.padding(vertical = 12.dp).fillMaxWidth(), color = stil.dempet, fontFamily = Manrope, fontSize = 13.sp, textAlign = TextAlign.Center,
                                )
                                gjeldende.kjennemerke?.let {
                                    Text(
                                        "Serverens kjennemerke: $it",
                                        Modifier.padding(bottom = 12.dp).fillMaxWidth(), color = stil.dempet, fontFamily = Manrope, fontSize = 13.sp, textAlign = TextAlign.Center,
                                    )
                                }
                                Hovedknapp(stil, "Åpne Skjold OS", { aapne(gjeldende.godkjenning) })
                                Varsel(stil, feil)
                            }
                            Spacer(Modifier.height(6.dp))
                            Tekstknapp(stil, "Avbryt") { innlogging.avbryt() }
                        }
                        Side.Registrer -> {
                            Sidetittel(stil, "Opprett konto", "Be servereieren om tilgang til Skjold Torget. Kontoen opprettes i Skjold OS på $vert.")
                            Hovedknapp(stil, "Åpne Skjold OS", { aapne(innlogging.opprettKonto()) }, pil = true)
                            Varsel(stil, feil)
                            Spacer(Modifier.height(6.dp))
                            Tekstknapp(stil, "Jeg har allerede en konto") { gaa(Side.Konto) }
                        }
                        Side.Glemt -> {
                            Sidetittel(stil, "Glemt passordet?", "Passordet tilbakestilles i Skjold OS på $vert, ikke i appen.")
                            Hovedknapp(stil, "Åpne Skjold OS", { aapne(innlogging.glemtPassord()) }, pil = true)
                            Varsel(stil, feil)
                            Spacer(Modifier.height(6.dp))
                            Tekstknapp(stil, "Bruk en annen metode") { gaa(Side.Konto) }
                        }
                        Side.Tilkoblet -> {
                            Sidetittel(stil, "Velkommen tilbake", "Skjold Torget kan bruke kontoen fra $vert.")
                            Hovedknapp(stil, "Fortsett", { videre() })
                            Spacer(Modifier.height(6.dp))
                            Tekstknapp(stil, "Bruk en annen konto") { innlogging.brukAnnenKonto(); gaa(Side.Konto) }
                            Tekstknapp(stil, "Logg ut av Skjold") { innlogging.loggUt(); gaa(Side.Velkomst) }
                        }
                        Side.Oppsett -> {
                            Framdrift(stil, 1, 2)
                            Sidetittel(stil, "Utforsk", "Hva vil du se først i Torget?")
                            Valgkort(stil, UTFORSK[0], "Se de siste tilleggene", Strek.GNIST) { utforsk = UTFORSK[0]; side = Side.Valg }
                            Spacer(Modifier.height(10.dp))
                            Valgkort(stil, UTFORSK[1], "Bla etter bruksområde", Strek.RUTER) { utforsk = UTFORSK[1]; side = Side.Valg }
                        }
                        Side.Valg -> {
                            Framdrift(stil, 2, 2)
                            Sidetittel(stil, "Oppdateringer", "Hvordan vil du holde appene oppdatert?")
                            val valgt = { valg: String -> oppdatering = valg; fullfor() }
                            Valgkort(stil, OPPDATERING[0], "Godkjenn hver oppdatering", Strek.BJELLE) { valgt(OPPDATERING[0]) }
                            Spacer(Modifier.height(10.dp))
                            Valgkort(stil, OPPDATERING[1], "Installer nye versjoner automatisk", Strek.FORNY) { valgt(OPPDATERING[1]) }
                        }
                        Side.Velkomst -> Unit
                    }
                }
            }
        }
    }
}

/**
 * Ikonene i statusfelt og navigasjonsfelt følger siden som vises: lyse over mørke flater, mørke over lyse.
 * Når inngangen lukkes, settes de tilbake til lyse, som resten av Torget (alltid mørkt) trenger.
 */
@Composable
private fun Systemfelt(lyseIkonerNede: Boolean) {
    val visning = LocalView.current
    val vindu = (visning.context as? Activity)?.window ?: return
    DisposableEffect(lyseIkonerNede) {
        val styring = WindowCompat.getInsetsController(vindu, visning)
        // Øverst ligger alltid en mørk eller farget flate (omslaget eller velkomstbildet).
        styring.isAppearanceLightStatusBars = false
        styring.isAppearanceLightNavigationBars = !lyseIkonerNede
        onDispose {
            styring.isAppearanceLightStatusBars = false
            styring.isAppearanceLightNavigationBars = false
        }
    }
}
