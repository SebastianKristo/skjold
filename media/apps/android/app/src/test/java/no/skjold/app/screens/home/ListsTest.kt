package no.skjold.app.screens.home

import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.User
import no.skjold.core.model.UserData
import org.junit.Assert.*
import org.junit.Test

class ListsTest {
    private val movie = ItemSummary("a", title = "Pacific Rim", year = 2013, rating = 7.0,
        addedAt = "2026-12-01", userData = UserData(played = true))
    private val show = ItemSummary("b", type = ItemType.SHOW, title = "Brooklyn", year = 2014, rating = 8.0)
    private val all = listOf(movie, show)

    @Test fun filtersCombine() {
        assertEquals(listOf(movie), filterTitles(all, ItemType.MOVIE, true, ListSort.Year))
        assertEquals(listOf(show), filterTitles(all, null, false, ListSort.Title))
        assertTrue(filterTitles(all, ItemType.SHOW, true, ListSort.Added).isEmpty())
    }

    @Test fun sortsWithMissingDateLast() {
        assertEquals(all, filterTitles(all.reversed(), null, null, ListSort.Added))
        for (sort in listOf(ListSort.Year, ListSort.Title, ListSort.Rating)) {
            assertEquals(all.reversed(), filterTitles(all, null, null, sort))
        }
    }

    @Test fun cloudRingMatchesAccount() {
        val user = User("a", "Test")
        assertFalse(user.showsSkjoldRing)
        assertTrue(user.copy(skjoldSession = true).showsSkjoldRing)
        assertTrue(user.copy(skjoldLinked = true).showsSkjoldRing)
        assertTrue(user.copy(source = "skjold").showsSkjoldRing)
    }
}
