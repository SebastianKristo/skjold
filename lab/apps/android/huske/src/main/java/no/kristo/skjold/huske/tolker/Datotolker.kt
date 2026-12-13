package no.kristo.skjold.huske.tolker

import java.time.LocalDate

/*
 * Dato og klokkeslett for tolkeren uten nett. Port av den delen av lab/server/dates/parse.js som Huske-tolkeren bruker
 * (parseDate, parseTime og whenOf), med de samme reglene (Q17, Q36–Q38):
 *  - ukedag = førstkommende (i dag teller, med mindre klokkeslettet har passert: da om en uke)
 *  - dd.mm uten år = neste gang datoen kommer
 *  - klokkeslett uten dato = i dag, eller i morgen hvis det har passert
 *  - «halv tre» = 14:30
 * Datoene er tekst «YYYY-MM-DD» (kalenderdatoer i Oslo), som på serveren. Fasit: lab/shared/testvektorer/huske-tolker.json.
 * Endres reglene på serveren, endres de her også (TolkerTest feiler ellers).
 */
internal object Dato {
    fun d(s: String): LocalDate = LocalDate.parse(s)
    fun addDays(s: String, n: Int): String = d(s).plusDays(n.toLong()).toString()
    /** 0 = søndag, som getUTCDay() i JavaScript. */
    fun weekdayOf(s: String): Int = d(s).dayOfWeek.value % 7
    fun mondayOf(s: String): String = addDays(s, -((weekdayOf(s) + 6) % 7))
    fun lastDayOfMonth(year: Int, month: Int): Int = LocalDate.of(year, month, 1).lengthOfMonth()
    fun isIsoDate(s: String?): Boolean = s != null && Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s) && runCatching { LocalDate.parse(s) }.isSuccess
    fun pad(n: Int): String = n.toString().padStart(2, '0')
    /** Gyldig dato for år, måned (0–11) og dag, ellers null (31. februar). */
    fun mk(y: Int, m: Int, d: Int): String? = runCatching { LocalDate.of(y, m + 1, d).toString() }.getOrNull()
}

/** Et treff fra dato- eller tidstolkingen. [error] er satt når teksten så ut som en dato eller tid, men ikke finnes. */
internal data class Treff(
    val date: String? = null,
    val start: String? = null,
    val end: String? = null,
    val raw: String = "",
    val kind: String? = null,
    val fra: Int = 0,
    val til: Int = 0,
    val sameDay: Boolean = false,
    val assumedPm: Boolean = false,
    val error: Boolean = false,
    val message: String? = null,
)

/** Resultatet av [Datotolker.whenOf]. */
internal data class Naar(
    val date: String?,
    val start: String?,
    val end: String?,
    val dateRaw: String?,
    val timeRaw: String?,
    val dateKind: String?,
    val softTime: String?,
    val errors: List<Feil>,
    val rest: String,
)

internal object Datotolker {
    private val MONTHS = listOf("januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember")
    private val MON_KEY = mapOf("jan" to 0, "feb" to 1, "mar" to 2, "apr" to 3, "mai" to 4, "jun" to 5, "jul" to 6, "aug" to 7, "sep" to 8, "okt" to 9, "nov" to 10, "des" to 11)
    private val WD_ALIAS = mapOf("man" to 1, "mandag" to 1, "tir" to 2, "tirsdag" to 2, "ons" to 3, "onsdag" to 3, "tor" to 4, "torsdag" to 4,
        "fre" to 5, "fredag" to 5, "lør" to 6, "lørdag" to 6, "søn" to 0, "søndag" to 0)
    private val NUMW = linkedMapOf("null" to 0, "en" to 1, "én" to 1, "ett" to 1, "ein" to 1, "eitt" to 1, "to" to 2, "tre" to 3, "fire" to 4, "fem" to 5,
        "seks" to 6, "sju" to 7, "syv" to 7, "åtte" to 8, "ni" to 9, "ti" to 10, "elleve" to 11, "tolv" to 12, "tretten" to 13, "fjorten" to 14,
        "femten" to 15, "seksten" to 16, "sytten" to 17, "atten" to 18, "nitten" to 19, "tjue" to 20, "tjueen" to 21, "tjueto" to 22, "tjuetre" to 23)
    private val NUMW_RE = NUMW.keys.sortedByDescending { it.length }.joinToString("|")

