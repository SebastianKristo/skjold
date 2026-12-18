package no.kristo.skjold.torden.data

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/* ---------------- Skjold Torden: det som hentes i tillegg til værsiden ----------------
   Farevarslene (MET MetAlerts, /api/farevarsler), nedbør den neste timen (MET Nowcast, /api/nedbor), luftkvaliteten og
   observasjonene (MET og Frost, /api/forhold), badetemperaturen (/api/bad) og langtidsvarselet (/api/langtid). Hentes
   fra Torden-serveren, eller fra værlaget i appen uten innlogging, én gang per sted, og huskes en stund (som TVEkstra og
   TVBadLager i iOS-appen). Tider er millisekunder siden 1970. */

data class Farevarsel(
    val id: String,
    val tittel: String?,
    val hendelse: String?,
    val nivaa: String?,
    val omrade: String?,
    val beskrivelse: String?,
    val raad: String?,
    val konsekvens: String?,
    val fra: Double?,
    val til: Double?,
) {
    /** MET-tittelen er «Is, gult nivå, Deler av Østlandet, 2026-12-16T00:00:00+00:00, …». Nivået, området og tidene vises
     *  for seg, så her blir den bare «Is». */
    val kortTittel: String
        get() {
            val deler = (tittel ?: "").split(",").map { it.trim() }.filter { d ->
                d.isNotEmpty() && d != omrade && !d.contains("UTC") &&
                    !Regex("""\d{4}-\d{2}-\d{2}T""").containsMatchIn(d) &&
                    !Regex("""^(gult|oransje|rødt) nivå$""", RegexOption.IGNORE_CASE).matches(d)
            }
            return if (deler.isEmpty()) "Farevarsel" else deler.joinToString(", ")
        }

    fun json(): JSONObject = JSONObject().put("id", id).put("tittel", tittel).put("hendelse", hendelse).put("nivå", nivaa)
        .put("område", omrade).put("beskrivelse", beskrivelse).put("råd", raad).put("konsekvens", konsekvens).put("fra", fra).put("til", til)

    companion object {
        fun fra(o: JSONObject): Farevarsel = Farevarsel(
            id = o.tekst("id") ?: "", tittel = o.tekst("tittel"), hendelse = o.tekst("hendelse"), nivaa = o.tekst("nivå"),
            omrade = o.tekst("område"), beskrivelse = o.tekst("beskrivelse"), raad = o.tekst("råd"), konsekvens = o.tekst("konsekvens"),
            fra = o.tall("fra"), til = o.tall("til"),
        )
    }
}

data class NedborPunkt(val tid: Double, val mm: Double?)
data class Nowcast(val dekning: Boolean?, val punkter: List<NedborPunkt>, val tekst: String?)

data class LuftTid(val tid: Double?, val aqi: Double?)
data class Luft(
    val stasjon: String?, val aqi: Double?, val pm25: Double?, val pm10: Double?, val no2: Double?, val o3: Double?,
    val nivaa: String?, val neste: List<LuftTid>,
)

data class ObsPunkt(val tid: Double, val temp: Double?, val nedbor: Double?, val vind: Double?)
data class Observasjoner(val stasjon: String?, val moh: Double?, val avstandKm: Double?, val punkter: List<ObsPunkt>)
data class UvTime(val tid: Double, val uv: Double?)
data class Uv(val naa: Double?, val naaNivaa: String?, val maks: Double?, val maksTid: Double?, val maksNivaa: String?, val timer: List<UvTime>)
data class NordlysPeriode(val tid: Double, val kp: Double?, val sky: Double?, val morkt: Boolean?, val sjanse: String?, val nivaa: Int?)
data class Nordlys(val krav: Double?, val perioder: List<NordlysPeriode>, val beste: NordlysPeriode?)

