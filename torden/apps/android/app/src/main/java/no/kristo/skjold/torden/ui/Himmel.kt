package no.kristo.skjold.torden.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.runtime.withFrameNanos
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.naa
import java.time.Duration
import java.time.ZonedDateTime
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/* ---------------- Skjold Torden: himmelen bak værsiden ----------------
   Tegnet i kode, ingen bilder. Samme himmel som iOS-appen (TVSky.swift) og web-appen (torden/public/himmel.js), med de
   samme tallene og frøene.

   Himmelen har en tilstand (klart, lettskyet, delvis skyet, skyet, overskyet, tåke, yr, regn, kraftig regn, sludd, snø og
   torden) og en tid (dag, natt eller skumring). Skyene er myke teksturer laget av støy (fbm) én gang per værtype, på en
   bakgrunnstråd. De lyses ovenfra, så toppene er lyse og bunnene mørkere. Tre til fem lag driver med vinden i ulik fart.
   Over dem: regn med vinkel fra vinden, snø med dybde, sludd, tåkebanker, lyn, sol, måne (riktig fase), stjerner og
   stjerneskudd.

   Ytelse: høyst 30 bilder i sekundet (20 i strømsparing). Står stille når appen ikke er synlig, under ark og kart, og
   når animasjoner er slått av på telefonen («Fjern animasjoner»). Hver frame tegner bare ferdige bilder og noen hundre
   streker. */

enum class SkyTid { DAG, NATT, SKUMRING }
enum class Nedfall { INGEN, REGN, SLUDD, SNO }

enum class SkyTilstand(val dekke: Double, val morke: Double) {
    KLART(0.0, 0.0), LETTSKYET(0.22, 0.0), DELVIS(0.45, 0.05), SKYET(0.72, 0.15), OVERSKYET(0.97, 0.25),
    TAAKE(0.8, 0.1), YR(0.95, 0.35), REGN(0.97, 0.5), KRAFTIG_REGN(1.0, 0.7), SLUDD(0.97, 0.42), SNO(0.93, 0.2), TORDEN(1.0, 0.85);

    val nedfall: Nedfall
        get() = when (this) {
            YR, REGN, KRAFTIG_REGN, TORDEN -> Nedfall.REGN
            SLUDD -> Nedfall.SLUDD
            SNO -> Nedfall.SNO
            else -> Nedfall.INGEN
        }
}

/** Alt himmelen trenger å vite. */
data class SkyValg(
    val tilstand: SkyTilstand = SkyTilstand.DELVIS,
    val tid: SkyTid = SkyTid.DAG,
    val dekke: Double = 0.45,
    val morke: Double = 0.05,
    val nedfall: Nedfall = Nedfall.INGEN,
    val styrke: Double = 0.0,
    val torden: Boolean = false,
    val byger: Boolean = false,
    val taake: Boolean = false,
    val vindX: Double = 0.15,
    val solF: Double = 0.4,
    val maaneFase: Double = 0.5,
) {
    /** Teksturene avhenger bare av dette. */
    val nokkel: String get() = "${tilstand.name}-${tid.name}-$byger-${(dekke * 100).roundToInt()}"

    companion object {
        /** Fra værkoden (WMO), dag/natt, vinden og sola. Samme regler som TVSkyValg.fra i iOS-appen. */
        fun fra(code: Int, isDay: Boolean, vind: Double, retning: Double?, opp: ZonedDateTime?, ned: ZonedDateTime?, nu: ZonedDateTime, fase: Double): SkyValg {
            var styrke = 0.7
            var byger = false
            val t = when (code) {
                0 -> SkyTilstand.KLART
                1 -> SkyTilstand.LETTSKYET
                2 -> SkyTilstand.DELVIS
                3 -> SkyTilstand.OVERSKYET
                45, 48 -> SkyTilstand.TAAKE
                51, 53, 55 -> { styrke = if (code == 55) 0.45 else 0.3; SkyTilstand.YR }
                56, 57 -> { styrke = if (code == 57) 0.7 else 0.45; SkyTilstand.SLUDD }
                61 -> { styrke = 0.45; SkyTilstand.YR }
                63 -> { styrke = 0.7; SkyTilstand.REGN }
                65 -> { styrke = 1.0; SkyTilstand.KRAFTIG_REGN }
                66, 67 -> { styrke = if (code == 67) 1.0 else 0.45; SkyTilstand.SLUDD }
                71, 77 -> { styrke = 0.45; SkyTilstand.SNO }
                73 -> { styrke = 0.7; SkyTilstand.SNO }
                75 -> { styrke = 1.0; SkyTilstand.SNO }
                80 -> { styrke = 0.45; byger = true; SkyTilstand.YR }
                81 -> { styrke = 0.7; byger = true; SkyTilstand.REGN }
                82 -> { styrke = 1.0; byger = true; SkyTilstand.KRAFTIG_REGN }
                85 -> { styrke = 0.45; byger = true; SkyTilstand.SNO }
                86 -> { styrke = 1.0; byger = true; SkyTilstand.SNO }
                95 -> { styrke = 0.7; SkyTilstand.TORDEN }
                96 -> { styrke = 0.85; SkyTilstand.TORDEN }
                99 -> { styrke = 1.0; SkyTilstand.TORDEN }
                else -> if (code > 3) SkyTilstand.OVERSKYET else SkyTilstand.DELVIS
            }
            var dekke = t.dekke
            var morke = t.morke
            // Byger: skyene sprekker opp, så himmelen synes mellom dem.
            if (byger) { dekke = min(dekke, 0.74); morke *= 0.8 }
            if (t == SkyTilstand.SNO && styrke >= 1) morke = 0.4
            // Tiden på døgnet: skumring 45 minutter rundt soloppgang og solnedgang.
            var tid = if (isDay) SkyTid.DAG else SkyTid.NATT
            if (opp != null && abs(Duration.between(opp, nu).toMinutes()) < 45) tid = SkyTid.SKUMRING
            if (ned != null && abs(Duration.between(ned, nu).toMinutes()) < 45) tid = SkyTid.SKUMRING
            var solF = 0.4
            if (opp != null && ned != null && ned.isAfter(opp)) {
                val f = Duration.between(opp, nu).seconds.toDouble() / Duration.between(opp, ned).seconds.toDouble()
                solF = f.coerceIn(0.0, 1.0)
            }
            // MET og Open-Meteo oppgir retningen vinden kommer fra. Positiv vindX: mot høyre.
            val vindX = if (retning == null) 0.15 else (sin((retning + 180) * PI / 180) * vind / 9).coerceIn(-1.5, 1.5)
            return SkyValg(t, tid, dekke, morke, t.nedfall, if (t.nedfall == Nedfall.INGEN) 0.0 else styrke,
                t == SkyTilstand.TORDEN, byger, t == SkyTilstand.TAAKE, vindX, solF, fase)
        }

        /** Valget for en værside. `husk`: himmelen på hele skjermen lagrer været, så oppstarten viser det samme. */
        fun fra(w: Vaer?, husk: Boolean = false): SkyValg {
            val nu = naa()
            if (w == null) return SisteHimmel.valg(nu)
            if (husk) SisteHimmel.husk(w)
            // Dag eller natt etter sola på stedet i dag når den er kjent (også i regn og tåke), ellers fra kilden.
            val opp = w.oppgang; val ned = w.nedgang
            val dag = if (opp != null && ned != null && opp.toLocalDate() == nu.toLocalDate()) !nu.isBefore(opp) && nu.isBefore(ned) else w.isDay
            return fra(w.code, dag, w.wind, w.windDir, opp, ned, nu, w.maaneFase)
        }
    }
}

