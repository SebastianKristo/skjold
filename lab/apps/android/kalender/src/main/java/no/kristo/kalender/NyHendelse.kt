package no.kristo.kalender

import no.kristo.felles.nett.openSikker

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch

/* Ny hendelse: standardkalenderen, vakten som gjør at «+» aldri gir grå skjerm, startdag/-time og rask time via Glimt.
 * Opprinnelig prompt 46 (KAL46). */

/* ---------------- Standardkalender (claude-code-glimt-kalender-standardkalender.md) ---------------- */

/**
 * Serveren har hatt prefs.defaultCalendar siden prompt 33, men appen brukte alltid «Personlig/første skrivbare».
 * Nå: valgt standardkalender → første skrivbare Google-kalender → Personlig → første skrivbare.
 */
object Kal46Prefs {
    private fun p(ctx: android.content.Context) = ctx.applicationContext.getSharedPreferences("kalender_prefs", android.content.Context.MODE_PRIVATE)
    fun defCal(ctx: android.content.Context): String = p(ctx).getString("p46_dc", "") ?: ""
    /** Valgt Google-kalender fra Skjold OS. Bare på telefonen: Kalender-serveren kjenner ikke disse kalenderne. */
    fun googleCal(ctx: android.content.Context): String = p(ctx).getString("p46_dc_google", "") ?: ""
    fun setGoogleCal(ctx: android.content.Context, v: String) = p(ctx).edit().putString("p46_dc_google", v).apply()
    /** Standardkalenderen slik den gjelder nå: Google-valget når kalenderen finnes, ellers valget i profilen. */
    fun valgt(ctx: android.content.Context, cals: List<KCal>): String = pick(cals, googleCal(ctx).takeIf { g -> cals.any { it.id == g && usable(it) } } ?: defCal(ctx))
    fun setDefCal(ctx: android.content.Context, v: String) = p(ctx).edit().putString("p46_dc", v).apply()

    fun usable(c: KCal) = c.writable && !c.hidMenu

    /** Id-en (appens) til kalenderen nye hendelser havner i. */
    fun pick(cals: List<KCal>, preferred: String): String {
        if (preferred.isNotBlank()) cals.firstOrNull { usable(it) && (it.id == preferred || it.serverId == preferred || it.key == preferred) }?.let { return it.id }
        cals.firstOrNull { usable(it) && (it.src == "google" || SkjoldGoogle.er(it)) }?.let { return it.id }
        cals.firstOrNull { usable(it) && (it.id == "p" || it.key == "p") }?.let { return it.id }
        return cals.firstOrNull { usable(it) }?.id ?: "p"
    }

    /** Serverens id for kalenderen (PUT prefs {defaultCalendar}). */
    fun serverId(cals: List<KCal>, id: String): String = cals.firstOrNull { it.id == id }?.let { it.serverId ?: it.id } ?: id
}

/* ---------------- «+» gir aldri grå skjerm (claude-code-kalender-ny-hendelse-graa-skjerm.md) ---------------- */

/**
 * Arket melder fra når innholdet er lagt ut (høyde > 80 dp). Skjer ikke det innen 1,5 s, lukkes bakteppet og
 * «Kunne ikke åpne ny hendelse» vises med «Prøv igjen», og hendelsen logges (cal.new46.fail).
 */
object Kal46Guard {
    var shown by mutableStateOf(false)
    var failed by mutableStateOf<KNewForm?>(null)
    private var seq = 0

    fun arm(vm: KalVm, f: KNewForm) {
        seq++
        val g = seq
        shown = false
        failed = null
        vm.viewModelScope.launch {
            kotlinx.coroutines.delay(1500)
            if (g != seq || shown || vm.nf == null) return@launch
            android.util.Log.w("Kalender46", "Ny hendelse kom ikke fram (view=${vm.v}, cals=${vm.cals.size})")
            vm.nf = null
            failed = f
        }
    }

    fun seen(heightPx: Int, density: Float) { if (!shown && heightPx > 80 * density) shown = true }

    fun retry(vm: KalVm) { val f = failed ?: return; failed = null; vm.nf = f; arm(vm, f) }
}

/** Dagen «+» starter på: i dag i Måned/År/Liste, ellers i dag hvis den vises, ellers første synlige dag. */
fun KalVm.newDay46(): java.time.LocalDate {
    val t = today()
    if (v == "mnd" || v == "ar" || v == "liste") return t
    val first = if (v == "uke") wkStart35(a, sun) else a
    val n = if (v == "uke") 7 else if (v == "3d") 3 else 1
    for (i in 0 until n) if (first.plusDays(i.toLong()) == t) return t
    return first
}

