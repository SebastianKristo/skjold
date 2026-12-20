package no.skjold.app.screens.calendar

import no.skjold.core.model.CalendarItem
import no.skjold.core.model.ItemType
import org.junit.Assert.assertEquals
import org.junit.Test

class CalendarTargetsTest {
    @Test fun episodeTitleAndRowOpenDifferentLibraryPages() {
        val episode = CalendarItem(id = "episode", showId = "serie")
        assertEquals(CalendarTargets("serie", "episode"), episode.calendarTargets())
    }

    @Test fun matchedMovieUsesLibraryIdOnBothTargets() {
        val movie = CalendarItem(type = ItemType.MOVIE, id = "radarr-1", source = "radarr", libraryItemId = "film")
        assertEquals(CalendarTargets("film", "film"), movie.calendarTargets())
    }

    @Test fun unavailableEpisodeFallsBackToSeries() {
        val episode = CalendarItem(source = "sonarr", id = "sonarr-2", showId = "serie")
        assertEquals(CalendarTargets("serie", "serie"), episode.calendarTargets())
        assertEquals(CalendarTargets(null, null), episode.copy(showId = null).calendarTargets())
    }
}
