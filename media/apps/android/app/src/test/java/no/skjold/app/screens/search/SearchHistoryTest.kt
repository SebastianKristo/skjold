package no.skjold.app.screens.search

import org.junit.Assert.assertEquals
import org.junit.Test

class SearchHistoryTest {
    @Test fun completionReplacesPartialQueryAndDeduplicates() {
        val previous = listOf("ski", "Wild Cards", "SKIMMER")
        assertEquals(listOf("Skimmer", "Wild Cards"), updatedHistory(previous, " Skimmer "))
    }

    @Test fun emptyQueryKeepsHistory() {
        assertEquals(listOf("Skimmer"), updatedHistory(listOf("Skimmer"), "  "))
    }

    @Test fun onlyTenLatestAreKept() {
        val previous = (1..10).map { "Serie $it" }
        assertEquals(listOf("Ny") + previous.take(9), updatedHistory(previous, "Ny"))
    }
}
