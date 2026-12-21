package no.kristo.skjold.huske

import android.content.Context
import android.net.Uri
import android.os.Build
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.felles.android.SikkerLagring
import no.kristo.felles.nett.HttpFeil
import no.kristo.felles.nett.HttpKlient
import no.kristo.felles.nett.ServerAdresse
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom

/*
 * Kallene i lab/docs/huske-kontrakt.md. Innlogging med app-token (Authorization: Bearer) fra POST /finans/api/login, som
 * Kalender og Skjoldlab-appen. Alle kall går gjennom HttpKlient i :felles (klartekst bare på lokalt nett, norske feil).
 * Feil fra serveren er {error: "Norsk tekst"} og vises som de er.
 */

/** Innlogget konto. Lagres kryptert (SikkerLagring i :felles-android), aldri i klartekst. */
data class Okt(val server: String, val token: String, val username: String, val name: String) {
    /** Nøkkel for hurtiglageret: data fra en annen konto vises aldri. */
    val konto: String get() = "$username@" + server.substringAfter("://")
}

object Konto {
    private const val FIL = "huske_konto"
    private fun p(ctx: Context) = SikkerLagring.prefs(ctx.applicationContext, FIL)

    fun okt(ctx: Context): Okt? {
        val p = p(ctx)
        val s = p.getString("server", null) ?: return null
        val t = p.getString("token", null) ?: return null
        return Okt(s, t, p.getString("username", "") ?: "", p.getString("name", "") ?: "")
    }

    fun lagre(ctx: Context, o: Okt) {
        p(ctx).edit().putString("server", o.server).putString("token", o.token).putString("username", o.username).putString("name", o.name).apply()
    }

    fun loggUt(ctx: Context) { p(ctx).edit().clear().apply() }

    /** Skjold Huske som egen tjeneste (huske/ i samle-repoet): Skjold-adressen fra Skjold Cloud. Skjoldlab-adresser virker også. */
    private fun standardServer(ctx: Context): String {
        val d = no.kristo.skjold.login.Domene.hent(ctx)
        return if (d.isBlank()) "" else "https://huske.$d"
    }

    /** Sist brukte serveradresse (fylles inn på innloggingen). Første gang: Skjold-adressen til Skjold Huske. */
    fun sistServer(ctx: Context): String = (ctx.getSharedPreferences("huske", Context.MODE_PRIVATE).getString("sist_server", "") ?: "").ifBlank { standardServer(ctx) }
    fun settSistServer(ctx: Context, s: String) { ctx.getSharedPreferences("huske", Context.MODE_PRIVATE).edit().putString("sist_server", s).apply() }
}

class HuskeApi(val okt: Okt) {
    private val http = HttpKlient(okt.server, okt.token)

    private suspend fun kall(metode: String, sti: String, body: JSONObject? = null, les: Int = 20_000): String = withContext(Dispatchers.IO) {
        http.sendOk(metode, sti, body?.toString(), les = les)
    }

    private suspend fun obj(metode: String, sti: String, body: JSONObject? = null): JSONObject =
        kall(metode, sti, body).let { if (it.isBlank()) JSONObject() else JSONObject(it) }

    suspend fun oppdateringsside(): Uri {
        // Lab krever nettleserøkt på /api/apps. Den separate Huske-serveren godtar appens token.
        val helse = obj("GET", "/api/health?boot=1")
        val her = helse.has("ready") && helse.has("steps")
        val adresse = if (her) okt.server else {
            val apper = obj("GET", "/api/apps").optJSONArray("apps").objekter()
            apper.firstOrNull { it.optString("id") == "lab" }?.str("url")
                ?: throw HttpFeil("Fant ikke Skjoldlab i Skjold Cloud.")
        }
        val base = Uri.parse(adresse)
        if (base.scheme != "https" || base.host.isNullOrBlank() || base.userInfo != null) {
            throw HttpFeil("Skjoldlab trenger en HTTPS-adresse i Skjold Cloud.")
        }
        // Når Huske er en del av Lab, oppdateres den sammen med Lab.
        return base.buildUpon().clearQuery().path(if (her) "/" else "/oppdater/huske")
            .fragment(if (her) "/innstillinger/system/upd" else null).build()
    }