/** /api/forhold: observasjonene (Frost), UV, nordlys og luftkvaliteten. */
data class Forhold(val obs: Observasjoner?, val obsAv: Boolean, val uv: Uv?, val nordlys: Nordlys?, val luft: Luft?)

data class BadTid(val tid: Double, val temp: Double)
data class BadSjo(val temp: Double, val tid: Double?, val km: Double?, val kilde: String?, val neste: List<BadTid>)
data class Badeplass(val navn: String, val temp: Double, val tid: Double?, val lat: Double, val lon: Double, val km: Double?) {
    val id: String get() = "$navn-$lat,$lon"
}
data class BadSvar(val sjo: BadSjo?, val badeplasser: List<Badeplass>, val kreditering: String?)

/** Et badested du har lagt til selv. Lagres på enheten. */
data class BadSted(val navn: String, val omrade: String, val lat: Double, val lon: Double) {
    val id: String get() = String.format(Locale.ROOT, "%.4f,%.4f", lat, lon)
}

/** Én dag i langtidsvarselet (/api/langtid). */
data class LangDag(val dato: String, val tmin: Double?, val tmaks: Double?, val nedbor: Double?, val sjanse: Double?, val kilde: String?)

object Ekstra {
    private lateinit var p: SharedPreferences

    private val bekreftet = mutableStateMapOf<String, Long>()
    val varselFeil = mutableStateMapOf<String, String>()
    fun sjekket(lat: Double?, lon: Double?): Long? =
        if (lat == null || lon == null) null else bekreftet[nokkel(lat, lon)]

    val varsler = mutableStateMapOf<String, List<Farevarsel>>()
    val nedbor = mutableStateMapOf<String, Nowcast>()
    val forhold = mutableStateMapOf<String, Forhold>()
    val bad = mutableStateMapOf<String, BadSvar>()
    val langtid = mutableStateMapOf<String, List<LangDag>>()
    val badSteder = mutableStateListOf<BadSted>()

    private val hentet = HashMap<String, Long>()

    fun start(c: Context) {
        if (::p.isInitialized) return
        p = c.getSharedPreferences("torden.ekstra", Context.MODE_PRIVATE)
        try {
            val a = JSONArray(p.getString("bad.steder", "[]"))
            for (o in a.objekter()) {
                val la = o.tall("lat") ?: continue
                val lo = o.tall("lon") ?: continue
                badSteder += BadSted(o.tekst("navn") ?: "Badested", o.tekst("omrade") ?: "", la, lo)
            }
        } catch (_: Exception) {
        }
    }

    /** Nøkkel for et punkt (rundet, så små forskjeller i posisjonen gir samme svar). */
    fun nokkel(lat: Double, lon: Double): String = String.format(Locale.ROOT, "%.2f,%.2f", lat, lon)

    fun nullstill() {
        bekreftet.clear(); varselFeil.clear(); varsler.clear(); nedbor.clear(); forhold.clear(); bad.clear(); langtid.clear(); hentet.clear()
    }

    private fun q(lat: Double, lon: Double) = mapOf("lat" to lat.toString(), "lon" to lon.toString())

    /** Om det er på tide å hente igjen. Merker hentingen med en gang, så samme punkt ikke hentes to ganger samtidig. */
    private fun tid(n: String, sekunder: Int): Boolean {
        val t = hentet[n]
        if (t != null && System.currentTimeMillis() - t < sekunder * 1000L) return false
        hentet[n] = System.currentTimeMillis()
        return true
    }

    /** Farevarslene og nedbør den neste timen for et sted (hentes når siden vises). */
    fun hentForSted(lat: Double?, lon: Double?, medNedbor: Boolean = true) {
        if (lat == null || lon == null) return
        hentVarsler(lat, lon)
        if (medNedbor) hentNedbor(lat, lon)
    }

