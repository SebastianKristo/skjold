package no.kristo.kalender

import android.Manifest
import android.app.Application
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import no.kristo.kalender.ui.KalRoot
import no.kristo.kalender.widget.KalSync

/** Prompt 33: Kalender-appen. Én aktivitet (singleTask): lenker, deling og snarveier kommer inn her. */
class KalApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        // Prompt 51: krasjfangeren og enhetsnøkkelen først (SikkerhetOgDrift.kt).
        Kal51.init(this)
        KalNotify.channels(this)
        KalTheme.apply(this, KalPrefs.theme(this))
    }
}

class MainActivity : ComponentActivity() {
    private val vm: KalVm by viewModels()
    private val askNotif = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        Hap.attach(window.decorView)
        setContent { KalRoot(vm) }
        // Prompt 85: delt tekst og lenker behandles bare én gang – ikke på nytt når aktiviteten gjenskapes (skriftstørrelse,
        // prosessdød) eller hentes fra Nylige.
        if (savedInstanceState == null && ((intent?.flags ?: 0) and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) handle(intent)
        KalSync.schedule(this)
        // Prompt 43: se etter oppdateringer én gang om dagen (WorkManager), og «✓ oppdatert» etter en installasjon.
        Kal43Upd.schedule(this)
        Kal43Upd.afterStart(this)
        if (Build.VERSION.SDK_INT >= 33 && !KalNotify.canPost(this) && !KalPrefs.asked(this, "notif")) {
            KalPrefs.setAsked(this, "notif")
            runCatching { askNotif.launch(Manifest.permission.POST_NOTIFICATIONS) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handle(intent)
    }

    override fun onStart() {
        super.onStart()
        vm.foreground = true
        // Innlogget: et tomt delt lager får domenet appen bruker. Uten innlogging leser velkomsten det selv (ui/Velkomst.kt).
        if (vm.session != null) lifecycleScope.launch(Dispatchers.IO) { domenebok(applicationContext).oppdater { true } }
        // Prompt 44: tilbake fra Homelab uten svar → feilmelding etter 20 s (med Prøv igjen og passord).
        vm.k41.returned44()
        vm.refresh()
        // Prompt 41: lokal/ekstern adresse fra Homelab (Bytt automatisk).
        if (vm.session != null && vm.session?.via != "skjold-os") vm.k41.syncServers()
        // Prompt 51: krasjrapporter, flagg, ventende enheter og «Nytt i denne versjonen».
        vm.k51.active()
    }

    override fun onStop() {
        super.onStop()
        vm.foreground = false
        vm.k51.inactive()
        // Endringer i appen vises i widgetene, og varslene planlegges på nytt.
        KalSync.refreshNow(this)
    }


    private fun handle(i: Intent?) {
        i ?: return
        when (i.action) {
            Intent.ACTION_SEND -> {
                val sub = i.getStringExtra(Intent.EXTRA_SUBJECT)?.takeIf { it.isNotBlank() }
                val txt = i.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
                vm.incomingText(if (sub != null && !txt.contains(sub)) "$sub\n$txt" else txt)
            }
            Intent.ACTION_VIEW -> i.data?.let { vm.applyLink(it) }
        }
    }

}