    suspend fun oversiktRaa(): String = kall("GET", "/api/huske")
    suspend fun parse(text: String, list: String?): JSONObject = obj("POST", "/api/huske/parse", JSONObject().put("text", text).putOpt("list", list))
    suspend fun add(text: String, list: String?, view: String?, lastId: Long?): JSONObject =
        obj("POST", "/api/huske/add", JSONObject().put("text", text).putOpt("list", list).putOpt("view", view).putOpt("lastId", lastId))
    suspend fun endre(id: Long, felt: JSONObject): JSONObject = obj("PATCH", "/api/tasks/$id", felt)
    suspend fun slett(id: Long) { kall("DELETE", "/api/tasks/$id") }
    suspend fun ferdig(id: Long): JSONObject = obj("POST", "/api/huske/tasks/$id/complete")
    suspend fun utsett(id: Long, preset: String?): JSONObject = obj("POST", "/api/huske/tasks/$id/snooze", preset?.let { JSONObject().put("preset", it) } ?: JSONObject())
    suspend fun fjernUtsettelse(id: Long): JSONObject = obj("DELETE", "/api/huske/tasks/$id/snooze")
    suspend fun utsettValg(): List<Utsettvalg> = obj("GET", "/api/huske/snooze-options").optJSONArray("options").objekter().map { Utsettvalg(it.optString("id"), it.optString("label"), it.str("at")) }
    suspend fun flytt(id: Long, list: String?, before: Long?, after: Long?): JSONObject =
        obj("POST", "/api/huske/tasks/$id/move", JSONObject().putOpt("list", list).putOpt("before", before).putOpt("after", after))
    suspend fun rekkefolge(listId: String, ids: List<Long>): JSONObject = obj("PUT", "/api/huske/lists/${enc(listId)}/order", JSONObject().put("ids", JSONArray(ids)))
    suspend fun lagreOppsett(groups: List<Gruppe>, ungrouped: List<String>): JSONObject = obj("PUT", "/api/huske/layout", JSONObject()
        .put("groups", JSONArray(groups.map { JSONObject().put("id", it.id).put("lists", JSONArray(it.lists)) })).put("ungrouped", JSONArray(ungrouped)))
    suspend fun nyGruppe(name: String, lists: List<String> = emptyList()): JSONObject = obj("POST", "/api/huske/groups", JSONObject().put("name", name).put("lists", JSONArray(lists)))
    suspend fun endreGruppe(id: String, name: String? = null, collapsed: Boolean? = null): JSONObject =
        obj("PATCH", "/api/huske/groups/${enc(id)}", JSONObject().putOpt("name", name).putOpt("collapsed", collapsed))
    suspend fun slettGruppe(id: String) { kall("DELETE", "/api/huske/groups/${enc(id)}") }
    suspend fun nyListe(name: String, color: String?, members: List<String>): JSONObject =
        obj("POST", "/api/tasks/lists", JSONObject().put("name", name).putOpt("color", color).put("members", JSONArray(members)))
    suspend fun delListe(id: String, members: List<String>): JSONObject = obj("PATCH", "/api/tasks/lists/${enc(id)}", JSONObject().put("members", JSONArray(members)))
    suspend fun steder(): List<StedLagret> = obj("GET", "/api/huske/places").optJSONArray("places").objekter().map {
        StedLagret(it.optString("id"), it.optString("name"), it.optDouble("lat"), it.optDouble("lon"), it.optInt("radius", 150), it.str("place"))
    }
    suspend fun stederRaa(): String = kall("GET", "/api/huske/places")
    suspend fun nyttSted(name: String, lat: Double, lon: Double, radius: Int, place: String?): JSONObject =
        obj("POST", "/api/huske/places", JSONObject().put("name", name).put("lat", lat).put("lon", lon).put("radius", radius).putOpt("place", place))
    suspend fun slettSted(id: String) { kall("DELETE", "/api/huske/places/${enc(id)}") }
    suspend fun geofencer(): List<Geofence> = obj("GET", "/api/huske/geofences").optJSONArray("items").objekter().map {
        Geofence(it.optString("id"), it.optLong("taskId"), it.optString("title"), it.optDouble("lat"), it.optDouble("lon"), it.optInt("radius", 150), it.optString("on", "arrive"), it.str("label"))
    }
    suspend fun treff(taskId: Long, on: String): JSONObject = obj("POST", "/api/huske/geofences/hit", JSONObject().put("taskId", taskId).put("on", on).put("notify", true))
    suspend fun plan(dager: Int = 7): List<Planlagt> = obj("GET", "/api/huske/plan?days=$dager").optJSONArray("items").objekter().map {
        Planlagt(it.optLong("taskId"), it.optString("at"), it.optString("title"), it.optString("body"), it.optString("tag", "huske-" + it.optLong("taskId")), it.str("url"),
            it.optJSONObject("snooze")?.str("default"))
    }
    suspend fun innstillingerRaa(): String = kall("GET", "/api/huske/settings")
    suspend fun lagreInnstillinger(felt: JSONObject): JSONObject = obj("PUT", "/api/huske/settings", felt)
    suspend fun provevarsel(): JSONObject = obj("POST", "/api/huske/test-reminder")
    suspend fun ventende(since: Long): JSONObject = obj("GET", "/api/notify/pending?since=$since")

