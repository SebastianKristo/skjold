package no.kristo.kalender

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.felles.android.Installasjon
import no.kristo.felles.nett.Domenebok
import org.json.JSONObject

/**
 * Adressen til Skjold OS slik brukeren skriver den, gjort om til `https://vert[:port]`. Samme regel som Studio
 * (connect() i Innlogging.html): bare https, bare vertsnavn eller IP med valgfri port, ingen sti, bruker eller spørring.
 * Returnerer null når adressen ikke kan brukes.
 */
internal fun skjoldOsOrigin(tekst: String): String? {
    val verdi = tekst.trim()
    if (!Regex("^(?:https://)?[a-z0-9.-]+(?::[0-9]{1,5})?/?$", RegexOption.IGNORE_CASE).matches(verdi)) return null
    val uten = (if (verdi.startsWith("https://", ignoreCase = true)) verdi.substring(8) else verdi).trimEnd('/').lowercase()
    val vert = uten.substringBefore(':')
    val port = uten.substringAfter(':', "")
    if (vert.isEmpty() || vert.startsWith('.') || vert.endsWith('.') || vert.startsWith('-') || vert.endsWith('-') || ".." in vert) return null
    if (port.isEmpty() || port == "443") return "https://$vert"
    val nummer = port.toIntOrNull() ?: return null
    if (nummer !in 1..65535) return null
    return "https://$vert:$nummer"
}

/** Sekssifret kode vist som «012 345». Innledende nuller beholdes. */
internal fun skjoldKodeVist(kode: String): String = if (kode.length == 6) kode.substring(0, 3) + " " + kode.substring(3) else kode

/** Kontrakten appen følger (Skjold-OS/Studio/INNLOGGING.md). */
internal const val INNLOGGING_KONTRAKT = "0.4"

/** Tilstandene i kontraktens punkt 7. Skjermene viser dem slik de vil. */
internal enum class InnloggingTilstand { IngenServer, Klar, VenterPaGodkjenning, KreverEngangskode, Innlogget, Utlogget }

/** Feilene i kontraktens punkt 7. Hver feil har sin egen melding i skjermlaget. Avbrutt er ikke en feil. */
internal enum class InnloggingFeil { Avslatt, Utlopt, FeilKode, IngenKontakt, IngenTilgang, ForMangeForsok, UgyldigAdresse, UgyldigSvar, LagringFeilet, UtstederStemmerIkke }

internal enum class InnloggingSted { IAppen, INettleser, Mangler, GjelderIkke }

/**
 * Funksjonene i kontraktens punkt 3, med hvor de ligger i Kalender for Android i dag og hvilken rute de kaller. Dette er
 * stedet som endres når Skjold får nye ruter; skjermene røres ikke. Testen SkjoldInnloggingTest låser tabellen.
 */
internal enum class InnloggingFunksjon(val id: String, val sted: InnloggingSted, val rute: String) {
    LoggInnMedSkjold("F1", InnloggingSted.INettleser, "POST ${SkjoldPlassholder.PAR_START}, ${SkjoldPlassholder.PAR_GODKJENN}#pair-<ref>, POST ${SkjoldPlassholder.PAR_KRAV}"),
    Passnokkel("F2", sted(SkjoldPlassholder.PASSNOKKEL), SkjoldPlassholder.PASSNOKKEL),
    QrKode("F3", sted(SkjoldPlassholder.QR_KODE), SkjoldPlassholder.QR_KODE),
    PassordOgTofaktor("F4", sted(SkjoldPlassholder.PASSORD), SkjoldPlassholder.PASSORD),
    FinnEllerByttServer("F5", InnloggingSted.IAppen, ""),
    OpprettKonto("F6", InnloggingSted.INettleser, SkjoldPlassholder.OPPRETT_KONTO),
    GlemtPassord("F7", InnloggingSted.INettleser, SkjoldPlassholder.GLEMT_PASSORD),
    VelkommenTilbake("F8", InnloggingSted.IAppen, "GET ${SkjoldPlassholder.MEG}"),
    LoggUt("F9", InnloggingSted.IAppen, "DELETE ${SkjoldPlassholder.LOGG_UT}, POST /finans/api/auth/logout"),
    BrukLokalServer("V1", InnloggingSted.IAppen, "POST /finans/api/login"),
    FortsettLokalt("V2", InnloggingSted.GjelderIkke, ""),
    Demo("V3", InnloggingSted.GjelderIkke, ""),
}

/** Tom plassholder betyr at funksjonen mangler hos Skjold. */
private fun sted(rute: String) = if (rute.isEmpty()) InnloggingSted.Mangler else InnloggingSted.IAppen