    private fun err(raw: String, message: String) = Treff(raw = raw, error = true, message = message)
    private fun low(t: String?) = (t ?: "").lowercase()

    /* ---------------- Dato ---------------- */

    /** Første dato i teksten (prefer future: dd.mm uten år → neste gang). */
    fun parseDate(text: String, today: String): Treff? {
        val t = low(text)
        val y0 = today.substring(0, 4).toInt()
        fun pickYear(m: Int, d: Int, raw: String, fra: Int, til: Int): Treff {
            val cands = listOf(y0 - 1, y0, y0 + 1).mapNotNull { Dato.mk(it, m, d) }
            if (cands.isEmpty()) return err(raw, "$d. ${MONTHS.getOrElse(m) { "?" }} finnes ikke")
            val thisY = Dato.mk(y0, m, d)
            val date = if (thisY != null && thisY >= today) thisY else Dato.mk(y0 + 1, m, d)
                ?: return err(raw, "$d. ${MONTHS[m]} finnes ikke det året")
            return Treff(date = date, raw = raw, kind = "abs", fra = fra, til = til)
        }
        // «12. oktober», «3 nov 2026», «12. okt.»
        Regex("(?<![\\d.])(\\d{1,2})\\.?\\s*(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)[a-zæøå]*\\.?(?:\\s+(\\d{4}))?(?![a-zæøå])").find(t)?.let { m ->
            val d = m.groupValues[1].toInt()
            val mo = MON_KEY.getValue(m.groupValues[2])
            val raw = m.value.trim()
            val yr = m.groups[3]?.value
            if (yr != null) {
                val x = Dato.mk(yr.toInt(), mo, d)
                return if (x != null) Treff(date = x, raw = raw, kind = "abs", fra = m.range.first, til = m.range.last + 1) else err(raw, "$d. ${MONTHS[mo]} $yr finnes ikke")
            }
            return pickYear(mo, d, raw, m.range.first, m.range.last + 1)
        }
        // dd.mm(.yy|yyyy), dd/mm – ikke klokkeslett (12:15) og ikke beløp.
        for (x in Regex("(?<![\\d:.,/])(\\d{1,2})([./])(\\d{1,2})(?:\\2(\\d{2,4}))?(?![\\d:]|[.,]\\d)").findAll(t)) {
            val a = x.groupValues[1].toInt()
            val b = x.groupValues[3].toInt()
            val yr = x.groups[4]?.value
            val idx = x.range.first
            val end = x.range.last + 1
            val before = t.substring(maxOf(0, idx - 7), idx)
            if (Regex("(kl\\.?|klokka|klokken)\\s*$").containsMatchIn(before)) continue
            val after = t.substring(end, minOf(t.length, end + 6))
            if (Regex("^\\s*(kr|nok|,-|%)").containsMatchIn(after)) continue
            val dot = x.groupValues[2] == "."
            val b2 = x.groupValues[3].length == 2
            if (yr == null && dot && (b > 12 || a > 31) && a <= 23 && b <= 59 && b2) continue
            if (yr == null && dot && a <= 23 && b2 && b <= 12 && hasOtherDate(t, idx)) continue
            if (b < 1 || b > 12) return err(x.value, "Måned $b finnes ikke")
            if (a < 1 || a > 31) return err(x.value, "Dag $a finnes ikke")
            if (yr != null) {
                val y = if (yr.toInt() < 100) 2000 + yr.toInt() else yr.toInt()
                val d0 = Dato.mk(y, b - 1, a)
                return if (d0 != null) Treff(date = d0, raw = x.value, kind = "abs", fra = idx, til = end) else err(x.value, "$a. ${MONTHS[b - 1]} $y finnes ikke")
            }
            return pickYear(b - 1, a, x.value, idx, end)
        }
        // ISO
        Regex("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b").find(t)?.let { m ->
            return if (Dato.isIsoDate(m.value)) Treff(date = m.value, raw = m.value, kind = "abs", fra = m.range.first, til = m.range.last + 1)
            else err(m.value, "${m.value} er ikke en gyldig dato")
        }
        // Relative ord
        val rel = listOf(
            "(?<![a-zæøå])(?:i\\s*)?over\\s?(?:i\\s?)?morgen(?![a-zæøå])" to 2,
            "(?<![a-zæøå])(i\\s*morgen|imorgen|i morra|imorra)(?![a-zæøå])" to 1,
            "(?<![a-zæøå])i\\s*går(?![a-zæøå])" to -1,
            "(?<![a-zæøå])i\\s*forgårs(?![a-zæøå])" to -2,
            "(?<![a-zæøå])(i dag|idag|i kveld|ikveld|i ettermiddag|nå i kveld)(?![a-zæøå])" to 0,
        )
        for ((r, n) in rel) Regex(r).find(t)?.let { x -> return Treff(date = Dato.addDays(today, n), raw = x.value, kind = "rel", fra = x.range.first, til = x.range.last + 1) }
        // «etter jul» = 2. januar (mandag hvis helg) etter neste jul.
        Regex("(?<![a-zæøå])etter\\s+jul(?:a|en|ehelga|ehelgen|eferien)?(?![a-zæøå])").find(t)?.let { m ->
            return Treff(date = afterChristmas(today), raw = m.value, kind = "rel", fra = m.range.first, til = m.range.last + 1)
        }
        // «om 3 dager» (men «fredag om to uker» er en ukedag, under). Java krever en øvre grense i lookbehind: \s{1,5}.
        Regex("(?<!(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:en)?\\s{1,5})(?<![a-zæøå])om\\s+(\\d{1,3}|en|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti)\\s+(dag|dager|døgn|uke|uker)(?![a-zæøå])").find(t)?.let { m ->
            val n = m.groupValues[1].let { if (it[0].isDigit()) it.toInt() else NUMW[it] ?: 1 }
            return Treff(date = Dato.addDays(today, if (m.groupValues[2].startsWith("uke")) n * 7 else n), raw = m.value, kind = "rel", fra = m.range.first, til = m.range.last + 1)
        }
        // Ukedag: «fredag», «på fredag», «neste fredag», «fredag neste uke», «fredag om to uker»
        Regex("(?<![a-zæøå])(?:(neste|kommende|denne|forrige|sist)\\s+)?(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:en)?(?![a-zæøå])(\\s+(?:neste|om\\s+(?:en|ei|ett|to|tre|fire|fem|seks|\\d{1,2})|denne|forrige)\\s+uk(?:en|er|e|a))?").find(t)?.let { m ->
            val wd = WD_ALIAS.getValue(m.groupValues[2])
            val fra = m.range.first
            val til = m.range.last + 1
            val tw = Dato.weekdayOf(today)
            val m1 = m.groups[1]?.value
            val m3 = m.groups[3]?.value ?: ""
            val inWeeks = Regex("om\\s+(\\S+)").find(m3)
            val weeks = inWeeks?.groupValues?.get(1)?.let { if (it[0].isDigit()) it.toInt() else NUMW[it] ?: 1 } ?: 1
            val nextWeek = Regex("neste|om\\s").containsMatchIn(m3) || (m3.isEmpty() && Regex("(?<![a-zæøå])neste\\s+uke").containsMatchIn(t) && m1 == null)
            val thisWeek = m3.contains("denne") || m1 == "denne"
            val past = m1 == "forrige" || m1 == "sist" || m3.contains("forrige")
            val date: String
            if (nextWeek) date = Dato.addDays(Dato.mondayOf(Dato.addDays(today, 7 * weeks)), (wd + 6) % 7)
            else if (thisWeek) date = Dato.addDays(Dato.mondayOf(today), (wd + 6) % 7)
            else if (past) {
                var n = (tw - wd + 7) % 7
                if (n == 0) n = 7
                date = if (m1 == "forrige" || m3.contains("forrige")) Dato.addDays(Dato.mondayOf(Dato.addDays(today, -7)), (wd + 6) % 7) else Dato.addDays(today, -n)
            } else {
                var n = (wd - tw + 7) % 7
                if (n == 0 && (m1 == "neste" || m1 == "kommende")) n = 7
                if (n == 0) return Treff(date = today, raw = m.value.trim(), kind = "weekday", fra = fra, til = til, sameDay = true)
                date = Dato.addDays(today, n)
            }
            return Treff(date = date, raw = m.value.trim(), kind = "weekday", fra = fra, til = til)
        }
        // «neste uke» alene: mandag neste uke
        Regex("(?<![a-zæøå])neste\\s+uk(?:en|e|a)(?![a-zæøå])").find(t)?.let { m ->
            return Treff(date = Dato.mondayOf(Dato.addDays(today, 7)), raw = m.value, kind = "week", fra = m.range.first, til = m.range.last + 1)
        }
        return null
    }

