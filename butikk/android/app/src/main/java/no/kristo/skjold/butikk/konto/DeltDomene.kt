package no.kristo.skjold.butikk.konto

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import android.os.Process
import androidx.annotation.WorkerThread
import no.kristo.skjold.butikk.kjerne.Paring

/**
 * Skjold-domenet deles mellom Skjold-appene på enheten, så brukeren skriver det én gang (INNLOGGING.md punkt 5).
 *
 * Protokollen er den samme som i den delte innloggingsmodulen (mobil-start/sdk/android-login, Domene.java): hver app
 * har en ContentProvider på «<pakke>.skjolddomene» som svarer på «les» med domenet og når det ble satt, og begge
 * sider krever at appene er signert med samme nøkkel. Bare domenet deles, aldri tilgang, økter eller passord.
 *
 * Verdien er domenet slik brukeren skrev det. Et domene med port deles ikke, for de andre appene godtar bare vertsnavn.
 */
class DeltDomene : ContentProvider() {
    override fun call(method: String, arg: String?, extras: Bundle?): Bundle {
        val ctx = context
        if (ctx == null || method != "les" ||
            ctx.packageManager.checkSignatures(Binder.getCallingUid(), Process.myUid()) != PackageManager.SIGNATURE_MATCH
        ) throw SecurityException()
        val lager = ctx.getSharedPreferences(LAGER, Context.MODE_PRIVATE)
        val delt = lager.getString("valgt", null)?.let(Paring::tilDelt)
        return Bundle().apply {
            putString("domene", delt ?: "")
            putLong("tid", if (delt == null) 0 else lager.getLong("valgt-tid", 0))
        }
    }

    override fun onCreate() = true
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException()
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()

    companion object {
        /** Samme lager som [Skjoldkonto]. */
        const val LAGER = "skjold-konto"
        private const val ENDELSE = ".skjolddomene"

        /** Appene som deler domenet (samme liste som i Domene.java). */
        private val PAKKER = listOf(
            "bilder", "drive", "musikk", "dokument", "regneark", "presentasjon", "kontor", "huske", "nettleser", "huske.mobil",
            "media", "torden", "notat", "skriv",
        ).map { "no.kristo.skjold.$it" } + listOf("no.kristo.kalender", "no.kristo.finanshub")

        /** Det nyeste domenet de andre Skjold-appene på enheten kjenner, som https-opphav og tidspunkt. */
        @WorkerThread
        fun nyeste(ctx: Context): Pair<String, Long>? {
            val pm = ctx.packageManager
            var beste: Pair<String, Long>? = null
            for (pakke in PAKKER) {
                if (pakke == ctx.packageName) continue
                runCatching {
                    val info = pm.resolveContentProvider(pakke + ENDELSE, 0) ?: return@runCatching
                    if (info.packageName != pakke || pm.checkSignatures(ctx.packageName, pakke) != PackageManager.SIGNATURE_MATCH) return@runCatching
                    val svar = ctx.contentResolver.call(Uri.parse("content://$pakke$ENDELSE"), "les", null, null) ?: return@runCatching
                    val opphav = Paring.fraDelt(svar.getString("domene")) ?: return@runCatching
                    val tid = svar.getLong("tid")
                    if (tid > (beste?.second ?: 0)) beste = opphav to tid
                } // Appen kan være stoppet eller avinstallert.
            }
            return beste
        }
    }
}
