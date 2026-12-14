package no.kristo.skjold.huske

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.felles.nett.HttpFeil
import no.kristo.felles.nett.ServerAdresse
import no.kristo.felles.tid.OsloDato
import no.kristo.skjold.huske.tolker.TListe
import no.kristo.skjold.huske.tolker.TPerson
import no.kristo.skjold.huske.tolker.TSted
import no.kristo.skjold.huske.tolker.TolkValg
import no.kristo.skjold.huske.tolker.Tolker
import no.kristo.skjold.huske.tolker.Tolking
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Det som er åpent: en av de faste listene (Nå, Fremover …) eller en liste. */
sealed class Valg {
    data class Fast(val id: String) : Valg()
    data class Liste(val id: String) : Valg()
}

/** Lagt til uten nett: vises øverst i lista til serveren har fått teksten. */
data class Ventende(val tekst: String, val liste: String?, val tittel: String)

class HuskeVm(app: Application) : AndroidViewModel(app) {
    private val ctx get() = getApplication<Application>()

    var okt by mutableStateOf(Konto.okt(app))
        private set
    var oversikt by mutableStateOf<Oversikt?>(null)
        private set
    var laster by mutableStateOf(false)
        private set
    var frakoblet by mutableStateOf(false)
        private set
    var feil by mutableStateOf<String?>(null)
    var toast by mutableStateOf<String?>(null)

    var valgt by mutableStateOf<Valg?>(null)
    var detalj by mutableStateOf<Long?>(null)
    var visInnstillinger by mutableStateOf(false)

    var tekst by mutableStateOf("")
        private set
    var tolking by mutableStateOf<Tolking?>(null)
        private set
    var lokalTolking by mutableStateOf(false)
        private set
    private var sistLagtTil: Long? = null

    var innstillinger by mutableStateOf<Innstillinger?>(null)
        private set
    var steder by mutableStateOf<List<StedLagret>>(emptyList())
        private set
    var utsettValg by mutableStateOf<List<Utsettvalg>>(emptyList())
        private set
    val ventende = mutableStateListOf<Ventende>()

    private var parseJobb: Job? = null
    private var hentJobb: Job? = null
    private var ws: WebSocket? = null
    private var wsAktiv = false

    init {
        okt?.let { start(it) }
    }

    private fun api(): HuskeApi? = okt?.let { HuskeApi(it) }

    /** Feil fra «Logg inn med Skjold» (huske://auth), vist på innloggingen. */
    var innloggingFeil by mutableStateOf<String?>(null)

    /** huske://auth?code=…&state=… fra nettleseren: bytt koden mot et app-token. */
    fun skjoldTilbake(u: android.net.Uri) {
        innloggingFeil = null
        viewModelScope.launch {
            try { loggetInn(SkjoldInn.fullfor(ctx, u)) } catch (e: Exception) { innloggingFeil = e.message ?: "Innloggingen med Skjold feilet." }
        }
    }

    fun loggetInn(o: Okt) {
        innloggingFeil = null
        Konto.lagre(ctx, o)
        Konto.settSistServer(ctx, o.server)
        okt = o
        start(o)
        koble(true)
    }

    fun loggUt() {
        koble(false)
        Synk.stopp(ctx)
        Planlegger.tom(ctx)
        Steder.fjernAlle(ctx)
        Konto.loggUt(ctx)
        Lager.slettAlt(ctx)
        okt = null
        oversikt = null
        valgt = null
        detalj = null
        ventende.clear()
    }

    private fun start(o: Okt) {
        // Hurtiglageret først, så appen virker uten nett.
        Lager.oversikt(ctx, o.konto)?.let { raa -> runCatching { oversikt = Oversikt.fra(JSONObject(raa)) } }
        Lager.innstillinger(ctx, o.konto)?.let { raa -> runCatching { innstillinger = Innstillinger.fra(JSONObject(raa)) } }
        Lager.steder(ctx, o.konto)?.let { raa -> runCatching { steder = stederFra(JSONObject(raa)) } }
        ventende.addAll(Lager.ko(ctx, o.konto).filter { it.optString("type") == "add" }.map { Ventende(it.optString("text"), it.str("list"), it.optString("text")) })
        Synk.planlegg(ctx)
        hent(alt = true)
    }

