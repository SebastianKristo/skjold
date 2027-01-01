package no.kristo.kalender

import no.kristo.felles.nett.openSikker

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.time.LocalDate
import java.net.HttpURLConnection
import java.net.URL
import java.time.OffsetDateTime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/*
 * Prompt 35 (KALAND35): felles for Kalender-appen (fasit: Kalender App.dc.html → ask()/dayOf(), calApply(), genRows/notRows).
 *  - parseDay35(): felles dag-tolkning («i morgen?», «imorgen», «i morra», «tomorrow», «overmorgen», «i går», ukedag, dato).
 *  - Kal35Prefs: Innstillinger (Uken starter, Åpne i, Standard varighet, Tidslinje starter, varsler), lokale kalenderfarger og
 *    «Skjul fra menyen» (brukes når serveren ikke kan lagre dem ennå), synk mot PUT /api/kalender/calendars/prefs.
 *  - Kal35Repo: PATCH farge/hidMenu, iCal-abonnement og Home Assistant (SERVER35, «Felles API» i kontrakten).
 */

/* ---------------- Dag-tolkning ---------------- */

/** Små bokstaver, uten ? ! , ; « » " (og . / : som ikke står mellom tall), ett mellomrom, og mellomrom foran og bak. */
fun norm35(q: String): String {
    var s = q.lowercase().replace('\n', ' ').replace(Regex("[?!,;«»\"“”]"), " ").replace("'", "")
    s = s.replace(Regex("(?<!\\d)[.:]|[.:](?!\\d)"), " ")
    return " " + s.replace(Regex("\\s+"), " ").trim() + " "
}

private val MX35 = listOf("jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des")

/**
 * Dagen et spørsmål handler om, eller null. Godtar råtekst eller norm35-tekst.
 * overmorgen/overimorgen → +2 · i morgen/imorgen/i morra/imorgo/tomorrow → +1 · i dag/idag/i kveld/i natt/today/tonight → 0 ·
 * i går → −1 · (neste) fredag · 25.10 / 25.10.27 · 25. okt.
 */
fun parseDay35(q: String, T: LocalDate = today()): LocalDate? {
    val ql = if (q.startsWith(" ") && q.endsWith(" ")) q else norm35(q)
    if (Regex(" (i )?(overmorgen|overimorgen|over i morgen) | day after tomorrow ").containsMatchIn(ql)) return T.plusDays(2)
    if (Regex(" (i ?morgen|i ?morra|imorgo|tomorrow) ").containsMatchIn(ql)) return T.plusDays(1)
    if (Regex(" (i ?går|igår|yesterday) ").containsMatchIn(ql)) return T.minusDays(1)
    if (Regex(" (i ?dag|i ?kveld|i ?natt|today|tonight) ").containsMatchIn(ql)) return T
    Regex("(neste\\s+)?(søndag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag)").find(ql)?.let { m ->
        var df = ((WD.indexOf(m.groupValues[2]) - T.jsDay + 7) % 7).let { if (it == 0) 7 else it }
        if (m.groupValues[1].isNotEmpty() && df < 7) df += 7
        return T.plusDays(df.toLong())
    }
    Regex("(?<!\\d)(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{2,4}))?(?!\\d)").find(ql)?.let { m ->
        val y = m.groupValues[3].toIntOrNull()?.let { if (it < 100) 2000 + it else it } ?: T.year
        return runCatching { LocalDate.of(y, m.groupValues[2].toInt(), m.groupValues[1].toInt()) }.getOrNull()
    }
    Regex("(?<!\\d)(\\d{1,2})\\.? (jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)").find(ql)?.let { m ->
        return runCatching { LocalDate.of(T.year, MX35.indexOf(m.groupValues[2]) + 1, m.groupValues[1].toInt()) }.getOrNull()
    }
    return null
}

/* ---------------- Uke ---------------- */

/** Første dag i uka etter «Uken starter» (mandag / søndag). */
fun wkStart35(d: LocalDate, sun: Boolean): LocalDate = if (sun) d.minusDays((d.jsDay).toLong()) else mon(d)

/** Ukenummer (ISO 8601) for uka som starter med d0 etter innstillingen: søndag-start teller med mandagen etter. */
fun wkNo35(d: LocalDate, sun: Boolean): Int = isoW(if (sun) d.plusDays(1) else d)

/* ---------------- Farger ---------------- */

/** Fargevelgeren (12 farger, fasitens SWC). */
val SWC35: List<Long> = listOf(
    0xFFB23A2A, 0xFFE8794A, 0xFFA8661A, 0xFFC9A227, 0xFF2F7A4F, 0xFF3D7F8A, 0xFF2B5D8A, 0xFF5B4FC4, 0xFF8A3FA0, 0xFFC2477A, 0xFF6B665C, 0xFF1B1A17,
)

/** mixC(c, t, k): c blandet med t (k = andel av t). */
fun mix35(c: Long, t: Long, k: Float): Long {
    fun ch(x: Long, sh: Int) = ((x shr sh) and 0xFF).toInt()
    fun m(sh: Int) = Math.round(ch(c, sh) * (1 - k) + ch(t, sh) * k).coerceIn(0, 255).toLong()
    return 0xFF000000L or (m(16) shl 16) or (m(8) shl 8) or m(0)
}

/** Kalender med ny farge: tekstfarger regnes ut (tx = 28 % mot svart, lt = 45 % mot hvitt). Fasitens egne seks beholder sine. */
fun KCal.withColor35(c: Long): KCal {
    val base = KCALS.firstOrNull { it.c == c && (it.id == id || it.id == key) }
    return copy(c = c, tx = base?.tx ?: mix35(c, 0xFF000000, .28f), lt = base?.lt ?: mix35(c, 0xFFFFFFFF, .45f))
}

