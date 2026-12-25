package no.skjold.app

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import no.skjold.app.nav.SkjoldApp
import no.skjold.app.ui.LaunchSplashOverlay
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.core.Skjold

/** FragmentActivity (a ComponentActivity) – the Chromecast MediaRouteButton shows its device picker as a dialog fragment. */
class MainActivity : FragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        AppSettings.init(this)
        no.skjold.app.ui.Maal.av = intent?.getStringExtra("maal")?.split(',')?.toSet().orEmpty()
        if (savedInstanceState == null) WidgetStore.accept(intent)
        // «Hva er nytt»: uten lagret server er det en ny installasjon, og alt regnes som sett (ui/Nyheter.kt).
        no.skjold.app.ui.Nyheter.start(this, Skjold.graph.session.current.hasServer)
        // skjold://auth?code=… (Custom Tab sign-in) / skjold://link?code=… («Koble til en enhet»).
        if (savedInstanceState == null) Skjold.graph.deepLinks.handle(intent?.data)
        setContent {
            val theme by AppSettings.theme.collectAsStateWithLifecycle()
            val systemDark = isSystemInDarkTheme()
            val dark = when (theme) {
                "light" -> false
                "system" -> systemDark
                else -> true
            }
            DisposableEffect(dark) {
                enableEdgeToEdge(
                    statusBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
                    else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                    navigationBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
                    else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                )
                onDispose {}
            }
            SkjoldTheme(theme) {
                Box(Modifier.fillMaxSize()) {
                    SkjoldApp()
                    // «Vifte»-animasjonen ved kaldstart; første skjerm velges synkront, så appen er klar med en gang.
                    LaunchSplashOverlay()
                }
            }
        }
    }

    override fun onStop() {
        super.onStop()
        WidgetStore.schedule()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        WidgetStore.accept(intent)
        Skjold.graph.deepLinks.handle(intent.data)
    }
}
