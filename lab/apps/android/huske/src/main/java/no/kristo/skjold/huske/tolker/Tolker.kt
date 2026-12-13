package no.kristo.skjold.huske.tolker

import java.text.Normalizer

/*
 * «Skriv som du snakker» uten nett. Port av lab/server/gjoremal/tolker.js: ren funksjon av (tekst, i dag, nå, lister, personer,
 * steder), uten nett, database og KI. Fasit: lab/shared/testvektorer/huske-tolker.json, som TolkerTest kjører (samme vektorer
 * som serveren). Med nett brukes POST /api/huske/parse; denne brukes når nettet er borte, og teksten sendes til /add når det
 * er tilbake. Rekkefølgen og grensene står i lab/docs/huske-kontrakt.md («Tolkeren»).
 */

data class Feil(val field: String, val message: String)
data class Bit(val kind: String, val text: String)
data class Ref(val id: String, val name: String, val via: String? = null)
data class Geo(val lat: Double, val lon: Double, val radius: Int, val on: String, val label: String)
data class Endring(val due: String? = null, val time: String? = null, val flag: Boolean? = null, val text: String = "")

/** Hva tolkeren forsto. Samme felt som svaret fra POST /api/huske/parse. */
data class Tolking(
    val title: String = "",
    val due: String? = null,
    val time: String? = null,
    val rep: String = "none",
    val early: String = "none",
    val flag: Boolean = false,
    val list: Ref? = null,
    val assignee: Ref? = null,
    val place: String? = null,
    val geo: Geo? = null,
    val placeText: String? = null,
    val items: List<String> = emptyList(),
    val edit: Endring? = null,
    val chips: List<Bit> = emptyList(),
    val understood: Boolean = false,
    val errors: List<Feil> = emptyList(),
)

/** En liste, en person eller et lagret sted slik tolkeren trenger dem. */
data class TListe(val id: String, val name: String)
data class TPerson(val id: String, val name: String, val username: String? = null)
data class TSted(val id: String, val name: String, val lat: Double?, val lon: Double?, val radius: Int? = null, val place: String? = null, val aliases: List<String> = emptyList())

/** Det tolkeren vet om brukeren. idag er Oslo-datoen, naaMin minutter etter midnatt i Oslo. */
data class TolkValg(
    val idag: String,
    val naaMin: Int = 12 * 60,
    val lister: List<TListe> = emptyList(),
    val personer: List<TPerson> = emptyList(),
    val steder: List<TSted> = emptyList(),
    val aktivListe: String? = null,
    val standardListe: String? = null,
    val standardVarsel: String = "1h",
)

object Tolker {
    private const val B = "(?<![\\p{L}\\p{N}])"
    private const val E = "(?![\\p{L}\\p{N}])"
    private fun rx(s: String) = Regex(s, RegexOption.IGNORE_CASE)
    private val NUM = mapOf("en" to 1.0, "ett" to 1.0, "ei" to 1.0, "én" to 1.0, "to" to 2.0, "tre" to 3.0, "fire" to 4.0, "fem" to 5.0, "seks" to 6.0,
        "sju" to 7.0, "syv" to 7.0, "åtte" to 8.0, "ni" to 9.0, "ti" to 10.0, "femten" to 15.0, "tjue" to 20.0, "tretti" to 30.0, "førti" to 40.0,
        "femtifem" to 55.0, "halv" to 0.5)
    private const val NUM_RE = "\\d{1,3}|en|ett|ei|én|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|femten|tjue|tretti|førti"
    private fun tall(s: String): Double? = if (s.isNotEmpty() && s[0].isDigit()) s.toDoubleOrNull() else NUM[s.lowercase()]

    val REPS = listOf("none", "daily", "weekdays", "weekly", "biweekly", "monthly", "yearly")
    val EARLY = listOf("none", "5m", "15m", "30m", "1h", "1d", "2d", "1w")
    val PLACES = listOf("store", "home", "leave", "work", "cabin")
    private val EARLY_MIN = linkedMapOf("5m" to 5, "15m" to 15, "30m" to 30, "1h" to 60, "1d" to 1440, "2d" to 2880, "1w" to 10080)