/**
 * Det siste været som ble vist. Ved oppstart (før været er hentet) viser himmelen dette i stedet for en standardhimmel,
 * så den ikke blinker med feil vær. Gjelder i tolv timer (TVSisteHimmel).
 */
object SisteHimmel {
    private var p: android.content.SharedPreferences? = null
    private var sist = ""

    fun start(c: android.content.Context) {
        if (p == null) p = c.applicationContext.getSharedPreferences("torden.himmel", android.content.Context.MODE_PRIVATE)
    }

    fun husk(w: Vaer) {
        val merke = "${w.code}-${w.isDay}-${w.wind.toInt()}-${(w.windDir ?: -1.0).toInt()}"
        if (merke == sist) return
        sist = merke
        val o = org.json.JSONObject().put("code", w.code).put("dag", w.isDay).put("vind", w.wind).put("tid", System.currentTimeMillis())
        w.windDir?.let { o.put("retning", it) }
        w.sunrise?.let { o.put("opp", it) }
        w.sunset?.let { o.put("ned", it) }
        o.put("fase", w.maaneFase)
        p?.edit()?.putString("torden.sisteHimmel", o.toString())?.apply()
    }

    fun valg(nu: ZonedDateTime): SkyValg {
        val o = try { org.json.JSONObject(p?.getString("torden.sisteHimmel", null) ?: "") } catch (_: Exception) { null }
        if (o == null || System.currentTimeMillis() - o.optLong("tid") > 12 * 3600_000L) {
            return SkyValg.fra(2, nu.hour in 7..18, 3.0, null, null, null, nu, 0.5)
        }
        val opp = no.kristo.skjold.torden.data.lesTid(o.optString("opp", ""))
        val ned = no.kristo.skjold.torden.data.lesTid(o.optString("ned", ""))
        val dag = if (opp != null && ned != null && opp.toLocalDate() == nu.toLocalDate()) !nu.isBefore(opp) && nu.isBefore(ned) else o.optBoolean("dag", true)
        return SkyValg.fra(o.optInt("code", 2), dag, o.optDouble("vind", 3.0), if (o.has("retning")) o.optDouble("retning") else null, opp, ned, nu, o.optDouble("fase", 0.5))
    }
}

/* ---------- tall, farger og støy (samme som web-appen) ---------- */

/** Park–Miller, som i web-appen, så skyene får samme form begge steder. */
class Fro(n: Long) {
    private var s: Long = (n % 2147483647L).let { if (it <= 0L) 1L else it }
    fun neste(): Double { s = (s * 16807L) % 2147483647L; return s.toDouble() / 2147483647.0 }
}

private fun hash(n: Int): Double {
    val v = abs(n.toDouble() * 2654435761.0 + 97.0) % 2147483647.0
    val r = Fro(v.toLong()); r.neste(); return r.neste()
}

private fun frac(x: Double) = x - floor(x)
private fun klem(x: Double, a: Double = 0.0, b: Double = 1.0) = if (x < a) a else if (x > b) b else x
private fun glatt(a: Double, b: Double, x: Double): Double { val k = klem((x - a) / (b - a)); return k * k * (3 - 2 * k) }

private class RGB(val r: Double, val g: Double, val b: Double) {
    fun bland(o: RGB, k: Double) = RGB(r + (o.r - r) * k, g + (o.g - g) * k, b + (o.b - b) * k)
    fun ganget(k: Double) = RGB(r * k, g * k, b * k)
    fun avrundet() = RGB(r.roundToInt().toDouble(), g.roundToInt().toDouble(), b.roundToInt().toDouble())
    fun argb(a: Double = 1.0): Int = ((klem(a) * 255).roundToInt() shl 24) or (klem(r / 255) * 255).roundToInt().shl(16) or
        ((klem(g / 255) * 255).roundToInt() shl 8) or (klem(b / 255) * 255).roundToInt()

    companion object {
        fun hex(s: String) = RGB(s.substring(1, 3).toInt(16).toDouble(), s.substring(3, 5).toInt(16).toDouble(), s.substring(5, 7).toInt(16).toDouble())
    }
}

private object SkyFarger {
    /** Gradientene: topp, midt og horisont, for klar, grå og tung himmel. */
    private val himmel = mapOf(
        SkyTid.DAG to listOf(listOf("#1a56b8", "#3b82d4", "#9dc8f0"), listOf("#55667a", "#788796", "#a9b4c0"), listOf("#232a35", "#363f4c", "#56606c")),
        SkyTid.NATT to listOf(listOf("#030816", "#0b1834", "#1f3360"), listOf("#0e121a", "#19202b", "#2b333f"), listOf("#06080c", "#0f1319", "#1c2128")),
        SkyTid.SKUMRING to listOf(listOf("#141d4a", "#5b4a8c", "#f2a274"), listOf("#272a3b", "#4a495b", "#8e7f80"), listOf("#131419", "#25252e", "#423c40")),
    )
    /** Skyene: lys topp og skyggesiden, for lette og tunge skyer. */
    private val sky = mapOf(
        SkyTid.DAG to (listOf("#ffffff", "#dfe4ea", "#8a929c") to listOf("#aab7c8", "#8b96a4", "#363d47")),
        SkyTid.NATT to (listOf("#56627c", "#3a4252", "#262b34") to listOf("#1a2132", "#161b24", "#0b0e13")),
        SkyTid.SKUMRING to (listOf("#ffd0ae", "#b7a2a0", "#6e6468") to listOf("#5e5175", "#4b4757", "#26252c")),
    )

