package no.kristo.skjold.butikk.installasjon

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build

/** Svar fra pakkeinstallereren: vis «Vil du installere?», eller meld fra til [Installerer] at den er ferdig. */
class InstallSvar : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val sesjon = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                if (intent.action == Installerer.BAKGRUNN) {
                    // Arbeideren varsler om det som gjenstår. Åpne aldri et vindu fra bakgrunnen.
                    runCatching { ctx.packageManager.packageInstaller.abandonSession(sesjon) }
                    Installerer.gjeldende?.svar(sesjon, Installerer.Svar(status, null))
                    return
                }
                @Suppress("DEPRECATION")
                val bekreft = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                if (bekreft != null) {
                    runCatching { ctx.startActivity(bekreft.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        .onFailure { Installerer.gjeldende?.svar(sesjon, Installerer.Svar(PackageInstaller.STATUS_FAILURE_ABORTED, null)) }
                }
            }
            else -> Installerer.gjeldende?.svar(
                sesjon, Installerer.Svar(status, intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)),
            )
        }
    }
}