    val REP_TEXT = mapOf("none" to "Gjentas ikke", "daily" to "Hver dag", "weekdays" to "Hverdager", "weekly" to "Hver uke", "biweekly" to "Annenhver uke",
        "monthly" to "Hver måned", "yearly" to "Hvert år")
    val EARLY_TEXT = mapOf("none" to "Når tiden kommer", "5m" to "5 min før", "15m" to "15 min før", "30m" to "30 min før", "1h" to "1 time før",
        "1d" to "1 dag før", "2d" to "2 dager før", "1w" to "1 uke før")
    private val WD_SHORT = listOf("søn", "man", "tir", "ons", "tor", "fre", "lør")
    private val WD_LONG = listOf("søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag")
    private val MON_SHORT = listOf("jan", "feb", "mars", "apr", "mai", "juni", "juli", "aug", "sep", "okt", "nov", "des")

    /** «I dag», «I morgen», «I går», ellers «fre 18. des» (med år når det ikke er i år). */
    fun kortDato(date: String?, idag: String): String {
        if (!Dato.isIsoDate(date)) return ""
        date!!
        if (date == idag) return "I dag"
        if (date == Dato.addDays(idag, 1)) return "I morgen"
        if (date == Dato.addDays(idag, -1)) return "I går"
        return base(date, idag)
    }

    private fun base(date: String, idag: String): String {
        val (y, m, d) = date.split("-").map { it.toInt() }
        return "${WD_SHORT[Dato.weekdayOf(date)]} $d. ${MON_SHORT[m - 1]}" + if (y.toString() != idag.substring(0, 4)) " $y" else ""
    }

    /** «I dag, søn 13. des», «I morgen, man 14. des», ellers «fre 18. des». */
    fun langDato(date: String?, idag: String): String {
        if (!Dato.isIsoDate(date)) return ""
        val b = base(date!!, idag)
        if (date == idag) return "I dag, $b"
        if (date == Dato.addDays(idag, 1)) return "I morgen, $b"
        return b
    }

    /** «Hver uke» → «Hver fredag» når dagen er kjent. */
    fun gjentasTekst(rep: String?, due: String?): String {
        if (rep == null || rep == "none") return REP_TEXT.getValue("none")
        if (rep == "weekly" && Dato.isIsoDate(due)) return "Hver ${WD_LONG[Dato.weekdayOf(due!!)]}"
        if (rep == "monthly" && Dato.isIsoDate(due)) return "Hver måned den ${due!!.substring(8).toInt()}."
        return REP_TEXT[rep] ?: REP_TEXT.getValue("none")
    }

    /** Nærmeste varselvalg for et antall minutter før. */
    fun narmesteVarsel(min: Double): String {
        var best = "5m"
        for ((k, v) in EARLY_MIN) if (Math.abs(v - min) < Math.abs(EARLY_MIN.getValue(best) - min)) best = k
        return best
    }

    private fun nfc(s: String?) = Normalizer.normalize((s ?: "").lowercase(), Normalizer.Form.NFC)
    private val IKKE_ORD = Regex("[^\\p{L}\\p{N}]+")

    /** Normaliserer et navn: små bokstaver, bare bokstaver og tall, bestemt form fjernes («handlelista» ≈ «Handleliste»). */
    fun stamme(s: String?): String {
        var t = nfc(s).replace(IKKE_ORD, "")
        for (suf in listOf("ene", "en", "et", "a", "e")) if (t.length > 4 && t.endsWith(suf)) { t = t.dropLast(suf.length); break }
        return t
    }

    private fun enkel(s: String?) = nfc(s).replace(IKKE_ORD, "")
    private fun stor(s: String): String {
        val m = Regex("^\\s*(\\p{Ll})").find(s) ?: return s
        return m.value.uppercase() + s.substring(m.range.last + 1)
    }

