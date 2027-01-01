package no.kristo.kalender

import android.content.Context
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import org.json.JSONObject
import java.net.URI
import java.time.Duration
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.atomic.AtomicInteger

/*
 * Google Kalender gjennom Skjold OS. Koblingen til Google ligger hos Skjold OS (Kalendere der); appen har ingen egen
 * Google-innlogging og får aldri Googles nøkler. Den spør Skjold OS med tilgangen fra paringen:
 *   POST SkjoldPlassholder.GOOGLE {op: calendars | events | create | update | delete}
 * Google-kalenderne vises sammen med de andre, med Googles farger. Kalendere uten skriverett er bare til lesing.
 * Gjentakende avtaler kommer som enkeltavtaler, og endringer gjelder bare den ene.
 */

/** Det Google-siden av en hendelse trenger for å lagres uten å miste noe: tidene slik Google ga dem, og versjonen. */
data class KGoogleEv(val start: String, val end: String, val updated: String = "", val repeats: Boolean = false) {
    fun toJson(): JSONObject = JSONObject().put("start", start).put("end", end).put("updated", updated).put("repeats", repeats)

    companion object {
        fun fromJson(o: JSONObject?): KGoogleEv? = o?.let { KGoogleEv(it.optString("start"), it.optString("end"), it.optString("updated"), it.optBoolean("repeats")) }
            ?.takeIf { it.start.isNotEmpty() && it.end.isNotEmpty() }
    }
}

object SkjoldGoogle {
    /** KCal.src for kalenderne herfra. Ikke «google», som er kalendere Kalender-serveren selv henter. */
    const val KILDE = "skjold-google"
    private const val FORAN = "gkal|"
    private const val MAKS_TEKST = 300
    private const val MAKS_NOTAT = 4000
    private const val MAKS_FORESPORSEL = 8192

    enum class Tilstand { Ukjent, IkkeKoblet, Koblet, Feil }
    data class Status(val tilstand: Tilstand = Tilstand.Ukjent, val feil: String = "")

    val status = MutableStateFlow(Status())

    /** Teller egne endringer, så en henting som startet før endringen ikke legger tilbake gamle data. */
    private val endringer = AtomicInteger()

    /* ---------- Hvem og hvor ---------- */

    /**
     * Skjold OS-adressen tilgangen kan sendes til, eller null. Bare økter fra paringen, bare enhetsnøkler (skm_…), og bare
     * til Skjold OS økten selv ble paret med. Eldre økter har ikke lagret adressen: der må domenet ha samme vert som tjenesten.
     */
    internal fun adresse(domene: String, s: KalSession): String? {
        if (s.via != "skjold-os" || !Regex("skm_[0-9a-f]{64}").matches(s.token)) return null
        if (s.os != null) return s.os.takeIf { skjoldOsOrigin(it) == it }
        if (skjoldOsOrigin(domene) != domene) return null
        fun vert(u: String) = runCatching { URI(u) }.getOrNull()?.takeIf { it.scheme == "https" }?.host?.lowercase()
        val v = vert(domene) ?: return null
        return if (v == vert(s.server)) SkjoldPlassholder.skjoldOs(domene) else null
    }

    private fun klient(ctx: Context, s: KalSession): SkjoldGoogleKlient? = adresse(skjoldDomene(ctx), s)?.let { a ->
        val api = KalApi(a, s.token, s.pin)
        SkjoldGoogleKlient { api.post(SkjoldPlassholder.GOOGLE, it) }
    }

    private fun krev(ctx: Context, s: KalSession) = klient(ctx, s) ?: throw KalApiException("Google Kalender krever innlogging med Skjold.", 400)

    /* ---------- Id-er ---------- */

    fun kalId(googleId: String) = FORAN + googleId
    fun evId(kal: String, id: String) = "$kal|$id"
    fun erKal(id: String) = id.startsWith(FORAN)
    fun er(c: KCal) = c.src == KILDE
    fun er(e: KEv) = erKal(e.cal)
    /** (Google-kalenderen, avtalen) fra id-en i appen. */
    fun del(evId: String): Pair<String, String>? = evId.removePrefix(FORAN).takeIf { erKal(evId) }?.split('|')?.takeIf { it.size == 2 }?.let { it[0] to it[1] }

    /* ---------- Fra Google ---------- */

    fun kalender(o: JSONObject): KCal? {
        val id = o.optStrOrNull("id") ?: return null
        val farge = hexIn(o.optStrOrNull("color")) ?: 0xFF2B5D8A
        return KCal(kalId(id), o.optStrOrNull("name") ?: "Google", farge, mix35(farge, 0xFF000000, .28f), mix35(farge, 0xFFFFFFFF, .45f),
            writable = o.optBoolean("write"), src = KILDE, badge = "Google",
            p39 = KInfo39(source = KILDE, sourceLabel = if (o.optBoolean("write")) "Skjold OS" else "Skjold OS · bare lesing", badge = "GOOGLE"))
    }