/** Neste hele time (14:20 → 15:00), maks 23:00. */
fun nextHour46(): Int = minOf(23 * 60, (nowMin() / 60 + 1) * 60)

/* ---------------- Rask time via Glimt (claude-code-kalender-rask-time-glimt.md) ---------------- */

data class KRaskHit46(val title: String, val location: String, val address: String, val date: String, val start: Int?, val end: Int?, val cal: String, val engine: String,
    /** Innlimt melding (SMS om en time): notatet fra serveren, og om klokkeslettet står i meldingen. */
    val note: String = "", val message: Boolean = false, val timeKnown: Boolean = true)

/** En innlimt melding i skrivefeltet: notatet, om klokkeslettet mangler, og telefonen. */
data class KMeldInfo(val note: String, val missingTime: Boolean, val phone: String)

/**
 * Årsak: «Skriv en time» brukte bare den lokale tolkeren og kalte aldri Glimt – tittelen ble hele setningen minus dato/tid.
 * Nå: lokal rydding med en gang (fyllord ut, «på X kino» / «hos X» → sted), Glimt-forhåndsvisning 400 ms etter siste
 * tastetrykk (POST /api/glimt/agent/preview, 3 s, 404 = bare lokal), og Enter → POST /api/glimt/agent {module:'calendar'}.
 * Svarer ikke Glimt, lagres hendelsen lokalt som før (aldri dobbelt: tidsavbrudd prøves én gang til med samme requestId).
 */
object Kal46Rask {
    var hit by mutableStateOf<KRaskHit46?>(null)
    var hitFor by mutableStateOf("")
    var thinking by mutableStateOf(false)
    /** Teksten der brukeren har valgt «Hele dagen» for en melding uten klokkeslett. */
    var allDayFor by mutableStateOf("")
    @Volatile var noPreview = false
    @Volatile var noAgent = false

    private val LEAD = Regex("^(?:(?:vi|jeg|du|dere|de|han|hun|me|eg)\\s+(?:skal|må|vil|burde|bør)\\s+|(?:skal|må)\\s+)", RegexOption.IGNORE_CASE)
    private val SEE = Regex("^(?:(?:gå\\s+)?(?:og\\s+)?se\\s+på|på|til)\\s+", RegexOption.IGNORE_CASE)
    private val KINO = Regex("^(.+?)\\s+på\\s+(.+?\\s*kino)$", RegexOption.IGNORE_CASE)
    private val HOS = Regex("^(.+?)\\s+hos\\s+(.+)$", RegexOption.IGNORE_CASE)

    private fun cap(s: String) = s.trim().replaceFirstChar { it.uppercase() }

    /** «vi skal se på dune på coluseum kino» → («Dune», «Coluseum kino»). «tannlege hos Nina» → («Tannlege», «Nina»). */
    fun tidy(raw: String): Pair<String, String> {
        var t = raw.trim().replace(Regex("\\s+"), " ")
        t = t.replace(LEAD, "").replace(SEE, "")
        var loc = ""
        val m = KINO.find(t) ?: HOS.find(t)
        if (m != null && m.groupValues[1].isNotBlank() && m.groupValues[2].isNotBlank()) { t = m.groupValues[1]; loc = m.groupValues[2] }
        t = t.replace(Regex("^(?:se\\s+på|se)\\s+", RegexOption.IGNORE_CASE), "")
        return cap(t) to cap(loc)
    }

    private fun minutes(v: String?): Int? {
        val p = v?.split(':') ?: return null
        if (p.size < 2) return null
        val h = p[0].toIntOrNull() ?: return null
        val mi = p[1].take(2).toIntOrNull() ?: return null
        return if (h in 0..23 && mi in 0..59) h * 60 + mi else null
    }

    fun parseHit(raw: String): KRaskHit46? {
        val o0 = runCatching { org.json.JSONObject(raw) }.getOrNull() ?: return null
        val o = o0.optJSONObject("event") ?: o0.optJSONObject("preview") ?: o0.optJSONArray("actions")?.optJSONObject(0)?.optJSONObject("args") ?: o0
        val loc = o.optJSONObject("location")?.optString("name") ?: o.optString("location")
        val h = KRaskHit46(o.optString("title"), loc.orEmpty(), o.optString("address").ifBlank { o.optJSONObject("place")?.optString("address").orEmpty() },
            o.optString("date"), minutes(o.optString("start")), minutes(o.optString("end")), o.optString("calendarId").ifBlank { o.optString("calendar") },
            o0.optString("engine").ifBlank { o.optString("engine") },
            note = o.optString("note").takeIf { o.has("note") && !o.isNull("note") }.orEmpty(),
            message = o.optBoolean("message", false), timeKnown = o.optBoolean("timeKnown", true))
        return if (h.title.isBlank() && h.location.isBlank()) null else h
    }