/** Kalenderne med lokale valg lagt på (farge og «Skjul fra menyen» som ikke er lagret på serveren ennå). */
fun cals35(ctx: Context, l: List<KCal>): List<KCal> {
    val col = Kal35Prefs.colors(ctx)
    val hm = Kal35Prefs.hidMenu(ctx)
    if (col.isEmpty() && hm.isEmpty()) return l
    return l.map { c ->
        var x = c
        col[c.id]?.let { x = x.withColor35(it) }
        hm[c.id]?.let { x = x.copy(hidMenu = it) }
        x
    }
}

/** Kalendere som ikke skal vises (slått av, eller skjult fra menyen). Brukes av widgetene og varslene. */
fun hiddenAll35(ctx: Context): Set<String> {
    val l = cals35(ctx, KalStore.current(ctx).cals)
    return KalPrefs.hidden(ctx) + l.filter { it.hidMenu }.map { it.id }
}

/* ---------------- Innstillinger ---------------- */

object Kal35Prefs {
    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences("kalender_prefs", Context.MODE_PRIVATE)

    /** «Uken starter»: mon | sun. */
    fun weekStart(ctx: Context): String = p(ctx).getString("p35_ws", "mon") ?: "mon"
    fun sunStart(ctx: Context): Boolean = weekStart(ctx) == "sun"
    /** «Åpne i»: mnd | uke | 3d | dag | liste. */
    fun openView(ctx: Context): String = p(ctx).getString("p35_ov", "mnd") ?: "mnd"
    /** «Standard varighet» i minutter (30 / 60 / 90 / 120). */
    fun defDur(ctx: Context): Int = p(ctx).getInt("p35_dd", 60)
    /** «Tidslinje starter»: now | 06 | 08. */
    fun tlStart(ctx: Context): String = p(ctx).getString("p35_tl", "now") ?: "now"
    fun notifyBirthdays(ctx: Context) = p(ctx).getBoolean("p35_nbd", true)
    fun notifyDeadlines(ctx: Context) = p(ctx).getBoolean("p35_nfr", true)
    fun notifyBrief(ctx: Context) = p(ctx).getBoolean("p35_nbr", true)
    fun travelTime(ctx: Context) = p(ctx).getBoolean("p35_ntv", false)

    fun setStr(ctx: Context, k: String, v: String) = p(ctx).edit().putString(k, v).apply()
    fun setInt(ctx: Context, k: String, v: Int) = p(ctx).edit().putInt(k, v).apply()
    fun setBool(ctx: Context, k: String, v: Boolean) = p(ctx).edit().putBoolean(k, v).apply()

    /** Lokale kalenderfarger {id: farge} (til serveren har lagret dem). */
    fun colors(ctx: Context): Map<String, Long> = runCatching {
        val o = JSONObject(p(ctx).getString("p35_col", "{}") ?: "{}")
        o.keys().asSequence().mapNotNull { k -> hexIn(o.optString(k))?.let { k to it } }.toMap()
    }.getOrDefault(emptyMap())
    fun setColor(ctx: Context, id: String, c: Long?) {
        val o = runCatching { JSONObject(p(ctx).getString("p35_col", "{}") ?: "{}") }.getOrDefault(JSONObject())
        if (c == null) o.remove(id) else o.put(id, hexOut(c))
        p(ctx).edit().putString("p35_col", o.toString()).apply()
    }

    /** Lokale «Skjul fra menyen» {id: true|false} (til serveren har lagret dem). */
    fun hidMenu(ctx: Context): Map<String, Boolean> = runCatching {
        val o = JSONObject(p(ctx).getString("p35_hm", "{}") ?: "{}")
        o.keys().asSequence().associateWith { o.optBoolean(it) }
    }.getOrDefault(emptyMap())
    fun setHidMenu(ctx: Context, id: String, v: Boolean?) {
        val o = runCatching { JSONObject(p(ctx).getString("p35_hm", "{}") ?: "{}") }.getOrDefault(JSONObject())
        if (v == null) o.remove(id) else o.put(id, v)
        p(ctx).edit().putString("p35_hm", o.toString()).apply()
    }

    /** Nøkler serveren ikke tar imot ennå (400): de lagres bare her, og serverens verdi overstyrer dem ikke. */
    fun localOnly(ctx: Context): Set<String> = p(ctx).getStringSet("p35_local", emptySet())?.toSet() ?: emptySet()
    fun markLocal(ctx: Context, k: String, on: Boolean) {
        val s = localOnly(ctx)
        p(ctx).edit().putStringSet("p35_local", if (on) s + k else s - k).apply()
    }

    /** Første synk med prompt 35: telefonens valg sendes til profilen i stedet for å hentes. */
    fun pushed(ctx: Context) = p(ctx).getBoolean("p35_pushed", false)
    fun setPushed(ctx: Context) = p(ctx).edit().putBoolean("p35_pushed", true).apply()

    /** Telefonens valg i serverens format (PUT /api/kalender/calendars/prefs). */
    fun all(ctx: Context): Map<String, Any> = mapOf(
        "weekStart" to weekStart(ctx), "openView" to openView(ctx), "defaultDuration" to defDur(ctx), "timelineStart" to tlStart(ctx),
        "notifyBirthdays" to notifyBirthdays(ctx), "notifyDeadlines" to notifyDeadlines(ctx), "notifyBrief" to notifyBrief(ctx), "travelTime" to travelTime(ctx),
        "weekNumbers" to KalPrefs.weekNo(ctx), "weather" to KalPrefs.weather(ctx), "theme" to KalPrefs.theme(ctx), "defaultReminder" to remToPref(KalPrefs.defRem(ctx)),
    )

