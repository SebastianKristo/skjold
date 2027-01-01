package no.kristo.kalender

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
    fun spring(start: Int): Float {
        val x = ((ms-start)/410).coerceIn(0f,1f)-1
        return if (reduced) 1f else 1+2.2f*x*x*x+1.2f*x*x
    }
    private val t = (if(reduced) ms/180 else (ms-1053)/297).coerceIn(0f,1f)
    val exit = t*t*(3-2*t)
    val scale = if (reduced) 1f else .65f+.395f*ease(0,310)-.045f*ease(310,176)+.08f*exit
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
        Box(Modifier.requiredSize(380.dp).graphicsLayer { alpha=frame.ease(0,490) }.background(glow))
        Box(Modifier.graphicsLayer { scaleX=frame.scale; scaleY=frame.scale }) { logo(frame) }
        val label = frame.ease(459,297)
        Row(Modifier.offset(y=90.dp).graphicsLayer { alpha=label; translationY=9.dp.toPx()*(1-label) }) {
            val font = FontFamily(Font(R.font.manrope_bold))
            Text("SKJOLD ", color=if (dark) Color.White else Color.Black, fontFamily=font, fontSize=16.sp, letterSpacing=3.sp)
            Text(name.uppercase(), color=accent, fontFamily=font, fontSize=16.sp, letterSpacing=3.sp)
        }
    }
}

@Composable
internal fun CalendarLaunchMark(f: LaunchFrame) {
    Box(Modifier.size(136.dp).clip(RoundedCornerShape(30.dp)), contentAlignment=Alignment.TopCenter) {
        Box(Modifier.fillMaxSize().graphicsLayer {
            transformOrigin=androidx.compose.ui.graphics.TransformOrigin(.5f,0f)
            scaleY=.29f+.71f*f.spring(135)
        }.background(Color(0xfffffdf8)))
        Box(Modifier.fillMaxWidth().height(39.dp).background(Color(0xffb23a2a)),contentAlignment=Alignment.Center) {
            Text("TIR", Modifier.graphicsLayer { alpha=f.ease(180,160); translationY=-13.dp.toPx()*(1-f.spring(180)) },
                color=Color.White,fontFamily=FontFamily(Font(R.font.plexmono_semibold)),fontSize=20.sp)
        }
        Text("19", Modifier.offset(y=39.dp).graphicsLayer { alpha=f.ease(265,200); translationY=25.dp.toPx()*(1-f.spring(265)) },
            color=Color(0xff1b1a17),fontFamily=FontFamily(Font(R.font.newsreader_regular)),fontSize=82.sp,lineHeight=97.sp)
    }
}
