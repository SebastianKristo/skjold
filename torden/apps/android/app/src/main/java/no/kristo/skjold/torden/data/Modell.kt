package no.kristo.skjold.torden.data

import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/* ---------------- Skjold Torden: dataene ----------------
   Værsiden bygger på /api/weather/full (samme form som iOS-appen leser, torden/src/vaerappen.js). Tidene fra serveren er
   norsk tid («2026-12-16T14:00»). Temperatur i °C, vind i m/s, nedbør i mm, sikt i km. */

val OSLO: ZoneId = ZoneId.of("Europe/Oslo")

/** «2026-12-16T14:00» (norsk tid) → tidspunkt. */
fun lesTid(s: String?): ZonedDateTime? {
    if (s.isNullOrBlank() || s.length < 13) return null
    return try {
        val t = if (s.length >= 16) s.substring(0, 16) else s.substring(0, 13) + ":00"
        LocalDateTime.parse(t, DateTimeFormatter.ISO_LOCAL_DATE_TIME).atZone(OSLO)
    } catch (_: Exception) {
        null
    }
}

fun lesDato(s: String?): LocalDate? = try {
    if (s == null || s.length < 10) null else LocalDate.parse(s.substring(0, 10))
} catch (_: Exception) {
    null
}

fun naa(): ZonedDateTime = ZonedDateTime.now(OSLO)

data class Sted(val id: String, val navn: String, val region: String = "", val lat: Double? = null, val lon: Double? = null) {
    companion object {
        const val GPS = "__gps"

        fun fra(o: JSONObject): Sted = Sted(
            id = o.tekst("id") ?: "${o.tall("lat")},${o.tall("lon")}",
            navn = o.tekst("name") ?: o.tekst("navn") ?: "Stedet",
            region = o.tekst("region") ?: o.tekst("sub") ?: o.tekst("beskrivelse") ?: "",
            lat = o.tall("lat"), lon = o.tall("lon"),
        )
    }
}

data class Time(
    val t: String,
    val temp: Double,
    val feels: Double,
    val code: Int,
    val isDay: Boolean,
    val precipProb: Double,
    val precip: Double,
    val wind: Double,
    val gust: Double,
    val windDir: Double?,
    val humidity: Double? = null,
    val uv: Double? = null,
    val visibility: Double? = null,
    val pressure: Double? = null,
) {
    val tid: ZonedDateTime by lazy { lesTid(t) ?: naa() }
    val dag: String get() = t.take(10)
    val timeTall: Int get() = t.drop(11).take(2).toIntOrNull() ?: 0

    /** Snø når koden sier snø, eller når det er kaldt nok. */
    val erSno: Boolean get() = (code in 71..77) || code == 85 || code == 86 || (precip > 0 && temp <= 0.5)

    companion object {
        fun fra(h: JSONObject): Time {
            val tp = h.tall("temp") ?: 0.0
            val vis = h.tall("visibility")
            return Time(
                t = h.tekst("t") ?: h.tekst("time") ?: "",
                temp = tp,
                feels = h.tall("feels") ?: tp,
                code = h.tall("code")?.toInt() ?: 0,
                isDay = h.sann("isDay") ?: true,
                precipProb = h.tall("precipProb") ?: 0.0,
                precip = h.tall("precip") ?: 0.0,
                wind = h.tall("wind") ?: 0.0,
                gust = h.tall("gust") ?: 0.0,
                windDir = h.tall("windDir"),
                humidity = h.tall("humidity"),
                uv = h.tall("uv"),
                visibility = vis?.let { if (it > 200) it / 1000 else it },
                pressure = h.tall("pressure"),
            )
        }
    }
}

/** Nedbør og vind i 12 blokker à 2 timer (Forhold → Nedbør og Vind). */
data class Blokk(val h: Int, val mm: Double?, val wind: Double?, val gust: Double?, val day: Boolean)

data class Dag(
    val date: String,
    val hi: Double,
    val lo: Double,
    val code: Int,
    val precipProb: Double,
    val precipSum: Double,
    val sunrise: String?,
    val sunset: String?,
    val uvMax: Double,
    val windMax: Double,
    val blokker: List<Blokk>,
)

data class SolMaane(val date: String, val sunrise: String?, val sunset: String?, val daylight: Int?, val fase: Double, val belyst: Double, val navn: String)

