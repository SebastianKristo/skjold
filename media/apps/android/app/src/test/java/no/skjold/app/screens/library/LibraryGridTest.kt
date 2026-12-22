package no.skjold.app.screens.library

import androidx.compose.ui.unit.Density
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryGridTest {
    @Test fun foldAndTabletFillAvailableWidth() {
        for (density in listOf(1f, 1.85f, 2.625f)) {
            val screen = Density(density)
            val spacing = with(screen) { libraryTabletGap.roundToPx() }
            for ((width, count) in listOf(544 to 3, 640 to 4, 694 to 4, 790 to 5, 980 to 6)) {
                val available = (width * density).toInt()
                val cells = with(libraryTabletColumns) { screen.calculateCrossAxisCellSizes(available, spacing) }
                assertEquals(count, cells.size)
                assertEquals(available, cells.sum() + spacing * (cells.size - 1))
                assertTrue(cells.max() - cells.min() <= 1)
            }
        }
    }
}