    fun afterChristmas(today: String): String {
        val y = today.substring(0, 4).toInt()
        val nyY = if (today >= "$y-12-25") y + 1 else if (today <= "$y-01-02") y else y + 1
        var d = "$nyY-01-02"
        when (Dato.weekdayOf(d)) { 6 -> d = Dato.addDays(d, 2); 0 -> d = Dato.addDays(d, 1) }
        return d
    }

    /** Finnes det en annen, tydelig dato i teksten? Da er «12.15» et klokkeslett. */
    private fun hasOtherDate(t: String, idx: Int): Boolean {
        val rest = t.substring(0, idx) + " ".repeat(5) + (if (idx + 5 < t.length) t.substring(idx + 5) else "")
        return Regex("\\d{1,2}\\.?\\s*(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)|\\d{1,2}[./]\\d{1,2}[./]\\d{2,4}|(?<![a-zæøå])(i\\s*morgen|i dag|i overmorgen|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?![a-zæøå])").containsMatchIn(rest) &&
            Regex("(?<![\\d:.])\\d{1,2}[.]\\d{2}(?![\\d:])").containsMatchIn(t.substring(idx, minOf(t.length, idx + 6)))
    }

    /* ---------------- Klokkeslett ---------------- */

    private val EVENING = Regex("kveld|kino|konsert|teater|middag|fest|kamp|quiz|bursdagsfeiring|forestilling|show|date\\b|pub|bar\\b")
    private fun hmOk(h: Int, mi: Int) = h in 0..23 && mi in 0..59
    private fun fmt(h: Int, mi: Int) = "${Dato.pad(h)}:${Dato.pad(mi)}"
    fun toMin(hm: String): Int = hm.split(":").let { it[0].toInt() * 60 + it[1].toInt() }
    private fun numOf(s: String): Int? = if (Regex("^\\d+$").matches(s)) s.toInt() else NUMW[s]

