package no.skjold.app.screens.auth

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Numbers
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage

private const val PROTOCOL_AUTO = "auto"
private const val PROTOCOL_HTTPS = "https"
private const val PROTOCOL_HTTP = "http"

/**
 * Adressen som sendes til SkjoldRepository.connect, ut fra feltet og «Avanserte valg».
 * Auto: som skrevet (repoet prøver selv port 7979, HTTPS og HTTP). HTTPS/HTTP: den protokollen, også om feltet hadde
 * en annen. En port i «Avanserte valg» brukes når adressen ikke har en fra før.
 */
internal fun connectAddress(input: String, protocol: String, port: String): String {
    var raw = input.trim().trimEnd('/')
    if (raw.isEmpty()) return raw
    val scheme = when {
        raw.startsWith("https://", ignoreCase = true) -> PROTOCOL_HTTPS
        raw.startsWith("http://", ignoreCase = true) -> PROTOCOL_HTTP
        else -> null
    }
    raw = raw.substringAfter("://")
    val host = raw.substringBefore('/')
    val rest = raw.removePrefix(host)
    val p = port.trim().takeIf { it.isNotEmpty() && it.all(Char::isDigit) }
    val hostWithPort = if (p != null && !host.contains(':')) "$host:$p" else host
    val chosen = if (protocol == PROTOCOL_AUTO) scheme else protocol
    return (if (chosen != null) "$chosen://" else "") + hostWithPort + rest
}

/** «Finn serveren din»: adressefeltet, «Avanserte valg» (protokoll og port) og «Fortsett». */
@Composable
fun ConnectScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val session = graph.session.current
    var address by rememberSaveable { mutableStateOf(session.enteredUrl ?: session.serverUrl.orEmpty()) }
    var protocol by rememberSaveable { mutableStateOf(PROTOCOL_AUTO) }
    var port by rememberSaveable { mutableStateOf("") }
    var advanced by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val enterAddress = stringResource(R.string.enter_server_address)

    fun connect() {
        if (busy) return
        if (address.isBlank()) {
            error = enterAddress
            return
        }
        busy = true
        error = null
        scope.launch {
            try {
                val (_, info) = graph.repo.connect(connectAddress(address, protocol, port))
                if (info.setupRequired) navigator.toSetup() else navigator.toLoginFromConnect()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    RadarScaffold {
        RadarTitle(stringResource(R.string.find_server_title), stringResource(R.string.find_server_lead))
        RadarField(
            icon = Icons.Rounded.Dns,
            value = address,
            onValueChange = {
                address = it
                error = null
            },
            placeholder = stringResource(R.string.server_address_hint),
            isError = error != null,
            keyboardType = KeyboardType.Uri,
            imeAction = ImeAction.Go,
            onAction = { connect() },
        )
        Text(stringResource(R.string.connect_help), color = RadarPalette.faint, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(horizontal = 4.dp))
        error?.let { RadarError(it) }

        // «Avanserte valg»: protokoll (Auto/HTTPS/HTTP) og port
        Row(
            Modifier
                .trykkbar(onClick = { advanced = !advanced })
                .padding(horizontal = 4.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.advanced_options), color = RadarPalette.dim, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(4.dp))
            Icon(if (advanced) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown, contentDescription = null, tint = RadarPalette.dim, modifier = Modifier.size(20.dp))
        }
        AnimatedVisibility(advanced) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(stringResource(R.string.protocol), color = RadarPalette.faint, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    listOf(PROTOCOL_AUTO to stringResource(R.string.protocol_auto), PROTOCOL_HTTPS to "HTTPS", PROTOCOL_HTTP to "HTTP").forEach { (id, label) ->
                        RadarChoice(label, protocol == id, Modifier.weight(1f)) { protocol = id }
                    }
                }
                RadarField(
                    icon = Icons.Rounded.Numbers,
                    value = port,
                    onValueChange = { v -> port = v.filter(Char::isDigit).take(5) },
                    placeholder = "${stringResource(R.string.port)} (${stringResource(R.string.port_hint)})",
                    keyboardType = KeyboardType.Number,
                    imeAction = ImeAction.Go,
                    onAction = { connect() },
                )
                Text(stringResource(R.string.advanced_help), color = RadarPalette.faint, fontSize = 12.sp, lineHeight = 17.sp, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        RadarPrimaryButton(stringResource(R.string.continue_action), onClick = { connect() }, loading = busy, enabled = address.isNotBlank())
    }
}

// LoginScreen (Skjold, passkey, brukernavn og passord, «Logg inn med kode») ligger i LoginScreen.kt.

/** Ny server: den første kontoen blir administrator. */
@Composable
fun SetupScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val session = graph.session.current
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var serverName by rememberSaveable { mutableStateOf("Skjold") }
    var tmdbKey by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val mismatch = stringResource(R.string.password_mismatch)

    fun submit() {
        if (busy || username.isBlank() || password.length < 4 || confirm.isEmpty()) return
        if (password != confirm) {
            error = mismatch
            return
        }
        busy = true
        error = null
        scope.launch {
            try {
                graph.repo.setup(username, password, serverName, tmdbKey)
                navigator.toHome()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    RadarScaffold(onBack = { navigator.toConnect() }, backLabel = stringResource(R.string.back), largeRings = false) {
        RadarTitle(stringResource(R.string.setup_title), stringResource(R.string.setup_lead))
        session.serverUrl?.let { url ->
            RadarServerChip(url, null, stringResource(R.string.change_short), stringResource(R.string.change_server)) { navigator.toConnect() }
        }
        RadarField(Icons.Rounded.Badge, serverName, { serverName = it }, stringResource(R.string.server_name))
        RadarField(Icons.Rounded.Person, username, { username = it; error = null }, stringResource(R.string.admin_username))
        RadarField(Icons.Rounded.Lock, password, { password = it; error = null }, stringResource(R.string.password), password = true)
        RadarField(Icons.Rounded.Lock, confirm, { confirm = it; error = null }, stringResource(R.string.confirm_password), password = true, isError = error == mismatch)
        RadarField(Icons.Rounded.Key, tmdbKey, { tmdbKey = it }, stringResource(R.string.tmdb_key_optional), imeAction = ImeAction.Done, onAction = { submit() })
        Text(stringResource(R.string.tmdb_key_help), color = RadarPalette.faint, fontSize = 12.sp, lineHeight = 17.sp, modifier = Modifier.padding(horizontal = 4.dp))
        error?.let { RadarError(it) }
        RadarPrimaryButton(
            stringResource(R.string.create_account),
            onClick = { submit() },
            loading = busy,
            enabled = username.isNotBlank() && password.length >= 4 && confirm.isNotEmpty(),
        )
    }
}