    // Google Tasks: synken kjører på serveren (Skjold Huske som egen tjeneste, huske/docs/google-tasks.md). Appen viser
    // status og kobler til i nettleseren. Skjoldlab har ikke disse rutene (404).
    suspend fun googleStatus(): JSONObject = obj("GET", "/api/google")
    suspend fun googleStart(): String = obj("POST", "/api/google/start", JSONObject().put("retur", "app")).optString("url")
    suspend fun googleSynk(): JSONObject = obj("POST", "/api/google/synk")
    suspend fun googleKobleFra(): JSONObject = obj("DELETE", "/api/google")

    companion object {
        private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")
        val enhet: String get() = "Huske (Android · ${Build.MANUFACTURER} ${Build.MODEL})".trim()

        /** GET /api/discovery: skjoldInnlogging (knappen «Logg inn med Skjold») og oppsett (serveren er ikke satt opp ennå). */
        suspend fun discovery(raaServer: String): JSONObject? = withContext(Dispatchers.IO) {
            val server = ServerAdresse.normaliser(raaServer) ?: return@withContext null
            if (!ServerAdresse.tillatt(server)) return@withContext null
            runCatching { HttpKlient(server, null).send("GET", "/api/discovery", tilkobling = 5_000, les = 5_000) }.getOrNull()
                ?.takeIf { it.ok }?.let { runCatching { JSONObject(it.body) }.getOrNull() }
        }

        /** Brukernavn og passord (og tofaktorkode) → app-token. Kaster [TofaktorTrengs] når serveren ber om koden. */
        suspend fun loggInn(raaServer: String, brukernavn: String, passord: String, kode: String?): Okt = withContext(Dispatchers.IO) {
            val server = ServerAdresse.normaliser(raaServer) ?: throw HttpFeil("Skriv inn adressen til Skjold Huske (eller Skjoldlab).")
            if (!ServerAdresse.tillatt(server)) throw HttpFeil("Bruk https:// utenfor hjemmenettet.")
            val body = JSONObject().put("password", passord).put("device", enhet).put("deviceName", enhet)
            if (brukernavn.isNotBlank()) body.put("username", brukernavn.trim())
            if (!kode.isNullOrBlank()) body.put("code", kode.trim())
            val k = HttpKlient(server, null)
            var svar = k.send("POST", "/finans/api/login", body.toString())
            if (svar.status == 404) svar = k.send("POST", "/finans/api/auth/token", body.toString())
            val o = runCatching { JSONObject(svar.body) }.getOrNull()
            if (!svar.ok) {
                if (o?.optBoolean("needsTotp") == true || o?.optBoolean("needs2fa") == true) throw TofaktorTrengs(o?.optString("error")?.takeIf { it.isNotBlank() } ?: "Skriv inn koden fra autentiseringsappen.")
                throw HttpFeil(o?.optString("error")?.takeIf { it.isNotBlank() } ?: "Innloggingen feilet (${svar.status}).", svar.status)
            }
            val token = o?.optString("token")?.takeIf { it.isNotBlank() } ?: throw HttpFeil("Uventet svar fra serveren. Er dette riktig adresse?")
            val u = o?.optJSONObject("user")
            val un = u?.optString("username")?.takeIf { it.isNotBlank() } ?: brukernavn
            Okt(server, token, un, u?.optString("name")?.takeIf { it.isNotBlank() } ?: un)
        }
    }
}

