package no.kristo.skjold.butikk.varsel

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import no.kristo.skjold.butikk.R
import no.kristo.skjold.butikk.kjerne.KatalogApp
import no.kristo.skjold.butikk.ui.MainActivity

/** Varselet «Nye versjoner i Skjold Torget». */
object Varsler {
    private const val KANAL = "oppdateringer"
    private const val ID = 1

    fun lagKanal(ctx: Context) {
        val kanal = NotificationChannel(KANAL, "Nye versjoner", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "Når det finnes nye versjoner av Skjold-appene"
        }
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(kanal)
    }

    fun kanVarsle(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun oppdateringer(ctx: Context, apper: List<KatalogApp>) {
        if (apper.isEmpty() || !kanVarsle(ctx)) return
        val trykk = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val tittel = if (apper.size == 1) "Ny versjon av ${apper[0].navn}" else "${apper.size} apper har nye versjoner"
        val tekst = apper.joinToString(", ") { it.navn }
        val varsel = NotificationCompat.Builder(ctx, KANAL)
            .setSmallIcon(R.drawable.ic_varsel)
            .setColor(ContextCompat.getColor(ctx, R.color.gull))
            .setContentTitle(tittel)
            .setContentText(tekst)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$tekst\n\nÅpne Skjold Torget for å oppdatere."))
            .setContentIntent(trykk)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(ctx).notify(ID, varsel)
        } catch (e: SecurityException) {
            // Varsler er slått av.
        }
    }

    fun fjern(ctx: Context) = NotificationManagerCompat.from(ctx).cancel(ID)
}
