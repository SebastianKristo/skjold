package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Test

class ByggTest {
    private val sha = "aa".repeat(32)
    private val sertifikat = "bb".repeat(32)
    private fun bygg(n: Long) = Bygg(n, "1.0",
        "https://github.com/SebastianKristo/skjold/releases/download/torget-arkiv-2026-12/notat-$n-$sha.apk",
        sha, sertifikat, 100, "2026-12-01", "Forbedret søk")
    private val app = KatalogApp("notat", "Notat", "no.kristo.skjold.notat", versjonskode = 7,
        sertifikat = sertifikat, historikk = listOf(bygg(2), bygg(4), bygg(4), bygg(7), bygg(8),
            bygg(6).copy(sertifikat = sha), bygg(5).copy(apk = "https://eksempel.no/fil.apk"),
            bygg(3).copy(sha256 = "ugyldig")))

    @Test fun bareEldreVerifiserbareBygg() {
        val lest = Katalog.les(Katalog.skriv(Katalog(apper = listOf(app))))!!.apper.single()
        val eldre = lest.tidligere()
        assertEquals(listOf(4L, 2L), eldre.map { it.versjonskode })
        assertEquals("Forbedret søk", eldre.first().endringer)
        assertEquals(app.pakke, eldre.first().pakke)
        assertEquals(true, eldre.first().kanInstalleres)
        assertEquals(Knapp.Installer, Status.knapp(eldre.first(), null))
    }
}
