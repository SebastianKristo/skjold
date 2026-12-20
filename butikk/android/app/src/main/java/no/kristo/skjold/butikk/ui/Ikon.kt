package no.kristo.skjold.butikk.ui

import android.content.Context
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.skjold.butikk.data.Nett
import java.io.File
import java.security.MessageDigest

/** Ikonene fra katalogen: lagres på telefonen, så de vises uten nett neste gang. */
object Ikoner {
    private val minne = object : LruCache<String, ImageBitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }

    suspend fun hent(ctx: Context, adresse: String): ImageBitmap? = minne.get(adresse) ?: withContext(Dispatchers.IO) {
        val navn = MessageDigest.getInstance("SHA-1").digest(adresse.toByteArray())
            .joinToString("") { "%02x".format(it) } + ".png"
        val fil = File(File(ctx.cacheDir, "ikoner").apply { mkdirs() }, navn)
        if (!fil.exists()) {
            runCatching {
                val c = Nett.aapne(adresse)
                try {
                    val tmp = File(fil.path + ".del")
                    c.inputStream.use { inn -> tmp.outputStream().use { inn.copyTo(it) } }
                    tmp.renameTo(fil)
                } finally {
                    c.disconnect()
                }
            }
        }
        runCatching {
            val valg = BitmapFactory.Options().apply { inJustDecodeBounds = true; inSampleSize = 1 }
            BitmapFactory.decodeFile(fil.path, valg)
            valg.inJustDecodeBounds = false
            while (maxOf(valg.outHeight, valg.outWidth) / valg.inSampleSize > 2048) valg.inSampleSize *= 2
            BitmapFactory.decodeFile(fil.path, valg)?.asImageBitmap()
        }.getOrNull()?.also { minne.put(adresse, it) }
    }
}

@Composable
fun AppIkon(adresse: String?, navn: String, storrelse: Dp) {
    val ctx = LocalContext.current
    val bilde by produceState<ImageBitmap?>(initialValue = null, adresse) {
        value = adresse?.let { Ikoner.hent(ctx, it) }
    }
    val form = RoundedCornerShape(storrelse * 0.24f)
    val b = bilde
    if (b != null) {
        Image(
            bitmap = b,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(storrelse).clip(form),
        )
    } else {
        // Reserve: forbokstaven (uten «Skjold ») i gull.
        val bokstav = navn.removePrefix("Skjold ").firstOrNull()?.uppercase() ?: "S"
        Box(
            Modifier.size(storrelse).clip(form).background(Farge.Flate2).border(1.dp, Farge.Linje, form),
            contentAlignment = Alignment.Center,
        ) {
            Text(bokstav, color = Farge.Gull, fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = (storrelse.value * 0.42f).sp)
        }
    }
}