/** Status fra starten av paringen gjort om til kontraktens feil (punkt 8). */
internal fun parStartFeil(status: Int): InnloggingFeil = when (status) {
    400, 403 -> InnloggingFeil.IngenTilgang
    429 -> InnloggingFeil.ForMangeForsok
    else -> InnloggingFeil.IngenKontakt
}

/** Status fra kravet i paringen. 404 kommer bare før fristen, fordi laget teller de 180 sekundene selv. */
internal fun parKravFeil(status: Int): InnloggingFeil = when (status) {
    404 -> InnloggingFeil.Avslatt
    401 -> InnloggingFeil.Utlopt
    else -> InnloggingFeil.IngenKontakt
}

private const val DOMENE_PREF = "skjold_os_adresse"

/** Det delte domenet appen sist tok stilling til, så en endring i en annen Skjold-app oppdages. */
private const val DELT_SETT_PREF = "skjold_os_delt_sett"

@Volatile private var domenebokLager: Domenebok? = null

/** Kalenders domene sammen med det delte på enheten (Installasjon.kt). Kallene på boka skal gå utenfor hovedtråden. */
internal fun domenebok(ctx: Context): Domenebok = domenebokLager ?: synchronized(SkjoldPlassholder) {
    domenebokLager ?: ctx.applicationContext.let { app ->
        val p = app.getSharedPreferences("kalender_prefs", Context.MODE_PRIVATE)
        Installasjon.bok(app, object : Domenebok.Lager {
            override var eget: String
                get() = skjoldDomene(app)
                set(v) { p.edit().putString(DOMENE_PREF, v).apply() }
            override var sett: String?
                get() = p.getString(DELT_SETT_PREF, null)
                set(v) { p.edit().putString(DELT_SETT_PREF, v).apply() }
        }) { "https://$it" }
    }.also { domenebokLager = it }
}

/** Skjold-domenet brukeren har valgt (F5), som `https://vert[:port]`. Tomt når ingen server er valgt. Ingen fast standard. */
internal fun skjoldDomene(ctx: Context): String = ctx.getSharedPreferences("kalender_prefs", Context.MODE_PRIVATE).getString(DOMENE_PREF, "").orEmpty()
    .takeIf { skjoldOsOrigin(it) == it }.orEmpty()

/**
 * F9: trekker tilgangen fra paringen tilbake hos Skjold OS. Kalles med økten som nettopp er slettet lokalt, så utloggingen
 * på enheten gjelder uansett svar. Bare økter fra paringen har en tilgang Skjold kjenner.
 */
internal suspend fun skjoldTrekkTilbake(ctx: Context, okt: KalSession) {
    if (okt.via != "skjold-os") return
    // Eldre økter har ikke lagret adressen til Skjold OS. Der er den domenet.
    val os = okt.os ?: skjoldDomene(ctx).ifEmpty { return }
    trekkTilbake(os, okt.token, okt.pin)
}

private suspend fun trekkTilbake(os: String, tilgang: String, pin: String?) {
    runCatching { KalApi(os, tilgang, pin).delete(SkjoldPlassholder.LOGG_UT) }
}

/**
 * Finner Skjold OS fra domenet brukeren skrev (OS-027): adressen slik den er, så «sky.» foran. Bare et riktig svar på
 * [SkjoldPlassholder.TILLIT] over gyldig sertifikat godtas, og ingenting om brukeren sendes med. Null når ingen av dem svarer riktig.
 */
internal suspend fun finnSkjoldOs(domene: String, hent: suspend (String) -> String = ::hentTillit): String? {
    for (os in SkjoldPlassholder.osKandidater(domene)) {
        try { if (SkjoldPlassholder.erTillit(hent(os))) return os } catch (_: KalApiException) { }
    }
    return null
}

private suspend fun hentTillit(os: String): String = KalApi(os, null).request("GET", SkjoldPlassholder.TILLIT, timeout = 8_000, read = 8_000)

/** Tilgangen kunne ikke tas i bruk hos Kalender-tjenesten. */
internal class TjenesteFeil(val feil: InnloggingFeil) : Exception()

/**
 * Prøver adressene til Kalender-tjenesten i rekkefølge, og gir den første som kjenner tilgangen, med id-en til kontoen.
 * [hent] spør om [SkjoldPlassholder.MEG]. Sier en tjeneste nei til tilgangen, prøves ikke flere.
 */
internal suspend fun finnTjeneste(adresser: List<String>, hent: suspend (String) -> String): Pair<String, String> {
    var feil = InnloggingFeil.IngenKontakt
    for (adresse in adresser) {
        try {
            val meg = JSONObject(hent(adresse))
            if (meg.getString("app") != SkjoldPlassholder.TJENESTE) throw TjenesteFeil(InnloggingFeil.IngenTilgang)
            return adresse to meg.getString("id")
        } catch (e: KalApiException) {
            if (e.status == 401 || e.status == 403) throw TjenesteFeil(InnloggingFeil.IngenTilgang)
            if (e.utsteder) feil = InnloggingFeil.UtstederStemmerIkke
        } catch (_: org.json.JSONException) {
            feil = InnloggingFeil.UgyldigSvar
        }
    }
    throw TjenesteFeil(feil)
}

