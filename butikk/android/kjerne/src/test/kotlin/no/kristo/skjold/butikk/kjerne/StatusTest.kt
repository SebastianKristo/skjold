package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StatusTest {
    private val nokkel = "ab".repeat(32)
    private val drive = KatalogApp(
        id = "drive", navn = "Skjold Drive", pakke = "no.kristo.skjold.drive",
        apk = "https://github.com/x/releases/download/drive-android-latest/SkjoldDrive.apk",
        versjonskode = 3654281, sha256 = "cd".repeat(32), sertifikat = nokkel, storrelse = 54_990_798,
    )

    @Test fun automatikkKreverNyereByggOgKjentSignatur() {
        val gammel = Installert(1, sertifikater = setOf(nokkel))
        assertTrue(Status.kanAutooppdatere(drive, gammel))
        assertFalse(Status.kanAutooppdatere(drive, null))
        assertFalse(Status.kanAutooppdatere(drive, Installert(1)))
        assertFalse(Status.kanAutooppdatere(drive.copy(sha256 = "../x"), gammel))
        assertFalse(Status.kanAutooppdatere(drive.copy(sertifikat = null), gammel))
        assertFalse(Status.kanAutooppdatere(drive.copy(sertifikat = "ef".repeat(32)), gammel))
        assertFalse(Status.kanAutooppdatere(drive, gammel.copy(versjonskode = drive.versjonskode)))
        assertFalse(Status.kanAutooppdatere(drive, gammel.copy(versjonskode = drive.versjonskode + 1)))
    }

    @Test fun installerNaarIkkeInstallert() = assertEquals(Knapp.Installer, Status.knapp(drive, null))

    @Test fun kommerUtenApk() = assertEquals(Knapp.Kommer, Status.knapp(drive.copy(kommer = true), null))

    @Test fun oppdaterNaarNyereFinnes() =
        assertEquals(Knapp.Oppdater, Status.knapp(drive, Installert(3654000, sertifikater = setOf(nokkel))))

    @Test fun aapneNaarNyeste() {
        assertEquals(Knapp.Aapne, Status.knapp(drive, Installert(3654281, sertifikater = setOf(nokkel))))
        // Nyere på telefonen enn i katalogen (installert fra et annet sted): ikke nedgrader.
        assertEquals(Knapp.Aapne, Status.knapp(drive, Installert(3999999)))
    }

    @Test fun annenNokkel() {
        assertEquals(Knapp.AnnenNokkel, Status.knapp(drive, Installert(3654000, sertifikater = setOf("ef".repeat(32)))))
        // Store bokstaver i katalogen er det samme.
        assertEquals(Knapp.Oppdater, Status.knapp(drive.copy(sertifikat = nokkel.uppercase()), Installert(1, sertifikater = setOf(nokkel))))
        // Vet vi ikke sertifikatet, antar vi at det stemmer (Android sier fra når den installerer).
        assertEquals(Knapp.Oppdater, Status.knapp(drive.copy(sertifikat = null), Installert(1, sertifikater = setOf("ef".repeat(32)))))
        assertEquals(Knapp.Oppdater, Status.knapp(drive, Installert(1)))
    }

    @Test fun barHttps() {
        assertFalse(drive.copy(apk = "http://eksempel.no/a.apk").kanInstalleres)
        assertTrue(drive.kanInstalleres)
    }

    @Test fun synligeOgOppdateringer() {
        val tv = drive.copy(id = "tv", pakke = "no.kristo.skjold.media.tv", tv = true)
        val selv = drive.copy(id = "torget", pakke = "no.kristo.skjold.butikk", selv = true)
        val k = Katalog(apper = listOf(drive, tv, selv))
        assertEquals(listOf("drive"), Status.synlige(k, erTv = false).map { it.id })
        assertEquals(listOf("drive", "tv"), Status.synlige(k, erTv = true).map { it.id })
        val installert = mapOf("no.kristo.skjold.drive" to Installert(1, sertifikater = setOf(nokkel)))
        assertEquals(listOf("drive"), Status.oppdateringer(k.apper, installert).map { it.id })
    }

    @Test fun storrelse() {
        assertEquals("55,0 MB", Status.storrelse(54_990_798))
        assertEquals("813 kB", Status.storrelse(812_100))
        assertEquals("", Status.storrelse(0))
    }

    @Test fun leserKatalog() {
        val tekst = """
            {"format":1,"laget":"2026-12-12T03:00:00Z","repo":"SebastianKristo/skjold","apper":[
              {"id":"drive","navn":"Skjold Drive","pakke":"no.kristo.skjold.drive","beskrivelse":"Filer.","ikon":"https://github.com/i.png",
               "apk":"https://github.com/a.apk","versjonskode":3654281,"versjon":"1.0.3654281","storrelse":54990798,
               "sha256":"${"cd".repeat(32)}","sertifikat":null,"tv":false,"selv":false,"kommer":false,"kilde":{"id":1,"oppdatert":"t"}},
              {"id":"skjold","navn":"Skjold","pakke":"no.kristo.skjold.app","kommer":true}
            ]}
        """.trimIndent()
        val k = Katalog.les(tekst)
        assertNotNull(k)
        assertEquals(2, k!!.apper.size)
        assertTrue(k.apper[0].kanInstalleres)
        assertFalse(k.apper[1].kanInstalleres)
        assertEquals(k, Katalog.les(Katalog.skriv(k)))
        assertNull(Katalog.les("ikke json"))
    }

    @Test fun hex() = assertEquals("00ff10", Status.hex(byteArrayOf(0, -1, 16)))
}