    fun himmel(v: SkyValg): List<RGB> {
        val s = himmel.getValue(v.tid)
        val gra = glatt(0.45, 0.95, v.dekke)
        return (0..2).map { i -> RGB.hex(s[0][i]).bland(RGB.hex(s[1][i]), gra).bland(RGB.hex(s[2][i]), v.morke) }
    }

    fun sky(v: SkyValg): Pair<RGB, RGB> {
        val (lys, skygge) = sky.getValue(v.tid)
        val gra = glatt(0.5, 1.0, v.dekke) * 0.6
        fun f(l: List<String>) = RGB.hex(l[0]).bland(RGB.hex(l[1]), gra).bland(RGB.hex(l[2]), v.morke)
        return f(lys) to f(skygge)
    }
}

private object Stoy {
    val perm: IntArray = run {
        val r = Fro(1234)
        val p = IntArray(256) { it }
        for (i in 255 downTo 1) { val j = floor(r.neste() * (i + 1)).toInt(); val t = p[i]; p[i] = p[j]; p[j] = t }
        IntArray(512) { p[it and 255] }
    }

    fun verdi(x: Double, y: Double, periode: Int, s: Int): Double {
        val xi = floor(x).toInt(); val yi = floor(y).toInt()
        val fx = x - xi; val fy = y - yi
        val x0 = ((xi % periode) + periode) % periode
        val x1 = (x0 + 1) % periode
        val y0 = (yi + s) and 255
        val y1 = (y0 + 1) and 255
        val a = perm[perm[x0] + y0]; val b = perm[perm[x1] + y0]; val c = perm[perm[x0] + y1]; val d = perm[perm[x1] + y1]
        val u = fx * fx * (3 - 2 * fx); val w = fy * fy * (3 - 2 * fy)
        return ((a + (b - a) * u) * (1 - w) + (c + (d - c) * u) * w) / 255.0
    }

    fun fbm(u: Double, v: Double, periode: Int, oktaver: Int, s: Int): Double {
        var sum = 0.0; var amp = 0.5; var norm = 0.0; var p = periode
        for (o in 0 until oktaver) {
            sum += amp * verdi(u * p, v * p, p, s + o * 31)
            norm += amp; amp *= 0.5; p *= 2
        }
        return sum / norm
    }
}

/* ---------- skylagene ---------- */

private enum class Form { LAG, SLOR, BYGE }

private class SkyLag(
    val form: Form, val y0: Double, val hf: Double = 0.0, val bredde: Double, val fart: Double, val alfa: Double,
    val dekning: Double = 0.0, val periode: Int = 4, val strekk: Double = 1.0, val fro: Int,
    val y1: Double = 0.0, val antall: Int = 0, val str: Double = 0.0, val morkere: Double = 0.0,
)

private class SkyPlass(val x: Double, val y: Double, val str: Double, val bilde: Bitmap)

private class FerdigLag(val lag: SkyLag, val tekstur: Bitmap?, val skyer: List<SkyPlass>)

class SkyFerdig internal constructor(internal val lag: List<Any>, internal val taake: List<Any>)

private object SkyBygger {
    fun lagFor(v: SkyValg): List<SkyLag> {
        val d = v.dekke; val m = v.morke; val tett = d > 0.8
        val lag = mutableListOf<SkyLag>()
        if (d > 0.05 && d < 0.99) lag += SkyLag(Form.SLOR, -0.03, 0.22, 2.4, 0.01, 0.3 + d * 0.3, 0.3 + d * 0.3, 4, 3.0, 11)
        if (d > 0.6) lag += SkyLag(Form.LAG, -0.12, 0.66, 2.2, 0.016, glatt(0.6, 0.95, d), 0.5 + d * 0.42, 4, 1.4, 23)
        if (tett) lag += SkyLag(Form.LAG, 0.02, 0.45, 2.6, 0.03, 0.85, 0.62, 6, 1.3, 31)
        if (!v.taake && !tett) {
            if (d > 0.1) lag += SkyLag(Form.BYGE, 0.02, bredde = 2.4, fart = 0.008, alfa = 0.9, fro = 37, y1 = 0.2, antall = (2 + d * 9).roundToInt(), str = 0.42)
            if (d > 0.15) lag += SkyLag(Form.BYGE, 0.08, bredde = 2.6, fart = 0.012, alfa = 0.96, fro = 53, y1 = 0.32, antall = (1 + d * 6).roundToInt(), str = 0.62)
            if (d > 0.35) lag += SkyLag(Form.BYGE, 0.18, bredde = 3.0, fart = 0.018, alfa = 1.0, fro = 61, y1 = 0.42, antall = (d * 4).roundToInt(), str = 0.9)
        }
        if (m > 0.3 && v.nedfall != Nedfall.INGEN) lag += SkyLag(Form.SLOR, 0.26, 0.22, 2.6, 0.026, 0.45 + m * 0.4, 0.3 + m * 0.25, 6, 1.8, 71, morkere = 0.3)
        return lag
    }