/** Kjennemerket i feltet trust fra paringen. Null når serveren ikke har egen utsteder, eller verdien ikke er et kjennemerke. */
internal fun tillit(svar: JSONObject): String? = svar.optJSONObject("trust")?.optString("pin")?.takeIf { gyldigKjennemerke(it) }

/**
 * Innloggingslaget for Skjold Kalender på Android: alle kall mot Skjold OS og innganger til Kalenders egen server.
 * Skjermene (ui/Velkomst.kt) kaller bare dette laget. Her finnes ingen farger, tekster eller oppsett.
 *
 * Paring mot Skjold OS: start → brukeren godkjenner koden i nettleseren → krav. Adresser og ruter står i
 * SkjoldPlassholder.kt. Passordet skrives bare i nettleseren hos OS. Tilgangen (skm_…) sendes bare til Kalender-inngangen
 * på den samme verten og til Skjold OS selv (utlogging her, Google Kalender i SkjoldGoogle.kt), og lagres kryptert av KalAuth. Koder, bevis og nøkler logges aldri.
 */
internal class SkjoldInnlogging(private val vm: KalVm, private val scope: CoroutineScope) {
    enum class Steg { Ingen, Starter, Kode, Venter }

    var steg by mutableStateOf(Steg.Ingen)
        private set
    var kode by mutableStateOf("")
        private set
    var vert by mutableStateOf("")
        private set

    /** Serverens kjennemerke i kort form, til sammenligning med nettleseren. Tomt når serveren ikke har egen utsteder eller adressen er offentlig. */
    var kjennemerke by mutableStateOf("")
        private set
    var feil by mutableStateOf<InnloggingFeil?>(null)

    private var job: Job? = null
    private var lesing: Job? = null
    private var lenke: Uri? = null

    fun domene(ctx: Context): String = skjoldDomene(ctx)

    fun tilstand(ctx: Context): InnloggingTilstand = when {
        vm.session != null -> InnloggingTilstand.Innlogget
        steg == Steg.Kode || steg == Steg.Venter -> InnloggingTilstand.VenterPaGodkjenning
        domene(ctx).isEmpty() -> InnloggingTilstand.IngenServer
        else -> InnloggingTilstand.Klar
    }

    /** F5 og F1: finner Skjold OS, lagrer domenet når det svarer, og starter paringen. Returnerer false når adressen ikke kan brukes. */
    fun loggInnMedSkjold(ctx: Context, adresse: String): Boolean {
        val origin = skjoldOsOrigin(adresse) ?: run { feil = InnloggingFeil.UgyldigAdresse; return false }
        start(origin) { withContext(Dispatchers.IO) { domenebok(ctx).skriv(origin) } }
        return true
    }

    /** Leser det delte domenet. Kalles når velkomsten vises og når appen kommer frem igjen, men aldri under en innlogging. */
    fun lesDomene(ctx: Context) {
        if (steg != Steg.Ingen || lesing?.isActive == true) return
        lesing = scope.launch { withContext(Dispatchers.IO) { domenebok(ctx).oppdater { vm.session != null || steg != Steg.Ingen } } }
    }

    /** Venter på det delte domenet (høyst to sekunder) før [neste], så feltet ikke vises når en annen app alt kjenner det. */
    fun medDomene(ctx: Context, neste: () -> Unit) {
        lesDomene(ctx)
        val venter = lesing
        scope.launch { venter?.join(); neste() }
    }

    /** F1 med lagret domene: brukeren skriver domenet bare én gang. Returnerer false når ingen server er valgt. */
    fun fortsett(ctx: Context): Boolean {
        val origin = domene(ctx).takeIf { it.isNotEmpty() } ?: return false
        start(origin)
        return true
    }