    /** Fjerner en bit (fra indeks, med lengde) fra teksten. */
    private fun kutt(s: String, index: Int, len: Int): String =
        (s.substring(0, index) + " " + s.substring(minOf(s.length, index + len))).replace(Regex("\\s+"), " ").trim()
    private fun kutt(s: String, m: MatchResult) = kutt(s, m.range.first, m.value.length)

    private val SMAORD = rx("^(på|til|kl\\.?|klokka|klokken|den|i|om|med|og|,|-|–)\\s+|\\s+(på|til|kl\\.?|klokka|klokken|den|i|om|med|og|for|fra|ved|,|-|–)$")

    /** Rydder tittelen: småord som ble hengende igjen, tegn i endene og stor forbokstav. */
    fun ryddTittel(s: String?): String {
        var t = (s ?: "").replace(Regex("\\s+"), " ").trim()
        var i = 0
        while (i < 6 && SMAORD.containsMatchIn(t)) { t = SMAORD.replaceFirst(t, "").trim(); i++ }
        t = t.replace(Regex("^[\\s,.;:–-]+|[\\s,;:–-]+$"), "").replace(Regex("\\s+([,.;:!?])"), "$1").trim()
        return stor(t)
    }

    private fun finnListe(ord: String, lister: List<TListe>, prefiks: Boolean = true): TListe? {
        val s = enkel(ord)
        val st = stamme(ord)
        if (s.isEmpty()) return null
        return lister.find { enkel(it.name) == s } ?: lister.find { stamme(it.name) == st }
            ?: (if (prefiks) lister.find { enkel(it.name).startsWith(s) } ?: lister.find { stamme(it.name).startsWith(st) } else null)
    }

    private fun finnPerson(ord: String, personer: List<TPerson>): TPerson? {
        val s = enkel(ord)
        if (s.isEmpty()) return null
        fun forst(p: TPerson) = enkel(p.name.split(Regex("\\s+"))[0])
        return personer.find { forst(it) == s } ?: personer.find { enkel(it.name) == s } ?: personer.find { forst(it).startsWith(s) }
            ?: personer.find { enkel(it.username ?: "") == s }
    }

    private data class Sted(val place: String?, val geo: Geo?, val label: String)

    private val BUTIKK = Regex("^(butikken|butikk|matbutikken|kiwi|rema|rema1000|meny|coop|extra|obs|spar|joker|bunnpris|nærbutikken)$")

    /** Lagrede steder først (navn eller stamme), så de faste stedene. */
    private fun finnSted(ord: String, steder: List<TSted>): Sted? {
        val s = enkel(ord)
        val st = stamme(ord)
        if (s.isEmpty()) return null
        val lagret = steder.find { x -> enkel(x.name) == s || stamme(x.name) == st || x.aliases.any { enkel(it) == s } }
        if (lagret != null) {
            val place = if (lagret.place in PLACES) lagret.place else finnSted(lagret.name, emptyList())?.place
            val geo = if (lagret.lat != null && lagret.lon != null && lagret.lat.isFinite() && lagret.lon.isFinite())
                Geo(lagret.lat, lagret.lon, lagret.radius ?: 150, "arrive", lagret.name) else null
            return Sted(place, geo, lagret.name)
        }
        if (BUTIKK.matches(s)) return Sted("store", null, if (s == "butikk") "butikken" else ord.lowercase())
        if (Regex("^(hjem|hjemme)$").matches(s)) return Sted("home", null, "hjem")
        if (Regex("^(jobb|jobben|kontoret|arbeid|arbeidet)$").matches(s)) return Sted("work", null, "jobben")
        if (Regex("^(hytta|hytte|hyttun)$").matches(s)) return Sted("cabin", null, "hytta")
        return null
    }

