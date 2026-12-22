package no.kristo.kalender

import no.kristo.kalender.widget.CalendarLayout.*
import no.kristo.kalender.widget.calendarLayout
import no.kristo.kalender.widget.scopedData
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class WidgetTest {
    @Test fun layoutsFollowAvailableWindow() {
        for (galaxy in listOf(false, true)) {
            assertEquals(NEXT, calendarLayout(156, 156, galaxy))
            assertEquals(DAY, calendarLayout(332, 180, galaxy))
            assertEquals(if (galaxy) MONTH else WEEK, calendarLayout(332, 352, galaxy))
            assertEquals(SPLIT, calendarLayout(620, 288, galaxy))
            assertEquals(DAY, calendarLayout(620, 160, galaxy))
        }
    }

    @Test fun privateAndSignedOut() {
        val e = KEv("123", "Tannlege", "p", LocalDate.of(2026, 12, 22), 600, 645, loc = "Bislett")
        val data = KData(events = listOf(e), acct = "a")
        assertEquals(e, scopedData(data, "a", false).events.single())
        assertEquals(e.copy(t = "Opptatt", loc = null), scopedData(data, "a", true).events.single())
        assertTrue(scopedData(data, "b", false).events.isEmpty())
        assertTrue(scopedData(data, null, false).events.isEmpty())
        assertTrue(scopedData(data.copy(acct = null), null, false).events.isEmpty())
    }
}