    fun remToPref(r: Int?): String = when (r) { null -> "none"; 10 -> "10m"; 30 -> "30m"; 60 -> "1h"; 1440 -> "1d"; else -> if (r >= 1440) "1d" else if (r >= 60) "1h" else "30m" }
    private fun remFromPref(s: String): Int? = when (s) { "none" -> null; "10m" -> 10; "30m" -> 30; "1h" -> 60; "1d" -> 1440; else -> 60 }

    /** Profilens valg (prefs i GET /api/kalender/calendars) → telefonen. Ukjente/manglende felt hoppes over. */
    fun applyServer(ctx: Context, prefs: JSONObject?) {
        if (prefs == null) return
        val skip = localOnly(ctx)
        fun has(k: String) = prefs.has(k) && !prefs.isNull(k) && k !in skip
        if (has("weekStart")) prefs.optString("weekStart").takeIf { it == "mon" || it == "sun" }?.let { setStr(ctx, "p35_ws", it) }
        if (has("openView")) prefs.optString("openView").takeIf { it in setOf("mnd", "uke", "3d", "dag", "liste") }?.let { setStr(ctx, "p35_ov", it) }
        if (has("defaultDuration")) prefs.optInt("defaultDuration", 60).takeIf { it in setOf(30, 60, 90, 120) }?.let { setInt(ctx, "p35_dd", it) }
        if (has("timelineStart")) prefs.optString("timelineStart").takeIf { it in setOf("now", "06", "08") }?.let { setStr(ctx, "p35_tl", it) }
        if (has("notifyBirthdays")) setBool(ctx, "p35_nbd", prefs.optBoolean("notifyBirthdays", true))
        if (has("notifyDeadlines")) setBool(ctx, "p35_nfr", prefs.optBoolean("notifyDeadlines", true))
        if (has("notifyBrief")) setBool(ctx, "p35_nbr", prefs.optBoolean("notifyBrief", true))
        if (has("travelTime")) setBool(ctx, "p35_ntv", prefs.optBoolean("travelTime", false))
        if (has("weekNumbers")) KalPrefs.setWeekNo(ctx, prefs.optBoolean("weekNumbers", true))
        if (has("weather")) KalPrefs.setWeather(ctx, prefs.optBoolean("weather", true))
        if (has("theme")) prefs.optString("theme").takeIf { it in setOf("system", "light", "dark") }?.let { KalPrefs.setTheme(ctx, it) }
        if (has("defaultReminder")) KalPrefs.setDefRem(ctx, remFromPref(prefs.optString("defaultReminder")))
        // Prompt 46: standardkalenderen (samme som web, Homelab og Glimt).
        if (prefs.has("defaultCalendar") && !prefs.isNull("defaultCalendar")) prefs.optString("defaultCalendar").takeIf { it.isNotBlank() }?.let { Kal46Prefs.setDefCal(ctx, it) }
    }
}

/* ---------------- Server ---------------- */

/** Én Home Assistant-kalender (GET /api/kalender/ha/calendars). */
data class KHa35(val id: String, val name: String, val added: Boolean)

class KHaList35(val connected: Boolean, val entities: List<KHa35>, val error: String? = null)

object Kal35Repo {
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    /** Ett valg til profilen. Serveren uten feltet (400/404) → valget blir lokalt. */
    suspend fun putPref(ctx: Context, s: KalSession, k: String, v: Any) {
        try {
            s.api.request("PUT", "/api/kalender/calendars/prefs", JSONObject().put(k, v))
            Kal35Prefs.markLocal(ctx, k, false)
        } catch (e: KalApiException) {
            if (e.status in 400..499) Kal35Prefs.markLocal(ctx, k, true)
        }
    }

    /** Første gang: alle telefonens valg til profilen (én nøkkel per kall, så eldre servere tar imot de de kjenner). */
    suspend fun pushAll(ctx: Context, s: KalSession) {
        Kal35Prefs.all(ctx).forEach { (k, v) -> putPref(ctx, s, k, v) }
        Kal35Prefs.setPushed(ctx)
    }

    /** PATCH /api/kalender/calendars/:id {color?|hidMenu?}. true = lagret på serveren. */
    suspend fun patchCal(s: KalSession, c: KCal, body: JSONObject): Boolean {
        val sid = c.serverId ?: return false
        return try { s.api.patch("/api/kalender/calendars/" + enc(sid), body); true } catch (e: KalApiException) { false }
    }

    /** POST /api/kalender/calendars/ical {url, name, color} → 201 {calendar}. webcal:// gjøres om til https:// på serveren. */
    suspend fun addIcal(s: KalSession, url: String, name: String, color: Long) {
        s.api.post("/api/kalender/calendars/ical", JSONObject().put("url", url.trim()).put("name", name.trim()).put("color", hexOut(color)))
    }

