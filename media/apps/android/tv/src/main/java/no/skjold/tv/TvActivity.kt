package no.skjold.tv

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import no.skjold.tv.ui.LaunchSplashOverlay
import no.skjold.tv.ui.SkjoldTvTheme

class TvActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            SkjoldTvTheme {
                Box(Modifier.fillMaxSize()) {
                    TvApp()
                    // «Vifte»-animasjonen ved kaldstart; første skjerm velges synkront, så appen er klar med en gang.
                    LaunchSplashOverlay()
                }
            }
        }
    }
}