    private data class Pm(val h: Int, val assumed: Boolean)

    /** 1–12 blir ettermiddag og kveld når teksten sier det (eller 1–6 uten noe: ingen avtaler kl. 03). */
    private fun pm(h: Int, t: String, mins: Int = 0): Pm {
        if (h > 12) return Pm(h, false)
        if (Regex("om morgenen|på morgenen|i morges|tidlig|formiddag|\\bam\\b").containsMatchIn(t)) return Pm(if (h == 12) 0 else h, false)
        if (Regex("om kvelden|i kveld|ikveld|på kvelden|ettermiddag|\\bpm\\b|om natta").containsMatchIn(t) && h < 12) return Pm(h + 12, false)
        if (EVENING.containsMatchIn(t) && h in 1..11 && !(h >= 10 && mins != 0)) return Pm(h + 12, true)
        if (h in 1..6) return Pm(h + 12, true)
        return Pm(h, false)
    }

    /** Første klokkeslett i teksten (og sluttid ved intervall). Datoer («12.10») er ikke tid. */
    fun parseTime(text: String): Treff? {
        val t = low(text)
        val ctx = t
        // Intervall: 14:30–15:15, kl 9-10, 16-18
        Regex("(?:kl\\.?\\s*|klokka\\s*|klokken\\s*)?(?<![\\d.:])(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:-|–|—|til)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?![\\d.:]|\\s*(?:kr|%))").find(t)?.let { m ->
            val g2 = m.groups[2]?.value
            val g4 = m.groups[4]?.value
            val h1 = m.groupValues[1].toInt()
            val h2 = m.groupValues[3].toInt()
            val kl = Regex("kl|klokk").containsMatchIn(m.value)
            if (g2 != null || g4 != null || kl || (h1 < h2 && h2 <= 23 && Regex("\\d\\s*(?:-|–)\\s*\\d").containsMatchIn(m.value))) {
                val m1 = g2?.toInt() ?: 0
                val m2 = g4?.toInt() ?: 0
                val dateLike = g2 != null && g2.toInt() <= 12 && h1 <= 31 && !m.value.contains(":") && !kl && g4 == null
                if (!dateLike && hmOk(h1, m1) && hmOk(h2, m2)) {
                    val a = pm(h1, ctx, m1)
                    val b = pm(h2, ctx, m2)
                    val endH = if (b.h < a.h) b.h + (if (b.h + 12 <= 23) 12 else 0) else b.h
                    return Treff(start = fmt(a.h, m1), end = fmt(endH, m2), raw = m.value.trim(), fra = m.range.first, til = m.range.last + 1, assumedPm = a.assumed)
                }
            }
        }
        // «halv åtte», «kvart over sju», «ti på halv ni», «fem over halv tre»
        Regex("(?:kl\\.?\\s*|klokka\\s*|klokken\\s*)?(?:(fem|ti|kvart)\\s+(over|på)\\s+)?(halv)\\s+($NUMW_RE|\\d{1,2})(?![a-zæøå\\d])").find(t)?.let { m ->
            val n = numOf(m.groupValues[4])
            if (n != null) {
                var h = n - 1
                var mi = 30
                m.groups[1]?.value?.let { w ->
                    val d = if (w == "kvart") 15 else if (w == "ti") 10 else 5
                    mi += if (m.groupValues[2] == "over") d else -d
                }
                if (h < 0) h = 23
                val a = pm(if (h == 0) 12 else h, ctx, mi)
                return Treff(start = fmt(a.h % 24, mi), raw = m.value.trim(), fra = m.range.first, til = m.range.last + 1, assumedPm = a.assumed)
            }
        }
        Regex("(?:kl\\.?\\s*|klokka\\s*|klokken\\s*)?(fem|ti|kvart|tjue)\\s+(over|på)\\s+($NUMW_RE|\\d{1,2})(?![a-zæøå\\d])").find(t)?.let { m ->
            val n = numOf(m.groupValues[3])
            if (n != null) {
                val w = m.groupValues[1]
                val d = when (w) { "kvart" -> 15; "ti" -> 10; "tjue" -> 20; else -> 5 }
                var h = n
                val mi = if (m.groupValues[2] == "over") d else 60 - d
                if (m.groupValues[2] == "på") h -= 1
                val a = pm(if (h <= 0) 12 else h, ctx, mi)
                return Treff(start = fmt(a.h % 24, mi), raw = m.value.trim(), fra = m.range.first, til = m.range.last + 1, assumedPm = a.assumed)
            }
        }
        // kl 16, kl. 16.30, klokka 7, klokka sju, kl1600
        Regex("(?<![a-zæøå])(kl\\.?|klokka|klokken)\\s*($NUMW_RE|\\d{1,4})(?:[:.](\\d{2}))?(?![\\d])").find(t)?.let { m ->
            var mi = m.groups[3]?.value?.toInt() ?: 0
            val g2 = m.groupValues[2]
            val h: Int?
            if (Regex("^\\d{3,4}$").matches(g2)) { h = g2.toInt() / 100; mi = g2.toInt() % 100 } else h = numOf(g2)
            if (h == null || !hmOk(h, mi)) return err(m.value.trim(), "${m.value.trim()} er ikke et gyldig klokkeslett")
            val a = if (Regex("^\\d{2}$").matches(g2) && g2.toInt() >= 13) Pm(h, false) else pm(h, ctx, mi)
            return Treff(start = fmt(a.h, mi), raw = m.value.trim(), fra = m.range.first, til = m.range.last + 1, assumedPm = a.assumed)
        }
        // 12:15 / 9:05
        Regex("(?<![\\d.:])(\\d{1,2}):(\\d{2})(?![\\d:])").find(t)?.let { m ->
            val h = m.groupValues[1].toInt()
            val mi = m.groupValues[2].toInt()
            if (!hmOk(h, mi)) return err(m.value, "${m.value} er ikke et gyldig klokkeslett")
            return Treff(start = fmt(h, mi), raw = m.value, fra = m.range.first, til = m.range.last + 1)
        }
        // 14.30 (ikke dato: minutter > 12, eller det finnes en annen dato)
        for (x in Regex("(?<![\\d.:,])(\\d{1,2})\\.(\\d{2})(?![\\d.:]|,\\d)").findAll(t)) {
            val h = x.groupValues[1].toInt()
            val mi = x.groupValues[2].toInt()
            if (!hmOk(h, mi)) continue
            if (mi > 12 || h > 31 || hasOtherDate(t, x.range.first)) return Treff(start = fmt(h, mi), raw = x.value, fra = x.range.first, til = x.range.last + 1)
        }
        // «fredag 18», «i morgen 16»: et frittstående tall 6–23 rett etter et dagord er klokkeslett.
        Regex("(?<![a-zæøå])(i dag|i morgen|i overmorgen|i kveld|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\\s+(\\d{1,2})(?![\\d.:,]|\\s*(?:kr|%|stk|dager|timer|min))").find(t)?.let { m ->
            val n = m.groupValues[2].toInt()
            if (n in 6..23) {
                val i = m.range.last + 1 - m.groupValues[2].length
                val a = pm(n, ctx)
                return Treff(start = fmt(a.h, 0), raw = m.groupValues[2], fra = i, til = i + m.groupValues[2].length, assumedPm = a.assumed)
            }
        }
        // 16h, 16t, 1600 (ikke beløp eller årstall)
        Regex("(?<![\\d.:,])(\\d{1,2})\\s*(h|t)(?![a-zæøå\\d])").find(t)?.let { m ->
            if (m.groupValues[1].toInt() <= 23 && !Regex("(om|i|på|ca\\.?)\\s*$").containsMatchIn(t.substring(0, m.range.first)))
                return Treff(start = fmt(m.groupValues[1].toInt(), 0), raw = m.value, fra = m.range.first, til = m.range.last + 1)
        }
        Regex("(?<![\\d.:,])([01]\\d|2[0-3])([0-5]\\d)(?![\\d.:,])(?!\\s*(kr|nok|,-|%))").find(t)?.let { m ->
            if (!Regex("(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)[a-z]*\\.?\\s*$").containsMatchIn(t.substring(0, m.range.first)) && !Regex("^(19|20)\\d\\d$").matches(m.value))
                return Treff(start = fmt(m.groupValues[1].toInt(), m.groupValues[2].toInt()), raw = m.value, fra = m.range.first, til = m.range.last + 1)
        }
        return null
    }

