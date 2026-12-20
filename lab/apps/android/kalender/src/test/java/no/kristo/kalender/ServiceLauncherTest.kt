package no.kristo.kalender.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ServiceLauncherTest {
    @Test fun favoritesKeepOrderAndCanBeEmpty() {
        assertEquals(listOf("musikk", "media", "bilder", "drive", "kontor", "skriv"),
            favorites(null).map { it.id })
        assertEquals(listOf("konto", "lab"), favorites("konto,lab,ukjent,konto").map { it.id })
        assertTrue(favorites("").isEmpty())
        assertEquals(16, services.distinctBy { it.id }.size)
        assertEquals(16, services.distinctBy { it.icon }.size)
    }

    @Test fun directoryResolvesLocalPathsAndIgnoresInvalidEntries() {
        val apps = """{"apps":[
            {"id":"lab","url":"/"},
            {"id":"huske","url":"/huske/"},
            {"id":"konto","url":"https://cloud.example/konto/"},
            {"id":"drive","url":null},
            {"id":"media","url":"intent://app"},
            {"id":"skriv","url":"//other.example/"},
            {"id":"torden","url":"not a URL"},
            {"id":"ukjent","url":"https://example.org"}
        ]}"""
        assertEquals(mapOf("lab" to "https://lab.example/", "huske" to "https://lab.example/huske/",
            "konto" to "https://cloud.example/konto/"), serviceLinks("https://lab.example", apps))
    }
}