    /** Regner ut alt for én himmel. Tungt: kjøres på en bakgrunnstråd. */
    fun bygg(v: SkyValg): SkyFerdig {
        val (l0, s0) = SkyFarger.sky(v)
        val lys = l0.avrundet(); val skygge = s0.avrundet()
        val tyngde = (v.morke * 100).roundToInt() / 100.0
        val bygeBilder = HashMap<Int, Bitmap>()
        val ut = lagFor(v).map { l ->
            if (l.form == Form.BYGE) {
                val r = Fro(l.fro.toLong())
                val skyer = (0 until max(0, l.antall)).map { i ->
                    val variant = floor(r.neste() * 6).toInt() + 1
                    val x = (i + r.neste() * 0.7) / l.antall
                    val y = l.y0 + (l.y1 - l.y0) * r.neste()
                    val s = l.str * (0.7 + r.neste() * 0.6)
                    SkyPlass(x, y, s, bygeBilder.getOrPut(variant) { bygeSky(variant, lys, skygge) })
                }
                FerdigLag(l, null, skyer)
            } else {
                val k = 1 - l.morkere
                val b = (l.bredde * 220).roundToInt()
                val h = (b * l.hf).roundToInt()
                FerdigLag(l, tekstur(b, h, l.periode, l.form, (l.dekning * 100).roundToInt() / 100.0, l.fro,
                    lys.ganget(k).avrundet(), skygge.ganget(k).avrundet(), l.strekk, tyngde), emptyList())
            }
        }
        val taake = if (!v.taake) emptyList() else {
            val f = when (v.tid) { SkyTid.NATT -> RGB(70.0, 78.0, 92.0); SkyTid.SKUMRING -> RGB(190.0, 170.0, 170.0); else -> RGB(214.0, 220.0, 228.0) }
            (0..2).map { i ->
                val l = SkyLag(Form.SLOR, 0.34 + i * 0.17, 0.2, 2.6, 0.006 + i * 0.006, 0.6 + i * 0.15, fro = 90 + i)
                FerdigLag(l, tekstur(572, 114, 4, Form.SLOR, 0.62, 90 + i, f, f.ganget(0.86).avrundet(), 2.5, 0.0), emptyList())
            }
        }
        return SkyFerdig(ut, taake)
    }

    /** Et lag (dekke eller slør) som går rundt i x og tones ut øverst og nederst. Lyset kommer ovenfra. */
    fun tekstur(b: Int, h: Int, periode: Int, form: Form, dekning: Double, s: Int, lys: RGB, skygge: RGB, strekk: Double, tyngde: Double): Bitmap {
        val tett = DoubleArray(b * h); val raa = DoubleArray(b * h); val kant = DoubleArray(h)
        val aspekt = h.toDouble() / b * strekk
        val erLag = form == Form.LAG
        val halv = max(2, periode shr 1)
        for (y in 0 until h) {
            val v = y.toDouble() / h
            kant[y] = glatt(0.0, if (erLag) 0.08 else 0.22, v) * (1 - glatt(if (erLag) 0.5 else 0.7, 1.0, v))
            val vu = v * aspekt
            val profil = if (erLag) 0.0 else -abs(v - 0.5) * 0.4
            for (x in 0 until b) {
                val u = x.toDouble() / b
                val vr = Stoy.fbm(u, vu + 3.1, halv, 2, s + 7) - 0.5
                val n = Stoy.fbm(u + vr * (0.5 / periode), vu + vr * 0.4 / periode, periode, 5, s)
                val d = n + profil + dekning - 0.5
                raa[y * b + x] = n
                tett[y * b + x] = if (erLag) glatt(0.16, 0.42, d) else glatt(0.12, 0.6, d)
            }
        }
        val px = IntArray(b * h)
        val steg = listOf(0.02, 0.05, 0.1, 0.17).map { max(1, (b * it / periode).roundToInt()) }
        for (y in 0 until h) for (x in 0 until b) {
            val i = y * b + x
            val d = tett[i] * kant[y]
            if (d <= 0.002) continue
            var over = 0.0
            for (k in 0..3) { val yy = max(0, y - steg[k]); over += tett[yy * b + x] * (if (k < 2) 0.36 else 0.24) }
            val l = klem(1 - over * 0.9 - tett[i] * 0.1)
            val opp = tett[max(0, y - 3) * b + x]; val ned = tett[min(h - 1, y + 3) * b + x]
            val lk = if (form == Form.SLOR) 0.6 + l * 0.4 else klem(1.25 - glatt(0.3, 0.75, raa[i]) * 1.15 + (ned - opp) * 0.5) * (1 - tyngde * 0.45)
            px[i] = skygge.bland(lys, lk).argb(d.pow(0.8))
        }
        return Bitmap.createBitmap(px, b, h, Bitmap.Config.ARGB_8888)
    }

    /** Myk boksuskarphet (to ganger vannrett og loddrett). */
    private fun uskarp(a: DoubleArray, bb: Int, hh: Int, r: Int) {
        val tmp = DoubleArray(a.size); val n = 2 * r + 1
        repeat(2) {
            for (y in 0 until hh) for (x in 0 until bb) {
                var sum = 0.0
                for (k in -r..r) sum += a[y * bb + min(bb - 1, max(0, x + k))]
                tmp[y * bb + x] = sum / n
            }
            for (y in 0 until hh) for (x in 0 until bb) {
                var sum = 0.0
                for (k in -r..r) sum += tmp[min(hh - 1, max(0, y + k)) * bb + x]
                a[y * bb + x] = sum / n
            }
        }
    }

    /** Én bygesky som bilde: mange myke dotter med flat bunn og rund topp, kantene revet opp av støy. */
    fun bygeSky(froTall: Int, lys: RGB, skygge: RGB): Bitmap {
        val bb = 256; val hh = 160; val bunnY = hh * 0.8
        val r = Fro(froTall * 977L + 13)
        val tett = DoubleArray(bb * hh)
        val hoyde = 0.45 + r.neste() * 0.35
        val skjev = (r.neste() - 0.5) * 0.3
        repeat(110) {
            val x01 = 0.12 + 0.76 * r.neste()
            val e = max(0.0, sin(PI * klem(x01 + skjev * (x01 - 0.5)))).pow(0.9)
            val topp = bunnY - e * hh * hoyde * (0.75 + 0.25 * r.neste())
            val cy = bunnY - (bunnY - topp) * r.neste().pow(0.7)
            val cx = x01 * bb
            val rad = hh * (0.04 + 0.08 * r.neste()) * (0.6 + 0.4 * e)
            val rr = rad * rad
            val x0 = max(0, floor(cx - rad * 2.2).toInt()); val x1 = min(bb - 1, kotlin.math.ceil(cx + rad * 2.2).toInt())
            val y0 = max(0, floor(cy - rad * 2.2).toInt()); val y1 = min(hh - 1, kotlin.math.ceil(cy + rad * 2.2).toInt())
            for (y in y0..y1) for (x in x0..x1) {
                val dx = x - cx; val dy = y - cy
                tett[y * bb + x] += exp(-(dx * dx + dy * dy) / rr) * 0.5
            }
        }
        for (y in 0 until hh) {
            val kutt = 1 - glatt(bunnY - hh * 0.05, bunnY + hh * 0.06, y.toDouble())
            for (x in 0 until bb) {
                val i = y * bb + x
                val n = Stoy.fbm(x.toDouble() / bb, y.toDouble() / bb + froTall * 0.37, 10, 4, froTall)
                tett[i] = glatt(0.2, 1.2, tett[i] + (n - 0.5) * 1.1) * kutt
            }
        }
        uskarp(tett, bb, hh, 3)
        val px = IntArray(bb * hh)
        val steg = intArrayOf(4, 9, 16, 26)
        for (y in 0 until hh) for (x in 0 until bb) {
            val i = y * bb + x
            val d = tett[i]
            if (d <= 0.002) continue
            var over = 0.0
            for (k in 0..3) { val yy = y - steg[k]; if (yy >= 0) over += tett[yy * bb + x] * 0.25 }
            val opp = tett[max(0, y - 4) * bb + x]; val ned = tett[min(hh - 1, y + 4) * bb + x]
            val relieff = (ned - opp) * 1.4 * d
            val dyp = glatt(bunnY - hh * hoyde, bunnY, y.toDouble())
            val l = klem(0.97 - over * 0.4 - dyp * 0.55 + relieff)
            px[i] = skygge.bland(lys, l).argb(d.pow(1.5))
        }
        return Bitmap.createBitmap(px, bb, hh, Bitmap.Config.ARGB_8888)
    }
}

