package no.skjold.app.screens.auth

import no.kristo.skjold.login.Domene
import no.kristo.skjold.login.PasskeyActivity
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.flow.filterNotNull
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalAutofillManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.session.Session

internal const val PROTOCOL_AUTO = "auto"
internal const val PROTOCOL_HTTPS = "https"
internal const val PROTOCOL_HTTP = "http"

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

/** Navnet i serverbrikken: serverens navn, ellers vertsnavnet, ellers «Skjold». */
internal fun serverDisplayName(infoName: String?, session: Session): String =
    infoName?.takeIf { it.isNotBlank() }
        ?: session.serverName?.takeIf { it.isNotBlank() }
        ?: session.serverUrl?.let { runCatching { Uri.parse(it).host }.getOrNull() }
        ?: "Skjold"

/** Tømmer feilen når teksten i [state] endres (som `.onChange` i iOS). */
@Composable
internal fun ClearErrorOnEdit(state: TextFieldState, clear: () -> Unit) {
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.drop(1).collect { clear() }
    }
}

/**
 * Oppsett, steg 1 (ConnectView i iOS): logoen øverst til venstre, «Koble til serveren din», adressefeltet,
 * «Avanserte valg» (protokoll Auto/HTTPS/HTTP og port) og den hvite «Fortsett».
 */
