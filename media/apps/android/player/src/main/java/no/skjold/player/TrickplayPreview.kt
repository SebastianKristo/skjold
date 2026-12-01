package no.skjold.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.isSpecified
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import coil3.request.crossfade
import no.skjold.core.Skjold
import no.skjold.core.model.Trickplay
import kotlin.math.roundToInt
import coil3.size.Size as CoilSize

/**
 * Én trickplay-miniatyr klippet ut av arket sitt (tidslinjen på telefon og TV, mens man drar / trykker ◀ ▶).
 * Arket tegnes i sin egentlige størrelse skalert til miniatyrbredden: et siste ark kan ha færre rader og kolonner
 * enn `columns × rows`, og å strekke det til hele rutenettet ville valgt feil rute.
 */
@Composable
fun TrickplayPreview(trickplay: Trickplay, seconds: Double, width: Dp, modifier: Modifier = Modifier) {
    val (sheet, column, row) = trickplay.position(seconds)
    val context = LocalContext.current
    val url = remember(trickplay.sheetUrl, sheet) { Skjold.graph.urls.resolve(trickplay.sheetPath(sheet)) }
    val request = remember(url) {
        ImageRequest.Builder(context).data(url).size(CoilSize.ORIGINAL).crossfade(false).build()
    }
    val painter = rememberAsyncImagePainter(request)
    val height = width * (trickplay.height / trickplay.width.coerceAtLeast(1.0)).toFloat()
    Canvas(
        modifier
            .size(width, height)
            .clip(RoundedCornerShape(8.dp))
            .background(Color.Black),
    ) {
        val intrinsic = painter.intrinsicSize
        if (!intrinsic.isSpecified || intrinsic.width <= 0f || intrinsic.height <= 0f) return@Canvas
        val scale = size.width / trickplay.width.coerceAtLeast(1.0).toFloat()
        translate(left = -column * size.width, top = -row * size.height) {
            with(painter) { draw(Size(intrinsic.width * scale, intrinsic.height * scale)) }
        }
    }
}

/**
 * Legger innholdet over forelderen (tidslinjen), sentrert over [fraction] av bredden men innenfor kantene, uten å ta
 * plass i oppsettet. Brukes til miniatyren over tidslinjen.
 */
fun Modifier.floatAbove(fraction: Float, gap: Dp): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(Constraints())
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth else placeable.width
    val center = width * fraction.coerceIn(0f, 1f)
    val maxX = (width - placeable.width).coerceAtLeast(0)
    val x = (center - placeable.width / 2f).roundToInt().coerceIn(0, maxX)
    layout(width, 0) { placeable.place(x, -placeable.height - gap.roundToPx()) }
}