    /** Dag, minutter og antall dager i norsk tid. s er null for heldag. */
    internal data class Tid(val d: LocalDate, val s: Int?, val e: Int?, val dager: Int, val overNatten: Boolean = false)

    internal fun tid(start: String, slutt: String): Tid? = runCatching {
        if (start.length == 10) {
            val a = LocalDate.parse(start)
            // Google har dagen etter som slutt på heldagsavtaler.
            return@runCatching Tid(a, null, null, daysBetween(a, LocalDate.parse(slutt)).coerceIn(1, 370))
        }
        val a = OffsetDateTime.parse(start).atZoneSameInstant(OSLO)
        val b = OffsetDateTime.parse(slutt).atZoneSameInstant(OSLO)
        val s = a.hour * 60 + a.minute
        val over = b.toLocalDate().isAfter(a.toLocalDate())
        var e = if (over) 24 * 60 - 1 else b.hour * 60 + b.minute
        if (e <= s) e = minOf(s + 30, 24 * 60 - 1)
        Tid(a.toLocalDate(), s, e, 1, over)
    }.getOrNull()

    /** Følger skriveretten i kalenderen, ikke [KEv.editable]: en avtale med kuttet tekst kan ikke redigeres her, men den kan slettes. */
    fun kanSlettes(e: KEv, kal: List<KCal>) = er(e) && (e.editable || kal.any { it.id == e.cal && it.writable })

    fun hendelse(o: JSONObject, kal: KCal): KEv? {
        if (o.optBoolean("cancelled")) return null
        val id = o.optStrOrNull("id") ?: return null
        val g = KGoogleEv(o.optStrOrNull("start") ?: return null, o.optStrOrNull("end") ?: return null, o.optStrOrNull("updated").orEmpty(), o.optBoolean("repeats"))
        val t = tid(g.start, g.end) ?: return null
        val tittel = o.optString("title"); val sted = o.optString("place"); val notat = o.optString("note")
        // Skjold OS kutter lange felter. Lagret appen en slik avtale, ville resten forsvinne hos Google. Da er den bare til lesing.
        val hel = tittel.length < MAKS_TEKST && sted.length < MAKS_TEKST && notat.length < MAKS_NOTAT
        return KEv(evId(kal.id, id), tittel.ifBlank { "(Uten tittel)" }, kal.id, t.d, t.s, t.e, t.dager, loc = sted.ifBlank { null },
            editable = kal.writable && hel, note = notat.ifBlank { null }, g = g)
    }

    /* ---------- Til Google ---------- */