    /** GET /api/kalender/ha/calendars → {connected, entities:[{entity_id, name, added}]}. */
    suspend fun haList(s: KalSession): KHaList35 = try {
        val o = JSONObject(s.api.get("/api/kalender/ha/calendars", timeout = 10_000))
        val a = o.optJSONArray("entities") ?: o.optJSONArray("calendars") ?: JSONArray()
        val l = (0 until a.length()).mapNotNull { i ->
            val x = a.optJSONObject(i) ?: return@mapNotNull null
            val id = x.str("entity_id", "id") ?: return@mapNotNull null
            KHa35(id, x.str("name", "friendly_name") ?: id.removePrefix("calendar."), x.optBoolean("added", false))
        }
        KHaList35(o.optBoolean("connected", l.isNotEmpty()), l)
    } catch (e: KalApiException) {
        KHaList35(false, emptyList(), if (e.status == 404) "Serveren støtter ikke Home Assistant-kalendere ennå. Oppdater Skjold OS." else e.message)
    }

    /** POST /api/kalender/calendars/ha {entities:[…]} → {calendars}. Farger fordeles fra startfargen (som i fasiten). */
    suspend fun addHa(s: KalSession, ids: List<String>, color: Long) {
        val i0 = SWC35.indexOf(color).coerceAtLeast(0)
        val colors = JSONObject().apply { ids.forEachIndexed { ix, id -> put(id, hexOut(SWC35[(i0 + ix * 2) % SWC35.size])) } }
        s.api.post("/api/kalender/calendars/ha", JSONObject().put("entities", JSONArray(ids)).put("colors", colors))
    }
}

/** Navnet gjettes fra domenet i iCal-lenken («https://www.fotball.no/…» → «Fotball»). */
fun icalName35(url: String): String {
    val host = Regex("//([^/]+)").find(url)?.groupValues?.get(1) ?: return ""
    return cap(host.removePrefix("www.").split('.').firstOrNull().orEmpty())
}

fun icalOk35(url: String): Boolean = Regex("^(webcal|https?)://\\S+", RegexOption.IGNORE_CASE).containsMatchIn(url.trim())

/** «+ Legg til kalender»-panelet: fane (ics | ha | acc), iCal-lenke og navn, farge, Home Assistant-lista og valgte entiteter. */
data class KAdd35(
    val tab: String = "ics", val url: String = "", val name: String = "", val c: Long = SWC35[6],
    val ha: KHaList35? = null, val sel: List<String> = emptyList(), val haBusy: Boolean = false, val busy: Boolean = false,
)

/*
 * Prompt 39 (KAL39): fire kalendere – Personlig · Bursdager · Skole · Helligdager (fasit: Kalendere Oppsett.dc.html 1a–1d,
 * Kalender App.dc.html CALS/CNORM/HOLI). SERVER39 sender de fire + egne med key/source/sourceLabel/badge/notify/showInBrief/…
 * og rydder 12 → 4 én gang (migration:{done, from, to, undoUntil}). Eldre servere: appen slår sammen lokalt
 * (Jobb/Familie/Helse → Personlig, Studie/Timeplan/Prøver → Skole, Google-«Sebastian…» → Personlig, dupliserte Bursdager)
 * og beregner norske helligdager selv (bevegelige fra påsken, ingen nett). Ingenting slettes – hendelsene vises bare i den nye.
 */

/** Kilde, merke og valg for én kalender (mangler på eldre servere – fylles ut lokalt). */
data class KInfo39(
    val role: String = "", val source: String = "", val sourceLabel: String = "", val badge: String = "",
    val notify: Boolean? = null, val brief: Boolean? = null, val fag: Boolean? = null,
    val url: String = "", val interval: String = "", val lastFetched: String = "", val status: String = "",
    val country: String = "", val localHolidays: Boolean = false,
) {
    fun toJson(): JSONObject = JSONObject().put("role", role).put("source", source).put("sourceLabel", sourceLabel).put("badge", badge)
        .put("notify", notify ?: JSONObject.NULL).put("brief", brief ?: JSONObject.NULL).put("fag", fag ?: JSONObject.NULL)
        .put("url", url).put("interval", interval).put("lastFetched", lastFetched).put("status", status).put("country", country)
        .put("localHolidays", localHolidays)

    companion object {
        private fun JSONObject.optB(k: String): Boolean? = if (!has(k) || isNull(k)) null else opt(k) as? Boolean

        fun fromJson(o: JSONObject?): KInfo39? = o?.let {
            KInfo39(it.optString("role"), it.optString("source"), it.optString("sourceLabel"), it.optString("badge"),
                it.optB("notify"), it.optB("brief"), it.optB("fag"), it.optString("url"), it.optString("interval"),
                it.optString("lastFetched"), it.optString("status"), it.optString("country"), it.optBoolean("localHolidays", false))
        }

        /** Feltene fra GET /api/kalender/calendars (tåler at alle mangler). */
        fun fromServer(o: JSONObject): KInfo39 {
            if (o.has("sourceLabel") || o.has("showInBrief")) Kal39.sawServerFields = true
            val key = o.optStrOrNull("key").orEmpty()
            val role = if (key in Kal39.ROLES && o.optStrOrNull("sourceLabel") != null) key else ""
            val fag = when (val v = o.opt("subjectColors")) { is Boolean -> v; is JSONObject -> true; else -> null }
            return KInfo39(
                role = role, source = o.optStrOrNull("source")?.lowercase().orEmpty(), sourceLabel = o.optStrOrNull("sourceLabel").orEmpty(),
                badge = o.optStrOrNull("badge")?.uppercase().orEmpty(), notify = o.optB("notify"), brief = o.optB("showInBrief"), fag = fag,
                url = o.optStrOrNull("url").orEmpty(), interval = o.optStrOrNull("interval").orEmpty(), lastFetched = o.optStrOrNull("lastFetched").orEmpty(),
                status = o.optStrOrNull("status").orEmpty(), country = o.optStrOrNull("country").orEmpty(),
            )
        }
    }
}

