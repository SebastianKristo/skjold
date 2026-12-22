package no.skjold.app.screens.settings

import org.junit.Assert.*
import org.junit.Test

class SettingsLayoutTest {
    @Test fun foldUsesAvailableWidthAndPhoneStaysCompactInLandscape() {
        assertFalse(useSettingsPanes(false, 850f))
        assertFalse(useSettingsPanes(true, 599f))
        assertTrue(useSettingsPanes(true, 600f))
        assertTrue(useSettingsPanes(true, 740f))
    }

    @Test fun searchRecognizesChoicesAndNorwegianText() {
        assertTrue(SettingsPage.Playback.matches("  WI‑FI kvalitet "))
        assertTrue(SettingsPage.Playback.matches("wifi"))
        assertTrue(SettingsPage.Subtitles.matches("foretrukket språk"))
        assertTrue(SettingsPage.Account.matches("passord"))
        assertTrue(SettingsPage.About.matches("TØM bildebuffer"))
        assertFalse(SettingsPage.Server.matches("rulletekst"))
    }

    @Test fun emptyQueryShowsAllCategories() {
        assertEquals(7, SettingsPage.entries.count { it.matches("") })
        SettingsPage.entries.forEach { assertTrue(it.matches(it.title)) }
    }
}