/** MET mot ECMWF for én dag. */
data class SammenlignDag(
    val date: String,
    val metMaks: Double?, val metMin: Double?, val metMm: Double?, val metKode: Int?,
    val ecMaks: Double?, val ecMin: Double?, val ecMm: Double?, val ecKode: Int?,
    val avvik: Int?,
)

data class Sammenligning(val enighet: String?, val snittAvvik: Double?, val dager: List<SammenlignDag>, val feil: String?)

/** Været for ett sted, fra /api/weather/full. */
data class Vaer(
    val stedId: String,
    val stedNavn: String,
    val lat: Double?,
    val lon: Double?,
    val mock: Boolean,
    val temp: Double,
    val feels: Double,
    val code: Int,
    val tekst: String,
    val isDay: Boolean,
    val wind: Double,
    val gust: Double,
    val windDir: Double?,
    val humidity: Double?,
    val dew: Double?,
    val pressure: Double?,
    val pressureTrend: String,
    val visibility: Double?,
    val uv: Double,
    val hi: Double?,
    val lo: Double?,
    val sunrise: String?,
    val sunset: String?,
    val daylight: Int?,
    val precipSum: Double,
    val yHi: Double?,
    val yLo: Double?,
    val timer: List<Time>,
    val dager: List<Dag>,
    val solMaane: List<SolMaane>,
    val maaneFase: Double,
    val maaneBelyst: Double,
    val maaneNavn: String,
    val nesteFull: String?,
    val nesteNy: String?,
    val nesteRegnT: String?,
    val nesteRegnMm: Double?,
    val kildeUrl: String,
    val sammenligning: Sammenligning?,
    val ski: String?,
    val hentet: Long = System.currentTimeMillis(),
) {
    val iDag: String get() = dager.firstOrNull()?.date ?: naa().toLocalDate().toString()
    val oppgang: ZonedDateTime? get() = lesTid(sunrise)
    val nedgang: ZonedDateTime? get() = lesTid(sunset)

    /** De neste 24 timene (fra timen som er i gang). */
    val neste24: List<Time> by lazy {
        val fra = naa().minusHours(1)
        timer.filter { it.tid.isAfter(fra) }.take(24)
    }

    fun timer(dag: String): List<Time> = timer.filter { it.t.startsWith(dag) }

    /** Timen nå (den siste som har begynt). */
    val timeNaa: Time? get() = timer.lastOrNull { !it.tid.isAfter(naa()) } ?: timer.firstOrNull()

    /** Nedbøren i et tidsrom, delt i regn og snø (mm vann). */
    fun nedbor(fra: ZonedDateTime, til: ZonedDateTime): Pair<Double, Double> {
        var regn = 0.0
        var sno = 0.0
        for (h in timer) if (h.tid.isAfter(fra) && !h.tid.isAfter(til)) { if (h.erSno) sno += h.precip else regn += h.precip }
        return regn to sno
    }

    val sisteDogn: Pair<Double, Double> get() = naa().let { nedbor(it.minusHours(24), it) }
    val nesteDogn: Pair<Double, Double> get() = naa().let { nedbor(it, it.plusHours(24)) }

    /** Laveste og høyeste temperatur over alle dagene (skalaen i dagslista). */
    val tempSpenn: Pair<Double, Double>
        get() {
            val l = dager.minOfOrNull { it.lo } ?: (lo ?: 0.0)
            val h = dager.maxOfOrNull { it.hi } ?: (hi ?: 10.0)
            return l to maxOf(h, l + 1)
        }

    fun dagsNedbor(dag: String): Double {
        val t = timer(dag)
        if (t.isEmpty()) return dager.firstOrNull { it.date == dag }?.precipSum ?: 0.0
        return t.sumOf { it.precip }
    }

    /** Snitt av dagenes høyeste temperatur (kortet «Gjennomsnitt»). */
    val snittHoy: Double?
        get() {
            val v = dager.map { it.hi } + listOfNotNull(yHi)
            return if (v.isEmpty()) null else v.average()
        }

    companion object {
        fun fra(o: JSONObject): Vaer {
            val pl = o.obj("place")
            val c = o.obj("current")
            val t = o.obj("today")
            val y = o.obj("yesterday")
            val m = o.obj("moon")
            val nr = o.obj("nextRain")
            val temp = c.tall("temp") ?: 0.0
            // Timene fra «hours7» (7 døgn, med fukt, UV, sikt og trykk) og «hours» (rundt nå), slått sammen per time.
            val perTime = LinkedHashMap<String, Time>()
            for (k in listOf("hours7", "hours")) {
                for (h in o.liste(k)) {
                    val x = Time.fra(h)
                    if (x.t.length < 13) continue
                    val n = x.t.take(13)
                    val gammel = perTime[n]
                    perTime[n] = if (gammel == null) x else x.copy(
                        humidity = x.humidity ?: gammel.humidity, uv = x.uv ?: gammel.uv,
                        visibility = x.visibility ?: gammel.visibility, pressure = x.pressure ?: gammel.pressure,
                    )
                }
            }
            val timer = perTime.values.sortedBy { it.t }
            val dager = o.liste("days").map { d ->
                Dag(
                    date = d.tekst("date") ?: "", hi = d.tall("hi") ?: 0.0, lo = d.tall("lo") ?: 0.0, code = d.tall("code")?.toInt() ?: 0,
                    precipProb = d.tall("precipProb") ?: 0.0, precipSum = d.tall("precipSum") ?: 0.0,
                    sunrise = d.tekst("sunrise"), sunset = d.tekst("sunset"), uvMax = d.tall("uvMax") ?: 0.0, windMax = d.tall("windMax") ?: 0.0,
                    blokker = d.liste("blocks2h").map { b ->
                        Blokk(b.tall("h")?.toInt() ?: 0, b.tall("mm"), b.tall("wind"), b.tall("gust"), b.sann("day") ?: true)
                    },
                )
            }
            val sm = o.liste("sunMoon").map { s ->
                val mm = s.obj("moon")
                SolMaane(s.tekst("date") ?: "", s.tekst("sunrise"), s.tekst("sunset"), s.tall("daylight")?.toInt(),
                    mm.tall("phase") ?: 0.0, mm.tall("illum") ?: 0.0, mm.tekst("name") ?: "")
            }
            val cmp = o.obj("compare")?.let { cj ->
                Sammenligning(
                    enighet = cj.tekst("agreement"), snittAvvik = cj.tall("avgDiff"), feil = cj.tekst("error"),
                    dager = cj.liste("days").map { d ->
                        val a = d.obj("yr")
                        val b = d.obj("pent")
                        SammenlignDag(d.tekst("date") ?: "", a.tall("max"), a.tall("min"), a.tall("precip"), a.tall("code")?.toInt(),
                            b.tall("max"), b.tall("min"), b.tall("precip"), b.tall("code")?.toInt(), d.tall("diff")?.toInt())
                    },
                )
            }
            return Vaer(
                stedId = pl.tekst("id") ?: "", stedNavn = pl.tekst("name") ?: "Stedet", lat = pl.tall("lat"), lon = pl.tall("lon"),
                mock = o.sann("mock") ?: false,
                temp = temp, feels = c.tall("feels") ?: temp, code = c.tall("code")?.toInt() ?: 0, tekst = c.tekst("text") ?: "",
                isDay = c.sann("isDay") ?: true, wind = c.tall("wind") ?: 0.0, gust = c.tall("gust") ?: 0.0, windDir = c.tall("windDir"),
                humidity = c.tall("humidity"), dew = c.tall("dew"), pressure = c.tall("pressure"),
                pressureTrend = c.tekst("pressureTrend") ?: "steady", visibility = c.tall("visibility"), uv = c.tall("uv") ?: 0.0,
                hi = t.tall("hi"), lo = t.tall("lo"), sunrise = t.tekst("sunrise"), sunset = t.tekst("sunset"),
                daylight = t.tall("daylight")?.toInt(), precipSum = t.tall("precipSum") ?: 0.0,
                yHi = y.tall("hi"), yLo = y.tall("lo"),
                timer = timer, dager = dager, solMaane = sm,
                maaneFase = m.tall("phase") ?: 0.0, maaneBelyst = m.tall("illum") ?: 0.0, maaneNavn = m.tekst("name") ?: "",
                nesteFull = m.tekst("nextFull"), nesteNy = m.tekst("nextNew"),
                nesteRegnT = nr.tekst("t"), nesteRegnMm = nr.tall("mm"),
                kildeUrl = o.tekst("kildeUrl") ?: "https://api.met.no/",
                sammenligning = cmp,
                ski = o.obj("ski").tekst("text"),
            )
        }
    }
}

