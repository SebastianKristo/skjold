package no.kristo.skjold.torden.data

import android.annotation.SuppressLint
import android.content.Context
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume

/* ---------------- Skjold Torden: tilstanden ----------------
   Samme flyt som iOS-appen (TordenStore.swift og Vaer/Tilpasning/LabStore.swift). Uten serveradresse starter appen på
   egen hånd (værlaget i appen, Lokal.kt) og går rett til værsiden. Med server: adresse → innlogging eller oppsett →
   værsiden. Stedene er de samme som «Mine steder» på serveren (/api/weather/places), og været for hvert sted
   hentes med /api/weather/full og huskes i 15 minutter. */

enum class Tilstand { STARTER, SERVER, INNLOGGING, OPPSETT, KLAR }

object Torden {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    var tilstand by mutableStateOf(Tilstand.STARTER)
    var oppstart by mutableStateOf<Oppstart?>(null)
    var melding by mutableStateOf<String?>(null)
    var toast by mutableStateOf<String?>(null)

    val steder = mutableStateListOf<Sted>()
    val vaer = mutableStateMapOf<String, Vaer>()
    val feil = mutableStateMapOf<String, String>()
    var valgt by mutableStateOf("")

    /** Min posisjon (når den er slått på og telefonen vet hvor den er). */
    var gps by mutableStateOf<Sted?>(null)
    var posisjonPa by mutableStateOf(false)
    /** Appen mangler tillatelsen til posisjon: avslått i dialogen, eller trukket tilbake i systeminnstillingene. */
    var posisjonAvslatt by mutableStateOf(false)

    var fahrenheit by mutableStateOf(false)
    var kmt by mutableStateOf(false)

    private val henter = mutableMapOf<String, Job>()
    private var toastJobb: Job? = null

    /** Stedene på sidene: Min posisjon først (når den finnes), så de lagrede. */
    val sider: List<Sted> get() = listOfNotNull(gps) + steder

    fun init(c: Context) {
        Konto.start(c)
        Lokal.start(c)
        Lokal.versjon = no.kristo.skjold.torden.BuildConfig.VERSION_NAME
        Ekstra.start(c)
        Widgets.start(c)
        fahrenheit = Konto.fahrenheit
        kmt = Konto.kmt
        posisjonPa = Konto.posisjon
        valgt = Konto.valgtSted
    }

    // ── oppstart og innlogging ───────────────────────────────────────────────

    /** Uten serveradresse svarer værlaget i appen på /api/oppstart med en lokal bruker, så resten går som med en server. */
    fun start() {
        scope.launch {
            try {
                val o = Oppstart.fra(Api.hentObjekt("/api/oppstart"))
                oppstart = o
                tilstand = when {
                    o.oppsett -> Tilstand.OPPSETT
                    !o.innlogget -> Tilstand.INNLOGGING
                    else -> { innlogget(); Tilstand.KLAR }
                }
            } catch (e: TordenFeil) {
                melding = e.melding
                tilstand = if (Konto.lokal || Konto.okt == null) Tilstand.SERVER else Tilstand.INNLOGGING
            }
        }
    }

    /** Appen på egen hånd: ingen Torden-server, bare været, og stedene lagres på enheten. */
    val erLokal: Boolean get() = Konto.lokal

    /** «Bruk uten innlogging»: glemmer serveren (adressen huskes til neste innlogging) og starter på egen hånd. */
    fun brukUtenInnlogging() {
        if (Konto.adresse.isNotEmpty()) Konto.forrigeAdresse = Konto.adresse
        Konto.adresse = ""
        oppstart = null
        melding = null
        nullstill()
        tilstand = Tilstand.STARTER
        start()
    }

    /** Fra appen på egen hånd til innloggingen (Koble til Torden, så Logg inn med Skjold). */
    fun tilInnlogging() {
        melding = null
        tilstand = Tilstand.SERVER
    }

    /** Kobler til en ny server. Gir feilteksten, eller null når det gikk. */
    suspend fun koble(skrevet: String, protokoll: Protokoll, port: String): String? {
        val k = Api.kandidater(skrevet, protokoll, port)
        if (k.isEmpty()) return "Skriv inn adressen til Torden-serveren."
        val funnet = Api.finnServer(k)
            ?: return "Fant ingen Torden-server på ${Api.rydd(skrevet)}. Sjekk adressen og at serveren kjører."
        Konto.adresse = funnet
        return try {
            val o = Oppstart.fra(Api.hentObjekt("/api/oppstart"))
            oppstart = o
            if (o.innlogget) { innlogget(); tilstand = Tilstand.KLAR } else tilstand = if (o.oppsett) Tilstand.OPPSETT else Tilstand.INNLOGGING
            null
        } catch (e: TordenFeil) {
            e.melding
        }
    }

