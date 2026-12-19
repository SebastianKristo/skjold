package no.skjold.app.screens.auth

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.QrCode
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalAutofillManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.auth.DeviceCode
import no.skjold.core.auth.DeviceLoginState
import no.skjold.core.model.SystemInfo
import retrofit2.HttpException

private const val MODE_PASSWORD = "password"
private const val MODE_CODE = "code"

/**
 * Oppsett, steg 2 (LoginView i iOS): rund tilbakeknapp og serverbrikke øverst, «Logg inn» med brukernavn og passord,
 * og under «eller» de andre valgene når serveren har dem: «Logg inn med kode», «Logg inn med passkey» og «Logg inn med
 * Skjold» (Chrome Custom Tab → `skjold://auth?code=…` → /api/auth/exchange).
 */
@Composable
fun LoginScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val context = LocalContext.current
    val session = graph.session.current
    val scope = rememberCoroutineScope()
    val focusManager = LocalFocusManager.current
    val autofill = LocalAutofillManager.current
    var info by remember { mutableStateOf<SystemInfo?>(null) }
    var chosenMode by rememberSaveable { mutableStateOf(MODE_PASSWORD) }
    val username = rememberTextFieldState()
    val password = remember { TextFieldState() }
    var showPassword by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var altError by remember { mutableStateOf<String?>(null) }
    // Passkey/Skjold: hvilken knapp som viser lasteindikatoren mens koden fra nettleseren veksles inn.
    var webMethod by rememberSaveable { mutableStateOf<String?>(null) }
    var exchanging by remember { mutableStateOf(false) }
    val usernameFocus = remember { FocusRequester() }
    val passwordFocus = remember { FocusRequester() }

    val enterUsername = stringResource(R.string.enter_username)
    val enterPassword = stringResource(R.string.enter_password)
    val wrongCredentials = stringResource(R.string.auth_wrong_credentials)
    val notAccepted = stringResource(R.string.auth_not_accepted)
    val browserFailed = stringResource(R.string.browser_open_failed)
    val browserNoCode = stringResource(R.string.browser_no_code)

    LaunchedEffect(Unit) { info = runCatching { graph.repo.systemInfo() }.getOrNull() }

    // Passkey / Skjold-ID kom tilbake gjennom skjold://auth.
    LaunchedEffect(Unit) {
        graph.deepLinks.authResult.filterNotNull().collect { callback ->
            graph.deepLinks.consumeAuthResult()
            // Bare svar på en innlogging vi selv startet i nettleseren. Ellers kan en lenke fra en nettside eller en
            // annen app logge enheten inn på en fremmed konto (skjold://auth?code=…).
            if (webMethod == null) return@collect
            val code = callback.code
            if (code == null) {
                webMethod = null
                altError = callback.error?.let { if (it.contains(' ')) it else context.getString(R.string.browser_error, it) }
                    ?: browserNoCode
                return@collect
            }
            exchanging = true
            try {
                graph.repo.exchange(code)
                navigator.toHome()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                altError = if (e is HttpException && e.code() == 401) notAccepted else e.userMessage()
            } finally {
                exchanging = false
                webMethod = null
            }
        }
    }

    ClearErrorOnEdit(username) { error = null }
    ClearErrorOnEdit(password) { error = null }

    val auth = info?.auth
    val showCode = auth?.deviceLogin == true
    // Koblet til Skjold Cloud: den universelle Skjold-passkeyen; ellers serverens egne passkeys.
    val showPasskey = auth?.passkeys == true || auth?.skjoldId?.let { it.enabled && it.passkey } == true
    val showSkjold = auth?.skjoldId?.enabled == true
    val mode = if (chosenMode == MODE_CODE && showCode) MODE_CODE else MODE_PASSWORD

    // Tilbake (knappen, systemets tilbakeknapp og -gest): fra kode til passord, ellers til «Koble til serveren din».
    fun goBack() {
        if (mode == MODE_CODE) chosenMode = MODE_PASSWORD else navigator.toConnect()
    }
    BackHandler { goBack() }

    LaunchedEffect(Unit) {
        delay(450)
        if (mode == MODE_PASSWORD) runCatching { usernameFocus.requestFocus() }
    }

    fun login() {
        if (busy) return
        val u = username.text.toString()
        val p = password.text.toString()
        if (u.isBlank() || p.isEmpty()) {
            error = if (u.isBlank()) enterUsername else enterPassword
            runCatching { if (u.isBlank()) usernameFocus.requestFocus() else passwordFocus.requestFocus() }
            return
        }
        error = null
        busy = true
        focusManager.clearFocus()
        scope.launch {
            try {
                graph.repo.login(u, p)
                // Tilbyr å lagre brukernavn og passord i autofyll-tjenesten.
                autofill?.commit()
                navigator.toHome()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = if (e is HttpException && e.code() == 401) wrongCredentials else e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    fun openBrowser(method: String) {
        if (webMethod != null && exchanging || busy) return
        altError = null
        val universal = info?.auth?.skjoldId?.let { it.enabled && it.passkey } == true
        val url = graph.repo.webSignInUrl(method, universal) ?: return
        val uri = Uri.parse(url)
        val opened = runCatching {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, uri)
        }.isSuccess || runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
        }.isSuccess
        if (opened) webMethod = method else altError = browserFailed
    }

    OnboardingScaffold(
        warm = true,
        top = {
            OnboardingTopBar(
                onBack = { goBack() },
                serverName = serverDisplayName(info?.name, session),
                serverAddress = session.serverUrl,
                onChangeServer = { navigator.toConnect() },
            )
        },
    ) {
        AnimatedContent(
            targetState = mode,
            transitionSpec = { fadeIn() togetherWith fadeOut() },
            label = "loginMode",
        ) { current ->
            if (current == MODE_CODE) {
                CodeLoginPanel(
                    onUsePassword = { chosenMode = MODE_PASSWORD },
                    onSignedIn = { navigator.toHome() },
                )
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OnboardingTitle(
                        stringResource(R.string.login_title),
                        stringResource(R.string.login_subtitle),
                        Modifier.padding(bottom = 6.dp),
                    )

                    OnboardingFieldBox(isError = error != null) {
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
                            contentType = ContentType.Username,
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
                            onKeyboardAction = KeyboardActionHandler { login() },
                            contentType = ContentType.Password,
                        )
                    }

                    OnboardingErrorSlot(error)

                    OnboardingPrimaryButton(
                        stringResource(R.string.log_in),
                        onClick = { login() },
                        loading = busy,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    if (showCode || showPasskey || showSkjold) {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.padding(top = 4.dp),
                        ) {
                            OnboardingOrDivider(stringResource(R.string.or))
                            if (showCode) {
                                OnboardingSecondaryButton(
                                    stringResource(R.string.login_with_code),
                                    Icons.Rounded.QrCode,
                                    onClick = {
                                        altError = null
                                        chosenMode = MODE_CODE
                                    },
                                )
                            }
                            if (showPasskey) {
                                OnboardingSecondaryButton(
                                    stringResource(R.string.login_with_passkey),
                                    Icons.Rounded.Key,
                                    onClick = { openBrowser("passkey") },
                                    loading = exchanging && webMethod == "passkey",
                                )
                            }
                            if (showSkjold) {
                                // Den felles knappen med Skjold-kontomerket, sekundær her fordi «Logg inn» er hovedknappen
                                SkjoldLoginButton(
                                    stringResource(R.string.login_with_skjold),
                                    onClick = { openBrowser("skjold") },
                                    variant = SkjoldButtonVariant.Primary,
                                    loading = exchanging && webMethod != "passkey",
                                )
                                FjordValg { openBrowser(it) }
                            }
                            OnboardingErrorSlot(altError)
                        }
                    } else if (altError != null) {
                        // Svar fra nettleseren selv om knappene er borte (serveren skrudde dem av imens).
                        OnboardingErrorRow(altError.orEmpty())
                    }

                    OnboardingFootnote(
                        stringResource(R.string.forgot_password),
                        Modifier
                            .fillMaxWidth()
                            .padding(top = 2.dp),
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
}

/**
 * «Logg inn med kode» (DeviceCodeLoginPanel i iOS): tittel, QR-koden og den store koden med nedtelling, status mens
 * appen venter på at en innlogget enhet godkjenner, «Lag ny kode» og «Logg inn med passord».
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun CodeLoginPanel(onUsePassword: () -> Unit, onSignedIn: () -> Unit) {
    val graph = Skjold.graph
    val signedIn by rememberUpdatedState(onSignedIn)
    var attempt by remember { mutableIntStateOf(0) }
    var state by remember { mutableStateOf<DeviceLoginState>(DeviceLoginState.Starting) }
    var waiting by remember { mutableStateOf<DeviceLoginState.Waiting?>(null) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(attempt) {
        waiting = null
        graph.repo.deviceLogin().collect {
            state = it
            if (it is DeviceLoginState.Waiting) waiting = it
            if (it is DeviceLoginState.SignedIn) signedIn()
        }
    }
    LaunchedEffect(state) {
        while (state is DeviceLoginState.Waiting) {
            now = System.currentTimeMillis()
            delay(1000)
        }
    }
    val qr = remember(waiting?.qrUrl) { waiting?.qrUrl?.let { DeviceCode.qrBitmap(it) } }
    val address = waiting?.linkAddress ?: DeviceCode.linkAddress("", graph.session.current.serverUrl)
    val current = state
    val dimmed = current is DeviceLoginState.Expired || current is DeviceLoginState.Denied
    val needsNewCode = dimmed || current is DeviceLoginState.Failed

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        OnboardingTitle(
            stringResource(R.string.auth_code_title),
            stringResource(R.string.code_login_subtitle, address),
            Modifier.padding(bottom = 4.dp),
        )

        // QR-koden og koden ved siden av hverandre når det er plass (ViewThatFits i iOS), ellers under hverandre.
        BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
            val qrCard: @Composable () -> Unit = { QrCard(qr, 140.dp, stringResource(R.string.qr_code_description)) }
            val code: @Composable () -> Unit = { CodeColumn(waiting, current, now, dimmed) }
            if (maxWidth >= 340.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    qrCard()
                    Spacer(Modifier.width(24.dp))
                    code()
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    qrCard()
                    code()
                }
            }
        }

        when (current) {
            DeviceLoginState.Starting -> StatusRow(stringResource(R.string.code_fetching))
            is DeviceLoginState.Waiting -> StatusRow(stringResource(R.string.code_waiting))
            DeviceLoginState.Approving, is DeviceLoginState.SignedIn -> StatusRow(stringResource(R.string.code_approved))
            else -> Unit
        }

        when (current) {
            DeviceLoginState.Expired -> OnboardingErrorRow(stringResource(R.string.code_expired))
            DeviceLoginState.Denied -> OnboardingErrorRow(stringResource(R.string.code_denied))
            is DeviceLoginState.Failed -> OnboardingErrorRow(current.message)
            else -> Unit
        }

        if (needsNewCode) {
            OnboardingPrimaryButton(
                stringResource(R.string.new_code),
                onClick = { attempt++ },
                modifier = Modifier.padding(top = 4.dp),
            )
        }
        OnboardingSecondaryButton(stringResource(R.string.login_with_password), Icons.Rounded.Key, onClick = onUsePassword)
    }
}

/** «Koden din», den store koden (34 sp, tung, fast bredde) og «Utløper om m:ss». */
@Composable
private fun CodeColumn(waiting: DeviceLoginState.Waiting?, current: DeviceLoginState, now: Long, dimmed: Boolean) {
    val code = waiting?.displayCode
    val spoken = if (code.isNullOrEmpty()) {
        stringResource(R.string.auth_code_fetching)
    } else {
        stringResource(R.string.auth_code_spoken, code.toList().joinToString(" "))
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.your_code), color = OnboardingPalette.tertiary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Text(
            if (code.isNullOrEmpty()) "–––-–––" else code,
            color = if (dimmed || code.isNullOrEmpty()) OnboardingPalette.tertiary else Color.White,
            fontSize = 34.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 2.sp,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.semantics { contentDescription = spoken },
        )
        if (current is DeviceLoginState.Waiting && waiting != null) {
            Text(
                stringResource(R.string.code_expires_in, formatCountdown(waiting.expiresAtMillis - now)),
                color = OnboardingPalette.secondary,
                fontSize = 16.sp,
                fontFamily = FontFamily.Monospace,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun StatusRow(text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 6.dp)) {
        LoadingIndicator(color = Color.White, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, color = OnboardingPalette.secondary, fontSize = 17.sp, fontWeight = FontWeight.Medium)
    }
}


@androidx.compose.runtime.Composable
private fun FjordValg(velg: (String) -> Unit) {
    val apen = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    androidx.compose.foundation.layout.Box {
        androidx.compose.material3.TextButton(onClick = { apen.value = true }) {
            androidx.compose.material3.Text("Flere valg for Skjold-konto")
        }
        androidx.compose.material3.DropdownMenu(expanded = apen.value, onDismissRequest = { apen.value = false }) {
            listOf("passkey" to "Passkey", "qr" to "QR-kode", "passord" to "Passord", "reset" to "Glemt Skjold-passordet?").forEach { (id, navn) ->
                androidx.compose.material3.DropdownMenuItem(
                    text = { androidx.compose.material3.Text(navn) },
                    onClick = { apen.value = false; velg(id) },
                )
            }
        }
    }
}