/** Oppstarten (/api/oppstart). */
data class Oppstart(
    val oppsett: Boolean,
    val skjold: Boolean,
    val skjoldOppsett: Boolean,
    val innlogget: Boolean,
    val brukerNavn: String?,
    val kartFliser: String?,
    val kartKreditering: String?,
    /** Svaret kom fra værlaget i appen (ingen server). */
    val lokal: Boolean = false,
    val skjoldApp: Boolean = false,
    val brukerBilde: String? = null,
    val viaSkjold: Boolean = false,
    val kiSammendrag: Boolean = false,
) {
    companion object {
        fun fra(o: JSONObject): Oppstart {
            val b = o.obj("bruker")
            val k = o.obj("kart")
            val kred = k?.opt("kreditering")
            val kredTekst = when (kred) {
                is JSONObject -> kred.tekst("tekst") ?: kred.tekst("navn")
                is String -> kred
                else -> null
            }
            return Oppstart(
                oppsett = o.sann("oppsett") ?: false, skjold = o.sann("skjold") ?: false,
                skjoldOppsett = o.sann("skjoldOppsett") ?: false, innlogget = b != null,
                brukerNavn = b.tekst("navn") ?: b.tekst("brukernavn"),
                kartFliser = k.tekst("fliser"), kartKreditering = kredTekst, lokal = o.sann("lokal") ?: false, skjoldApp = o.sann("skjoldApp") ?: false,
                brukerBilde = b.tekst("bilde"), viaSkjold = b.tekst("via") == "skjold", kiSammendrag = o.sann("kiSammendrag") == true,
            )
        }
    }
}