    suspend fun loggInn(brukernavn: String, passord: String) {
        Api.send("POST", "/api/logg-inn", JSONObject().put("brukernavn", brukernavn).put("passord", passord))
        innlogget()
        tilstand = Tilstand.KLAR
    }

    suspend fun settOpp(navn: String, brukernavn: String, passord: String) {
        Api.send("POST", "/api/oppsett", JSONObject().put("navn", navn).put("brukernavn", brukernavn).put("passord", passord))
        innlogget()
        tilstand = Tilstand.KLAR
    }

    // «Sett opp med Skjold» på en ny server uten nøkkel: serveren ber Skjold Cloud om en kode, eieren godkjenner den i
    // nettleseren, og så logger eieren inn med Skjold.
    suspend fun startSkjoldOppsett(): OppsettKode =
        OppsettKode.fra(Api.send("POST", "/api/oppsett/skjold") as? JSONObject ?: JSONObject())

    suspend fun sjekkSkjoldOppsett(): OppsettKode = OppsettKode.fra(Api.hentObjekt("/api/oppsett/skjold"))

    suspend fun avbrytSkjoldOppsett() {
        try { Api.send("DELETE", "/api/oppsett/skjold") } catch (_: TordenFeil) { }
    }

    suspend fun oppdaterOppstart() {
        try { oppstart = Oppstart.fra(Api.hentObjekt("/api/oppstart")) } catch (_: TordenFeil) { }
    }

    /** Engangskoden byttes mot en Torden-økt, som API-et tar vare på. */
    suspend fun skjoldFullfort(code: String, verifier: String) {
        val s = Api.send("POST", "/api/auth/skjold/app-token", JSONObject().put("code", code).put("code_verifier", verifier)) as? JSONObject
        if (s?.optBoolean("ok") != true || Konto.okt == null) throw TordenFeil("Fikk ingen økt fra Torden-serveren.")
        Api.hentObjekt("/api/meg")
        innlogget()
        tilstand = Tilstand.KLAR
    }

    private suspend fun innlogget() {
        melding = null
        try { oppstart = Oppstart.fra(Api.hentObjekt("/api/oppstart")) } catch (_: TordenFeil) { }
        lastSteder()
    }

    /** Logger ut av Torden-serveren. Appen fortsetter på egen hånd (bare været, stedene på enheten). */
    fun loggUt() {
        scope.launch {
            if (!Konto.lokal) try { Api.send("POST", "/api/logg-ut") } catch (_: TordenFeil) { }
            Konto.okt = null
            brukUtenInnlogging()
        }
    }

    fun byttServer() {
        if (Konto.lokal) { tilInnlogging(); return }
        scope.launch {
            if (tilstand == Tilstand.KLAR) try { Api.send("POST", "/api/logg-ut") } catch (_: TordenFeil) { }
            Konto.okt = null
            nullstill()
            tilstand = Tilstand.SERVER
        }
    }

    private fun nullstill() {
        steder.clear(); vaer.clear(); feil.clear(); henter.values.forEach { it.cancel() }; henter.clear()
        Ekstra.nullstill()
    }

    private fun utlogget(e: TordenFeil): Boolean {
        if (!e.ikkeInnlogget || Konto.lokal) return false
        Konto.okt = null
        nullstill()
        tilstand = Tilstand.INNLOGGING
        melding = "Økten er ute. Logg inn igjen."
        return true
    }

    // ── stedene ─────────────────────────────────────────────────────────────

    private fun settSteder(a: JSONArray) {
        val nye = a.objekter().map { Sted.fra(it) }
        steder.clear()
        steder.addAll(nye)
        if (sider.none { it.id == valgt }) velg(sider.firstOrNull()?.id ?: "")
    }

    suspend fun lastSteder() {
        try { settSteder(Api.hentListe("/api/weather/places")) } catch (e: TordenFeil) { if (!utlogget(e)) vis(e.melding) }
    }

    fun velg(id: String) {
        valgt = id
        Konto.valgtSted = id
    }