/**
 * Oppryddingen av kalenderne (Q34, E-B12). [proposed] = serveren foreslår å slå sammen [from] → [to] ([moved] hendelser flyttes) og
 * har ikke endret noe; den kjøres først når brukeren sier ja (POST /api/kalender/calendars/migration). [done] = kjørt, kan angres til [undoUntil].
 */
data class KMig39(val done: Boolean = false, val from: Int = 0, val to: Int = 0, val undoUntil: String = "", val proposed: Boolean = false, val moved: Int = 0) {
    /** Nøkkelen «Ikke nå» lagres under, så samme forslag ikke vises igjen på denne enheten (som kal39_mig på web). */
    val proposalKey: String get() = "forslag:$from-$to-$moved"

    val canUndo: Boolean get() = done && undoUntil.isNotEmpty() &&
        (runCatching { OffsetDateTime.parse(undoUntil).toInstant().toEpochMilli() > System.currentTimeMillis() }.getOrDefault(false))
}

/** Forhåndsvisning av en iCal-adresse før den lagres. */
data class KIcs39(val name: String = "", val count: Int = 0, val subjects: List<String> = emptyList(), val error: String? = null)

/** Én Google-kalender i «Hvilken kalender er hva?». role = p | b | x (ikke bruk). */
data class KGMapCal39(val googleId: String, val name: String, val color: Long, val access: String, val role: String)

data class KGMap39(
    val connected: Boolean = false, val email: String = "", val calendars: List<KGMapCal39> = emptyList(),
    val schoolUrl: String = "", val schoolStatus: String = "", val country: String = "NO", val error: String? = null, val legacy: Boolean = false,
) {
    fun names(r: String): List<String> = calendars.filter { it.role == r }.map { it.name }
}

object Kal39 {
    val ROLES = listOf("p", "b", "s", "h")
    val COLORS = mapOf("p" to 0xFFB23A2AL, "b" to 0xFF8A3FA0L, "s" to 0xFF2F7A4FL, "h" to 0xFFA39D90L)
    /** De ti fargene i Rediger (1b). */
    val PALETTE: List<Long> = listOf(0xFFB23A2A, 0xFFE8794A, 0xFFA8661A, 0xFF2F7A4F, 0xFF3D7F8A, 0xFF2B5D8A, 0xFF5B4FC4, 0xFF8A3FA0, 0xFFC2477A, 0xFF6B665C)
    val INTERVALS = listOf("15m" to "15 min", "1h" to "Hver time", "6h" to "Hver 6. time", "1d" to "Daglig")
    val COUNTRIES = listOf("NO" to "Norge", "SE" to "Sverige", "DK" to "Danmark")

    /* ---------- Tilstand fra siste GET /api/kalender/calendars ---------- */
    @Volatile var alias: Map<String, String> = emptyMap()
    @Volatile var roleIds: Map<String, String> = mapOf("p" to "p", "b" to "b", "s" to "s", "h" to "h")
    @Volatile var localHolidays: Boolean = true
    @Volatile var serverKnows: Boolean = false
    @Volatile var migration: KMig39 = KMig39()
    @Volatile var mergedFrom: Int = 0
    @Volatile internal var sawServerFields: Boolean = false

    /* ---------- Roller ---------- */

    fun roleOf(raw: String?): String = when (raw?.trim()?.lowercase().orEmpty()) {
        "p", "personlig", "privat", "jobb", "work", "j", "familie", "f", "helse", "health", "trials", "primary" -> "p"
        "b", "bursdager", "bursdag", "birthdays", "birthday" -> "b"
        "s", "studie", "skole", "timeplan", "prover", "prøver", "canvas", "study", "school", "studie 40" -> "s"
        "h", "hd", "helligdager", "helligdag", "holidays", "holiday" -> "h"
        else -> ""
    }

    fun role(c: KCal): String {
        c.p39?.role?.takeIf { it.isNotEmpty() }?.let { return it }
        val src = c.p39?.source?.takeIf { it.isNotEmpty() } ?: c.src.orEmpty()
        // Google-kalendere fra Skjold OS står for seg selv og slås aldri sammen med de fire.
        if (src == SkjoldGoogle.KILDE) return ""
        val n = c.n.lowercase()
        if (src == "own" || src == "ha" || (c.own && src != "google")) return ""
        if (src == "google") return when { "bursdag" in n || "birthday" in n -> "b"; "helligdag" in n || "holiday" in n -> "h"; else -> "p" }
        if (src == "ical" || src == "url") return when {
            "skole" in n || "timeplan" in n || "studie" in n || "tp.uio" in n -> "s"
            "helligdag" in n -> "h"
            else -> ""
        }
        // Navnet før id-en: gamle buffere hadde «h» = Helse.
        if (n in setOf("personlig", "jobb", "familie", "helse")) return "p"
        if (n == "bursdager") return "b"
        if (n in setOf("studie", "skole", "timeplan", "prøver", "studie 40")) return "s"
        if ("helligdag" in n) return "h"
        return roleOf(c.serverId ?: c.id)
    }

    private fun rank(c: KCal, r: String): Int = when {
        c.p39?.role == r && c.p39?.localHolidays != true -> 0
        c.id.lowercase() in (mapOf("p" to setOf("personlig", "p"), "b" to setOf("bursdager", "b"), "s" to setOf("skole", "studie", "s"), "h" to setOf("helligdager", "h", "hd"))[r] ?: emptySet()) -> 1
        c.src == "builtin" -> 2
        else -> 3
    }