/** «Sett opp med Skjold» (/api/oppsett/skjold). */
data class OppsettKode(val tilstand: String, val kode: String?, val lenke: String?, val feil: String?, val klar: Boolean) {
    companion object {
        fun fra(o: JSONObject): OppsettKode = OppsettKode(
            tilstand = o.tekst("tilstand") ?: "ingen", kode = o.tekst("kode"),
            lenke = o.tekst("lenkeMedKode")?.takeIf { it.isNotEmpty() } ?: o.tekst("lenke")?.takeIf { it.isNotEmpty() },
            feil = o.tekst("feil"), klar = o.sann("klar") ?: false,
        )
    }
}

/** Et punkt på værkartet (/api/kart), med timene framover når serveren har dem. */
data class KartTime(val temp: Double?, val nedbor: Double?, val vind: Double?, val retning: Double?, val sky: Double?)

data class KartPunkt(val lat: Double, val lon: Double, val naa: KartTime, val timer: List<KartTime>) {
    /** Verdiene ved steg t (timer fra nå). */
    fun ved(t: Int): KartTime = if (t <= 0 || timer.isEmpty()) naa else timer[minOf(timer.size - 1, t)]

    /** Verdiene ved steg t (kan være brøk: 1t-visningen glir mellom timene). */
    fun ved(t: Double): KartTime {
        if (timer.isEmpty() || t <= 0) return naa
        val i = minOf(timer.size - 1, kotlin.math.floor(t).toInt())
        val j = minOf(timer.size - 1, i + 1)
        val f = t - i
        val a = if (i == 0) naa else timer[i]
        val b = timer[j]
        fun blend(x: Double?, y: Double?): Double? = if (x == null) y else if (y == null) x else x + (y - x) * f
        return KartTime(blend(a.temp, b.temp), blend(a.nedbor, b.nedbor), blend(a.vind, b.vind), b.retning ?: a.retning, blend(a.sky, b.sky))
    }

    companion object {
        private fun time(o: JSONObject) = KartTime(o.tall("temp"), o.tall("nedbør"), o.tall("vind"), o.tall("retning"), o.tall("sky"))
        fun fra(o: JSONObject): KartPunkt? {
            val la = o.tall("lat") ?: return null
            val lo = o.tall("lon") ?: return null
            return KartPunkt(la, lo, time(o), o.liste("timer").map { time(it) })
        }
    }
}