    private fun ut(z: ZonedDateTime) = z.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)

    /** Alle feltene Skjold OS tar imot. Er tiden uendret, sendes den nøyaktig slik Google ga den. */
    fun kropp(e: KEv): JSONObject {
        val g = e.g
        val f = g?.let { tid(it.start, it.end) }
        val s = e.s
        val (a, b) = if (s == null) {
            e.d.toString() to e.d.plusDays(e.days.coerceAtLeast(1).toLong()).toString()
        } else {
            val slutt = e.e ?: (s + 60)
            val fs = f?.s; val fe = f?.e
            // Skjemaet har minst 15 minutter, så en kortere avtale som ikke er rørt, får beholde lengden sin.
            if (g != null && fs != null && fe != null && f.d == e.d && fs == s && (slutt == fe || slutt == maxOf(fs + 15, fe))) g.start to g.end
            else {
                val fra = e.d.atTime(s / 60, s % 60).atZone(OSLO)
                val til = if (g != null && fs != null && fe != null && f.overNatten && (slutt == 24 * 60 - 1 || slutt - s == fe - fs))
                    // Går avtalen over midnatt, viser appen bare til 23:59. Flyttes den, beholdes hele lengden.
                    fra.plus(Duration.between(OffsetDateTime.parse(g.start), OffsetDateTime.parse(g.end)))
                else e.d.atTime(slutt / 60 % 24, slutt % 60).atZone(OSLO)
                ut(fra) to ut(if (til.isAfter(fra)) til else fra.plusMinutes(30))
            }
        }
        return JSONObject().put("title", e.t.trim().take(MAKS_TEKST)).put("place", e.loc.orEmpty().take(MAKS_TEKST)).put("note", e.note.orEmpty().take(MAKS_NOTAT))
            .put("allDay", s == null).put("start", a).put("end", b)
    }

    internal fun kontroller(o: JSONObject): JSONObject {
        if (o.toString().toByteArray().size > MAKS_FORESPORSEL) throw KalApiException("Avtalen er for lang for Google Kalender. Kort ned notatet.", 400)
        return o
    }

    /* ---------- Henting ---------- */

    /** Det en henting ga. kalendere er null når lista ikke kunne hentes; en kalender som feilet, mangler i hendelser. */
    internal class Svar(val status: Status, val kalendere: List<KCal>? = null, val hendelser: Map<String, List<KEv>> = emptyMap())

    internal suspend fun hent(k: SkjoldGoogleKlient, fra: LocalDate, til: LocalDate, skjult: Set<String>): Svar = try {
        val kal = k.kalendere()
        var feil = ""
        val samtidig = Semaphore(4)
        val ev = coroutineScope {
            kal.filter { it.id !in skjult }.map { c ->
                async {
                    samtidig.withPermit {
                        try { c.id to k.hendelser(c, fra, til) } catch (e: KalApiException) { feil = e.message.orEmpty(); null }
                    }
                }
            }.awaitAll().filterNotNull().toMap()
        }
        Svar(if (feil.isEmpty()) Status(Tilstand.Koblet) else Status(Tilstand.Feil, feil), kal, ev)
    } catch (e: KalApiException) {
        val m = e.message.orEmpty()
        when {
            e.status == 400 && m.startsWith(SkjoldPlassholder.GOOGLE_IKKE_KOBLET) -> Svar(Status(Tilstand.IkkeKoblet))
            e.status == 404 -> Svar(Status(Tilstand.Feil, "Skjold OS har ikke Google Kalender ennå. Oppdater Skjold OS."))
            e.status == 401 || e.status == 403 -> Svar(Status(Tilstand.Feil, "Skjold OS godtok ikke innloggingen. Logg inn på nytt."))
            else -> Svar(Status(Tilstand.Feil, m))
        }
    }

    /** Svaret inn i det lagrede. Feilet noe, beholdes det som var hentet før. Avtaler som venter på nett, beholdes alltid. */
    internal fun flett(d: KData, svar: Svar): KData {
        if (svar.status.tilstand == Tilstand.IkkeKoblet) return uten(d)
        val nye = svar.kalendere ?: return d
        val for0 = d.cals.associateBy { it.id }
        val snart = today()
        val cals = nye.map { c ->
            val f = for0[c.id]
            val l = svar.hendelser[c.id]
            c.copy(count = l?.count { !it.d.isBefore(snart) && it.d.isBefore(snart.plusDays(30)) } ?: f?.count,
                p39 = c.p39?.copy(notify = f?.p39?.notify, brief = f?.p39?.brief))
        }
        val ids = cals.map { it.id }.toSet()
        val behold = d.events.filter { !er(it) || it.pending || (it.cal in ids && it.cal !in svar.hendelser) }
        val har = behold.map { it.id }.toSet()
        return d.copy(cals = d.cals.filterNot(::er) + cals, events = behold + svar.hendelser.values.flatten().filter { it.id !in har })
    }

    /** Alt uten Google-kalenderne (ikke koblet til, eller en annen innlogging). */
    internal fun uten(d: KData): KData = d.copy(cals = d.cals.filterNot(::er), events = d.events.filter { !er(it) || it.pending })

    /** Fra KalRepo.sync: henter perioden og lagrer. Feil her stopper aldri resten av kalenderen. */
    suspend fun synk(ctx: Context, s: KalSession, fra: LocalDate, til: LocalDate) {
        val k = klient(ctx, s)
        if (k == null) { KalStore.current(ctx).let { d -> if (d.cals.any(::er)) KalStore.save(ctx, uten(d)) }; status.value = Status(); return }
        repeat(2) {
            val n = endringer.get()
            val svar = hent(k, fra, til, KalPrefs.hidden(ctx))
            if (KalAuth.session(ctx)?.acct != s.acct) return
            status.value = svar.status
            if (n == endringer.get()) { KalStore.save(ctx, flett(KalStore.current(ctx), svar)); return }
        }
    }

    /* ---------- Endringer ---------- */

    private suspend fun <T> endre(block: suspend () -> T): T = try { endringer.incrementAndGet(); block() } finally { endringer.incrementAndGet() }

    private fun kal(ctx: Context, id: String) = KalStore.current(ctx).cals.firstOrNull { it.id == id } ?: throw KalApiException("Fant ikke Google-kalenderen.", 400)

    /** [paNytt]: avtalen ble forsøkt sendt før. Kom den fram likevel, brukes den som ligger der, så den ikke blir dobbel. */
    suspend fun ny(ctx: Context, s: KalSession, e: KEv, paNytt: Boolean = false): KEv = endre {
        val k = krev(ctx, s); val c = kal(ctx, e.cal)
        (if (paNytt) k.finnLik(c, e) else null) ?: k.ny(c, e)
    }.also { varsel(ctx, it.id, e.rem) }.copy(rem = e.rem)

    /** Kaster 409 når avtalen er endret hos Google siden den ble hentet, med mindre [uansett]. */
    suspend fun lagre(ctx: Context, s: KalSession, e: KEv, uansett: Boolean): KEv = endre { krev(ctx, s).lagre(kal(ctx, e.cal), e, uansett) }
        .also { varsel(ctx, it.id, e.rem) }.copy(rem = e.rem)

    suspend fun slett(ctx: Context, s: KalSession, evId: String) = endre { krev(ctx, s).slett(evId) }

    /** Varselet er telefonens eget. Skjold OS sender det ikke til Google. */
    private fun varsel(ctx: Context, id: String, rem: Int?) {
        if (rem != null || KalPrefs.remOverrides(ctx).containsKey(id)) KalPrefs.setRemOverride(ctx, id, rem)
    }
}

