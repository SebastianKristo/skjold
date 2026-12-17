package no.kristo.skjold.torden.data

import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.tan

/* ---------------- Skjold Torden: sol og måne regnet ut i appen ----------------
   Månens opp- og nedgang, fasen og dagene til fullmåne. De vanlige forenklede astronomiske formlene (nøyaktige til noen
   minutter), som TVAstro.swift i iOS-appen. Tider er millisekunder siden 1970. */

object Astro {
    private const val RAD = PI / 180
    private const val SKRAANING = 23.4397 * PI / 180

    private fun dager(ms: Long): Double = ms / 86_400_000.0 - 0.5 + 2440588.0 - 2451545.0
    private fun rektascensjon(l: Double, b: Double) = atan2(sin(l) * cos(SKRAANING) - tan(b) * sin(SKRAANING), cos(l))
    private fun deklinasjon(l: Double, b: Double) = asin(sin(b) * cos(SKRAANING) + cos(b) * sin(SKRAANING) * sin(l))
    private fun hoyde(h: Double, phi: Double, dek: Double) = asin(sin(phi) * sin(dek) + cos(phi) * cos(dek) * cos(h))
    private fun stjernetid(d: Double, lw: Double) = RAD * (280.16 + 360.9856235 * d) - lw

    private class Koord(val ra: Double, val dek: Double, val avstand: Double)

    private fun sol(d: Double): Koord {
        val m = RAD * (357.5291 + 0.98560028 * d)
        val c = RAD * (1.9148 * sin(m) + 0.02 * sin(2 * m) + 0.0003 * sin(3 * m))
        val l = m + c + RAD * 102.9372 + PI
        return Koord(rektascensjon(l, 0.0), deklinasjon(l, 0.0), 149_598_000.0)
    }

    private fun maane(d: Double): Koord {
        val l0 = RAD * (218.316 + 13.176396 * d)
        val m = RAD * (134.963 + 13.064993 * d)
        val f = RAD * (93.272 + 13.229350 * d)
        val l = l0 + RAD * 6.289 * sin(m)
        val b = RAD * 5.128 * sin(f)
        return Koord(rektascensjon(l, b), deklinasjon(l, b), 385_001 - 20_905 * cos(m))
    }

    fun solHoyde(ms: Long, lat: Double, lon: Double): Double {
        val d = dager(ms); val c = sol(d)
        return hoyde(stjernetid(d, RAD * -lon) - c.ra, RAD * lat, c.dek) / RAD
    }

    fun maaneHoyde(ms: Long, lat: Double, lon: Double): Double {
        val d = dager(ms); val c = maane(d)
        return hoyde(stjernetid(d, RAD * -lon) - c.ra, RAD * lat, c.dek) / RAD
    }

    /** Månefasen 0–1 (0 nymåne, 0,5 fullmåne) og den belyste delen 0–1. */
    fun maaneFase(ms: Long): Pair<Double, Double> {
        val d = dager(ms)
        val s = sol(d); val m = maane(d)
        val phi = acos(sin(s.dek) * sin(m.dek) + cos(s.dek) * cos(m.dek) * cos(s.ra - m.ra))
        val inc = atan2(s.avstand * sin(phi), m.avstand - s.avstand * cos(phi))
        val vinkel = atan2(cos(s.dek) * sin(s.ra - m.ra), sin(s.dek) * cos(m.dek) - cos(s.dek) * sin(m.dek) * cos(s.ra - m.ra))
        return (0.5 + 0.5 * inc * (if (vinkel < 0) -1.0 else 1.0) / PI) to (1 + cos(inc)) / 2
    }

    fun faseNavn(fase: Double): String = when {
        fase < 0.03 || fase > 0.97 -> "Nymåne"
        fase < 0.22 -> "Voksende månesigd"
        fase < 0.28 -> "Første kvarter"
        fase < 0.47 -> "Voksende måne"
        fase < 0.53 -> "Fullmåne"
        fase < 0.72 -> "Minkende måne"
        fase < 0.78 -> "Siste kvarter"
        else -> "Minkende månesigd"
    }

    /** Når høyden krysser `grense` oppover og nedover i løpet av døgnet (søk hvert 10. minutt). */
    private fun krysninger(start: Long, grense: Double, h: (Long) -> Double): Pair<Long?, Long?> {
        var opp: Long? = null; var ned: Long? = null
        val steg = 600_000L
        var forrigeTid = start
        var forrige = h(start) - grense
        var t = steg
        while (t <= 86_400_000L) {
            val tid = start + t
            val v = h(tid) - grense
            if ((forrige < 0) != (v < 0)) {
                val k = forrigeTid + (steg * (forrige / (forrige - v))).toLong()
                if (v >= 0 && opp == null) opp = k
                if (v < 0 && ned == null) ned = k
            }
            forrige = v; forrigeTid = tid; t += steg
        }
        return opp to ned
    }

    /** Måneoppgang og månenedgang for dagen som starter ved `dag` (midnatt). */
    fun maane(dag: Long, lat: Double, lon: Double): Pair<Long?, Long?> = krysninger(dag, 0.133) { maaneHoyde(it, lat, lon) }

    /** Dager til neste fullmåne. */
    fun dagerTilFullmaane(ms: Long): Int {
        var forrige = maaneFase(ms).first
        var t = 3_600_000L
        while (t < 31 * 86_400_000L) {
            val f = maaneFase(ms + t).first
            if (forrige < 0.5 && f >= 0.5) return (t / 86_400_000.0).roundToInt()
            forrige = f; t += 3_600_000L
        }
        return 0
    }
}
