package no.kristo.skjold.huske

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import no.kristo.skjold.huske.ui.HuskeApp
import no.kristo.skjold.huske.ui.HuskeTema

/**
 * Én aktivitet. Bredden (WindowSizeClass) avgjør én, to eller tre ruter, også når en Fold åpnes eller lukkes.
 * Lenker: huske://auth (svaret fra «Logg inn med Skjold»), huske://na, huske://oppgave/<id>, huske://liste/<id>, huske://ny?text=…, huske://oppdatering. Del → Huske gir en ny oppgave.
 */
class MainActivity : ComponentActivity() {
    private val vm: HuskeVm by viewModels()
    private val varselTillatelse = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) apne(intent)
        setContent {
            val vindu = calculateWindowSizeClass(this)
            HuskeTema { HuskeApp(vm, vindu.widthSizeClass) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        apne(intent)
    }

    override fun onStart() {
        super.onStart()
        if (vm.okt != null) {
            vm.koble(true)
            vm.hent()
            Synk.snart(this)
            // Spør om varsler første gang (Android 13+). Avslag huskes av systemet; Innstillinger kan spørre igjen.
            if (Build.VERSION.SDK_INT >= 33 && !Varsler.kanVise(this)) {
                val p = getSharedPreferences("huske", MODE_PRIVATE)
                if (!p.getBoolean("spurt_varsler", false)) {
                    p.edit().putBoolean("spurt_varsler", true).apply()
                    varselTillatelse.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }
    }

    override fun onStop() {
        vm.koble(false)
        super.onStop()
    }

    private fun apne(intent: Intent?) {
        intent ?: return
        if (intent.action == Intent.ACTION_SEND) {
            intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() }?.let { vm.skriv(it.lines().joinToString(" ").trim()) }
            return
        }
        val u: Uri = intent.data ?: return
        if (u.scheme != "huske") return
        if (u.host == "auth") { vm.skjoldTilbake(u); return }
        val sti = u.pathSegments
        when (u.host) {
            "na" -> { vm.valgt = Valg.Fast("na"); vm.detalj = null }
            "oppgave" -> sti.firstOrNull()?.toLongOrNull()?.let { id ->
                val liste = vm.oversikt?.items?.get(id)?.list
                vm.valgt = liste?.let { Valg.Liste(it) } ?: Valg.Fast("na")
                vm.detalj = id
            }
            "liste" -> sti.firstOrNull()?.let { vm.valgt = Valg.Liste(it); vm.detalj = null }
            "ny" -> u.getQueryParameter("text")?.let { vm.skriv(it) }
            "oppdatering" -> vm.visInnstillinger = true
        }
    }
}