    /** F6 og F7: konto og passord håndteres hos Skjold. Returnerer false når ingen server er valgt. */
    fun aapneKontoHosSkjold(ctx: Context, glemt: Boolean = false): Boolean {
        val origin = domene(ctx).takeIf { it.isNotEmpty() } ?: return false
        val sti = if (glemt) SkjoldPlassholder.GLEMT_PASSORD else SkjoldPlassholder.OPPRETT_KONTO
        scope.launch {
            feil = null
            val os = finnSkjoldOs(origin)
            if (os == null || runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(os + sti))) }.isFailure) feil = InnloggingFeil.IngenKontakt
        }
        return true
    }

    /** V1: innlogging rett mot Kalenders egen server. Adressen er en annen enn Skjold-domenet. */
    fun loggInnLokalt() = vm.login()

    /** [svarte] kjøres når Skjold OS er funnet, før noe annet sendes. */
    private fun start(origin: String, svarte: suspend () -> Unit = {}) {
        if (job?.isActive == true) return
        feil = null
        steg = Steg.Starter
        job = scope.launch {
            try {
                val funnet = finnSkjoldOs(origin) ?: run { feil = InnloggingFeil.IngenKontakt; return@launch }
                svarte()
                val adresse = Uri.parse(funnet)
                val os = KalApi(adresse.toString(), null)
                val svar = try {
                    JSONObject(os.post(SkjoldPlassholder.PAR_START, JSONObject().put("app", SkjoldPlassholder.TJENESTE)))
                } catch (e: KalApiException) {
                    feil = if (e.status == 0) InnloggingFeil.IngenKontakt else parStartFeil(e.status)
                    return@launch
                }
                val ref = svar.getString("ref")
                require(ref.matches(Regex("[0-9a-f]{32}")))
                val bevis = svar.getString("proof")
                val pin = svar.getString("code")
                require(pin.matches(Regex("[0-9]{6}")))
                val frist = SystemClock.elapsedRealtime() + SkjoldPlassholder.PAR_FRIST_MS
                val laas = tillit(svar).takeIf { skalLaases(adresse.host, it) }
                val laast = KalApi(adresse.toString(), null, laas)
                kjennemerke = kjennemerkeKort(laas)
                kode = pin
                vert = adresse.authority.orEmpty()
                lenke = adresse.buildUpon().path(SkjoldPlassholder.PAR_GODKJENN).fragment("pair-$ref").build()
                steg = Steg.Kode
                while (SystemClock.elapsedRealtime() < frist) {
                    delay(2400)
                    if (steg != Steg.Venter || !vm.foreground) continue
                    val grant = JSONObject(laast.post(SkjoldPlassholder.PAR_KRAV, JSONObject().put("ref", ref).put("proof", bevis)))
                    if (!grant.has("token")) continue
                    val token = grant.getString("token")
                    // Serveren skal oppgi samme utsteder ved godkjenningen som ved starten.
                    if (laas != null && tillit(grant) != laas) throw IllegalArgumentException()
                    if (grant.getString("app") != SkjoldPlassholder.TJENESTE) throw TjenesteFeil(InnloggingFeil.IngenTilgang)
                    require(token.matches(Regex("skm_[a-f0-9]{64}")))
                    // En lokal tjeneste låses til installasjonens utsteder også når Skjold OS ble funnet på et offentlig domene.
                    val pin = tillit(grant)
                    var tattIBruk = false
                    try {
                        val (server, id) = finnTjeneste(SkjoldPlassholder.tjenester(funnet, grant.optJSONObject("addresses"))) { KalApi(it, token, pin).get(SkjoldPlassholder.MEG) }
                        ensureActive()
                        if (vm.session == null) {
                            val lagret = runCatching { vm.signedIn41(KalSession(server, token, id, "Skjold Kalender", "skjold-os", pin, funnet)) }.isSuccess
                            tattIBruk = lagret && vm.session != null
                            if (!tattIBruk) feil = InnloggingFeil.LagringFeilet
                        }
                    } finally {
                        // Tilgangen kan ikke hentes på nytt. Ble den ikke tatt i bruk, skal den ikke bli stående hos Skjold OS.
                        if (!tattIBruk) withContext(NonCancellable) { trekkTilbake(funnet, token, laas) }
                    }
                    return@launch
                }
                feil = InnloggingFeil.Utlopt
            } catch (e: CancellationException) {
                throw e
            } catch (e: TjenesteFeil) {
                feil = e.feil
            } catch (e: KalApiException) {
                feil = if (e.utsteder) InnloggingFeil.UtstederStemmerIkke else if (e.status == 0) InnloggingFeil.IngenKontakt else parKravFeil(e.status)
            } catch (_: org.json.JSONException) {
                feil = InnloggingFeil.UgyldigSvar
            } catch (_: IllegalArgumentException) {
                feil = InnloggingFeil.UgyldigSvar
            } catch (_: Exception) {
                feil = InnloggingFeil.IngenKontakt
            } finally {
                kode = ""
                kjennemerke = ""
                lenke = null
                steg = Steg.Ingen
            }
        }
    }

    /** Åpner godkjenningen i systemnettleseren. Bare referansen står i lenken, aldri beviset eller koden. */
    fun aapneSkjoldOs(ctx: Context): Boolean {
        val mal = lenke ?: return false
        val ok = runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, mal)) }.isSuccess
        if (ok) steg = Steg.Venter else avbryt()
        return ok
    }

    fun avbryt() {
        job?.cancel()
    }
}
