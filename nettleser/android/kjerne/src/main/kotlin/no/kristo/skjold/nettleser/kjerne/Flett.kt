package no.kristo.skjold.nettleser.kjerne

/**
 * Fletting av bokmerker og historikk, og fanene på denne enheten.
 * Samme regler som nettleser/utvidelse/lib/kjerne.js (flettBokmerker, flettHistorikk, lagFaner).
 */
object Flett {
    const val MAKS_DATA = 400_000
    const val MAKS_HISTORIKK = 3000

    fun bokmerkeNokkel(p: Bokmerke): String = p.sti.joinToString("/") + "\n" + p.url

    /**
     * Tre veier: lokalt, Cloud (sky) og forrige synk (base).
     * Lagt til på én side → med. Slettet på én side (fantes i base) → ute.
     * Tittel: finnes posten begge steder, vinner siden som har endret tittelen siden forrige synk.
     */
    fun flettBokmerker(lokal: List<Bokmerke>, sky: List<Bokmerke>, base: List<Bokmerke>): List<Bokmerke> {
        val l = LinkedHashMap<String, Bokmerke>()
        val s = LinkedHashMap<String, Bokmerke>()
        val b = HashMap<String, Bokmerke>()
        for (p in lokal) l.putIfAbsent(bokmerkeNokkel(p), p)
        for (p in sky) s.putIfAbsent(bokmerkeNokkel(p), p)
        for (p in base) b[bokmerkeNokkel(p)] = p

        val ut = ArrayList<Bokmerke>()
        for ((k, lp) in l) {
            val sp = s[k]
            if (sp != null) {
                val bp = b[k]
                val lokalEndret = bp == null || lp.tittel != bp.tittel
                ut += if (lokalEndret) lp else sp
            } else if (!b.containsKey(k)) {
                ut += lp // lagt til her
            } // ellers slettet i Cloud
        }
        for ((k, sp) in s) {
            if (l.containsKey(k)) continue
            if (!b.containsKey(k)) ut += sp // lagt til et annet sted
            // ellers slettet her
        }
        return ut
    }

    /** Samme nøkler og titler? Da trenger vi ikke laste opp på nytt. */
    fun sammeBokmerker(a: List<Bokmerke>, b: List<Bokmerke>): Boolean {
        if (a.size != b.size) return false
        val m = HashMap<String, String>()
        for (p in a) m[bokmerkeNokkel(p)] = p.tittel
        return b.all { m[bokmerkeNokkel(it)] == it.tittel }
    }

    // ---------- historikk ----------

    private val web = Regex("^https?://", RegexOption.IGNORE_CASE)
    fun erWeb(url: String?): Boolean = url != null && web.containsMatchIn(url)

    /** Union etter url (nyeste t vinner), høyst [maks], nyeste først. */
    fun flettHistorikk(lokal: List<Historikkpost>, sky: List<Historikkpost>, maks: Int = MAKS_HISTORIKK): List<Historikkpost> {
        val m = LinkedHashMap<String, Historikkpost>()
        for (p in lokal + sky) {
            if (!erWeb(p.url)) continue
            val har = m[p.url]
            if (har == null || p.t > har.t) {
                m[p.url] = Historikkpost(p.url, p.tittel.ifEmpty { har?.tittel ?: "" }, p.t)
            }
        }
        // Stabil sortering, som Array.prototype.sort i Node.
        return m.values.sortedByDescending { it.t }.take(maks)
    }

    /** Poster fra Cloud som er nyere enn det vi har lokalt. */
    fun nyHistorikk(lokal: List<Historikkpost>, flettet: List<Historikkpost>): List<Historikkpost> {
        val m = HashMap<String, Long>()
        for (p in lokal) m[p.url] = p.t
        return flettet.filter { p -> m[p.url].let { it == null || p.t > it } }
    }

    fun sammeHistorikk(a: List<Historikkpost>, b: List<Historikkpost>): Boolean =
        a.size == b.size && a.indices.all { a[it].url == b[it].url && a[it].t == b[it].t }

    // ---------- faner ----------

    /** Bare http(s), aldri private faner. */
    fun lagFaner(faner: List<Pair<Fane, Boolean>>, navn: String, t: Long): Faneblokk =
        Faneblokk(navn, t, faner.filter { (f, privat) -> !privat && erWeb(f.url) }.map { (f, _) -> Fane(f.tittel.ifEmpty { f.url }, f.url) })

    // ---------- størrelse ----------

    /** Koder `lag(n)` og halverer n til blokken er under grensen (for historikk). */
    fun kodInnenforGrense(lag: (Int) -> String, start: Int, nokkel: ByteArray, grense: Int = MAKS_DATA): Pair<String, Int> {
        var n = start
        while (true) {
            val data = Krypto.kodBlokk(lag(n), nokkel)
            if (data.length <= grense) return data to n
            if (n <= 1) throw IllegalStateException("Blokken er for stor")
            n /= 2
        }
    }
}