    fun readMigration(root: JSONObject?) {
        val saw = sawServerFields
        sawServerFields = false
        serverKnows = saw || root?.has("migration") == true
        val m = root?.optJSONObject("migration") ?: return
        migration = KMig39(m.optBoolean("done", false), m.optInt("from", 0), m.optInt("to", 0), m.optStrOrNull("undoUntil").orEmpty(),
            proposed = !m.optBoolean("done", false) && m.optBoolean("proposed", false), moved = m.optInt("moved", 0))
    }

    /** Hele lista → de fire (+ egne), uten duplikater, med Helligdager når serveren ikke har den. */
    fun normalize(list: List<KCal>, root: JSONObject?): List<KCal> {
        if (root != null) readMigration(root)
        if (list.isEmpty()) return list
        val newAlias = HashMap<String, String>()
        val newRole = HashMap<String, String>()
        val byRole = LinkedHashMap<String, KCal>()
        for (r in ROLES) {
            val group = list.withIndex().filter { role(it.value) == r }.sortedWith(compareBy({ rank(it.value, r) }, { it.index })).map { it.value }
            if (group.isEmpty()) continue
            var target = group[0]
            var cnt = target.count ?: 0
            for (x in group.drop(1)) { newAlias[x.id] = target.id; cnt += x.count ?: 0 }
            target = fill(target.copy(count = if (target.count == null && cnt == 0) null else cnt), r)
            byRole[r] = target
            newRole[r] = target.id
        }
        val others = list.filter { role(it).isEmpty() }.map { fill(it, "") }
        val out = ArrayList<KCal>()
        ROLES.forEach { r -> byRole[r]?.let { out += it } }
        if (byRole["h"] == null) { out += holidayCal(); newRole["h"] = "h"; localHolidays = true } else localHolidays = byRole["h"]?.p39?.localHolidays == true
        out += others
        if (!serverKnows && list.size > out.size) mergedFrom = list.size
        alias = newAlias
        ROLES.forEach { r -> if (newRole[r] == null) newRole[r] = r }
        roleIds = newRole
        return out.distinctBy { it.id }
    }

    private fun fill(c: KCal, r: String): KCal {
        var i = c.p39 ?: KInfo39()
        if (i.source.isEmpty()) i = i.copy(source = c.src.orEmpty())
        var x = c
        if (r.isNotEmpty()) {
            i = i.copy(role = r)
            if (!serverKnows) {
                val n = x.n.lowercase()
                if (r == "s" && n in setOf("studie", "studie 40", "timeplan", "prøver")) x = x.copy(n = "Skole")
                if (r == "p" && n in setOf("jobb", "familie", "helse")) x = x.copy(n = "Personlig")
            }
            if (i.badge.isEmpty()) i = i.copy(badge = when (r) { "h" -> "INNEBYGD"; "s" -> "URL"; else -> "GOOGLE" })
            if (i.sourceLabel.isEmpty()) i = i.copy(sourceLabel = when (r) {
                "p" -> "Google"
                "b" -> "Bursdager fra kontakter"
                "s" -> if (i.url.isEmpty()) "Abonnement" else host(i.url)
                else -> countryName(i.country)
            })
            if (r == "b") x = x.copy(writable = false)
        } else if (i.badge.isEmpty()) {
            i = i.copy(badge = when (i.source) { "google" -> "GOOGLE"; "ical", "url" -> "URL"; "ha" -> "HA"; "builtin" -> "INNEBYGD"; else -> "EGEN" })
        }
        if (i.sourceLabel.isEmpty()) i = i.copy(sourceLabel = when (i.source) {
            "ha" -> "Home Assistant"
            "ical", "url" -> if (i.url.isEmpty()) "Abonnement" else host(i.url)
            "google" -> "Google"
            else -> "Egen kalender"
        })
        return x.copy(p39 = i)
    }

    fun holidayCal(): KCal = KCal(
        "h", "Helligdager", 0xFFA39D90, 0xFF5A554C, 0xFFC9C2B4, writable = false, count = holidays(today(), today().plusDays(29), "h").size,
        key = "h", src = "builtin", p39 = KInfo39(role = "h", source = "builtin", sourceLabel = "Norge", badge = "INNEBYGD", notify = false, country = "NO", localHolidays = true),
    )

    /* ---------- Hendelser ---------- */

    /** Id-en i lista for en lagret id, sammenslått kalender eller kortnøkkel. */
    fun resolve(id: String, cals: List<KCal>): String {
        if (cals.any { it.id == id }) return id
        alias[id]?.let { return it }
        val r = roleOf(id)
        if (r.isNotEmpty()) cals.firstOrNull { role(it) == r }?.let { return it.id }
        return id
    }

    // Prompt 44: Media-utgivelser varsler ikke som standard (kan slås på per kalender: notify true).
    fun notifyOff(cals: List<KCal>): Set<String> = cals.filter { it.p39?.notify == false || (it.id == "media" && it.p39?.notify != true) }.map { it.id }.toSet()

    /** Påskedag (gregoriansk, anonym algoritme). */
    fun easter(y: Int): LocalDate {
        val a = y % 19; val b = y / 100; val c = y % 100; val d = b / 4; val e = b % 4; val f = (b + 8) / 25; val g = (b - f + 1) / 3
        val h = (19 * a + b - d - g + 15) % 30; val i = c / 4; val k = c % 4; val l = (32 + 2 * e + 2 * i - h - k) % 7; val m = (a + 11 * h + 22 * l) / 451
        return LocalDate.of(y, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1)
    }