    fun hentVarsler(lat: Double, lon: Double) {
        val k = nokkel(lat, lon)
        if (!tid("v$k", 300)) return
        Torden.scope.launch {
            // Eldre servere har ikke /api/farevarsler; da brukes /api/vaer, som også har farevarslene.
            val svar = try { Api.hentObjekt("/api/farevarsler", q(lat, lon)) } catch (_: TordenFeil) {
                try { Api.hentObjekt("/api/vaer", q(lat, lon)) } catch (_: TordenFeil) { null }
            }
            val a = svar?.optJSONArray("farevarsler")
            val liste = a?.objekter().orEmpty().map { Farevarsel.fra(it) }
            // Bare et bekreftet svar kan fjerne siste kjente varsler.
            if (a != null && liste.size == a.length() && svar.tekst("farestatus") == "ok") {
                varsler[k] = liste
                bekreftet[k] = System.currentTimeMillis()
                varselFeil.remove(k)
            } else {
                if (liste.isNotEmpty()) varsler[k] = liste
                val sist = svar.tall("fareHentet")?.toLong() ?: bekreftet[k]
                varselFeil[k] = "Farevarsler kunne ikke bekreftes." + (sist?.let {
                    " Sist hentet " + android.text.format.DateFormat.format("dd.MM. HH:mm", it) + "."
                } ?: "")
                bekreftet.remove(k)
                hentet.remove("v$k")
            }
            Widgets.lagre(tving = true)
        }
    }

    /** Varslene som gjelder nå eller senere, for et sted. */
    fun aktive(lat: Double?, lon: Double?): List<Farevarsel> {
        if (lat == null || lon == null) return emptyList()
        val naa = System.currentTimeMillis().toDouble()
        return (varsler[nokkel(lat, lon)] ?: emptyList()).filter { (it.til ?: Double.MAX_VALUE) > naa }
    }

    fun hentNedbor(lat: Double, lon: Double) {
        val k = nokkel(lat, lon)
        if (!tid("n$k", 300)) return
        Torden.scope.launch {
            try {
                val n = Api.hentObjekt("/api/nedbor", q(lat, lon)).obj("nedbor") ?: run { hentet.remove("n$k"); return@launch }
                nedbor[k] = Nowcast(n.sann("dekning"), n.liste("punkter").mapNotNull { x -> x.tall("tid")?.let { NedborPunkt(it, x.tall("mm")) } }, n.tekst("tekst"))
            } catch (_: TordenFeil) {
                hentet.remove("n$k")
            }
        }
    }

    fun hentForhold(lat: Double, lon: Double) {
        val k = nokkel(lat, lon)
        if (!tid("f$k", 1800)) return
        Torden.scope.launch {
            try {
                forhold[k] = lesForhold(Api.hentObjekt("/api/forhold", q(lat, lon), tidsfrist = 40000))
            } catch (_: TordenFeil) {
                // Uten svar (utenfor Norge, eller feil) prøves det igjen etter tretti minutter.
            }
        }
    }

    /** Luftkvaliteten for et punkt, når MET har den (Norge). */
    fun luft(lat: Double?, lon: Double?): Luft? {
        if (lat == null || lon == null) return null
        return forhold[nokkel(lat, lon)]?.luft?.takeIf { it.aqi != null }
    }

