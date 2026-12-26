package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/** Begge katalogene hentes samtidig og slås sammen app for app. Oppføringene er oppdiktede. */
class KatalogkildeTest {
    private val sertifikat = "b".repeat(64)
    private val annet = "d".repeat(64)

    private fun app(id: String, kode: Long, repo: String, sert: String? = sertifikat, pakke: String = "no.kristo.skjold.$id") = KatalogApp(
        id = id, navn = id, pakke = pakke, versjonskode = kode, versjon = "1.0.$kode", storrelse = kode,
        apk = "https://github.com/SebastianKristo/$repo/releases/download/x/$id-$kode.apk",
        sha256 = "%064x".format(kode), sertifikat = sert,
        historikk = listOf(
            Bygg(1, "1.0.1", "https://github.com/SebastianKristo/skjold/releases/download/torget-arkiv-2026-12/$id-1-${"c".repeat(64)}.apk",
                "c".repeat(64), sertifikat, 9, "2026-12-01"),
        ),
    )
    private fun ny(id: String, kode: Long, sert: String? = sertifikat) = app(id, kode, "skjold-os-apper", sert)
    private fun gml(id: String, kode: Long, sert: String? = sertifikat) = app(id, kode, "skjold", sert)
    private fun flett(a: List<KatalogApp>, s: List<KatalogApp>) = Katalogkilde.slaaSammen(Katalog(apper = a), Katalog(apper = s)).apper

    private fun hent(grense: Long = 5_000, naade: Long = 5_000, apper: suspend () -> String, skjold: suspend () -> String) = runBlocking {
        Katalogkilde.hent(grense, naade) { if (it == Katalogkilde.APPER) apper() else { assertEquals(Katalogkilde.SKJOLD, it); skjold() } }
    }
    private fun tekst(vararg a: KatalogApp) = Katalog.skriv(Katalog(apper = a.toList()))

    @Test fun `nyeste versjon vinner og oppforingen er hel`() {
        val nyereISkjold = flett(listOf(ny("drive", 5)), listOf(gml("drive", 7)))
        assertEquals(listOf(gml("drive", 7)), nyereISkjold)
        val nyereIApper = flett(listOf(ny("drive", 9)), listOf(gml("drive", 7)))
        assertEquals(listOf(ny("drive", 9)), nyereIApper)
    }

    @Test fun `lik versjon bruker skjold-os-apper`() {
        assertEquals(listOf(ny("drive", 7)), flett(listOf(ny("drive", 7)), listOf(gml("drive", 7))))
    }

    @Test fun `apper som bare finnes i en katalog tas med i riktig rekkefolge`() {
        val svar = flett(listOf(ny("notat", 2), ny("bare-ny", 3), ny("drive", 4)), listOf(gml("kalender", 5), gml("drive", 9), gml("notat", 1)))
        assertEquals(listOf("notat", "bare-ny", "drive", "kalender"), svar.map { it.id })
        assertEquals(listOf(2L, 3L, 9L, 5L), svar.map { it.versjonskode })
    }

    @Test fun `avvik i sertifikat eller pakke bruker skjold og resten virker`() {
        val svar = flett(
            listOf(ny("drive", 99, annet), app("notat", 99, "skjold-os-apper", pakke = "no.annen"), ny("glimt", 99, null), ny("musikk", 8)),
            listOf(gml("drive", 7), gml("notat", 7), gml("glimt", 7), gml("musikk", 7)),
        )
        assertEquals(listOf(gml("drive", 7), gml("notat", 7), gml("glimt", 7), ny("musikk", 8)), svar)
        // Store og små bokstaver er samme sertifikat.
        assertEquals(8L, flett(listOf(ny("drive", 8, sertifikat.uppercase())), listOf(gml("drive", 7))).single().versjonskode)
    }

    @Test fun `ny id kan ikke ta over et kjent pakkenavn`() {
        val falsk = app("drive2", 99, "skjold-os-apper", pakke = "no.kristo.skjold.drive")
        assertEquals(listOf(gml("drive", 7)), flett(listOf(falsk), listOf(gml("drive", 7))))
    }

