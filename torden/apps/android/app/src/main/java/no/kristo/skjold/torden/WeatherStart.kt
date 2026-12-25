package no.kristo.skjold.torden

import android.animation.ValueAnimator
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

internal class LaunchFrame(val ms: Float, val reduced: Boolean) {
    fun ease(start: Int, length: Int): Float {
        if (reduced) return 1f
        val x = 1 - ((ms-start)/length).coerceIn(0f,1f)
        return 1-x*x*x
    }
    fun spring(start: Int, length: Int = 410): Float {
        val x = ((ms-start)/length).coerceIn(0f,1f)-1
        return if (reduced) 1f else 1+2.2f*x*x*x+1.2f*x*x
    }
    /** Myk inn og ut (smoothstep), som i Studio-fasiten. */
    fun smooth(start: Int, length: Int): Float {
        val x = ((ms-start)/length).coerceIn(0f,1f)
        return x*x*(3-2*x)
    }
    private val t = (if(reduced) ms/180 else (ms-1053)/297).coerceIn(0f,1f)
    val exit = t*t*(3-2*t)
    val scale = if (reduced) 1f else .65f+.395f*ease(0,310)-.045f*smooth(310,176)+.08f*exit
}

@Composable
internal fun SkjoldLaunch(name: String, accent: Color, logo: @Composable (LaunchFrame) -> Unit) {
    val dark = isSystemInDarkTheme()
    val reduced = remember { !ValueAnimator.areAnimatorsEnabled() }
    val duration=if(reduced) 180 else 1350
    var ms by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        while (ms < duration) ms = withFrameNanos { (it-start)/1_000_000f }
    }
    if (ms >= duration) return
    val frame = LaunchFrame(ms, reduced)
    val glow = remember(accent) { Brush.radialGradient(listOf(accent.copy(alpha=.18f), accent.copy(alpha=.12f),accent.copy(alpha=.035f),accent.copy(alpha=0f))) }
    Box(Modifier.fillMaxSize().graphicsLayer { alpha=1-frame.exit }
        .background(if (dark) Color(0xff0c0c0e) else Color.White), contentAlignment=Alignment.Center) {
        // Gløden er svakere i lys modus (0,12 mot 0,18 i fasiten).
        Box(Modifier.requiredSize(380.dp).graphicsLayer { alpha=frame.ease(0,490)*(if (dark) 1f else .67f) }.background(glow))
        Box(Modifier.graphicsLayer { scaleX=frame.scale; scaleY=frame.scale }) { logo(frame) }
        val label = frame.ease(459,297)
        Row(Modifier.offset(y=90.dp).graphicsLayer { alpha=label; translationY=9.dp.toPx()*(1-label) }) {
            val font = FontFamily.Default
            Text("SKJOLD ", color=if (dark) Color.White else Color.Black, fontFamily=font,fontWeight=androidx.compose.ui.text.font.FontWeight.Bold, fontSize=16.sp, letterSpacing=3.sp)
            Text(name.uppercase(), color=accent, fontFamily=font,fontWeight=androidx.compose.ui.text.font.FontWeight.Bold, fontSize=16.sp, letterSpacing=3.sp)
        }
    }
}


@Composable
internal fun WeatherStart() {
    SkjoldLaunch("TORDEN",Color(0xff339cff)) { f ->
        androidx.compose.foundation.Canvas(Modifier.size(136.dp)) {
            val u=size.width/100f
            fun point(x:Float,y:Float)=androidx.compose.ui.geometry.Offset(x*u,y*u)
            // Fasiten (Skjold-OS/Studio/Oppstart.html, Torden): sola 22 px opp over 420 ms, skya 20 px inn over 410 ms, skya i #c7e5ff.
            drawCircle(Color(0xffffb12e),16*u,point(35f,35f+16.2f*(1-f.spring(135,420))))
            val dx=14.7f*(1-f.spring(265))
            val white=androidx.compose.ui.graphics.SolidColor(Color(0xffc7e5ff))
            drawRoundRect(white,point(22+dx,56f),androidx.compose.ui.geometry.Size(58*u,20*u),androidx.compose.ui.geometry.CornerRadius(10*u))
            drawCircle(white,13*u,point(38+dx,58f))
            drawCircle(white,17*u,point(55+dx,51f))
            drawCircle(white,11*u,point(70+dx,61f))
        }
    }
}