    private val REP = listOf(
        "$B(?:annenhver|annen\\s+hver|hver\\s+(?:andre|annen|2\\.?))\\s+uke$E" to "biweekly",
        "$B(?:på\\s+|alle\\s+)?(?:hverdager|hver\\s+ukedag|ukedager|hver\\s+hverdag)$E" to "weekdays",
        "$B(?:hver\\s+dag|daglig|hver\\s+morgen|hver\\s+kveld)$E" to "daily",
        "$B(?:hver\\s+uke|ukentlig|en\\s+gang\\s+i\\s+uka)$E" to "weekly",
        "$B(?:hver\\s+måned|månedlig|hver\\s+mnd)$E" to "monthly",
        "$B(?:hvert\\s+år|årlig)$E" to "yearly",
    ).map { rx(it.first) to it.second }

    private val NORM = listOf(
        "${B}i\\s*morgen\\s+tidlig$E" to "i morgen kl 08:00", "${B}i\\s*morgen\\s+kveld$E" to "i morgen kl 20:00",
        "${B}i\\s*kveld$E" to "i dag kl 20:00", "${B}i\\s+ettermiddag$E" to "i dag kl 15:00", "${B}i\\s+formiddag$E" to "i dag kl 10:00",
        "$B(?:i|til|denne)\\s+(?:helga|helgen)$E" to "lørdag", "${B}neste\\s+helg(?:a|en|)$E" to "lørdag neste uke",
        "${B}julaften$E" to "24. des", "$B(?:første\\s+juledag|1\\.\\s*juledag)$E" to "25. des", "${B}nyttårsaften$E" to "31. des",
        "${B}nyttårsdag$E" to "1. jan", "${B}sankthans(?:aften)?$E" to "23. jun",
    ).map { rx(it.first) to it.second }