    @Test fun `app som kommer i skjold kan vaere utgitt i skjold-os-apper`() {
        val kommer = KatalogApp("drive", "drive", "no.kristo.skjold.drive", kommer = true)
        assertEquals(listOf(ny("drive", 3)), flett(listOf(ny("drive", 3)), listOf(kommer)))
        assertEquals(listOf(gml("drive", 3)), flett(listOf(kommer), listOf(gml("drive", 3))))
    }

    @Test fun `samme id to ganger gir en oppforing`() {
        assertEquals(1, flett(listOf(ny("drive", 3), ny("drive", 4)), listOf(gml("drive", 2), gml("drive", 1))).size)
        assertEquals(1, hent(apper = { tekst(ny("drive", 3), ny("drive", 4)) }, skjold = { throw IOException() }).apper.size)
    }

    @Test fun `Torget oppdateres selv om skjold-os-apper er gammel eller mangler den`() {
        val torget = gml("torget", 20).copy(selv = true)
        for (a in listOf(listOf(ny("torget", 10).copy(selv = true)), listOf(ny("drive", 1)))) {
            val valgt = flett(a, listOf(torget)).single { it.selv }
            assertEquals(torget, valgt)
            assertTrue(Status.kanAutooppdatere(valgt, Installert(10, null, setOf(sertifikat))))
        }
    }

    @Test fun `begge hentes og slaas sammen`() {
        val svar = hent(apper = { delay(20); tekst(ny("drive", 9)) }, skjold = { tekst(gml("drive", 7), gml("kalender", 1)) })
        assertEquals(listOf(ny("drive", 9), gml("kalender", 1)), svar.apper)
    }

    @Test fun `en kilde nede bruker den andre`() {
        for (feil in listOf<suspend () -> String>({ throw IOException("nett") }, { throw IllegalStateException("GitHub svarte 503.") }, { "<html>" }, { "{}" })) {
            assertEquals("drive", hent(apper = feil, skjold = { delay(20); tekst(gml("drive", 7)) }).apper.single().id)
            assertEquals("drive", hent(apper = { delay(20); tekst(ny("drive", 7)) }, skjold = feil).apper.single().id)
        }
    }

    @Test fun `en treg kilde holder ikke igjen den andre`() {
        val start = System.nanoTime()
        assertEquals("drive", hent(naade = 50, apper = { awaitCancellation() }, skjold = { tekst(gml("drive", 7)) }).apper.single().id)
        assertEquals("drive", hent(naade = 50, apper = { tekst(ny("drive", 7)) }, skjold = { awaitCancellation() }).apper.single().id)
        assertTrue((System.nanoTime() - start) / 1_000_000 < 3_000)
        assertThrows(IOException::class.java) { hent(grense = 50, apper = { awaitCancellation() }, skjold = { awaitCancellation() }) }
    }

    @Test fun `feilen vises bare naar begge svikter`() {
        val feil = assertThrows(IOException::class.java) { hent(apper = { throw IllegalStateException("apper") }, skjold = { throw IOException("skjold") }) }
        assertEquals("skjold", feil.message)
    }

    @Test fun `avbrudd kastes videre`() {
        assertThrows(CancellationException::class.java) { hent(apper = { throw CancellationException("avbrutt") }, skjold = { tekst(gml("drive", 7)) }) }
        var ferdig = false
        runBlocking {
            val jobb = launch { Katalogkilde.hent { awaitCancellation() }; ferdig = true }
            yield()
            jobb.cancelAndJoin()
            assertTrue(jobb.isCancelled)
        }
        assertFalse(ferdig)
    }

    @Test fun `sammenslaatt katalog kan lagres og leses og beholder historikken`() {
        val flettet = Katalogkilde.slaaSammen(Katalog(laget = "2026-12-26", apper = listOf(ny("drive", 9))), Katalog(apper = listOf(gml("kalender", 5))))
        val lest = Katalog.les(Katalog.skriv(flettet))
        assertEquals(flettet, lest)
        for (a in lest!!.apper) {
            assertTrue(a.kanInstalleres)
            assertEquals(1L, a.tidligere().single().versjonskode)
        }
    }
}
