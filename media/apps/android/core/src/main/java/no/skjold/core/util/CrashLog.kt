package no.skjold.core.util

import android.content.Context
import android.os.Build
import android.util.Log
import kotlinx.coroutines.CoroutineExceptionHandler
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Krasjrapport uten verktøy: når appen krasjer, skrives feilen til en fil i appens egen mappe (ingenting sendes noe
 * sted). Neste gang vises den under Innstillinger → «Siste krasj», der den kan deles med den som feilsøker.
 * Feil i bakgrunnsjobber (coroutines i [handler]) skrives også hit, men stopper ikke appen.
 */
object CrashLog {
    private const val FILE = "siste-krasj.txt"
    private const val TAG = "Skjold"
    @Volatile private var dir: File? = null

    /** Kalles én gang fra Application.onCreate. */
    fun install(context: Context) {
        dir = context.filesDir
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { write("Krasj i tråden «${thread.name}»", error) }
            previous?.uncaughtException(thread, error)
        }
    }

    /** For scopes som lever hele appens levetid: logger feilen i stedet for å krasje appen. */
    val handler = CoroutineExceptionHandler { _, error ->
        Log.w(TAG, "Feil i bakgrunnsjobb", error)
        runCatching { write("Feil i bakgrunnsjobb (appen fortsatte)", error) }
    }

    fun read(): String? = runCatching { file()?.takeIf { it.exists() }?.readText() }.getOrNull()?.takeIf { it.isNotBlank() }

    fun clear() {
        runCatching { file()?.delete() }
    }

    private fun file(): File? = dir?.let { File(it, FILE) }

    private fun write(title: String, error: Throwable) {
        val f = file() ?: return
        val trace = StringWriter().also { error.printStackTrace(PrintWriter(it)) }.toString()
        val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).format(Date())
        f.writeText(
            "$title\n$time · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}) · ${Build.MANUFACTURER} ${Build.MODEL}\n\n" +
                trace.take(16_000),
        )
    }
}
