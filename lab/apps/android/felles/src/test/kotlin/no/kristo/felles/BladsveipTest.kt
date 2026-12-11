package no.kristo.felles

import no.kristo.felles.navigasjon.Bladsveip
import no.kristo.felles.navigasjon.Bladsveip.Akse
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class BladsveipTest {
    @Test fun akseBestemmesEtterSlop() {
        assertEquals(Akse.UBESTEMT, Bladsveip.akse(5f, 3f, 10f))
        assertEquals(Akse.VANNRETT, Bladsveip.akse(-12f, 4f, 10f))
        assertEquals(Akse.LODDRETT, Bladsveip.akse(3f, 12f, 10f))
        // Skrått (nesten 45°) er rulling: vannrett må være klart størst.
        assertEquals(Akse.LODDRETT, Bladsveip.akse(11f, 10f, 10f))
        assertEquals(Akse.VANNRETT, Bladsveip.akse(13f, 10f, 10f))
    }

    @Test fun raskeKorteSveipBlar() {
        // 40 px på en 1000 px bred skjerm, men raskt (3000 px/s): blar til neste.
        assertEquals(1, Bladsveip.retning(-40f, -3000f, 1000f))
        assertEquals(-1, Bladsveip.retning(40f, 3000f, 1000f))
    }

    @Test fun sakteDragMaaOverHalvveis() {
        assertEquals(0, Bladsveip.retning(-300f, 0f, 1000f))
        assertEquals(1, Bladsveip.retning(-520f, 0f, 1000f))
    }

    @Test fun kastTilbakeBlarIkke() {
        assertEquals(0, Bladsveip.retning(-600f, 4000f, 1000f))
        assertEquals(0, Bladsveip.retning(0f, 4000f, 1000f))
    }

    private val d = LocalDate.of(2026, 12, 11)

    @Test fun naboperioderMaaned() {
        assertEquals(LocalDate.of(2027, 1, 1), Bladsveip.periode("mnd", d, 1))
        assertEquals(LocalDate.of(2026, 11, 1), Bladsveip.periode("maaned", d, -1))
        // 31. januar → februar har ikke 31 dager: måneden starter alltid på den første.
        assertEquals(LocalDate.of(2026, 2, 1), Bladsveip.periode("mnd", LocalDate.of(2026, 1, 31), 1))
    }

    @Test fun naboperioderAar() {
        assertEquals(LocalDate.of(2027, 12, 1), Bladsveip.periode("ar", d, 1))
        assertEquals(LocalDate.of(2025, 12, 1), Bladsveip.periode("ar", d, -1))
    }

    @Test fun naboperioderUkeTreDagerDag() {
        assertEquals(LocalDate.of(2026, 12, 18), Bladsveip.periode("uke", d, 1))
        assertEquals(LocalDate.of(2026, 12, 4), Bladsveip.periode("uke", d, -1))
        assertEquals(LocalDate.of(2026, 12, 14), Bladsveip.periode("3d", d, 1))
        assertEquals(LocalDate.of(2026, 12, 8), Bladsveip.periode("3dager", d, -1))
        assertEquals(LocalDate.of(2027, 1, 1), Bladsveip.periode("dag", LocalDate.of(2026, 12, 31), 1))
        assertEquals(LocalDate.of(2026, 12, 25), Bladsveip.periode("liste", d, 1))
    }

    @Test fun nesteSideBlirDenSomVisesEtterBlading() {
        // Siden som glir inn må ha samme nøkkel som den som vises etterpå (ingen ny tegning, ingen blink).
        for (v in listOf("mnd", "ar", "uke", "3d", "dag", "maaned", "3dager", "liste")) {
            for (dir in listOf(-1, 1)) {
                val etter = Bladsveip.periode(v, d, dir)
                assertEquals(v, Bladsveip.sideAnker(v, d, dir), Bladsveip.sideAnker(v, etter, 0))
            }
        }
    }

    @Test fun sideneOgPlasseringen() {
        assertEquals(listOf(0), Bladsveip.sider(false))
        assertEquals(listOf(-1, 0, 1), Bladsveip.sider(true))
        // Dratt 120 px til venstre: neste side er 120 px inn på skjermen, forrige helt utenfor.
        assertEquals(880f, Bladsveip.forskyvning(1, -120f, 1000f))
        assertEquals(-120f, Bladsveip.forskyvning(0, -120f, 1000f))
        assertEquals(-1120f, Bladsveip.forskyvning(-1, -120f, 1000f))
        // Når fjæren er ferdig ligger neste side akkurat der den som vises lå.
        assertEquals(0f, Bladsveip.forskyvning(1, Bladsveip.maal(1, 1000f), 1000f))
        assertEquals(0f, Bladsveip.forskyvning(-1, Bladsveip.maal(-1, 1000f), 1000f))
        assertEquals(0f, Bladsveip.maal(0, 1000f))
    }
}