    private fun stederFra(o: JSONObject) = o.optJSONArray("places").objekter().map {
        StedLagret(it.optString("id"), it.optString("name"), it.optDouble("lat"), it.optDouble("lon"), it.optInt("radius", 150), it.str("place"))
    }

    /** Henter oversikten (og med [alt] også innstillinger, steder og utsettvalg). Sender køen først. */
    fun hent(alt: Boolean = false) {
        val api = api() ?: return
        hentJobb?.cancel()
        hentJobb = viewModelScope.launch {
            laster = true
            try {
                val sendt = runCatching { Synk.sendKo(ctx, api) }.getOrDefault(0)
                if (sendt > 0 || Lager.ko(ctx, api.okt.konto).none { it.optString("type") == "add" }) ventende.clear()
                val raa = api.oversiktRaa()
                oversikt = Oversikt.fra(JSONObject(raa))
                Lager.lagreOversikt(ctx, api.okt.konto, raa)
                frakoblet = false
                feil = null
                if (alt) {
                    runCatching { api.innstillingerRaa() }.getOrNull()?.let { r -> innstillinger = Innstillinger.fra(JSONObject(r)); Lager.lagreInnstillinger(ctx, api.okt.konto, r) }
                    runCatching { api.stederRaa() }.getOrNull()?.let { r -> steder = stederFra(JSONObject(r)); Lager.lagreSteder(ctx, api.okt.konto, r) }
                    runCatching { api.utsettValg() }.getOrNull()?.let { utsettValg = it }
                    Synk.snart(ctx)
                }
                Widget.oppdater(ctx)
            } catch (e: HttpFeil) {
                if (e.status == 401) { feil = "Innloggingen er utløpt. Logg inn på nytt."; loggUt() }
                else if (e.status == 0) frakoblet = true
                else feil = e.message
            } catch (e: Exception) {
                feil = e.message ?: "Noe gikk galt."
            } finally {
                laster = false
            }
        }
    }

    /* ---------------- Sanntid ---------------- */