    private fun lesForhold(o: JSONObject): Forhold {
        val ob = o.obj("observasjoner")
        val obs = ob?.let {
            val st = it.obj("stasjon")
            Observasjoner(st.tekst("navn"), st.tall("moh"), st.tall("avstandKm"),
                it.liste("punkter").mapNotNull { x -> x.tall("tid")?.let { t -> ObsPunkt(t, x.tall("temp"), x.tall("nedbør"), x.tall("vind")) } })
        }
        val u = o.obj("uv")?.let {
            Uv(it.tall("nå"), it.tekst("nåNivå"), it.tall("maks"), it.tall("maksTid"), it.tekst("maksNivå"),
                it.liste("timer").mapNotNull { x -> x.tall("tid")?.let { t -> UvTime(t, x.tall("uv")) } })
        }
        fun periode(x: JSONObject?): NordlysPeriode? = x?.tall("tid")?.let { t ->
            NordlysPeriode(t, x.tall("kp"), x.tall("sky"), x.sann("mørkt"), x.tekst("sjanse"), x.tall("nivå")?.toInt())
        }
        val nl = o.obj("nordlys")?.let { Nordlys(it.tall("krav"), it.liste("perioder").mapNotNull { x -> periode(x) }, periode(it.obj("beste"))) }
        val l = o.obj("luft")?.let {
            val n = it.obj("nå")
            Luft(it.tekst("stasjon"), n.tall("aqi"), n.tall("pm25"), n.tall("pm10"), n.tall("no2"), n.tall("o3"), n.tekst("nivå"),
                it.liste("neste").map { x -> LuftTid(x.tall("tid"), x.tall("aqi")) })
        }
        return Forhold(obs, o.sann("observasjonerAv") ?: false, u, nl, l)
    }

    fun hentBad(lat: Double, lon: Double) {
        val k = nokkel(lat, lon)
        if (!tid("b$k", 1800)) return
        Torden.scope.launch {
            try {
                val o = Api.hentObjekt("/api/bad", q(lat, lon), tidsfrist = 40000)
                val s = o.obj("sjo")?.let { x ->
                    x.tall("temp")?.let { t ->
                        BadSjo(t, x.tall("tid"), x.tall("km"), x.tekst("kilde"),
                            x.liste("neste").mapNotNull { y -> val a = y.tall("tid"); val b = y.tall("temp"); if (a != null && b != null) BadTid(a, b) else null })
                    }
                }
                val plasser = o.liste("badeplasser").mapNotNull { x ->
                    val t = x.tall("temp") ?: return@mapNotNull null
                    val la = x.tall("lat") ?: return@mapNotNull null
                    val lo = x.tall("lon") ?: return@mapNotNull null
                    Badeplass(x.tekst("navn") ?: "Badeplass", t, x.tall("tid"), la, lo, x.tall("km"))
                }
                bad[k] = BadSvar(s, plasser, o.tekst("kreditering"))
            } catch (_: TordenFeil) {
                // Prøves igjen neste gang (eldre servere har ikke /api/bad).
                hentet.remove("b$k")
            }
        }
    }

    fun badFor(lat: Double?, lon: Double?): BadSvar? = if (lat == null || lon == null) null else bad[nokkel(lat, lon)]

    fun leggTilBad(s: BadSted) {
        if (badSteder.any { it.id == s.id }) return
        badSteder.add(0, s)
        lagreBad()
    }

    fun fjernBad(s: BadSted) {
        badSteder.removeAll { it.id == s.id }
        lagreBad()
    }

    private fun lagreBad() {
        val a = JSONArray()
        for (s in badSteder) a.put(JSONObject().put("navn", s.navn).put("omrade", s.omrade).put("lat", s.lat).put("lon", s.lon))
        p.edit().putString("bad.steder", a.toString()).apply()
    }

    /** Langtidsvarselet (21 dager). Gir dagene, eller null når det ikke svarte. */
    suspend fun hentLangtid(lat: Double, lon: Double): List<LangDag>? {
        val k = nokkel(lat, lon)
        val gammel = langtid[k]
        if (gammel != null && !tid("l$k", 1800)) return gammel
        return try {
            val o = Api.hentObjekt("/api/langtid", q(lat, lon), tidsfrist = 40000)
            val d = o.liste("dager").map { x ->
                LangDag(x.tekst("dato") ?: "", x.tall("tmin"), x.tall("tmaks"), x.tall("nedbør"), x.tall("sjanse"), x.tekst("kilde"))
            }
            langtid[k] = d
            d
        } catch (_: TordenFeil) {
            hentet.remove("l$k")
            null
        }
    }
}
