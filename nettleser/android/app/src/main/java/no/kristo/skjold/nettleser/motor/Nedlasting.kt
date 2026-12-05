package no.kristo.skjold.nettleser.motor

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import android.widget.Toast
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.net.URLDecoder

/**
 * Nedlastinger (filer nettsiden ikke kan vise). Lagres i Nedlastinger på telefonen.
 * Fra Android 10: MediaStore (ingen tillatelse trengs). Android 8 og 9: appens egen nedlastingsmappe.
 */
object Nedlasting {
    private val hoved = Handler(Looper.getMainLooper())

    fun lagre(ctx: Context, svar: WebResponse) {
        val app = ctx.applicationContext
        val kropp = svar.body ?: return
        val type = (svar.headers["Content-Type"] ?: svar.headers["content-type"])?.substringBefore(';')?.trim()
        val navn = filnavn(svar.uri, svar.headers["Content-Disposition"] ?: svar.headers["content-disposition"], type)
        si(app, "Laster ned $navn …")
        Thread {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    val verdier = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, navn)
                        if (type != null) put(MediaStore.Downloads.MIME_TYPE, type)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val r = app.contentResolver
                    val uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, verdier) ?: error("Fikk ikke lagd fila")
                    r.openOutputStream(uri)!!.use { ut -> kropp.use { it.copyTo(ut) } }
                    verdier.clear()
                    verdier.put(MediaStore.Downloads.IS_PENDING, 0)
                    r.update(uri, verdier, null, null)
                } else {
                    val mappe = app.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: app.filesDir
                    File(mappe, navn).outputStream().use { ut -> kropp.use { it.copyTo(ut) } }
                }
                si(app, "Lagret i Nedlastinger: $navn")
            } catch (e: Exception) {
                si(app, "Nedlastingen feilet")
            }
        }.start()
    }

    private fun si(ctx: Context, tekst: String) = hoved.post { Toast.makeText(ctx, tekst, Toast.LENGTH_SHORT).show() }

    fun filnavn(url: String, disposisjon: String?, type: String?): String {
        val fraHode = disposisjon?.let { d ->
            Regex("filename\\*=(?:UTF-8'')?([^;]+)", RegexOption.IGNORE_CASE).find(d)?.groupValues?.get(1)?.let { runCatching { URLDecoder.decode(it.trim('"'), "UTF-8") }.getOrNull() }
                ?: Regex("filename=\"?([^\";]+)\"?", RegexOption.IGNORE_CASE).find(d)?.groupValues?.get(1)
        }
        var navn = (fraHode ?: url.substringBefore('?').substringAfterLast('/').let { runCatching { URLDecoder.decode(it, "UTF-8") }.getOrDefault(it) })
            .replace(Regex("[\\\\/:*?\"<>|]"), "_").trim().ifEmpty { "nedlasting" }
        if (!navn.contains('.') && type != null) MimeTypeMap.getSingleton().getExtensionFromMimeType(type)?.let { navn += ".$it" }
        return navn.take(120)
    }
}
