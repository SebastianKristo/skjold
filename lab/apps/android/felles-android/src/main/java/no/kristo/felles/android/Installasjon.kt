package no.kristo.felles.android

import android.content.Context
import android.content.ContextWrapper
import android.app.Activity
import no.kristo.skjold.login.Domene

object Installasjon {
    @Volatile var server = ""
        private set

    fun les(ctx: Context) {
        val d = Domene.hent(ctx)
        server = if (d.isBlank()) "" else "https://os.$d"
    }

    fun velg(ctx: Context, lagret: (String) -> Unit) {
        val a = generateSequence(ctx) { (it as? ContextWrapper)?.baseContext }.filterIsInstance<Activity>().firstOrNull() ?: return
        Domene.velg(a, server.removePrefix("https://os.")) { d ->
            if (!d.isNullOrBlank()) {
                server = "https://os.$d"
                lagret(server)
            }
        }
    }
}