    suspend fun sok(q: String): List<Sted> =
        Api.hentListe("/api/weather/search", mapOf("q" to q)).objekter().map { o ->
            val s = Sted.fra(o)
            s.copy(id = "${s.lat},${s.lon}", region = listOfNotNull(o.tekst("region")?.takeIf { it.isNotEmpty() }, o.tekst("country")).joinToString(", "))
        }

    fun leggTil(s: Sted, etterpa: (String?) -> Unit = {}) {
        scope.launch {
            try {
                val a = Api.send("POST", "/api/weather/places", JSONObject().put("name", s.navn).put("region", s.region)
                    .put("lat", s.lat).put("lon", s.lon)) as? JSONArray
                if (a != null) settSteder(a)
                val ny = steder.firstOrNull { st -> s.lat != null && st.lat != null && kotlin.math.abs(st.lat - s.lat) < 0.01 && kotlin.math.abs((st.lon ?: 999.0) - (s.lon ?: 0.0)) < 0.01 }
                vis("${s.navn} er lagt til")
                etterpa(ny?.id)
            } catch (e: TordenFeil) {
                if (!utlogget(e)) vis(e.melding)
                etterpa(null)
            }
        }
    }

    fun fjern(s: Sted) {
        scope.launch {
            try {
                val a = Api.send("DELETE", "/api/weather/places/" + Api.enc(s.id)) as? JSONArray
                vaer.remove(s.id)
                if (a != null) settSteder(a)
                vis("${s.navn} er fjernet")
            } catch (e: TordenFeil) { if (!utlogget(e)) vis(e.melding) }
        }
    }

    fun flytt(s: Sted, opp: Boolean) {
        val i = steder.indexOfFirst { it.id == s.id }
        val j = if (opp) i - 1 else i + 1
        if (i < 0 || j !in steder.indices) return
        val a = steder[i]; steder[i] = steder[j]; steder[j] = a
        val ider = steder.map { it.id }
        scope.launch {
            try {
                val svar = Api.send("PUT", "/api/weather/places/order", JSONObject().put("ids", JSONArray(ider))) as? JSONArray
                if (svar != null) settSteder(svar)
            } catch (e: TordenFeil) { if (!utlogget(e)) vis(e.melding) }
        }
    }

    // ── været ───────────────────────────────────────────────────────────────

    /** Henter været for et sted (høyst ett kall om gangen per sted). Gammelt vær (over 15 min) hentes på nytt. */
    fun hent(s: Sted, tving: Boolean = false) {
        val gammel = vaer[s.id]
        if (!tving && gammel != null && System.currentTimeMillis() - gammel.hentet < 15 * 60_000) return
        if (henter[s.id]?.isActive == true) return
        henter[s.id] = scope.launch {
            try {
                // MET som kilde, og sammenligningen med ECMWF (som TVData.hent i iOS-appen).
                val sted = if (s.id == Sted.GPS) mapOf("lat" to s.lat.toString(), "lon" to s.lon.toString(), "name" to s.navn) else mapOf("place" to s.id)
                val q = sted + mapOf("source" to "met", "compare" to "1")
                val w = Vaer.fra(Api.hentObjekt("/api/weather/full", q, tidsfrist = 40000))
                if (w.mock) throw TordenFeil("Kunne ikke hente været. Prøv igjen senere.")
                vaer[s.id] = w
                feil.remove(s.id)
                Ekstra.hentForSted(w.lat ?: s.lat, w.lon ?: s.lon)
                Widgets.lagre()
            } catch (e: TordenFeil) {
                if (!utlogget(e)) feil[s.id] = e.melding
            }
        }
    }

    suspend fun hentNaa(s: Sted) {
        hent(s, tving = true)
        henter[s.id]?.join()
    }

    // ── Min posisjon ────────────────────────────────────────────────────────

    fun settPosisjon(pa: Boolean, c: Context) {
        posisjonPa = pa
        Konto.posisjon = pa
        if (!pa) { posisjonAvslatt = false; gps = null; vaer.remove(Sted.GPS); return }
        oppdaterPosisjon(c)
    }

