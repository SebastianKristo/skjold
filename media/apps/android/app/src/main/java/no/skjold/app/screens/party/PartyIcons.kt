package no.skjold.app.screens.party

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Egne strekikoner for «Se sammen» (24 × 24, samme tegninger som på nettet). */
object PartyIcons {
    val Crown: ImageVector by lazy { line("crown", "M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5L19 18H5zM5 21h14") }
    val Ballot: ImageVector by lazy { line("ballot", "M4 11h16v9H4zM8 11V4h8v7M10 7.5l1.5 1.5 3-3M4 15h16") }
    val Ticket: ImageVector by lazy {
        line(
            "ticket",
            "M3 7.5a1.5 1.5 0 0 1 1.5-1.5h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4zM14.5 6v2M14.5 11v2M14.5 16v2",
        )
    }
    val Spark: ImageVector by lazy {
        line("spark", "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z")
    }
    val Paste: ImageVector by lazy {
        line("paste", "M9 4h6v3H9zM7 5.5H5.5A1.5 1.5 0 0 0 4 7v12.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H17M8.5 12.5h7M8.5 16h5")
    }

    private fun line(name: String, d: String): ImageVector =
        ImageVector.Builder(name = "party-$name", defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
            .addPath(
                pathData = addPathNodes(d),
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 1.7f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
            .build()
}