@Composable
fun ConnectScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val session = graph.session.current
    val focusManager = LocalFocusManager.current
    val address = rememberTextFieldState(session.enteredUrl ?: session.serverUrl.orEmpty())
    val port = rememberTextFieldState()
    var protocol by rememberSaveable { mutableStateOf(PROTOCOL_AUTO) }
    var advanced by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val addressFocus = remember { FocusRequester() }
    val enterAddress = stringResource(R.string.auth_enter_address)

    ClearErrorOnEdit(address) { error = null }

    fun connect() {
        if (busy) return
        val trimmed = address.text.toString().trim()
        if (trimmed.isEmpty()) {
            error = enterAddress
            runCatching { addressFocus.requestFocus() }
            return
        }
        error = null
        busy = true
        focusManager.clearFocus()
        scope.launch {
            try {
                val (_, info) = graph.repo.connect(connectAddress(trimmed, protocol, port.text.toString()))
                if (info.setupRequired) navigator.toSetup() else navigator.toLoginFromConnect()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    val context = LocalContext.current
    var manual by rememberSaveable { mutableStateOf(false) }
    var pendingState by rememberSaveable { mutableStateOf<String?>(null) }
    fun leaveManual() {
        if (!busy) {
            focusManager.clearFocus()
            error = null
            manual = false
        }
    }
    BackHandler(manual) { leaveManual() }
    LaunchedEffect(graph) {
        graph.deepLinks.discovery.filterNotNull().collect { reply ->
            graph.deepLinks.consumeDiscovery()
            if (pendingState == null || reply.state != pendingState || manual || busy) return@collect
            pendingState = null
            if (reply.error == "avbrutt") return@collect
            if (reply.error == "ingen") {
                error = "Ingen Media-server er tilknyttet kontoen. Du kan koble til manuelt."
                return@collect
            }
            val server = discoveredServer(reply.server)
            if (server == null) {
                error = "Ugyldig serveradresse fra Skjold Cloud."
                return@collect
            }
            busy = true
            try {
                val (_, info) = graph.repo.connect(server)
                if (info.setupRequired) navigator.toSetup() else navigator.toLoginFromConnect(cloud = true)
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    OnboardingScaffold(
        top = {
            if (manual) {
                OnboardingBackButton(stringResource(R.string.back)) { leaveManual() }
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SkjoldAccountMark(height = 22.dp, color = Color.Black)
                    Text("S K J O L D", color = Color.White, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
                }
            }
        },
        intro = {
            OnboardingTitle(
                if (manual) stringResource(R.string.auth_connect_title) else "Velkommen til\nSkjold Media",
                if (manual) stringResource(R.string.auth_connect_subtitle) else "Én konto for alle Skjold-tjenestene.",
                Modifier.padding(bottom = 16.dp),
            )
        },
    ) {
        if (!manual) {
            fun startCloud(method: String, domene: String) {
                error = null
                val state = java.util.UUID.randomUUID().toString()
                pendingState = state
                val url = android.net.Uri.parse(discoveryUrl(method, state, domene).toString())
                runCatching { if (!PasskeyActivity.start(context, url, "skjoldmedia://finn")) CustomTabsIntent.Builder().build().launchUrl(context, url) }.onFailure {
                    pendingState = null
                    error = context.getString(R.string.browser_open_failed)
                }
            }
            CloudChoices(busy) { method ->
                val d = Domene.hent(context)
                if (d.isNotEmpty()) startCloud(method, d)
                else Domene.velg(context as? android.app.Activity, "") { valgt ->
                    if (!valgt.isNullOrEmpty()) startCloud(method, valgt)
                }
            }
            androidx.compose.material3.TextButton(onClick = {
                Domene.velg(context as? android.app.Activity, Domene.hent(context)) { }
            }) { Text("Endre Skjold-domene", color = Color.White) }
            OnboardingErrorSlot(error)
            androidx.compose.material3.TextButton(
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
                onClick = { pendingState = null; error = null; manual = true },
            ) { Text("Koble til server manuelt", color = Color.White) }
            return@OnboardingScaffold
        }

        OnboardingFieldBox(isError = error != null) {
            OnboardingTextRow(
                icon = Icons.Rounded.Language,
                state = address,
                placeholder = stringResource(R.string.auth_address_placeholder),
                modifier = Modifier.focusRequester(addressFocus),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go,
                ),
                onKeyboardAction = KeyboardActionHandler { connect() },
                enabled = !busy,
            )
        }

        OnboardingErrorSlot(error)

        OnboardingPrimaryButton(
            stringResource(R.string.continue_action),
            onClick = { connect() },
            loading = busy,
            modifier = Modifier.padding(top = 4.dp),
        )

        OnboardingAdvancedToggle(advanced) {
            focusManager.clearFocus()
            advanced = !advanced
        }

        AnimatedVisibility(
            visible = advanced,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            AdvancedOptions(
                protocol = protocol,
                onProtocol = { protocol = it },
                port = port,
                onGo = { connect() },
            )
        }
    }
}

/** «Avanserte valg»: Protokoll (Auto/HTTPS/HTTP) og Port i én gruppe, med en hjelpetekst under. */
@Composable
private fun AdvancedOptions(protocol: String, onProtocol: (String) -> Unit, port: TextFieldState, onGo: () -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(
            Modifier
                .fillMaxWidth()
                .background(Color.White.copy(alpha = 0.07f), shape)
                .border(1.dp, OnboardingPalette.fieldStroke, shape),
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 18.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(stringResource(R.string.protocol), color = Color.White, fontSize = 17.sp, maxLines = 1, modifier = Modifier.weight(1f))
                Spacer(Modifier.width(12.dp))
                OnboardingSegmented(
                    options = listOf(
                        PROTOCOL_AUTO to stringResource(R.string.protocol_auto),
                        PROTOCOL_HTTPS to "HTTPS",
                        PROTOCOL_HTTP to "HTTP",
                    ),
                    selection = protocol,
                    onSelect = onProtocol,
                )
            }
            OnboardingFieldDivider()
            val portLabel = stringResource(R.string.port)
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .padding(start = 18.dp, end = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(portLabel, color = Color.White, fontSize = 17.sp, modifier = Modifier.weight(1f))
                Spacer(Modifier.width(12.dp))
                TextField(
                    state = port,
                    modifier = Modifier
                        .widthIn(max = 120.dp)
                        .semantics { contentDescription = portLabel },
                    textStyle = TextStyle(fontSize = 17.sp, textAlign = TextAlign.End),
                    placeholder = {
                        Text(
                            stringResource(R.string.protocol_auto),
                            fontSize = 17.sp,
                            textAlign = TextAlign.End,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    },
                    inputTransformation = PortInputTransformation,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Go),
                    onKeyboardAction = KeyboardActionHandler { onGo() },
                    lineLimits = TextFieldLineLimits.SingleLine,
                    colors = onboardingFieldColors(),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp),
                )
            }
        }
        OnboardingFootnote(
            stringResource(
                when (protocol) {
                    PROTOCOL_HTTPS -> R.string.auth_help_https
                    PROTOCOL_HTTP -> R.string.auth_help_http
                    else -> R.string.auth_help_auto
                },
            ),
            Modifier.padding(horizontal = 8.dp),
        )
    }
}

/**
 * Ny server (LoginView i oppsettmodus i iOS): «Opprett administrator», servernavn (valgfritt), brukernavn og passord,
 * «Opprett konto». TMDB-nøkkelen fra før ligger under «Avanserte valg».
 */
@Composable
fun SetupScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val session = graph.session.current
    val focusManager = LocalFocusManager.current
    val autofill = LocalAutofillManager.current
    val serverName = rememberTextFieldState()
    val username = rememberTextFieldState()
    val password = remember { TextFieldState() }
    val tmdbKey = rememberTextFieldState()
    var showPassword by remember { mutableStateOf(false) }
    var advanced by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val serverNameFocus = remember { FocusRequester() }
    val usernameFocus = remember { FocusRequester() }
    val passwordFocus = remember { FocusRequester() }
    val enterUsername = stringResource(R.string.enter_username)
    val enterPassword = stringResource(R.string.enter_password)
    val tooShort = stringResource(R.string.auth_password_too_short)

    ClearErrorOnEdit(username) { error = null }
    ClearErrorOnEdit(password) { error = null }

    // Systemets tilbake går ett steg tilbake: til «Koble til serveren din».
    BackHandler { navigator.toConnect() }

    LaunchedEffect(Unit) {
        delay(450)
        runCatching { serverNameFocus.requestFocus() }
    }

    fun submit() {
        if (busy) return
        val u = username.text.toString()
        val p = password.text.toString()
        if (u.isBlank() || p.isEmpty()) {
            error = if (u.isBlank()) enterUsername else enterPassword
            runCatching { if (u.isBlank()) usernameFocus.requestFocus() else passwordFocus.requestFocus() }
            return
        }
        if (p.length < 4) {
            error = tooShort
            return
        }
        error = null
        busy = true
        focusManager.clearFocus()
        scope.launch {
            try {
                graph.repo.setup(u, p, serverName.text.toString().trim(), tmdbKey.text.toString().trim())
                autofill?.commit()
                // Videre til oppsettveiviseren (server, avspilling, biblioteker …), som på web
                navigator.toSetupWizard()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    OnboardingScaffold(
        warm = true,
        top = {
            OnboardingTopBar(
                onBack = { navigator.toConnect() },
                serverName = serverDisplayName(null, session),
                serverAddress = session.serverUrl,
                onChangeServer = { navigator.toConnect() },
            )
        },
        intro = {
            OnboardingTitle(
                stringResource(R.string.auth_setup_title),
                stringResource(R.string.setup_lead),
                Modifier.padding(bottom = 6.dp),
            )
        },
    ) {
        OnboardingFieldBox(isError = error != null) {
            OnboardingTextRow(
                icon = Icons.Rounded.Dns,
                state = serverName,
                placeholder = stringResource(R.string.auth_server_name_optional),
                modifier = Modifier.focusRequester(serverNameFocus),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
            )
            OnboardingFieldDivider()
            OnboardingTextRow(
                icon = Icons.Rounded.Person,
                state = username,
                placeholder = stringResource(R.string.username),
                modifier = Modifier.focusRequester(usernameFocus),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Text,
                    imeAction = ImeAction.Next,
                ),
                contentType = ContentType.NewUsername,
            )
            OnboardingFieldDivider()
            OnboardingPasswordRow(
                icon = Icons.Rounded.Lock,
                state = password,
                placeholder = stringResource(R.string.password),
                visible = showPassword,
                onToggleVisible = {
                    showPassword = !showPassword
                    runCatching { passwordFocus.requestFocus() }
                },
                modifier = Modifier.focusRequester(passwordFocus),
                keyboardOptions = KeyboardOptions(
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Password,
                    imeAction = ImeAction.Go,
                ),
                onKeyboardAction = KeyboardActionHandler { submit() },
                contentType = ContentType.NewPassword,
            )
        }

        OnboardingErrorSlot(error)

        // Fra før på Android (ikke i iOS): TMDB-nøkkelen kan legges inn med en gang.
        OnboardingAdvancedToggle(advanced) { advanced = !advanced }
        AnimatedVisibility(
            visible = advanced,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OnboardingFieldBox {
                    OnboardingTextRow(
                        icon = Icons.Rounded.Key,
                        state = tmdbKey,
                        placeholder = stringResource(R.string.tmdb_key_optional),
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.None,
                            autoCorrectEnabled = false,
                            keyboardType = KeyboardType.Ascii,
                            imeAction = ImeAction.Go,
                        ),
                        onKeyboardAction = KeyboardActionHandler { submit() },
                    )
                }
                OnboardingFootnote(stringResource(R.string.tmdb_key_help), Modifier.padding(horizontal = 8.dp))
            }
        }

        OnboardingPrimaryButton(
            stringResource(R.string.create_account),
            onClick = { submit() },
            loading = busy,
            modifier = Modifier.padding(top = 4.dp),
        )

        OnboardingFootnote(
            stringResource(R.string.auth_setup_footer),
            Modifier
                .fillMaxWidth()
                .padding(top = 2.dp),
            textAlign = TextAlign.Center,
        )
    }
}