class TofaktorTrengs(melding: String) : Exception(melding)

/**
 * «Logg inn med Skjold» (PKCE): state og code_verifier lagres kryptert før nettleseren åpnes på
 * <server>/api/auth/skjold/start?client=huske&redirect=huske://auth&state=…&cc=…. Svaret kommer som
 * huske://auth?code=…&state=… og byttes mot et app-token med POST /api/auth/token (engangskode, 60 s).
 * Virker mot Skjold Huske (egen tjeneste) og mot Skjoldlab.
 */
object SkjoldInn {
    const val CLIENT = "huske"
    const val REDIRECT = "huske://auth"
    private fun p(ctx: Context) = SikkerLagring.prefs(ctx.applicationContext, "huske_skjold_inn")
    private fun b64(b: ByteArray): String = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    private fun tilfeldig(n: Int): String = ByteArray(n).also { SecureRandom().nextBytes(it) }.let(::b64)
    private fun challenge(v: String): String = b64(MessageDigest.getInstance("SHA-256").digest(v.toByteArray(Charsets.US_ASCII)))

    /** Lager state og verifier, lagrer dem og gir adressen nettleseren skal åpne. */
    fun start(ctx: Context, raaServer: String): Uri {
        val server = ServerAdresse.normaliser(raaServer) ?: throw HttpFeil("Skriv inn adressen til Skjold Huske.")
        if (!ServerAdresse.tillatt(server)) throw HttpFeil("Bruk https:// utenfor hjemmenettet.")
        val state = tilfeldig(18)
        val verifier = tilfeldig(48)
        p(ctx).edit().putString("state", state).putString("verifier", verifier).putString("server", server).putLong("at", System.currentTimeMillis()).commit()
        val q = "client=$CLIENT&redirect=" + Uri.encode(REDIRECT) + "&state=" + Uri.encode(state) + "&cc=" + Uri.encode(challenge(verifier)) + "&cc_method=S256"
        return Uri.parse(server.trimEnd('/') + "/api/auth/skjold/start?" + q)
    }

    /** huske://auth?code=…&state=… → app-token. Kaster [HttpFeil] med norsk tekst. */
    suspend fun fullfor(ctx: Context, u: Uri): Okt = withContext(Dispatchers.IO) {
        val pr = p(ctx)
        val state = pr.getString("state", null)
        val verifier = pr.getString("verifier", null)
        val server = pr.getString("server", null)
        pr.edit().clear().apply()
        u.getQueryParameter("error")?.let { throw HttpFeil(u.getQueryParameter("error_description")?.takeIf { d -> d.isNotBlank() } ?: "Innloggingen med Skjold ble avbrutt.") }
        if (state == null || verifier == null || server == null || u.getQueryParameter("state") != state) throw HttpFeil("Innloggingen med Skjold er utløpt. Prøv igjen.")
        val code = u.getQueryParameter("code")?.takeIf { it.isNotBlank() } ?: throw HttpFeil("Skjold sendte ingen kode. Prøv igjen.")
        val body = JSONObject().put("code", code).put("code_verifier", verifier).put("client", CLIENT).put("redirect", REDIRECT)
            .put("device", HuskeApi.enhet).put("deviceName", HuskeApi.enhet)
        val svar = HttpKlient(server, null).send("POST", "/api/auth/token", body.toString())
        val o = runCatching { JSONObject(svar.body) }.getOrNull()
        if (!svar.ok) throw HttpFeil(o?.optString("error")?.takeIf { it.isNotBlank() } ?: "Innloggingen med Skjold feilet (${svar.status}).", svar.status)
        val token = o?.optString("token")?.takeIf { it.isNotBlank() } ?: throw HttpFeil("Uventet svar fra serveren.")
        val bruker = o?.optJSONObject("user")
        val un = bruker?.optString("username")?.takeIf { it.isNotBlank() } ?: "skjold"
        Okt(server, token, un, bruker?.optString("name")?.takeIf { it.isNotBlank() } ?: un)
    }
}