    /** Årets fridager (true) og merkedager (false). */
    fun year(y: Int): List<Triple<LocalDate, String, Boolean>> {
        val e = easter(y)
        return listOf(
            Triple(LocalDate.of(y, 1, 1), "1. nyttårsdag", true), Triple(e.minusDays(7), "Palmesøndag", false),
            Triple(e.minusDays(3), "Skjærtorsdag", true), Triple(e.minusDays(2), "Langfredag", true), Triple(e, "1. påskedag", true),
            Triple(e.plusDays(1), "2. påskedag", true), Triple(LocalDate.of(y, 5, 1), "Arbeidernes dag", true), Triple(LocalDate.of(y, 5, 17), "Grunnlovsdag", true),
            Triple(e.plusDays(39), "Kristi himmelfartsdag", true), Triple(e.plusDays(49), "1. pinsedag", true), Triple(e.plusDays(50), "2. pinsedag", true),
            Triple(LocalDate.of(y, 12, 24), "Julaften", false), Triple(LocalDate.of(y, 12, 25), "1. juledag", true), Triple(LocalDate.of(y, 12, 26), "2. juledag", true),
            Triple(LocalDate.of(y, 12, 31), "Nyttårsaften", false),
        ).sortedBy { it.first }
    }

    fun holidays(from: LocalDate, to: LocalDate, cal: String): List<KEv> {
        if (to.isBefore(from) || to.year - from.year > 4) return emptyList()
        return (from.year..to.year).flatMap { y -> year(y) }.filter { !it.first.isBefore(from) && !it.first.isAfter(to) }
            .map { (d, n, fri) -> KEv("hd-$d", n, cal, d, null, null, kind = if (fri) "fri" else "merkedag", editable = false) }
    }

    /** Innebygde helligdager når serveren ikke har kalenderen (og ikke har sendt noen). */
    fun mergeHolidays(evs: List<KEv>, from: LocalDate, to: LocalDate): List<KEv> {
        if (!localHolidays) return evs
        val h = roleIds["h"] ?: "h"
        if (evs.any { it.cal == h }) return evs
        return evs + holidays(from, to, h)
    }

    /* ---------- Tekster ---------- */

    fun host(url: String): String {
        val i = url.indexOf("//")
        if (i < 0) return url
        return url.substring(i + 2).substringBefore('/').removePrefix("www.")
    }
    fun countryName(code: String): String { val c = code.ifEmpty { "NO" }.uppercase(); return COUNTRIES.firstOrNull { it.first == c }?.second ?: c }
    fun intervalName(v: String): String = INTERVALS.firstOrNull { it.first == v }?.second ?: if (v.isEmpty()) "Hver time" else v
    fun kicker(c: KCal): String = when (c.p39?.badge) { "GOOGLE" -> "GOOGLE KALENDER"; "URL" -> "ABONNEMENT"; "INNEBYGD" -> "INNEBYGD"; "HA" -> "HOME ASSISTANT"; else -> "EGEN KALENDER" }
    fun notifyText(c: KCal): String = when (role(c)) { "b" -> "Kl. 09:00 samme dag"; "h" -> "Av som standard"; else -> "15 min før" }
    fun canRemove(c: KCal): Boolean = !SkjoldGoogle.er(c) && when (role(c)) { "p" -> false; "h" -> c.p39?.localHolidays != true; else -> true }
    fun shortTime(iso: String): String = runCatching {
        val t = OffsetDateTime.parse(iso).atZoneSameInstant(OSLO)
        val hm = hm(t.hour * 60 + t.minute)
        if (t.toLocalDate() == today()) hm else "${t.dayOfMonth}. ${MS[t.monthValue - 1]} $hm"
    }.getOrDefault(iso)
    fun validIcs(s: String): Boolean { val t = s.trim().lowercase(); return (t.startsWith("webcal://") || t.startsWith("https://") || t.startsWith("http://")) && t.length > 12 }

    /** «IN1000 – forelesning» → «IN1000», «Matematikk R2» → «Matematikk». */
    fun fag(title: String): String {
        Regex("[A-ZÆØÅ]{2,6}[0-9]{3,4}").find(title)?.let { return it.value }
        val first = title.split(' ', '-', '–', ':', ',').firstOrNull { it.isNotBlank() }.orEmpty()
        return if (first.length >= 3) first else ""
    }
}

/* ---------- Server ---------- */

object Kal39Repo {
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    /** PATCH /api/kalender/calendars/:id. → feilmelding (null = ok). */
    suspend fun save(s: KalSession, id: String, body: JSONObject): String? = try {
        s.api.patch("/api/kalender/calendars/" + enc(id), body); null
    } catch (e: KalApiException) { e.message ?: "Kunne ikke lagre" }

    /** Ja til forslaget «Slå sammen kalenderne» (Q34): serveren kjører oppryddingen nå. → feilmelding (null = ok). */
    suspend fun applyMigration(s: KalSession): String? = try {
        s.api.post("/api/kalender/calendars/migration"); null
    } catch (e: KalApiException) { e.message ?: "Kunne ikke slå sammen kalenderne" }

    suspend fun undoMigration(s: KalSession): String? = try {
        s.api.post("/api/kalender/calendars/migration/undo"); null
    } catch (e: KalApiException) { if (e.status == 404) "Serveren kan ikke angre oppryddingen." else e.message }

    suspend fun refresh(s: KalSession, id: String): String? = try {
        s.api.post("/api/kalender/calendars/ical/" + enc(id) + "/refresh"); null
    } catch (e: KalApiException) {
        if (e.status == 404 || e.status == 405) try { s.api.post("/api/kalender/calendars/" + enc(id) + "/refresh"); null }
        catch (e2: KalApiException) { if (e2.status == 404) "Serveren kan ikke oppdatere denne kalenderen ennå." else e2.message }
        else e.message
    }