    fun context(vm: KalVm, p: KParsed): org.json.JSONObject {
        val local = org.json.JSONObject().put("date", p.d.toString()).put("title", p.t)
        p.s?.let { local.put("start", hm(it)) }
        p.e?.let { local.put("end", hm(it)) }
        val ctx = vm.getApplication<android.app.Application>()
        return org.json.JSONObject().put("today", today().toString()).put("tz", "Europe/Oslo")
            .put("local", local)
            .apply { Kal46Prefs.valgt(ctx, vm.cals).takeIf { !SkjoldGoogle.erKal(it) }?.let { put("defaultCalendarId", Kal46Prefs.serverId(vm.cals, it)) } }
    }

    private val TIME = Regex("\\b(kl\\.?\\s*\\d|\\d{1,2}[:.]\\d{2}|\\d{3,4}\\b)", RegexOption.IGNORE_CASE)
    private val DATEW = Regex("\\b(i dag|i morgen|i overmorgen|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|neste uke|\\d{1,2}\\.\\s?\\d{1,2}|\\d{1,2}\\.\\s?(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des))", RegexOption.IGNORE_CASE)

    /** Teksten er en innlimt melding (SMS/e-post om en time), tolket lokalt (Melding.kt, samme fasit som serveren). */
    fun melding(text: String): KMelding? {
        val q = text.trim()
        if (q.length < 50) return null
        val m = Melding.tolk(q)
        return if (m.melding) m else null
    }

    /** Notatet (fra Glimt når svaret gjelder teksten, ellers lokalt), og om klokkeslettet mangler. */
    fun meldingInfo(text: String): KMeldInfo? {
        val q = text.trim()
        val m = melding(q) ?: return null
        val h = hit
        if (h != null && hitFor == q && h.message) return KMeldInfo(h.note.ifBlank { m.note }, !h.timeKnown || h.start == null, m.phone.orEmpty())
        return KMeldInfo(m.note, m.start == null, m.phone.orEmpty())
    }

    /** Mangler klokkeslettet, og har brukeren ikke valgt «Hele dagen»? Da vises «tid ikke oppgitt» og valgene før «Legg til». */
    fun needsChoice(text: String): Boolean {
        val i = meldingInfo(text) ?: return false
        return i.missingTime && allDayFor != text.trim()
    }

    /** Forhåndsvisningen: lokal dato/tid (når entydig), tittel/sted fra Glimt eller den lokale ryddingen. → (parsed, sted, adresse, glimt) */
    fun merged(vm: KalVm, p: KParsed, text: String): Pair<KParsed, Triple<String, String, Boolean>> {
        val (t0, l0) = tidy(p.t)
        val ctx = vm.getApplication<android.app.Application>()
        var out = p.copy(t = t0.ifBlank { p.t })
        if (out.cal == "p" || out.cal.isBlank()) out = out.copy(cal = Kal46Prefs.valgt(ctx, vm.cals))
        var loc = l0; var address = ""; var used = false
        // Innlimt melding: kort tittel, adressen som sted, og klokkeslett bare når meldingen sier det.
        val msg = melding(text)
        if (msg != null) {
            out = out.copy(t = msg.title)
            msg.address?.let { loc = it }
            out = if (msg.start != null) out.copy(s = msg.start, e = minOf(1439, msg.end ?: (msg.start + vm.dd))) else out.copy(s = null, e = null, rem = null)
        }
        val h = hit
        if (h != null && hitFor == text.trim()) {
            if (h.title.isNotBlank()) out = out.copy(t = h.title)
            if (h.location.isNotBlank()) loc = h.location
            address = if (h.address == loc) "" else h.address
            used = h.engine != "lokal"
            if (msg != null) {
                // Meldingen: serverens tid bare når den står i meldingen (timeKnown), aldri en gjettet tid.
                if (h.timeKnown && h.start != null) out = out.copy(s = h.start, e = h.end ?: minOf(1439, h.start + vm.dd))
            } else if (!TIME.containsMatchIn(text) && h.start != null) out = out.copy(s = h.start, e = h.end ?: minOf(1439, h.start + vm.dd))
            else if (out.s != null && h.start == out.s && (h.end ?: 0) > (out.s ?: 0)) out = out.copy(e = h.end)
            if (h.date.isNotBlank() && !DATEW.containsMatchIn(text) && out.d == today()) runCatching { java.time.LocalDate.parse(h.date) }.getOrNull()?.let { out = out.copy(d = it) }
            if (h.cal.isNotBlank() && !SkjoldGoogle.erKal(out.cal)) vm.cals.firstOrNull { it.id == h.cal || it.serverId == h.cal }?.let { out = out.copy(cal = it.id) }
        }
        return out to Triple(loc, address, used)
    }