    /** Uttrykk som sier noe om tid uten et klokkeslett («etter skolen»): bevares, aldri gjettet om til tid. */
    private val SOFT_TIME = Regex("(?<![a-zæøå])((?:rett\\s+)?(?:etter|før|under|i)\\s+(?:skolen|skoletid|jobb(?:en)?|trening(?:a|en)?|middag(?:en)?|lunsj(?:en)?|frokost(?:en)?|møtet|timen|kampen|helga|helgen)|i\\s+lunsjen|på\\s+vei\\s+hjem|når\\s+jeg\\s+kommer\\s+hjem)(?![a-zæøå])")

    private const val NUMW_REL = "\\d{1,3}|en|ei|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|tolv|femten|tjue|tretti|førti|femti|halvannen|en\\s+halv"
    private val REL_TIME = Regex("(?<![a-zæøå])om\\s+($NUMW_REL)\\s+(time|timer|t|minutt|minutter|min)(?![a-zæøå])|(?<![a-zæøå])om\\s+(en\\s+halvtime|et\\s+kvarter|ett\\s+kvarter|halvtimen|kvarteret)(?![a-zæøå])")
    private val NUM_REL = mapOf("en" to 1.0, "ei" to 1.0, "ett" to 1.0, "to" to 2.0, "tre" to 3.0, "fire" to 4.0, "fem" to 5.0, "seks" to 6.0, "sju" to 7.0,
        "syv" to 7.0, "åtte" to 8.0, "ni" to 9.0, "ti" to 10.0, "tolv" to 12.0, "femten" to 15.0, "tjue" to 20.0, "tretti" to 30.0, "førti" to 40.0,
        "femti" to 50.0, "halvannen" to 1.5)