    private val http by lazy { OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).readTimeout(0, TimeUnit.MILLISECONDS).build() }
    private var omforsok = 2_000L

    /** Kobler til /api/ws når appen er i forgrunnen (og fra når den går i bakgrunnen). */
    fun koble(paa: Boolean) {
        wsAktiv = paa
        if (!paa) { ws?.close(1000, null); ws = null; return }
        val o = okt ?: return
        if (ws != null) return
        // Samme regel som HTTP-kallene: klartekst (ws://) bare på lokalt nett.
        if (!ServerAdresse.tillatt(o.server)) return
        val url = o.server.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://").trimEnd('/') + "/api/ws"
        val req = Request.Builder().url(url).header("Authorization", "Bearer ${o.token}").build()
        ws = http.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) { omforsok = 2_000L }
            override fun onMessage(webSocket: WebSocket, text: String) {
                val type = runCatching { JSONObject(text).optString("type") }.getOrDefault("")
                when {
                    type == "notify" -> viewModelScope.launch { api()?.let { a -> runCatching { Varsler.hentVentende(ctx, a) } } }
                    type == "tasks" || type.startsWith("todo") || type.contains("huske") -> viewModelScope.launch { delay(150); hent() }
                }
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { igjen() }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { if (wsAktiv) igjen() }
        })
    }

    private fun igjen() {
        ws = null
        if (!wsAktiv) return
        viewModelScope.launch {
            delay(omforsok)
            omforsok = (omforsok * 2).coerceAtMost(60_000L)
            if (wsAktiv) koble(true)
        }
    }

    override fun onCleared() { koble(false); super.onCleared() }

    /* ---------------- Skriv som du snakker ---------------- */

    private fun aktivListe(): String? = (valgt as? Valg.Liste)?.id
    private fun aktivVisning(): String? = (valgt as? Valg.Fast)?.id

    /** Det tolkeren uten nett vet: listene, personene og stedene fra hurtiglageret. */
    fun lokaltValg(): TolkValg {
        val o = oversikt
        return TolkValg(
            idag = OsloDato.iDagTekst(),
            naaMin = OsloDato.minuttIDag(),
            lister = o?.lists?.map { TListe(it.id, it.name) } ?: emptyList(),
            personer = o?.members?.map { TPerson(it.id, it.name, it.username) } ?: emptyList(),
            steder = steder.map { TSted(it.id, it.name, it.lat, it.lon, it.radius, it.place) },
            aktivListe = aktivListe(),
            standardListe = o?.defaultList,
            standardVarsel = innstillinger?.defaultEarly ?: "1h",
        )
    }

    fun skriv(t: String) {
        tekst = t.take(400)
        parseJobb?.cancel()
        if (tekst.isBlank()) { tolking = null; return }
        // Lokalt med en gang (raskt, og virker uten nett), så serverens svar når brukeren tar en pause.
        tolking = Tolker.tolk(tekst, lokaltValg())
        lokalTolking = true
        val api = api() ?: return
        val naa = tekst
        parseJobb = viewModelScope.launch {
            delay(130)
            try {
                val r = tolkingFra(api.parse(naa, aktivListe()))
                if (naa == tekst) { tolking = r; lokalTolking = false; frakoblet = false }
            } catch (e: HttpFeil) {
                if (e.status == 0) frakoblet = true
            } catch (_: Exception) {
            }
        }
    }

    fun leggTil() {
        val t = tekst.trim()
        if (t.isEmpty()) return
        val api = api() ?: return
        val lokal = Tolker.tolk(t, lokaltValg())
        tekst = ""
        tolking = null
        parseJobb?.cancel()
        viewModelScope.launch {
            try {
                val r = api.add(t, aktivListe(), aktivVisning(), sistLagtTil)
                val items = r.optJSONArray("items").objekter()
                if (!r.optBoolean("edited")) sistLagtTil = items.firstOrNull()?.optLong("id")
                r.optJSONObject("toast")?.let { tt -> toast = listOf(tt.optString("text"), tt.optString("detail")).filter { it.isNotBlank() }.joinToString(" · ") }
                frakoblet = false
                hent()
            } catch (e: HttpFeil) {
                if (e.status == 0) {
                    // Uten nett: teksten legges i køen og sendes til /add når nettet er tilbake (serveren tolker den på nytt).
                    val liste = lokal.list?.id ?: aktivListe()
                    Lager.leggIKo(ctx, api.okt.konto, JSONObject().put("type", "add").put("text", t).putOpt("list", aktivListe()).putOpt("view", aktivVisning()))
                    ventende.add(0, Ventende(t, liste, lokal.items.takeIf { it.isNotEmpty() }?.joinToString(", ") ?: lokal.title))
                    frakoblet = true
                    toast = "Lagret uten nett · sendes når nettet er tilbake"
                    Synk.snart(ctx)
                } else feil = e.message
            }
        }
    }

    /* ---------------- Oppgavene ---------------- */

    private fun gjor(handling: suspend (HuskeApi) -> JSONObject?, koType: JSONObject? = null) {
        val api = api() ?: return
        viewModelScope.launch {
            try {
                val r = handling(api)
                (r?.opt("toast") as? String)?.let { toast = it }
                hent()
            } catch (e: HttpFeil) {
                if (e.status == 0 && koType != null) {
                    Lager.leggIKo(ctx, api.okt.konto, koType)
                    frakoblet = true
                    toast = "Lagret uten nett"
                    Synk.snart(ctx)
                } else feil = e.message
            }
        }
    }

    fun ferdig(id: Long) {
        // Vises som gjort med en gang (optimistisk); serveren svarer med neste forekomst for gjentakelser.
        oversikt = oversikt?.let { o -> o.copy(items = o.items + (id to (o.items[id]?.copy(done = true) ?: return@let o))) }
        gjor({ it.ferdig(id) }, JSONObject().put("type", "ferdig").put("id", id))
    }

    fun angre(id: Long) = gjor({ it.endre(id, JSONObject().put("done", false)) })
    fun utsett(id: Long, preset: String?) = gjor({ it.utsett(id, preset) }, JSONObject().put("type", "utsett").put("id", id).putOpt("preset", preset))
    fun fjernUtsettelse(id: Long) = gjor({ it.fjernUtsettelse(id) })
    fun endre(id: Long, felt: JSONObject) = gjor({ it.endre(id, felt) })
    fun slett(id: Long) { detalj = null; gjor({ it.slett(id); null }) }
    fun merk(id: Long, paa: Boolean) = endre(id, JSONObject().put("flag", paa))

    fun underoppgave(o: Oppgave, indeks: Int?, ny: String? = null) {
        val subs = o.subs.mapIndexed { i, s -> JSONObject().put("id", s.id).put("n", s.n).put("done", if (i == indeks) !s.done else s.done) }.toMutableList()
        if (!ny.isNullOrBlank()) subs += JSONObject().put("n", ny.trim()).put("done", false)
        endre(o.id, JSONObject().put("subs", JSONArray(subs)))
    }

    /**
     * «Endre med tekst» i detaljene: tolker teksten (serveren, eller tolkeren uten nett) og endrer bare det som ble forstått.
     * Eksempel: «fredag kl 9», «hver mandag», «merk», «#handling», «til Kari», «når jeg kommer hjem».
     */
    fun endreMedTekst(x: Oppgave, tekst: String) {
        val t = tekst.trim()
        if (t.isEmpty()) return
        val api = api() ?: return
        viewModelScope.launch {
            val tolk = try { tolkingFra(api.parse(t, x.list)) } catch (_: Exception) { Tolker.tolk(t, lokaltValg().copy(aktivListe = x.list)) }
            val felt = JSONObject()
            tolk.due?.let { felt.put("due", it) }
            tolk.time?.let { felt.put("time", it); if (tolk.due == null && x.due == null) felt.put("due", OsloDato.iDagTekst()) }
            if (tolk.rep != "none") felt.put("rep", tolk.rep)
            if (tolk.early != "none" && Regex("""\bfør\b""", RegexOption.IGNORE_CASE).containsMatchIn(t)) felt.put("early", tolk.early)
            if (tolk.flag) felt.put("flag", true)
            tolk.list?.takeIf { it.via == "tagg" || it.via == "navn" }?.let { felt.put("list", it.id) }
            tolk.assignee?.let { felt.put("assignee", it.id) }
            tolk.geo?.let { g -> felt.put("geo", JSONObject().put("lat", g.lat).put("lon", g.lon).put("radius", g.radius).put("on", g.on).put("label", g.label)) }
                ?: tolk.place?.let { felt.put("place", it).put("geo", JSONObject.NULL) }
            if (felt.length() == 0) { toast = "Forstod ikke hva som skulle endres"; return@launch }
            toast = tolk.chips.filter { it.kind != "title" }.joinToString(" · ") { it.text }.ifBlank { "Endret" }
            endre(x.id, felt)
        }
    }

    /** Dra og slipp i en liste: hele rekkefølgen sendes (PUT /lists/:id/order). Vises med en gang. */
    fun nyRekkefolge(listId: String, ids: List<Long>) {
        oversikt = oversikt?.let { o -> o.copy(lists = o.lists.map { if (it.id == listId) it.copy(order = ids) else it }) }
        gjor({ it.rekkefolge(listId, ids) })
    }

    /** Flytter en oppgave til en annen liste (øverst). */
    fun flyttTil(id: Long, listId: String) = gjor({ it.flytt(id, listId, null, null) })

    /* ---------------- Grupper og lister ---------------- */

    fun lukkGruppe(g: Gruppe) {
        oversikt = oversikt?.let { o -> o.copy(groups = o.groups.map { if (it.id == g.id) it.copy(collapsed = !g.collapsed) else it }) }
        gjor({ it.endreGruppe(g.id, collapsed = !g.collapsed) })
    }

    fun nyGruppe(navn: String) = gjor({ it.nyGruppe(navn) })
    fun omdopGruppe(g: Gruppe, navn: String) = gjor({ it.endreGruppe(g.id, name = navn) })
    fun slettGruppe(g: Gruppe) = gjor({ it.slettGruppe(g.id); null })

    /** Flytter en liste til en gruppe (null = uten gruppe), sist i gruppen. */
    fun flyttListe(listId: String, gruppeId: String?) {
        val o = oversikt ?: return
        val groups = o.groups.map { g -> g.copy(lists = g.lists.filter { it != listId } + if (g.id == gruppeId) listOf(listId) else emptyList()) }
        val ungrouped = o.ungrouped.filter { it != listId } + if (gruppeId == null) listOf(listId) else emptyList()
        oversikt = o.copy(groups = groups, ungrouped = ungrouped)
        gjor({ it.lagreOppsett(groups, ungrouped) })
    }

    /** Ny rekkefølge på listene i en gruppe (dra og slipp i sidepanelet). */
    fun listeRekkefolge(gruppeId: String?, lists: List<String>) {
        val o = oversikt ?: return
        val groups = o.groups.map { if (it.id == gruppeId) it.copy(lists = lists) else it }
        val ungrouped = if (gruppeId == null) lists else o.ungrouped
        oversikt = o.copy(groups = groups, ungrouped = ungrouped)
        gjor({ it.lagreOppsett(groups, ungrouped) })
    }

    fun nyListe(navn: String, farge: String?, medlemmer: List<String>, gruppeId: String? = null) = gjor({ a ->
        val r = a.nyListe(navn, farge, medlemmer)
        val id = (r.optJSONObject("list")?.optString("id") ?: r.optString("id")).takeIf { it.isNotBlank() }
        if (id != null) {
            valgt = Valg.Liste(id)
            // Legg lista i gruppen som ble valgt (serveren legger nye lister uten gruppe).
            val o = oversikt
            if (gruppeId != null && o != null) {
                val groups = o.groups.map { g -> g.copy(lists = g.lists.filter { it != id } + if (g.id == gruppeId) listOf(id) else emptyList()) }
                runCatching { a.lagreOppsett(groups, o.ungrouped.filter { it != id }) }
            }
        }
        r
    })

    fun delListe(id: String, medlemmer: List<String>) = gjor({ it.delListe(id, medlemmer) })

    /* ---------------- Innstillinger og steder ---------------- */

    fun lagreInnstillinger(felt: JSONObject) = gjor({ a ->
        val r = a.lagreInnstillinger(felt)
        runCatching { a.innstillingerRaa() }.getOrNull()?.let { raa -> innstillinger = Innstillinger.fra(JSONObject(raa)); Lager.lagreInnstillinger(ctx, a.okt.konto, raa) }
        r
    })

    fun provevarsel() = gjor({ a -> a.provevarsel().also { toast = "Prøvevarsel sendt" } })

    fun nyttSted(navn: String, lat: Double, lon: Double, radius: Int, type: String?) = gjor({ a ->
        val r = a.nyttSted(navn, lat, lon, radius, type)
        runCatching { a.stederRaa() }.getOrNull()?.let { raa -> steder = stederFra(JSONObject(raa)); Lager.lagreSteder(ctx, a.okt.konto, raa) }
        Steder.oppdater(ctx, a)
        r
    })

    fun slettSted(id: String) = gjor({ a ->
        a.slettSted(id)
        runCatching { a.stederRaa() }.getOrNull()?.let { raa -> steder = stederFra(JSONObject(raa)); Lager.lagreSteder(ctx, a.okt.konto, raa) }
        null
    })

    fun oppdaterGeofencer() { viewModelScope.launch { api()?.let { runCatching { Steder.oppdater(ctx, it) } } } }
}
