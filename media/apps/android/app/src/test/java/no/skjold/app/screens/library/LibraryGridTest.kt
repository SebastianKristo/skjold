package no.skjold.app.screens.library

import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryGridTest {
    @Test fun phoneAlwaysFitsThreePosters() {
        for (density in listOf(1f, 2.625f, 3f)) {
            val screen = Density(density)
            val spacing = with(screen) { 9.dp.roundToPx() }
            for (width in listOf(280, 320, 360, 390, 430, 590)) {
                val available = with(screen) { (width - 32).dp.roundToPx() }
                val cells = with(libraryPhoneColumns) { screen.calculateCrossAxisCellSizes(available, spacing) }
                assertEquals(3, cells.size)
                assertEquals(available, cells.sum() + spacing * 2)
                assertTrue(cells.max() - cells.min() <= 1)
            }
        }
    }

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
