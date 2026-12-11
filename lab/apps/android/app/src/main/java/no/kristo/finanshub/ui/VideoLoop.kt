package no.kristo.finanshub.ui

import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.File

/**
 * Dempet videoløkke som fyller rammen (beskåret som ContentScale.Crop). Tones inn når den spiller, pauser når appen
 * ikke er synlig. Brukes av værvideoen bak fotovinduet (Vaervideo.kt).
 */
@Composable
internal fun VideoLoop(file: File, modifier: Modifier = Modifier) {
    var ready by remember(file) { mutableStateOf(false) }
    val alpha by animateFloatAsState(if (ready) 1f else 0f, tween(700), label = "videoInn")
    val player = remember(file) { arrayOfNulls<MediaPlayer>(1) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(file, lifecycle) {
        val obs = LifecycleEventObserver { _, e ->
            when (e) {
                Lifecycle.Event.ON_PAUSE -> player[0]?.let { runCatching { if (it.isPlaying) it.pause() } }
                Lifecycle.Event.ON_RESUME -> player[0]?.let { runCatching { it.start() } }
                else -> {}
            }
        }
        lifecycle.addObserver(obs)
        onDispose {
            lifecycle.removeObserver(obs)
            player[0]?.let { runCatching { it.release() } }
            player[0] = null
        }
    }
    AndroidView(
        factory = { ctx ->
            TextureView(ctx).apply {
                val view = this
                surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
                        val mp = MediaPlayer()
                        runCatching {
                            mp.setDataSource(file.path)
                            mp.setSurface(Surface(st))
                            mp.isLooping = true
                            mp.setVolume(0f, 0f)
                            mp.setOnVideoSizeChangedListener { _, vw, vh -> crop(view, vw, vh) }
                            mp.setOnPreparedListener { it.start(); ready = true }
                            mp.setOnErrorListener { _, _, _ -> ready = false; true }
                            mp.prepareAsync()
                            player[0] = mp
                        }.onFailure { mp.release() }
                    }
                    override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {
                        player[0]?.let { runCatching { crop(view, it.videoWidth, it.videoHeight) } }
                    }
                    override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
                        player[0]?.let { runCatching { it.release() } }
                        player[0] = null
                        return true
                    }
                    override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
                }
            }
        },
        modifier = modifier.alpha(alpha),
    )
}

/** Beskjærer som ContentScale.Crop: skalerer så videoen dekker hele visningen, sentrert. */
private fun crop(v: TextureView, vw: Int, vh: Int) {
    if (vw <= 0 || vh <= 0 || v.width == 0 || v.height == 0) return
    val s = maxOf(v.width.toFloat() / vw, v.height.toFloat() / vh)
    val m = Matrix()
    m.setScale(vw * s / v.width, vh * s / v.height, v.width / 2f, v.height / 2f)
    v.setTransform(m)
}
