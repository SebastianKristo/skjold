package no.kristo.skjold.torden.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.roundToInt

/* ---------------- Skjold Torden: været appen deler med widgetene ----------------
   Samme innhold som Delt/TordenWidgetData.swift i iOS-appen. Appen skriver stedene og varselet (timene og dagene) til
   en fil hver gang været hentes. Widgetene leser fila og viser været time for time fra varselet, også når appen ikke er
   åpen. Ingen nett eller innlogging i widgetene. Tider er millisekunder siden 1970. */

data class WTime(val tid: Long, val temp: Double, val kode: Int, val dag: Boolean, val mm: Double, val sjanse: Double)
data class WDag(val dato: String, val kode: Int, val hoy: Double, val lav: Double, val sjanse: Double)

/** Et farevarsel. `nivaa` er «gult», «oransje» eller «rødt». */
data class WVarsel(val id: String, val tittel: String, val nivaa: String, val omrade: String, val fra: Long?, val til: Long?)

data class WSted(
    val id: String,
    val navn: String,
    /** «Min posisjon» (følger telefonen). */
    val gps: Boolean,
    val oppdatert: Long,
    val timer: List<WTime>,
    val dager: List<WDag>,
    val varsler: List<WVarsel>,
    val fareSjekket: Long? = null,
) {
    /** Varslene som gjelder ved `naa` eller kommer senere. */
    fun aktiveVarsler(naa: Long): List<WVarsel> = varsler.filter { (it.til ?: Long.MAX_VALUE) > naa }

    /** Timen som gjelder ved `naa` (den siste som har begynt). */
    fun time(naa: Long): WTime? = timer.lastOrNull { it.tid <= naa } ?: timer.firstOrNull()

    /** Timene fra og med neste hele time etter `naa`. */
    fun timerEtter(naa: Long, antall: Int): List<WTime> = timer.filter { it.tid > naa }.take(antall)
}

object WidgetFil {
    private const val FIL = "torden-widget.json"

    fun skriv(c: Context, steder: List<WSted>) {
        val a = JSONArray()
        for (s in steder) {
            val t = JSONArray()
            for (h in s.timer) t.put(JSONObject().put("tid", h.tid).put("temp", h.temp).put("kode", h.kode).put("dag", h.dag).put("mm", h.mm).put("sjanse", h.sjanse))
            val d = JSONArray()
            for (x in s.dager) d.put(JSONObject().put("dato", x.dato).put("kode", x.kode).put("hoy", x.hoy).put("lav", x.lav).put("sjanse", x.sjanse))
            val v = JSONArray()
            for (x in s.varsler) {
                val o = JSONObject().put("id", x.id).put("tittel", x.tittel).put("nivaa", x.nivaa).put("omrade", x.omrade)
                x.fra?.let { o.put("fra", it) }
                x.til?.let { o.put("til", it) }
                v.put(o)
            }
            a.put(JSONObject().put("id", s.id).put("navn", s.navn).put("gps", s.gps).put("oppdatert", s.oppdatert)
                .put("timer", t).put("dager", d).put("varsler", v).put("fareSjekket", s.fareSjekket))
        }
        val innhold = JSONObject().put("steder", a).put("skrevet", System.currentTimeMillis()).toString()
        val ny = File(c.filesDir, "$FIL.ny")
        ny.writeText(innhold)
        ny.renameTo(File(c.filesDir, FIL))
    }

    fun les(c: Context): List<WSted> = try {
        val f = File(c.filesDir, FIL)
        if (!f.exists()) emptyList() else {
            val a = JSONObject(f.readText()).optJSONArray("steder") ?: JSONArray()
            (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { sted(it) } }
        }
    } catch (_: Exception) {
        emptyList()
    }

    private fun <T> JSONArray?.alle(f: (JSONObject) -> T): List<T> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { i -> optJSONObject(i)?.let(f) }

    private fun sted(o: JSONObject) = WSted(
        id = o.optString("id"), navn = o.optString("navn"), gps = o.optBoolean("gps"), oppdatert = o.optLong("oppdatert"),
        timer = o.optJSONArray("timer").alle { WTime(it.optLong("tid"), it.optDouble("temp", 0.0), it.optInt("kode"), it.optBoolean("dag", true), it.optDouble("mm", 0.0), it.optDouble("sjanse", 0.0)) },
        dager = o.optJSONArray("dager").alle { WDag(it.optString("dato"), it.optInt("kode"), it.optDouble("hoy", 0.0), it.optDouble("lav", 0.0), it.optDouble("sjanse", 0.0)) },
        fareSjekket = o.optLong("fareSjekket").takeIf { it > 0 },
        varsler = o.optJSONArray("varsler").alle {
            WVarsel(it.optString("id"), it.optString("tittel"), it.optString("nivaa", "gult"), it.optString("omrade"),
                if (it.has("fra")) it.optLong("fra") else null, if (it.has("til")) it.optLong("til") else null)
        },
    )

    /** Stedet en widget viser: det som er valgt for den, ellers det første. */
    fun velg(c: Context, widgetId: Int): WSted? {
        val steder = les(c)
        val id = WidgetValg.sted(c, widgetId)
        return steder.firstOrNull { it.id == id } ?: steder.firstOrNull()
    }
}

/** Valgene for hver widget (stedet, og figuren i «Glimt presenterer været»). */
object WidgetValg {
    private fun p(c: Context) = c.getSharedPreferences("torden.widget", Context.MODE_PRIVATE)
    fun sted(c: Context, id: Int): String? = p(c).getString("sted.$id", null)
    fun figur(c: Context, id: Int): String = p(c).getString("figur.$id", "sky") ?: "sky"
    fun lagre(c: Context, id: Int, sted: String?, figur: String?) {
        val e = p(c).edit()
        if (sted != null) e.putString("sted.$id", sted)
        if (figur != null) e.putString("figur.$id", figur)
        e.apply()
    }
    fun glem(c: Context, id: Int) {
        p(c).edit().remove("sted.$id").remove("figur.$id").apply()
    }
}

/** Felles tekster for værkodene (WMO), som TordenKode i iOS-appen. */
object WKode {
    fun tekst(c: Int): String = when {
        c == 0 -> "Klart"
        c <= 2 -> "Delvis skyet"
        c == 3 -> "Overskyet"
        c <= 48 -> "Tåke"
        c <= 57 -> "Duskregn"
        c <= 67 -> "Regn"
        c <= 77 -> "Snø"
        c <= 82 -> "Regnbyger"
        c <= 86 -> "Snøbyger"
        else -> "Torden"
    }
}

object WFormat {
    val sone: ZoneId get() = ZoneId.systemDefault()
    private val nb = Locale.forLanguageTag("nb-NO")

    fun dato(ms: Long): String = Instant.ofEpochMilli(ms).atZone(sone).toLocalDate().toString()
    fun time(ms: Long): String = DateTimeFormatter.ofPattern("HH").format(Instant.ofEpochMilli(ms).atZone(sone))
    fun timeTall(ms: Long): Int = Instant.ofEpochMilli(ms).atZone(sone).hour
    fun sone(ms: Long): ZonedDateTime = Instant.ofEpochMilli(ms).atZone(sone)

    /** «Man», «Tir» … */
    fun ukedag(dato: String): String = try {
        val t = LocalDate.parse(dato).dayOfWeek.getDisplayName(TextStyle.SHORT, nb).replace(".", "")
        t.replaceFirstChar { it.uppercase() }
    } catch (_: Exception) {
        dato
    }

    fun grad(v: Double): String {
        val r = v.roundToInt()
        return (if (r == 0) "0" else "$r") + "°"
    }
}