    /** Bruk telefonens stedsoppslag hvis Kartverket ikke har et navn. */
    @Suppress("DEPRECATION")
    private suspend fun lokaltNavn(c: Context, pos: Location): String? = withContext(Dispatchers.IO) {
        if (!Geocoder.isPresent()) return@withContext null
        try {
            val treff = Geocoder(c, java.util.Locale.forLanguageTag("nb-NO"))
                .getFromLocation(pos.latitude, pos.longitude, 1)?.firstOrNull()
            listOf(treff?.locality, treff?.subLocality, treff?.subAdminArea).firstOrNull { !it.isNullOrBlank() }
        } catch (_: java.io.IOException) { null }
    }

    @SuppressLint("MissingPermission")
    fun oppdaterPosisjon(c: Context) {
        // Sjekk tillatelsen først. Den kan være trukket tilbake, eller gitt igjen, i systeminnstillingene.
        val tilgang = c.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        if (tilgang) posisjonAvslatt = false
        if (!posisjonPa) return
        if (!tilgang) {
            // Stedslista sier fra og åpner Innstillinger. Ingen melding hver gang appen åpnes.
            posisjonAvslatt = true
            gps = null
            vaer.remove(Sted.GPS)
            return
        }
        scope.launch {
            val lm = c.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return@launch
            val pos: Location? = try {
                val kjent = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER)
                    .filter { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }
                    .mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
                    .maxByOrNull { it.time }
                if (kjent != null && System.currentTimeMillis() - kjent.time < 30 * 60_000) kjent
                else ferskPosisjon(lm) ?: kjent
            } catch (_: SecurityException) {
                null
            }
            if (pos == null) { vis("Fant ikke posisjonen. Er posisjon slått på?"); return@launch }
            val fraServer = try {
                val h = Api.hentObjekt("/api/weather/here", mapOf("lat" to pos.latitude.toString(), "lon" to pos.longitude.toString()))
                h.obj("place").tekst("name")?.trim()
            } catch (_: TordenFeil) { null }
            val navn = fraServer?.takeUnless { it.isBlank() || it == "Her" || it == "Min posisjon" || it.contains('°') }
                ?: lokaltNavn(c, pos) ?: "Min posisjon"
            if (!posisjonPa) return@launch
            val s = Sted(Sted.GPS, navn, "Min posisjon", Math.round(pos.latitude * 1000) / 1000.0, Math.round(pos.longitude * 1000) / 1000.0)
            val flyttet = gps?.let { it.lat != s.lat || it.lon != s.lon } ?: true
            gps = s
            if (!flyttet) vaer[s.id]?.takeIf { it.stedNavn != navn }?.let {
                vaer[s.id] = it.copy(stedNavn = navn)
                Widgets.lagre(tving = true)
            }
            hent(s, tving = flyttet)
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun ferskPosisjon(lm: LocationManager): Location? = withTimeoutOrNull(12_000) {
        val kilde = if (runCatching { lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false))
            LocationManager.NETWORK_PROVIDER else LocationManager.GPS_PROVIDER
        if (Build.VERSION.SDK_INT >= 30) {
            suspendCancellableCoroutine { k ->
                val avbryt = android.os.CancellationSignal()
                k.invokeOnCancellation { avbryt.cancel() }
                try {
                    lm.getCurrentLocation(kilde, avbryt, java.util.concurrent.Executor { it.run() },
                        java.util.function.Consumer<Location?> { l -> if (k.isActive) k.resume(l) })
                } catch (_: Exception) {
                    if (k.isActive) k.resume(null)
                }
            }
        } else {
            null
        }
    }

    // ── enheter og meldinger ────────────────────────────────────────────────

    fun settFahrenheit(v: Boolean) { fahrenheit = v; Konto.fahrenheit = v }
    fun settKmt(v: Boolean) { kmt = v; Konto.kmt = v }

    fun vis(tekst: String) {
        toast = tekst
        toastJobb?.cancel()
        toastJobb = scope.launch {
            delay(2800)
            if (toast == tekst) toast = null
        }
    }

    /** Henter flisene til værkartet og punktene for et utsnitt. */
    suspend fun kartPunkter(nord: Double, sor: Double, ost: Double, vest: Double): List<KartPunkt> {
        val o = Api.hentObjekt("/api/kart", mapOf("nord" to f4(nord), "sor" to f4(sor), "ost" to f4(ost), "vest" to f4(vest), "timer" to "12"))
        return o.liste("punkter").mapNotNull { KartPunkt.fra(it) }
    }

    private fun f4(v: Double) = String.format(java.util.Locale.ROOT, "%.4f", v)
}