    private fun relMinutes(m: MatchResult): Int {
        m.groups[3]?.value?.let { return if (it.contains("kvarter")) 15 else 30 }
        val raw = m.groupValues[1].replace(Regex("\\s+"), " ")
        val n = if (raw[0].isDigit()) raw.toDouble() else if (raw == "en halv") 0.5 else NUM_REL[raw] ?: 1.0
        val unit = m.groupValues[2]
        return Math.round(if (Regex("^t|time").containsMatchIn(unit) && !unit.startsWith("min")) n * 60 else n).toInt()
    }

    /** Fjerner spennene (dato og tid) fra teksten. */
    private fun cut(s: String, spans: List<Pair<Int, Int>>): String {
        var out = s
        for ((a, b) in spans.sortedByDescending { it.first }) out = out.substring(0, a) + " " + out.substring(minOf(b, out.length))
        return out.replace(Regex("\\s+"), " ").trim()
    }

    /**
     * Dato, tid og «myk tid» i én tekst. Tid uten dato får i dag (eller i morgen hvis tiden er passert), med mindre
     * [timeWithoutDate] er «none».
     */
    fun whenOf(text: String, today: String, nowMin: Int, timeWithoutDate: String = "today"): Naar {
        val src = text
        val t = low(src)
        val errors = mutableListOf<Feil>()
        val tm = parseTime(t)
        val spans = mutableListOf<Pair<Int, Int>>()
        var start: String? = null
        var end: String? = null
        var timeRaw: String? = null
        if (tm?.error == true) errors += Feil("time", tm.message ?: "")
        else if (tm != null) { start = tm.start; end = tm.end; timeRaw = tm.raw; spans += tm.fra to tm.til }
        // Datoen letes etter i teksten uten klokkeslettet (så «12:15» aldri blir dato).
        val masked = if (tm != null && !tm.error) t.substring(0, tm.fra) + " ".repeat(tm.til - tm.fra) + t.substring(tm.til) else t
        val dt = parseDate(masked, today)
        var date: String? = null
        var dateRaw: String? = null
        var dateKind: String? = null
        if (dt?.error == true) errors += Feil("date", dt.message ?: "")
        else if (dt != null) { date = dt.date; dateRaw = dt.raw; dateKind = dt.kind; spans += dt.fra to dt.til }
        // Ukedag som er i dag = i dag, med mindre klokkeslettet allerede er passert (da om en uke).
        if (dt?.sameDay == true && start != null && toMin(start) <= nowMin) date = Dato.addDays(date!!, 7)
        // «om 2 timer», «om 30 minutter» → klokkeslett regnet fra nå.
        if (start == null && errors.isEmpty()) {
            REL_TIME.find(t)?.let { rel ->
                val at = nowMin + relMinutes(rel)
                start = fmt((at % 1440) / 60, at % 60)
                timeRaw = rel.value
                spans += rel.range.first to rel.range.last + 1
                if (date == null) { date = Dato.addDays(today, at / 1440); dateKind = "rel"; dateRaw = rel.value }
            }
        }
        if (date == null && start != null && timeWithoutDate == "today" && errors.none { it.field == "date" }) {
            date = if (toMin(start!!) <= nowMin) Dato.addDays(today, 1) else today
            dateKind = "implied"
        }
        val soft = SOFT_TIME.find(t)
        if (soft != null) spans += soft.range.first to soft.range.last + 1
        return Naar(date, start, end, dateRaw, timeRaw, dateKind, soft?.value, errors, cut(src, spans))
    }
}