/** De ferdige himlene, så samme vær ikke regnes ut to ganger. */
private object SkyLager {
    private val lager = LinkedHashMap<String, SkyFerdig>(8, 0.75f, true)

    @Synchronized fun hent(n: String): SkyFerdig? = lager[n]

    @Synchronized fun lagre(n: String, f: SkyFerdig) {
        lager[n] = f
        while (lager.size > 8) lager.remove(lager.keys.first())
    }
}

/* ---------- tegningen ---------- */

private object Partikler {
    class Stjerne(val x: Double, val y: Double, val z: Double, val f: Double, val fase: Double)
    class Fall(val x: Double, val y: Double, val z: Double, val f: Double, val fase: Double)

    val stjerner: List<Stjerne> = Fro(7).let { r -> List(130) { Stjerne(r.neste(), r.neste() * 0.75, 0.4 + r.neste() * 1.3, 0.5 + r.neste() * 1.5, r.neste() * 6.28) } }
    val fall: List<Fall> = Fro(21).let { r -> List(220) { Fall(r.neste(), r.neste(), r.neste(), 0.8 + r.neste() * 0.4, r.neste() * 6.28) } }
}

/** Tegner én frame med android.graphics. `kort`: bare gradienten og skyene (himmelen i et kort i stedslista). */
class SkyTegner {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val strek = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val rekt = RectF()
    private var bakgrunnBilde: Bitmap? = null
    private var bakgrunnNokkel = ""
    private val fjern = Path(); private val regn = Path(); private val naer = Path()

    fun tegn(c: Canvas, b: Float, h: Float, v: SkyValg, ferdig: SkyFerdig?, t: Double, rolig: Boolean, kort: Boolean) {
        if (b < 1 || h < 1) return
        val lyn = if (kort) 0.0 else lynStyrke(v, t, rolig)
        bakgrunn(c, b, h, v)
        stjerner(c, b, h, v, t, rolig)
        if (!kort) {
            if (v.tid == SkyTid.NATT) maane(c, b, h, v) else sol(c, b, h, v, t)
        }
        skyer(c, b, h, v, ferdig, t, lyn)
        if (!kort && v.torden) lynGlimt(c, b, h, t, lyn)
        if (v.taake) taake(c, b, h, v, ferdig, t)
        nedbor(c, b, h, v, t, rolig, kort)
        if (!kort) bunn(c, b, h, v)
    }

    private fun solPlass(b: Float, h: Float, v: SkyValg): Pair<Float, Float> = when (v.tid) {
        SkyTid.SKUMRING -> b * 0.7f to h * 0.5f
        SkyTid.NATT -> b * 0.76f to h * 0.14f
        SkyTid.DAG -> { val f = klem(v.solF); (b * (0.18 + 0.64 * f)).toFloat() to (h * (0.3 - 0.2 * sin(PI * f))).toFloat() }
    }