/** Spørsmålene til Skjold OS. [send] tar kroppen og gir svaret, så testene kan bruke en etterligning. */
internal class SkjoldGoogleKlient(private val send: suspend (JSONObject) -> String) {
    private suspend fun spor(o: JSONObject): JSONObject {
        val svar = send(SkjoldGoogle.kontroller(o))
        return runCatching { JSONObject(svar) }.getOrElse { throw KalApiException("Uventet svar fra Skjold OS.", 502) }
    }
    private fun google(kal: String) = kal.substringAfter('|')
    private fun liste(o: JSONObject, navn: String) = o.optJSONArray(navn)?.let { a -> (0 until a.length()).mapNotNull(a::optJSONObject) } ?: emptyList()

    /** Hovedkalenderen først, så den blir forvalget for nye avtaler. */
    suspend fun kalendere(): List<KCal> = liste(spor(JSONObject().put("op", "calendars")), "calendars")
        .sortedByDescending { it.optBoolean("primary") }.mapNotNull(SkjoldGoogle::kalender).distinctBy { it.id }

    suspend fun hendelser(c: KCal, fra: LocalDate, til: LocalDate): List<KEv> {
        // Skjold OS regner dagene i UTC. En dag ekstra i hver ende, og så norske dager her.
        val o = spor(JSONObject().put("op", "events").put("calendar", google(c.id)).put("from", fra.minusDays(1).toString()).put("to", til.plusDays(1).toString()))
        return liste(o, "events").mapNotNull { SkjoldGoogle.hendelse(it, c) }
            .filter { !it.d.isAfter(til) && !it.d.plusDays((it.days - 1).toLong()).isBefore(fra) }.distinctBy { it.id }
    }

    suspend fun finnLik(c: KCal, e: KEv): KEv? = hendelser(c, e.d, e.d).firstOrNull { it.t == e.t.trim() && it.d == e.d && it.s == e.s && it.loc.orEmpty() == e.loc.orEmpty() }

    private fun svar(o: JSONObject, c: KCal) = o.optJSONObject("event")?.let { SkjoldGoogle.hendelse(it, c) } ?: throw KalApiException("Uventet svar fra Skjold OS.", 502)

    suspend fun ny(c: KCal, e: KEv): KEv = svar(spor(JSONObject().put("op", "create").put("calendar", google(c.id)).put("event", SkjoldGoogle.kropp(e))), c)

    suspend fun lagre(c: KCal, e: KEv, uansett: Boolean): KEv {
        val (kal, id) = SkjoldGoogle.del(e.id) ?: throw KalApiException("Fant ikke avtalen.", 400)
        val g = e.g
        if (!uansett && g != null && g.updated.isNotEmpty()) SkjoldGoogle.tid(g.start, g.end)?.let { t ->
            if (hendelser(c, t.d, t.d).firstOrNull { it.id == e.id }?.g?.updated != g.updated) throw KalApiException("Avtalen er endret i Google Kalender.", 409)
        }
        return svar(spor(JSONObject().put("op", "update").put("calendar", kal).put("id", id).put("event", SkjoldGoogle.kropp(e))), c)
    }

    suspend fun slett(evId: String) {
        val (kal, id) = SkjoldGoogle.del(evId) ?: throw KalApiException("Fant ikke avtalen.", 400)
        spor(JSONObject().put("op", "delete").put("calendar", kal).put("id", id))
    }
}