    /** Tolker teksten. Se lab/docs/huske-kontrakt.md for rekkefølgen og hva den ikke klarer. */
    fun tolk(tekst: String?, valg: TolkValg): Tolking {
        val idag = valg.idag
        val naaMin = valg.naaMin
        val lister = valg.lister
        val personer = valg.personer
        val steder = valg.steder
        val standardVarsel = if (valg.standardVarsel in EARLY) valg.standardVarsel else "1h"
        val kilde = (tekst ?: "").replace(Regex("[\\u0000-\\u001f]+"), " ").replace(Regex("\\s+"), " ").trim().take(400)
        if (kilde.isEmpty()) return Tolking()
        var s = kilde
        var m: MatchResult?
        var earlyFra = false
        var tidFra: String? = null
        val chips = mutableListOf<Bit>()

        // «flytt den til 11», «gjør den viktig»: endrer forrige oppgave.
        m = rx("^(?:flytt|endre|sett|utsett)\\s+(?:den|det|oppgaven|forrige)\\s+(?:til|på)\\s+(.+)$").find(s)
        if (m != null) {
            var rest = m.groupValues[1]
            if (Regex("^\\d{1,2}(?:[:.]\\d{2})?$").matches(rest.trim())) rest = "kl ${rest.trim()}"
            val w = Datotolker.whenOf(rest, idag, naaMin, timeWithoutDate = "none")
            if (w.date != null || w.start != null) {
                val deler = listOfNotNull(w.date?.let { kortDato(it, idag) }, w.start?.let { "kl $it" }).joinToString(" ")
                val tekstE = "Flytter forrige oppgave til ${deler.take(1).lowercase()}${deler.drop(1)}"
                return Tolking(edit = Endring(due = w.date, time = w.start, text = tekstE), chips = listOf(Bit("edit", "Forrige oppgave → $deler")), understood = true)
            }
        }
        if (rx("^(?:gjør|merk)\\s+(?:den|det|oppgaven|forrige)\\s+(?:viktig|som viktig)$|^(?:den|det) er viktig$").containsMatchIn(s)) {
            return Tolking(edit = Endring(flag = true, text = "Merker forrige oppgave"), chips = listOf(Bit("edit", "Forrige oppgave → Merket")), understood = true)
        }

        var place: String? = null
        var geo: Geo? = null
        var placeText: String? = null
        // Sted. Før datoen: «når jeg kommer hjem» er ellers «myk tid».
        val komme = rx("${B}når\\s+jeg\\s+(?:kommer|er|ankommer|kommer\\s+fram)\\s+(?:til\\s+|på\\s+|fram\\s+til\\s+)?(?:(hjem)|(?:den\\s+|det\\s+)?([\\p{L}\\d][\\p{L}\\d-]*(?:\\s+[\\p{L}\\d][\\p{L}\\d-]*)?))$E").find(s)
        if (komme != null) {
            val ord = komme.groups[1]?.value ?: komme.groupValues[2]
            var sted = finnSted(ord, steder)
            var brukt = komme.value
            if (sted == null && Regex("\\s").containsMatchIn(ord)) {
                val forste = ord.split(Regex("\\s+"))[0]
                sted = finnSted(forste, steder)
                if (sted != null) brukt = komme.value.substring(0, komme.value.lastIndexOf(ord)) + forste
            }
            if (sted != null) {
                place = sted.place
                geo = sted.geo?.copy(on = "arrive")
                placeText = if (sted.place == "home" && sted.geo == null) "Når du kommer hjem" else "Når du kommer til ${sted.label}"
                s = kutt(s, komme.range.first, brukt.length)
            }
        } else {
            val dra = rx("${B}når\\s+jeg\\s+(?:drar|går|forlater|reiser)(?:\\s+(hjemmefra|hjemme|fra\\s+(?:den\\s+)?([\\p{L}\\d-]+)))?$E").find(s)
            if (dra != null) {
                val g1 = dra.groups[1]?.value
                val ord = if (g1 != null && g1.lowercase().startsWith("hjemme")) "hjem" else dra.groups[2]?.value ?: "hjem"
                val sted = finnSted(ord, steder)
                if (sted != null) {
                    place = if (sted.place == "home" && sted.geo == null) "leave" else sted.place
                    geo = sted.geo?.copy(on = "leave")
                    placeText = if (sted.place == "home") "Når du drar hjemmefra" else "Når du drar fra ${sted.label}"
                    s = kutt(s, dra)
                }
            } else {
                val ved = rx("$B(?:ved|på)\\s+(butikken|matbutikken|kiwi|rema(?:\\s?1000)?|meny|coop|extra|joker|bunnpris)$E").find(s)
                if (ved != null) {
                    val sted = finnSted(ved.groupValues[1].replace(Regex("\\s"), ""), steder)
                    place = sted?.place ?: "store"
                    geo = sted?.geo?.copy(on = "arrive")
                    placeText = "Når du er ved ${sted?.label ?: "butikken"}"
                    s = kutt(s, ved)
                }
            }
        }

        // Varsel før: «varsle meg 30 min før», «2 dager før», «uten varsel».
        var early = "none"
        m = rx("$B(?:(?:varsle?|varsel|påminn(?:else|elsen)?|minn(?:\\s+meg)?(?:\\s+på)?)\\s+(?:meg\\s+)?)?($NUM_RE|en\\s+halv)\\s*(min|minutt|minutter|m|t|time|timer|dag|dager|døgn|uke|uker)\\s+(?:før|i\\s+forveien)$E").find(s)
        if (m != null) {
            val n = if (m.groupValues[1].lowercase().startsWith("en halv")) 0.5 else tall(m.groupValues[1])
            val enhet = m.groupValues[2].lowercase()
            if (n != null && n != 0.0) {
                val min = n * when {
                    enhet.startsWith("m") -> 1
                    Regex("^(t|time)").containsMatchIn(enhet) -> 60
                    Regex("^(dag|døgn)").containsMatchIn(enhet) -> 1440
                    else -> 10080
                }
                early = narmesteVarsel(min)
                earlyFra = true
                s = kutt(s, m)
            }
        } else {
            m = rx("$B(?:uten|ingen)\\s+(?:varsel|påminnelse)$E").find(s)
            if (m != null) { early = "none"; earlyFra = true; s = kutt(s, m) }
        }

        // Gjentakelse. «hver mandag» beholder ukedagen til datotolkingen.
        var rep = "none"
        for ((r, v) in REP) {
            val x = r.find(s) ?: continue
            rep = v
            if (rx("morgen").containsMatchIn(x.value) && !rx("kl").containsMatchIn(s)) tidFra = "08:00"
            if (rx("kveld").containsMatchIn(x.value) && !rx("kl").containsMatchIn(s)) tidFra = "20:00"
            s = kutt(s, x)
            break
        }
        if (rep == "none") {
            val x = rx("${B}hver\\s+(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:er)?$E").find(s)
            if (x != null) {
                rep = "weekly"
                s = (s.substring(0, x.range.first) + " " + x.groupValues[1] + " " + s.substring(x.range.last + 1)).replace(Regex("\\s+"), " ").trim()
            }
        }
        // «den 15.» / «den 15. hver måned»: neste gang den datoen kommer i en måned.
        var dagIMnd: String? = null
        m = rx("$B(?:den\\s+)(\\d{1,2})\\.?(?!\\s*(?:\\d|jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des))$E").find(s)
        if (m != null && m.groupValues[1].toInt() in 1..31) {
            val d = m.groupValues[1].toInt()
            val (y, mo) = idag.split("-").map { it.toInt() }
            var date = "$y-${Dato.pad(mo)}-${Dato.pad(minOf(d, Dato.lastDayOfMonth(y, mo)))}"
            if (date < idag) {
                val ny = if (mo == 12) (y + 1) to 1 else y to (mo + 1)
                date = "${ny.first}-${Dato.pad(ny.second)}-${Dato.pad(minOf(d, Dato.lastDayOfMonth(ny.first, ny.second)))}"
            }
            dagIMnd = date
            s = kutt(s, m)
        }

        // Merket: «viktig», «haster», «!».
        var flag = false
        m = rx("(?:^|\\s)(?:viktig|haster|!{1,3})(?=\\s|$|[,.])").find(s)
        if (m != null) { flag = true; s = kutt(s, m) }
        else {
            val x = Regex("!{1,3}$").find(s)
            if (x != null) { flag = true; s = s.substring(0, x.range.first).trim() }
        }

        // Liste: «#handle», ellers «i/på/til <liste>» til slutt.
        var list: Ref? = null
        m = rx("(?:^|\\s)#([\\p{L}\\p{N}_-]+)").find(s)
        if (m != null) {
            val l = finnListe(m.groupValues[1], lister)
            if (l != null) { list = Ref(l.id, l.name, "tagg"); s = kutt(s, m) }
        }
        if (list == null) {
            val ms = " $s"
            val x = rx("\\s(?:i|på|til|på\\s+lista|i\\s+lista)\\s+(?:lista\\s+)?([\\p{L}\\p{N}][\\p{L}\\p{N} -]{1,30}?)(?:\\s+lista)?$").find(ms)
            if (x != null) {
                val l = finnListe(x.groupValues[1], lister, false)
                if (l != null) { list = Ref(l.id, l.name, "navn"); s = kutt(ms, x) }
            }
        }
        // Person: «@ingrid».
        var assignee: Ref? = null
        m = rx("(?:^|\\s)@([\\p{L}\\p{N}._-]+)").find(s)
        if (m != null) {
            val p = finnPerson(m.groupValues[1], personer)
            if (p != null) { assignee = Ref(p.id, p.name); s = kutt(s, m) }
        }

        // Faste uttrykk som blir dato og tid før den felles tolkeren.
        var mykTid = tidFra != null
        val harKlRe = rx("kl\\.?\\s*\\d|klokka|klokken|\\d[:.]\\d{2}")
        val klSlutt = Regex("kl \\d{2}:\\d{2}$")
        for ((re, v) in NORM) {
            if (!re.containsMatchIn(s)) continue
            // «i kveld kl 7»: klokkeslettet brukeren skrev, vinner (den felles tolkeren leser «kveld» selv).
            val harKl = harKlRe.containsMatchIn(s)
            if (harKl && klSlutt.containsMatchIn(v)) continue
            if (klSlutt.containsMatchIn(v)) mykTid = true
            s = re.replaceFirst(s, Regex.escapeReplacement(v))
        }

        val w = Datotolker.whenOf(s, idag, naaMin)
        var due = w.date ?: dagIMnd
        val time = w.start ?: tidFra
        s = rx("$B(?:kveld|tidlig)$E").replaceFirst(w.rest, " ").replace(Regex("\\s+"), " ").trim()
        if (w.softTime != null) s = "$s ${w.softTime}".trim() // «etter jobben» blir stående i tittelen
        if (time != null && due == null) due = idag
        if (rep != "none" && due == null) due = idag
        if (rep == "weekdays" && due != null && Dato.weekdayOf(due) in listOf(0, 6)) due = Dato.addDays(due, if (Dato.weekdayOf(due) == 6) 2 else 1)
        // Standardvarselet gjelder avtaler med klokkeslett. «om 2 timer», «i kveld» og «hver morgen» varsler når tiden kommer.
        if (time != null && !earlyFra) early = if (mykTid || rx("^om\\s").containsMatchIn(w.timeRaw ?: "")) "none" else standardVarsel

        // Liste fra der man står, ellers standardlista.
        if (list == null) {
            val id = valg.aktivListe ?: valg.standardListe
            val l = id?.let { i -> lister.find { it.id == i } }
            if (l != null) list = Ref(l.id, l.name, if (valg.aktivListe != null) "aktiv" else "standard")
        }

        // Oppdeling: «melk og egg #handle», «kjøp melk, egg og kaffe» → én oppgave per ting.
        var tittel = ryddTittel(s)
        var items = emptyList<String>()
        val handle = list != null && rx("handl|innkjøp|butikk|matvar|shop").containsMatchIn(list.name)
        if (due == null && time == null && rep == "none" && place == null && tittel.isNotEmpty()) {
            val uten = rx("^(?:kjøp|kjøpe|handle|husk(?:\\s+å\\s+kjøpe)?)\\s+").replaceFirst(tittel, "")
            val deler = uten.split(rx("\\s*,\\s*|\\s+og\\s+")).map { it.trim() }.filter { it.isNotEmpty() }
            if (deler.size in 2..20 && deler.all { it.split(Regex("\\s+")).size <= 3 } && (handle || tittel.contains(",") || uten != tittel)) {
                items = deler.map { stor(it) }
                tittel = items.joinToString(", ")
            }
        }
        val title = tittel.ifEmpty { ryddTittel(kilde) }

        // Bitene «Glimt forstår» viser.
        if (items.isNotEmpty()) chips += Bit("items", "${items.size} oppgaver: ${items.joinToString(", ")}")
        else if (title.isNotEmpty()) chips += Bit("title", title)
        if (due != null) chips += Bit("due", langDato(due, idag))
        if (time != null) chips += Bit("time", "kl $time")
        if (rep != "none") chips += Bit("rep", gjentasTekst(rep, due))
        if (time != null || earlyFra) chips += Bit("early", if (early == "none") "Varsel når tiden kommer" else "Varsel ${EARLY_TEXT[early]}")
        if (placeText != null) chips += Bit("place", placeText)
        if (assignee != null) chips += Bit("assignee", assignee.name)
        if (flag) chips += Bit("flag", "Merket")
        if (list != null) chips += Bit("list", "→ ${list.name}")
        val understood = due != null || time != null || rep != "none" || place != null || flag || earlyFra || assignee != null || items.isNotEmpty() ||
            (list != null && list.via != "aktiv" && list.via != "standard")
        return Tolking(title, due, time, rep, early, flag, list, assignee, place, geo, placeText, items, null, chips, understood, w.errors)
    }
}