    /** Henter iCal-adressen én gang: navn, antall og fag. */
    suspend fun preview(raw: String): KIcs39 = withContext(Dispatchers.IO) {
        if (!Kal39.validIcs(raw)) return@withContext KIcs39(error = "Lim inn en webcal:// eller https://-adresse (…ics).")
        var u = raw.trim()
        if (u.lowercase().startsWith("webcal://")) u = "https://" + u.substring(9)
        try {
            val c = (URL(u).openSikker()).apply { connectTimeout = 10_000; readTimeout = 20_000 }
            val code = c.responseCode
            val text = if (code < 400) c.inputStream.bufferedReader().use { it.readText() } else ""
            c.disconnect()
            if (!text.contains("BEGIN:VCALENDAR")) return@withContext KIcs39(error = "Adressen ga ingen kalender (iCal).")
            var name = ""
            var n = 0
            val subj = ArrayList<String>()
            text.lineSequence().forEach { l0 ->
                val l = l0.trimEnd('\r')
                when {
                    l.startsWith("X-WR-CALNAME:") -> name = l.substring(13).trim()
                    l.startsWith("BEGIN:VEVENT") -> n++
                    l.startsWith("SUMMARY") && l.contains(':') -> { val f = Kal39.fag(l.substringAfter(':').trim()); if (f.isNotEmpty() && f !in subj && subj.size < 8) subj += f }
                }
            }
            KIcs39(name.ifEmpty { cap(Kal39.host(u).substringBefore('.')) }, n, subj)
        } catch (e: Exception) { KIcs39(error = "Fikk ikke hentet adressen. Sjekk at den er riktig.") }
    }

    fun parseMap(body: String): KGMap39 {
        val o = JSONObject(body)
        val seen = HashSet<String>()
        val a = o.optJSONArray("calendars") ?: JSONArray()
        val l = (0 until a.length()).mapNotNull { i ->
            val c = a.optJSONObject(i) ?: return@mapNotNull null
            val gid = c.str("googleId", "id") ?: return@mapNotNull null
            if (!seen.add(gid)) return@mapNotNull null
            val r = (c.optStrOrNull("role") ?: c.optStrOrNull("suggested"))?.takeIf { it == "p" || it == "b" } ?: "x"
            KGMapCal39(gid, c.str("name") ?: gid, hexIn(c.optStrOrNull("color")) ?: 0xFF6B665C, c.optStrOrNull("access").orEmpty(), r)
        }
        val sc = o.optJSONObject("school")
        return KGMap39(o.optBoolean("connected", false), o.optStrOrNull("email").orEmpty(), l, sc?.optStrOrNull("url").orEmpty(), sc?.optStrOrNull("status").orEmpty(),
            o.optJSONObject("holidays")?.optStrOrNull("country") ?: "NO")
    }

    /** GET /api/kalender/google/mapping. 404: bygges fra prompt 36-oversikten (bare visning). */
    suspend fun fetchMap(s: KalSession): KGMap39 = try {
        parseMap(s.api.get("/api/kalender/google/mapping", timeout = 15_000))
    } catch (e: KalApiException) {
        if (e.status == 404 || e.status == 405) legacyMap(s) else KGMap39(error = e.message)
    } catch (e: Exception) { KGMap39(error = e.message ?: "Fikk ikke hentet Google-kalenderne") }

    private suspend fun legacyMap(s: KalSession): KGMap39 = try {
        val o = JSONObject(s.api.get("/api/kalender/calendars/google", timeout = 15_000))
        val a = o.optJSONArray("calendars") ?: JSONArray()
        val l = (0 until a.length()).mapNotNull { i ->
            val c = a.optJSONObject(i) ?: return@mapNotNull null
            val gid = c.str("googleId", "id") ?: return@mapNotNull null
            val n = c.str("name") ?: gid
            val prim = c.optBoolean("primary", false) || c.optBoolean("main", false)
            val r = if ("bursdag" in n.lowercase()) "b" else if ((prim || c.optStrOrNull("access") == "owner") && "helligdag" !in n.lowercase()) "p" else "x"
            val acc = if (prim) "primær · eier" else if (c.optStrOrNull("access") == "owner") "eier" else if (c.optBoolean("writable", false)) "kan redigere" else "kan se"
            KGMapCal39(gid, n, hexIn(c.optStrOrNull("color")) ?: 0xFF6B665C, acc, r)
        }
        KGMap39(o.optBoolean("connected", false), o.optStrOrNull("email").orEmpty(), l, legacy = true)
    } catch (e: KalApiException) { KGMap39(error = if (e.status == 404) "Serveren støtter ikke Google-kalendere ennå. Oppdater Skjold OS." else e.message, legacy = true) }

    /** PUT {map:{googleId: 'p'|'b'|null}} → full synk i bakgrunnen. → feilmelding (null = ok). */
    suspend fun saveMap(s: KalSession, m: KGMap39): String? {
        if (m.legacy) return "Skjold OS må oppdateres for å lagre koblingen."
        val map = JSONObject()
        m.calendars.forEach { map.put(it.googleId, if (it.role == "x") JSONObject.NULL else it.role) }
        return try { s.api.request("PUT", "/api/kalender/google/mapping", JSONObject().put("map", map)); null }
        catch (e: KalApiException) { if (e.status == 404) "Skjold OS må oppdateres for å lagre koblingen." else e.message }
    }
}
