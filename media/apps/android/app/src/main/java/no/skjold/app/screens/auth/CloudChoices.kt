package no.skjold.app.screens.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.QrCode
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import no.skjold.app.R
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal fun discoveryUrl(method: String, state: String, domene: String) =
    "https://hjem.$domene/finn-tjeneste".toHttpUrl().newBuilder()
        .addQueryParameter("tjeneste", "media")
        .addQueryParameter("redirect_uri", "skjoldmedia://finn")
        .addQueryParameter("state", state)
        .apply { if (method != "skjold") addQueryParameter("login_hint", method) }
        .build()

internal fun discoveredServer(server: String?): String? {
    val url = server?.toHttpUrlOrNull() ?: return null
    if (!url.isHttps || url.username.isNotEmpty() || url.password.isNotEmpty() ||
        url.query != null || url.fragment != null) return null
    return url.toString().trimEnd('/')
}

@Composable
internal fun CloudChoices(busy: Boolean, choose: (String) -> Unit) {
    SkjoldLoginButton(stringResource(R.string.login_with_skjold), { choose("skjold") }, loading = busy, enabled = !busy)
    OnboardingOrDivider("eller logg inn med")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(
            Triple("passkey", "Passkey", Icons.Rounded.Key),
            Triple("qr", "QR-kode", Icons.Rounded.QrCode),
            Triple("passord", "Passord", Icons.Rounded.Lock),
        ).forEach { (method, label, icon) ->
            Surface(
                onClick = { choose(method) }, enabled = !busy,
                modifier = Modifier.weight(1f).heightIn(min = 78.dp),
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, Color.White.copy(alpha = .24f)),
                color = Color(0x88192D32), contentColor = Color.White,
            ) {
                Column(
                    Modifier.padding(vertical = 10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
                ) {
                    Icon(icon, null)
                    Text(label, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
    TextButton(onClick = { choose("reset") }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
        Text("Glemt passordet?", color = Color(0xFFF0C46A))
    }
}