    /** 400 ms etter siste tastetrykk (kalles fra LaunchedEffect(tekst) i skrivefeltet). */
    suspend fun preview(vm: KalVm, text: String) {
        val q = text.trim()
        if (q != hitFor) hit = null
        val p = vm.preview
        if (q.length < 3 || noPreview || p == null) { thinking = false; return }
        kotlinx.coroutines.delay(400)
        val s = vm.session ?: return
        thinking = true
        try {
            val body = org.json.JSONObject().put("text", q).put("module", "calendar").put("context", context(vm, p)).put("requestId", "kp" + java.util.UUID.randomUUID().toString().replace("-", ""))
            val raw = s.api.request("POST", "/api/glimt/agent/preview", body, timeout = 3000, read = 3000)
            hit = parseHit(raw); hitFor = q
        } catch (e: KalApiException) {
            if (e.status == 404 || e.status == 405) noPreview = true
        } finally { thinking = false }
    }

    sealed class R { data class Created(val id: String, val reply: String) : R(); object Ask : R(); object Unsupported : R(); object Failed : R() }

    private fun result(raw: String): R {
        val o = runCatching { org.json.JSONObject(raw) }.getOrNull() ?: return R.Failed
        if (o.optJSONObject("ask") != null || o.optJSONObject("confirm") != null) return R.Ask
        val reply = o.optString("reply").ifBlank { o.optString("text") }
        val acts = o.optJSONArray("actions") ?: return R.Failed
        for (i in 0 until acts.length()) {
            val a = acts.optJSONObject(i) ?: continue
            if (a.optString("tool") != "calendar.create" || a.optString("status") != "done") continue
            val res = a.optJSONObject("result") ?: org.json.JSONObject()
            val ev = res.optJSONObject("event") ?: res
            return R.Created(ev.optString("id").ifBlank { res.optString("id") }, reply)
        }
        return R.Failed
    }

    /** Enter i skrivefeltet. local = lagre lokalt (tittel, sted, notat) som før – brukes når Glimt ikke kan. */
    fun send(vm: KalVm, text: String, p: KParsed, local: (KParsed, String, String) -> Unit) {
        val (m, extra) = merged(vm, p, text)
        val loc = if (extra.second.isBlank()) extra.first else extra.first + ", " + extra.second
        val note = meldingInfo(text)?.note.orEmpty()
        hit = null; hitFor = ""; thinking = false; allDayFor = ""
        val s = vm.session
        // Serverens Glimt kan ikke skrive i Google-kalenderne hos Skjold OS. Da lagrer appen selv, med Glimts tittel og sted.
        if (noAgent || s == null || SkjoldGoogle.erKal(m.cal)) { local(m, loc, note); return }
        vm.showToast("Glimt legger inn «${m.t}» …")
        vm.viewModelScope.launch {
            val body = org.json.JSONObject().put("text", text).put("module", "calendar").put("requestId", "kr" + java.util.UUID.randomUUID().toString().replace("-", ""))
                .put("context", context(vm, p))
            var r: R = R.Failed
            for (attempt in 0..1) {
                try {
                    r = result(s.api.request("POST", "/api/glimt/agent", body, timeout = Kal46Srv.TIMEOUT, read = Kal46Srv.TIMEOUT)); break
                } catch (e: KalApiException) {
                    if (e.status == 404 || e.status == 405) { r = R.Unsupported; break }
                    if (e.status != 0) break
                }
            }
            when (r) {
                is R.Created -> {
                    vm.refresh()
                    val cal = vm.cal(m.cal).n
                    val msg = if (r.reply.isNotBlank()) r.reply.replace("**", "").replace('\n', ' ') else "Lagt inn i $cal · " + dl(m.d) + (if (m.all) "" else " " + hm(m.s ?: 0)) + " · " + m.t
                    val id = r.id
                    vm.showToast(msg) { if (id.isNotBlank()) vm.viewModelScope.launch { runCatching { s.api.delete("/api/kalender/events/" + java.net.URLEncoder.encode(id, "UTF-8")) }; vm.refresh() } }
                }
                is R.Ask -> vm.glSend(text)
                is R.Unsupported -> { noAgent = true; local(m, loc, note) }
                is R.Failed -> local(m, loc, note)
            }
        }
    }
}

/** Ett valg til profilen (PUT /api/kalender/calendars/prefs). */
fun KalVm.setPref46(k: String, v: Any) {
    val s = session ?: return
    val ctx = getApplication<android.app.Application>()
    viewModelScope.launch { Kal35Repo.putPref(ctx, s, k, v) }
}
