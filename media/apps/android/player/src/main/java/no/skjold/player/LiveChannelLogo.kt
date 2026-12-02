package no.skjold.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.max
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import no.skjold.core.Skjold
import no.skjold.core.model.LiveChannel
import no.skjold.core.model.LiveTime

/**
 * Kanalbrikken som på web: kanalens egen logo på bakgrunnen serveren har valgt (lys brikke, kanalfargen eller logoens
 * egen bakgrunn, så lyse logoer er lesbare). Uten logo – eller hvis den ikke lastes – står kanalnavnet på kanalfargen.
 * Bredden er 1,6 × høyden. Brukes av telefonappen og Android TV.
 */
@Composable
fun LiveChannelLogo(
    name: String,
    logoUrl: String?,
    logoBackground: String?,
    color: String?,
    modifier: Modifier = Modifier,
    height: Dp = 36.dp,
) {
    var broken by remember(logoUrl) { mutableStateOf(false) }
    val url = logoUrl?.takeIf { !broken }?.let { Skjold.graph.urls.image(it, 160) }
    val shape = RoundedCornerShape(max(4.dp, height * 0.2f))
    val fill = if (url != null) {
        LiveTime.argb(logoBackground)?.let { Color(it) } ?: Color.White.copy(alpha = 0.10f)
    } else {
        LiveTime.argb(color)?.let { Color(it) } ?: Color.White.copy(alpha = 0.12f)
    }
    Box(
        modifier
            .size(width = height * 1.6f, height = height)
            .clip(shape)
            .background(fill),
        contentAlignment = Alignment.Center,
    ) {
        if (url != null) {
            AsyncImage(
                model = url,
                contentDescription = name,
                contentScale = ContentScale.Fit,
                onError = { broken = true },
                modifier = Modifier.fillMaxSize().padding(max(3.dp, height * 0.12f)),
            )
        } else {
            val mark = LiveTime.mark(name)
            BasicText(
                mark,
                maxLines = 1,
                style = TextStyle(
                    color = Color.White,
                    fontWeight = FontWeight.Black,
                    fontSize = (height.value * if (mark.length > 4) 0.28f else 0.36f).sp,
                ),
            )
        }
    }
}

@Composable
fun LiveChannelLogo(channel: LiveChannel, modifier: Modifier = Modifier, height: Dp = 36.dp) =
    LiveChannelLogo(channel.name, channel.logoUrl, channel.logoBackground, channel.color, modifier, height)