    /** Gradienten, gløden der sola står og disen ved horisonten. Tegnes én gang per himmel og størrelse. */
    private fun bakgrunn(c: Canvas, b: Float, h: Float, v: SkyValg) {
        val skala = 0.5f
        val nokkel = "${v.tilstand}-${v.tid}-${b.toInt()}x${h.toInt()}-${(v.solF * 100).roundToInt()}-${(v.dekke * 100).roundToInt()}"
        if (nokkel != bakgrunnNokkel || bakgrunnBilde == null) {
            val bw = max(1, (b * skala).toInt()); val bh = max(1, (h * skala).toInt())
            val bilde = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
            val bc = Canvas(bilde)
            bc.scale(skala, skala)
            val f = SkyFarger.himmel(v)
            p.color = -1; p.shader = LinearGradient(0f, 0f, 0f, h, intArrayOf(f[0].argb(), f[1].argb(), f[2].argb()), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
            bc.drawRect(0f, 0f, b, h, p)
            val aapen = 1 - glatt(0.4, 1.0, v.dekke) * 0.8
            val (sx, sy) = solPlass(b, h, v)
            val varm = when (v.tid) { SkyTid.SKUMRING -> RGB(255.0, 170.0, 120.0); SkyTid.DAG -> RGB(255.0, 236.0, 200.0); else -> RGB(120.0, 140.0, 200.0) }
            val m = max(b, h)
            p.color = -1; p.shader = RadialGradient(sx, sy, m * (if (v.tid == SkyTid.SKUMRING) 0.9f else 0.7f),
                intArrayOf(varm.argb((if (v.tid == SkyTid.NATT) 0.12 else 0.32) * aapen), varm.argb(0.0)), null, Shader.TileMode.CLAMP)
            bc.drawRect(0f, 0f, b, h, p)
            val dis = f[2].bland(RGB(255.0, 255.0, 255.0), if (v.tid == SkyTid.DAG) 0.12 else 0.04)
            p.color = -1; p.shader = LinearGradient(0f, h * 0.6f, 0f, h, f[2].argb(0.0), dis.argb(0.5), Shader.TileMode.CLAMP)
            bc.drawRect(0f, h * 0.6f, b, h, p)
            p.shader = null
            bakgrunnBilde?.recycle()
            bakgrunnBilde = bilde
            bakgrunnNokkel = nokkel
        }
        rekt.set(0f, 0f, b, h)
        p.alpha = 255
        c.drawBitmap(bakgrunnBilde!!, null, rekt, p)
    }

    private fun stjerner(c: Canvas, b: Float, h: Float, v: SkyValg, t: Double, rolig: Boolean) {
        val synlig = when (v.tid) { SkyTid.NATT -> 1.0; SkyTid.SKUMRING -> 0.35; else -> 0.0 }
        val klar = synlig * (1 - glatt(0.2, 0.9, v.dekke)) * (if (v.nedfall != Nedfall.INGEN) 0.4 else 1.0)
        if (klar < 0.03) return
        p.shader = null
        for (s in Partikler.stjerner) {
            val a = (0.35 + 0.65 * (0.5 + 0.5 * sin(t * s.f + s.fase))) * klar * 0.85 * (1 - s.y * 0.6)
            p.color = RGB(255.0, 255.0, 255.0).argb(a)
            c.drawCircle((s.x * b).toFloat(), (s.y * h).toFloat(), (s.z / 2).toFloat() * TETTHET, p)
        }
        // Stjerneskudd hvert 23. sekund når himmelen er klar.
        if (v.dekke < 0.3 && v.tid == SkyTid.NATT && !rolig) {
            val n = floor(t / 23).toInt(); val u = t - n * 23
            if (u < 0.9) {
                val k = u / 0.9
                val x0 = (0.15 + hash(n) * 0.6) * b; val y0 = (0.05 + hash(n + 7) * 0.25) * h
                val dx = b * 0.22; val dy = h * 0.08
                val hx = (x0 + dx * k).toFloat(); val hy = (y0 + dy * k).toFloat()
                val tx = (x0 + dx * max(0.0, k - 0.25)).toFloat(); val ty = (y0 + dy * max(0.0, k - 0.25)).toFloat()
                strek.color = -1; strek.shader = LinearGradient(tx, ty, hx, hy, RGB(255.0, 255.0, 255.0).argb(0.0), RGB(255.0, 255.0, 255.0).argb(0.9 * (1 - k)), Shader.TileMode.CLAMP)
                strek.strokeWidth = 1.6f * TETTHET
                c.drawLine(tx, ty, hx, hy, strek)
                strek.shader = null
            }
        }
    }

    private fun maane(c: Canvas, b: Float, h: Float, v: SkyValg) {
        val synlig = 1 - glatt(0.3, 0.95, v.dekke) * 0.85
        if (synlig < 0.1) return
        val r = min(b, h) * 0.045f
        val (cx, cy) = solPlass(b, h, v)
        p.color = -1; p.shader = RadialGradient(cx, cy, r * 9, intArrayOf(RGB(201.0, 214.0, 255.0).argb(0.2 * synlig), RGB(201.0, 214.0, 255.0).argb(0.0)), null, Shader.TileMode.CLAMP)
        c.drawRect(cx - r * 9, cy - r * 9, cx + r * 9, cy + r * 9, p)
        p.shader = null
        p.color = RGB(42.0, 49.0, 87.0).argb(0.5 * synlig)
        c.drawCircle(cx, cy, r, p)
        val fase = v.maaneFase
        val belyst = max(0.08, (1 - cos(2 * PI * fase)) / 2)
        val forskyv = ((1 - belyst) * 2 * r * (if (fase < 0.5) -1 else 1)).toFloat()
        c.save()
        val disk = Path().apply { addCircle(cx, cy, r, Path.Direction.CW) }
        c.clipPath(disk)
        if (belyst < 0.97) {
            val skygge = Path().apply { addCircle(cx + forskyv, cy, r, Path.Direction.CW) }
            c.clipOutPathCompat(skygge)
        }
        p.color = RGB(232.0, 236.0, 246.0).argb(0.95 * synlig)
        c.drawCircle(cx, cy, r, p)
        p.color = RGB(185.0, 192.0, 214.0).argb(0.42)
        rekt.set(cx - r * 0.07f - r * 0.27f, cy - r * 0.17f - r * 0.22f, cx - r * 0.07f + r * 0.27f, cy - r * 0.17f + r * 0.22f); c.drawOval(rekt, p)
        p.color = RGB(185.0, 192.0, 214.0).argb(0.32)
        rekt.set(cx + r * 0.25f - r * 0.2f, cy + r * 0.31f - r * 0.16f, cx + r * 0.25f + r * 0.2f, cy + r * 0.31f + r * 0.16f); c.drawOval(rekt, p)
        c.restore()
    }

    private fun sol(c: Canvas, b: Float, h: Float, v: SkyValg, t: Double) {
        val synlig = (1 - glatt(0.35, 0.95, v.dekke)) * (if (v.taake) 0.4 else 1.0)
        if (synlig < 0.05) return
        val lav = v.tid == SkyTid.SKUMRING
        val r = min(b, h) * (if (lav) 0.07f else 0.05f)
        val (cx, cy) = solPlass(b, h, v)
        val farge = if (lav) RGB(255.0, 178.0, 120.0) else RGB(255.0, 244.0, 214.0)
        val puls = (1 + 0.03 * sin(t * 0.7)).toFloat()
        val ytre = r * 7 * puls
        p.color = -1; p.shader = RadialGradient(cx, cy, ytre, intArrayOf(farge.argb(0.5 * synlig), farge.argb(0.14 * synlig), farge.argb(0.0)),
            floatArrayOf(0.07f, 0.3f, 1f), Shader.TileMode.CLAMP)
        c.drawRect(cx - r * 8, cy - r * 8, cx + r * 8, cy + r * 8, p)
        p.color = -1; p.shader = RadialGradient(cx, cy, r * 1.25f, intArrayOf(RGB(255.0, 255.0, 250.0).argb(0.98 * synlig), farge.argb(0.9 * synlig), farge.argb(0.0)),
            floatArrayOf(0f, 0.7f, 1f), Shader.TileMode.CLAMP)
        c.drawCircle(cx, cy, r * 1.25f, p)
        p.shader = null
    }

    /** Ett lag som driver. Tegnes flere ganger ved siden av hverandre, så det går rundt uten skjøt. */
    private fun tegnLag(c: Canvas, fl: FerdigLag, b: Float, h: Float, t: Double, retning: Double, fart: Double) {
        val l = fl.lag
        val enhet = 0.75 * sqrt(b.toDouble() * h)
        val bredde = l.bredde * enhet
        val flytt = frac(t * l.fart * fart * retning / l.bredde)
        p.alpha = (klem(l.alfa) * 255).roundToInt()
        if (fl.tekstur == null) {
            for (s in fl.skyer) {
                val sb = s.str * enhet; val sh = sb * 0.625
                var x = frac(s.x + flytt) * bredde - sb
                while (x < b) {
                    if (x + sb > 0) { rekt.set(x.toFloat(), (s.y * h).toFloat(), (x + sb).toFloat(), (s.y * h + sh).toFloat()); c.drawBitmap(s.bilde, null, rekt, p) }
                    x += bredde
                }
            }
        } else {
            val hoyde = bredde * l.hf; val y = l.y0 * h
            var x = -flytt * bredde
            while (x < b) {
                rekt.set(x.toFloat(), y.toFloat(), (x + bredde).toFloat(), (y + hoyde).toFloat())
                c.drawBitmap(fl.tekstur, null, rekt, p)
                x += bredde
            }
        }
        p.alpha = 255
    }

    private fun skyer(c: Canvas, b: Float, h: Float, v: SkyValg, ferdig: SkyFerdig?, t: Double, lyn: Double) {
        val lag = ferdig?.lag ?: return
        val fart = 0.9 + abs(v.vindX) * 1.5
        val retning = if (v.vindX < -0.05) -1.0 else 1.0
        for (l in lag) tegnLag(c, l as FerdigLag, b, h, t, retning, fart)
        if (lyn > 0) {
            // Lynet lyser opp skyene innenfra.
            val lx = (b * (0.2 + hash(floor(t / 8).toInt() + 5) * 0.6)).toFloat()
            p.color = -1; p.shader = RadialGradient(lx, h * 0.2f, max(b, h) * 0.6f, intArrayOf(RGB(226.0, 230.0, 255.0).argb(0.55 * lyn), RGB(226.0, 230.0, 255.0).argb(0.0)), null, Shader.TileMode.CLAMP)
            p.xfermode = PorterDuffXfermode(PorterDuff.Mode.SCREEN)
            c.drawRect(0f, 0f, b, h, p)
            p.xfermode = null
            p.shader = null
        }
    }

    /** 0–1: hvor sterkt lynet lyser nå. Et glimt hvert 5.–11. sekund, gjerne dobbelt. */
    private fun lynStyrke(v: SkyValg, t: Double, rolig: Boolean): Double {
        if (!v.torden || rolig) return 0.0
        val n = floor(t / 8).toInt()
        val u = t - n * 8 - hash(n) * 3
        if (u < 0 || u >= 0.5) return 0.0
        if (u < 0.08) return 1.0
        if (u < 0.16) return 0.25
        if (u < 0.24 && hash(n + 3) > 0.4) return 0.8
        return max(0.0, 0.3 * (1 - (u - 0.24) / 0.26))
    }

    private fun lynGlimt(c: Canvas, b: Float, h: Float, t: Double, lyn: Double) {
        if (lyn <= 0) return
        p.color = RGB(221.0, 227.0, 255.0).argb(0.1 * lyn)
        c.drawRect(0f, 0f, b, h, p)
        val n = floor(t / 8).toInt()
        if (lyn <= 0.5 || hash(n + 11) < 0.35) return
        val r = Fro((n + 1000).toLong())
        var x = b * (0.2 + hash(n + 5) * 0.6); var y = h * 0.22
        val slutt = h * (0.6 + r.neste() * 0.2)
        val grener = mutableListOf<Pair<Double, Double>>()
        val sti = Path(); sti.moveTo(x.toFloat(), y.toFloat())
        while (y < slutt) {
            x += (r.neste() - 0.5) * b * 0.06; y += h * (0.02 + r.neste() * 0.035)
            sti.lineTo(x.toFloat(), y.toFloat())
            if (r.neste() > 0.8) grener += x to y
        }
        for ((gx0, gy0) in grener.take(3)) {
            var gx = gx0; var gy = gy0
            sti.moveTo(gx.toFloat(), gy.toFloat())
            repeat(3) { gx += (r.neste() - 0.3) * b * 0.045; gy += h * 0.025; sti.lineTo(gx.toFloat(), gy.toFloat()) }
        }
        strek.shader = null
        strek.color = RGB(170.0, 185.0, 255.0).argb(0.25 * lyn); strek.strokeWidth = 10f * TETTHET; c.drawPath(sti, strek)
        strek.color = RGB(210.0, 220.0, 255.0).argb(0.5 * lyn); strek.strokeWidth = 4f * TETTHET; c.drawPath(sti, strek)
        strek.color = RGB(255.0, 255.0, 255.0).argb(0.95 * lyn); strek.strokeWidth = 1.5f * TETTHET; c.drawPath(sti, strek)
    }

    private fun taake(c: Canvas, b: Float, h: Float, v: SkyValg, ferdig: SkyFerdig?, t: Double) {
        val f = when (v.tid) { SkyTid.NATT -> RGB(70.0, 78.0, 92.0); SkyTid.SKUMRING -> RGB(190.0, 170.0, 170.0); else -> RGB(210.0, 216.0, 224.0) }
        p.color = -1; p.shader = LinearGradient(0f, h * 0.2f, 0f, h, f.argb(0.0), f.argb(if (v.tid == SkyTid.NATT) 0.35 else 0.5), Shader.TileMode.CLAMP)
        c.drawRect(0f, h * 0.2f, b, h, p)
        p.shader = null
        val retning = if (v.vindX < 0) -1.0 else 1.0
        for (l in ferdig?.taake ?: emptyList()) tegnLag(c, l as FerdigLag, b, h, t, retning, 1.0)
    }

    private fun nedbor(c: Canvas, b: Float, h: Float, v: SkyValg, t: Double, rolig: Boolean, kort: Boolean = false) {
        if (v.nedfall == Nedfall.INGEN) return
        val byge = if (v.byger && !rolig) 0.15 + 0.85 * (0.5 + 0.5 * sin(t * 2 * PI / 40)).pow(2) else 1.0
        // Skjermen på en telefon er større i piksler enn i punkter, så antallet regnes fra punktene.
        val punkter = (b / TETTHET) * (h / TETTHET)
        val n = (Partikler.fall.size * v.styrke * byge * (if (kort) 0.32 else if (punkter > 600000) 1.0 else 0.75)).roundToInt()
        val vx = v.vindX
        val natt = v.tid != SkyTid.DAG
        val sno = if (natt) RGB(214.0, 222.0, 240.0) else RGB(255.0, 255.0, 255.0)
        fjern.reset(); regn.reset(); naer.reset()
        val d = TETTHET
        for (i in 0 until min(n, Partikler.fall.size)) {
            val q = Partikler.fall[i]
            val erSno = v.nedfall == Nedfall.SNO || (v.nedfall == Nedfall.SLUDD && i % 2 == 0)
            if (erSno) {
                val sludd = v.nedfall == Nedfall.SLUDD
                val fart = (0.03 + q.z * 0.075) * q.f * (if (sludd) 1.9 else 1.0)
                val y01 = frac(q.y + t * fart)
                val y = (y01 * h * 1.08 - h * 0.04).toFloat()
                val x = (frac(q.x + vx * y01 * 0.3 + sin(t * (0.4 + q.z * 0.8) + q.fase) * 0.012 * (1 + q.z) + vx * t * 0.012 * (0.5 + q.z)) * b).toFloat()
                val r = ((if (sludd) 0.8 else 1.0) * (0.7 + q.z * q.z * 3.6)).toFloat() * d
                if (q.z > 0.85 && !sludd) {
                    // De nærmeste flakene er store og uskarpe.
                    p.color = -1; p.shader = RadialGradient(x, y, r * 2.2f, intArrayOf(sno.argb(0.55), sno.argb(0.0)), null, Shader.TileMode.CLAMP)
                    c.drawCircle(x, y, r * 2.2f, p)
                    p.shader = null
                } else {
                    p.color = sno.argb(0.3 + q.z * 0.6)
                    c.drawCircle(x, y, r, p)
                }
            } else {
                val fart = (0.6 + q.z * 0.6) * q.f * (if (v.nedfall == Nedfall.SLUDD) 0.75 else 1.0)
                val y01 = frac(q.y + t * fart)
                val lengde = (8 + q.z * q.z * 22) * (0.7 + v.styrke * 0.5) * d
                val x0 = (frac(q.x + vx * y01 * 0.25 + vx * t * 0.02) * b).toFloat()
                val y = (y01 * (h + lengde * 2) - lengde).toFloat()
                val maal = if (q.z > 0.7) naer else if (q.z > 0.35) regn else fjern
                maal.moveTo(x0, y); maal.lineTo((x0 - vx * lengde * 0.5).toFloat(), (y - lengde).toFloat())
            }
        }
        val fr = if (natt) RGB(150.0, 170.0, 200.0) else RGB(205.0, 222.0, 240.0)
        strek.shader = null
        strek.color = fr.argb(0.18); strek.strokeWidth = 0.8f * d; c.drawPath(fjern, strek)
        strek.color = fr.argb(0.3); strek.strokeWidth = 1.1f * d; c.drawPath(regn, strek)
        strek.color = fr.argb(0.42); strek.strokeWidth = 1.6f * d; c.drawPath(naer, strek)
    }

    /** Litt mørkere nederst, så teksten og kortene leses godt. */
    private fun bunn(c: Canvas, b: Float, h: Float, v: SkyValg) {
        p.color = -1; p.shader = LinearGradient(0f, h * 0.55f, 0f, h, 0, RGB(0.0, 0.0, 0.0).argb(if (v.tid == SkyTid.DAG) 0.18 else 0.3), Shader.TileMode.CLAMP)
        c.drawRect(0f, h * 0.55f, b, h, p)
        p.shader = null
    }

    companion object {
        /** Skjermtettheten (piksler per punkt), så streker og flak får samme størrelse som i iOS-appen. */
        var TETTHET = 2.75f
    }
}

private fun Canvas.clipOutPathCompat(sti: Path) {
    if (android.os.Build.VERSION.SDK_INT >= 26) clipOutPath(sti)
}

/** Om animasjonene skal gå: ikke når telefonen har slått av animasjoner. */
@Composable
fun animasjonerPa(): Boolean {
    val c = LocalContext.current
    return remember {
        val skala = try { Settings.Global.getFloat(c.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) } catch (_: Exception) { 1f }
        skala > 0f
    }
}

/**
 * Himmelen som en Compose-flate. `pause`: står stille (ett fast bilde), for eksempel under et ark eller kartet.
 * `kort`: bare gradienten og skyene, uten sol, nedbør og lyn (kortene i stedslista).
 */
@Composable
fun Himmel(valg: SkyValg, modifier: Modifier = Modifier, pause: Boolean = false, kort: Boolean = false) {
    val c = LocalContext.current
    SkyTegner.TETTHET = c.resources.displayMetrics.density
    val ferdig by produceState(SkyLager.hent(valg.nokkel), valg.nokkel) {
        if (value == null) {
            val f = withContext(Dispatchers.Default) { SkyBygger.bygg(valg) }
            SkyLager.lagre(valg.nokkel, f)
            value = f
        }
    }
    val tegner = remember { SkyTegner() }
    val tid = remember { mutableFloatStateOf(9f) }
    // Kortene i lista går også (som i iOS-appen), men sjeldnere: 20 bilder i sekundet med nedbør, ellers 15.
    val animert = animasjonerPa()
    val livslop = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(pause, animert) {
        if (pause || !animert) return@LaunchedEffect
        val pm = c.getSystemService(android.content.Context.POWER_SERVICE) as? PowerManager
        livslop.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var sist = 0L
            val start = System.nanoTime() - (tid.floatValue * 1e9).toLong()
            while (true) {
                withFrameNanos { naaNs ->
                    val spar = pm?.isPowerSaveMode == true
                    val minste = when {
                        kort && valg.nedfall != Nedfall.INGEN -> if (spar) 66_000_000L else 50_000_000L
                        kort -> 66_000_000L
                        spar -> 50_000_000L
                        else -> 33_000_000L
                    }
                    if (naaNs - sist >= minste) {
                        sist = naaNs
                        tid.floatValue = ((System.nanoTime() - start) / 1e9).toFloat()
                    }
                }
            }
        }
    }
    Canvas(modifier) {
        val t = tid.floatValue.toDouble()
        drawIntoCanvas { tegner.tegn(it.nativeCanvas, size.width, size.height, valg, ferdig, t, !animert, kort) }
    }
}
