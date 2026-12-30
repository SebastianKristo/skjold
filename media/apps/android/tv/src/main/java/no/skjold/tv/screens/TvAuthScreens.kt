package no.skjold.tv.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.QrCode
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Smartphone
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.auth.DeviceCode
import no.skjold.core.auth.DeviceLoginState
import no.skjold.core.model.SystemInfo
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.rememberReducedMotion
import no.skjold.tv.ui.tvGlass
import no.skjold.tv.ui.tvSora

// Oppsett og innlogging som på Apple TV (TVOnboardingViews.swift) og etter regel 3: svart bakgrunn med pustende glød
// øverst (indigo til venstre, Skjold-gul til høyre, varmere på innlogging), SKJOLD-merket øverst til venstre, stor tung
// tittel, to kolonner styrt med fjernkontrollen, felt med ikon foran, rød ramme og rød feillinje med ⓘ, «Avanserte
// valg» (protokoll Auto/HTTPS/HTTP og port), hvit kapselknapp, serverbrikke øverst til høyre på innloggingen og
// «Glemt passordet? Spør administratoren av serveren.»

private object Onboarding {
    val title = 38.sp
    val lead = 17.sp
    val body = 15.5.sp
    val small = 14.5.sp
    val columnSpacing = 55.dp
}

// ------------------------------------------------------------------ bakgrunn og ramme

/** Felles glød (regel 3): svart, indigo fra venstre og Skjold-gul fra høyre (en rød tone midt på når [warm]). */
internal fun Modifier.tvOnboardingGlow(warm: Boolean, breathe: Float = 0f): Modifier = this
    .background(Color.Black)
    .drawBehind {
        val m = maxOf(size.width, size.height)
        drawRect(
            Brush.radialGradient(
                listOf(Color(0xFF1C339E).copy(alpha = 0.95f), Color.Transparent),
                center = Offset(-0.05f * size.width, 0.08f * size.height),
                radius = m * (0.55f + 0.07f * breathe),
            ),
        )
        drawRect(
            Brush.radialGradient(
                listOf(Color(0xFFDB7A0D).copy(alpha = if (warm) 0.55f else 0.42f), Color.Transparent),
                center = Offset(1.05f * size.width, 0f),
                radius = m * (0.55f - 0.07f * breathe),
            ),
        )
        if (warm) {
            drawRect(
                Brush.radialGradient(
                    listOf(Color(0xFF8C0D1F).copy(alpha = 0.55f), Color.Transparent),
                    center = Offset(0.5f * size.width, 0.14f * size.height),
                    radius = m * 0.38f,
                ),
            )
        }
        drawRect(Brush.verticalGradient(0f to Color.Transparent, 0.22f to Color.Transparent, 0.58f to Color.Black))
    }

/** Gløden puster sakte (7 s fram og tilbake), stille når animasjoner er slått av. */
@Composable
private fun rememberBreath(): Float {
    if (rememberReducedMotion()) return 0f
    val t = rememberInfiniteTransition(label = "breathe")
    val v by t.animateFloat(0f, 1f, infiniteRepeatable(tween(7_000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "breathe-v")
    return v
}

/** SKJOLD-merket: Vifte-logoen og ordmerket i Sora SemiBold. */
@Composable
private fun BrandWordmark(height: Float = 23f) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.ic_skjold_logo), contentDescription = "Skjold Media", modifier = Modifier.size((height * 1.2f).dp))
        Spacer(Modifier.width((height * 0.32f).dp))
        Text("SKJOLD", style = TextStyle(fontFamily = TvSora, fontSize = (height * 1.05f).sp, fontWeight = FontWeight.SemiBold, letterSpacing = (height * 0.05f).sp), color = Color.White, maxLines = 1)
    }
}

/** Fullskjerm: glød, merket øverst til venstre, [trailing] øverst til høyre og innholdet midt under. */
@Composable
private fun TvOnboardingScaffold(warm: Boolean = false, trailing: @Composable () -> Unit = {}, content: @Composable BoxScope.() -> Unit) {
    val breath = rememberBreath()
    Box(Modifier.fillMaxSize().tvOnboardingGlow(warm, breath)) {
        Column(Modifier.fillMaxSize().padding(start = 60.dp, end = 60.dp, top = 30.dp, bottom = 30.dp)) {
            Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
                BrandWordmark()
                Spacer(Modifier.weight(1f))
                trailing()
            }
            Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center, content = content)
        }
    }
}

/** Stor tung tittel og ingress til venstre. */
@Composable
private fun TvOnboardingHeading(title: String, lead: String) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(title, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.title, lineHeight = 44.sp, fontWeight = FontWeight.Bold, letterSpacing = (-1).sp), color = Color.White)
        Text(lead, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.lead, fontWeight = FontWeight.Medium), color = TvColors.onboardingSecondary)
    }
}

/** Serveren TV-en snakker med (øverst til høyre). Ikke fokuserbar – «Bytt server» er en knapp. */
@Composable
private fun TvServerChip() {
    val name = Skjold.graph.session.current.serverName ?: Skjold.graph.session.current.serverUrl?.substringAfter("://")?.substringBefore('/') ?: "Skjold"
    Row(
        Modifier
            .tvGlass(CircleShape, tint = Color(0x4D8C3819))
            .padding(start = 5.dp, end = 14.dp, top = 5.dp, bottom = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(painterResource(R.drawable.ic_skjold_logo), contentDescription = null, modifier = Modifier.size(24.dp).clip(RoundedCornerShape(6.dp)))
        Spacer(Modifier.width(8.dp))
        Text(name, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold), color = Color.White, maxLines = 1)
    }
}

/** Rød feillinje med ⓘ. */
@Composable
private fun TvOnboardingError(message: String?) {
    AnimatedVisibility(message != null, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TvIcon(Icons.Outlined.Info, TvColors.errorRed, Modifier.size(15.dp))
            Spacer(Modifier.width(7.dp))
            Text(message.orEmpty(), style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.Medium), color = TvColors.errorRed)
        }
    }
}

/** Gruppe med store felt: glassboks, rød ramme og rødt skjær ved feil. */
@Composable
private fun TvFieldBox(isError: Boolean, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(20.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .background(if (isError) TvColors.errorRed.copy(alpha = 0.08f) else TvColors.fieldFill, shape)
            .tvGlass(shape, stroke = false)
            .border(1.dp, if (isError) TvColors.errorRed.copy(alpha = 0.75f) else TvColors.fieldStroke, shape)
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        content = content,
    )
}

/** Ett felt: ikonet foran, så teksten i stor skrift. Feltet i fokus får en lys flate. */
@Composable
private fun TvFieldRow(
    icon: ImageVector,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    password: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onDone: () -> Unit = {},
) {
    var focused by remember { mutableStateOf(false) }
    val style = TextStyle(fontFamily = TvSora, fontSize = 17.sp, color = Color.White)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (focused) Color.White.copy(alpha = 0.12f) else Color.Transparent)
            .padding(horizontal = 8.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(24.dp), contentAlignment = Alignment.Center) { TvIcon(icon, TvColors.onboardingSecondary, Modifier.size(17.dp)) }
        Spacer(Modifier.width(12.dp))
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = style,
            cursorBrush = SolidColor(TvColors.accentLight),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboardType, imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone() }, onGo = { onDone() }),
            modifier = modifier.weight(1f).onFocusChanged { focused = it.isFocused },
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty()) Text(placeholder, style = style, color = TvColors.onboardingTertiary, maxLines = 1)
                    inner()
                }
            },
        )
    }
}

/**
 * Kapselknapp for oppsettet (TVOnboardingButtonStyle): [primary] er den hvite hovedknappen; ellers glass som blir
 * hvit i fokus. Begge løftes og får myk skygge i fokus.
 */
@Composable
private fun TvOnboardingButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    primary: Boolean = false,
    fullWidth: Boolean = false,
    enabled: Boolean = true,
) {
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.height(43.dp).then(if (fullWidth) Modifier.fillMaxWidth() else Modifier),
        enabled = enabled,
        glass = !primary,
        glassTint = Color.White.copy(alpha = 0.10f),
        fill = if (primary) Color.White.copy(alpha = 0.88f) else Color.Transparent,
        contentColor = if (primary) Color.Black else Color.White,
    ) { _ ->
        Row(Modifier.align(Alignment.Center).padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                TvIcon(icon, LocalContentColor.current, Modifier.size(16.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.body, fontWeight = FontWeight.SemiBold), color = LocalContentColor.current, maxLines = 1)
        }
    }
}

/** Tre punkter som pulserer rolig (venter). */
@Composable
private fun TvWaitingDots(color: Color) {
    val reduced = rememberReducedMotion()
    val t = rememberInfiniteTransition(label = "dots")
    val phase by t.animateFloat(0f, (2 * Math.PI).toFloat(), infiniteRepeatable(tween(1_960, easing = androidx.compose.animation.core.LinearEasing)), label = "dots-phase")
    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        repeat(3) { i ->
            val p = if (reduced) 0.5f else ((kotlin.math.sin(phase - i * 0.75f) + 1f) / 2f)
            Box(
                Modifier
                    .size(7.dp)
                    .graphicsLayer {
                        alpha = 0.25f + 0.75f * p
                        scaleX = 0.8f + 0.2f * p
                        scaleY = 0.8f + 0.2f * p
                    }
                    .clip(CircleShape)
                    .background(color),
            )
        }
    }
}

// ------------------------------------------------------------------ velg server

private enum class ConnectProtocol(val label: String) { Auto("Auto"), Https("HTTPS"), Http("HTTP") }

private fun helpText(proto: ConnectProtocol): String = when (proto) {
    ConnectProtocol.Auto -> "Auto prøver HTTPS først, så HTTP, og deretter Skjolds port 7979."
    ConnectProtocol.Https -> "Bruk HTTPS for adressen fra Cloudflare Tunnel eller en annen omvendt proxy."
    ConnectProtocol.Http -> "HTTP passer for hjemmenettet. Uten port prøves både standardporten og 7979."
}

/** Adressene som skal prøves for valgt protokoll og port. */
private fun connectInputs(address: String, proto: ConnectProtocol, port: Int?): List<String> {
    val raw = address.trim().trimEnd('/')
    val host = raw.removePrefix("https://").removePrefix("http://")
    val withPort = if (port != null && !host.substringBefore('/').contains(':')) host.substringBefore('/') + ":$port" + host.removePrefix(host.substringBefore('/')) else host
    return when (proto) {
        ConnectProtocol.Https -> listOf("https://$withPort")
        ConnectProtocol.Http -> if (port == null && !host.substringBefore('/').contains(':')) listOf("http://$host", "http://${host.substringBefore('/')}:7979${host.removePrefix(host.substringBefore('/'))}") else listOf("http://$withPort")
        ConnectProtocol.Auto -> listOf(if (raw.startsWith("http")) raw else withPort)
    }
}

/** «Koble til serveren din»: sist brukte server som en stor flis, adressefeltet og «Avanserte valg» (TVConnectView). */
@Composable
fun TvConnectScreen(navigator: TvNavigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val saved = graph.session.current.serverUrl
    var address by remember { mutableStateOf(saved?.substringAfter("://")?.trimEnd('/').orEmpty()) }
    var proto by remember { mutableStateOf(ConnectProtocol.Auto) }
    var port by remember { mutableStateOf("") }
    var advanced by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val addressFocus = remember { FocusRequester() }
    val savedFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        delay(350)
        runCatching { if (saved != null) savedFocus.requestFocus() else addressFocus.requestFocus() }
    }

    fun onConnected(info: SystemInfo) {
        if (info.setupRequired) navigator.toSetup() else navigator.toLoginFromConnect()
    }
    fun connect(inputs: List<String>, id: String) {
        if (busy != null) return
        busy = id
        error = null
        scope.launch {
            var last: Throwable? = null
            for (input in inputs) {
                try {
                    val (_, info) = graph.repo.connect(input)
                    busy = null
                    onConnected(info)
                    return@launch
                } catch (e: Throwable) {
                    if (e is kotlinx.coroutines.CancellationException) throw e
                    last = e
                }
            }
            error = last?.userMessage() ?: "Fant ingen server på adressen."
            busy = null
        }
    }
    fun submit() {
        if (address.isBlank()) {
            error = "Skriv inn en serveradresse."
            runCatching { addressFocus.requestFocus() }
            return
        }
        connect(connectInputs(address, proto, port.toIntOrNull()), "address")
    }

    TvOnboardingScaffold {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Onboarding.columnSpacing)) {
            Column(Modifier.weight(1f)) {
                TvOnboardingHeading("Koble til\nserveren din", "Velg Skjold-serveren din, eller skriv inn adressen du bruker for Skjold.")
                Spacer(Modifier.height(20.dp))
                Text(helpText(proto), style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small), color = TvColors.onboardingTertiary)
                Spacer(Modifier.height(10.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TvIcon(Icons.Rounded.Smartphone, TvColors.onboardingTertiary, Modifier.size(15.dp))
                    Spacer(Modifier.width(7.dp))
                    Text("Du kan skrive med Google TV-appen på mobilen når TV-en ber om tekst.", style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small), color = TvColors.onboardingTertiary)
                }
            }
            Column(Modifier.width(410.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                if (saved != null) {
                    Text("Servere", style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold), color = TvColors.onboardingTertiary)
                    TvFocusSurface(
                        onClick = { connect(listOf(saved), "saved") },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).focusRequester(savedFocus),
                        shape = RoundedCornerShape(15.dp),
                        focusedScale = 1.04f,
                        glass = true,
                        enabled = busy == null,
                    ) { _ ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            TvIcon(Icons.Rounded.History, LocalContentColor.current, Modifier.size(17.dp))
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(graph.session.current.serverName ?: saved.substringAfter("://").substringBefore('/'), style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.body, fontWeight = FontWeight.SemiBold), color = LocalContentColor.current, maxLines = 1)
                                Text("Sist brukt · " + saved.substringAfter("://").substringBefore('/'), style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small), color = LocalContentColor.current.copy(alpha = 0.7f), maxLines = 1)
                            }
                            if (busy == "saved") {
                                TvWaitingDots(LocalContentColor.current)
                            } else {
                                TvIcon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, LocalContentColor.current.copy(alpha = 0.6f), Modifier.size(16.dp))
                            }
                        }
                    }
                }
                TvFieldBox(isError = error != null) {
                    TvFieldRow(
                        Icons.Rounded.Language, address, { address = it; error = null }, "media.eksempel.no",
                        modifier = Modifier.focusRequester(addressFocus),
                        keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, onDone = { submit() },
                    )
                    AnimatedVisibility(advanced, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
                        Column(Modifier.padding(horizontal = 8.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                            Box(Modifier.fillMaxWidth().height(1.dp).background(TvColors.fieldStroke))
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                Text("Protokoll", style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold), color = TvColors.onboardingSecondary, modifier = Modifier.width(90.dp))
                                ConnectProtocol.entries.forEach { p ->
                                    TvPillButton(p.label, selected = p == proto, onClick = { proto = p }, fontSize = 13.5.sp)
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Port", style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold), color = TvColors.onboardingSecondary, modifier = Modifier.width(90.dp))
                                Box(Modifier.width(150.dp)) {
                                    TvFieldRow(Icons.Rounded.Dns, port, { v -> port = v.filter { it.isDigit() }.take(5) }, "Auto", keyboardType = KeyboardType.Number, imeAction = ImeAction.Done, onDone = { submit() })
                                }
                            }
                        }
                    }
                }
                TvOnboardingError(error)
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    TvOnboardingButton(if (busy == "address") "Kobler til …" else "Fortsett", onClick = { submit() }, primary = true, enabled = busy == null, modifier = Modifier.widthIn(min = 130.dp))
                    TvOnboardingButton("Avanserte valg", onClick = { advanced = !advanced }, icon = if (advanced) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.Settings)
                }
            }
        }
    }
}

// ------------------------------------------------------------------ innlogging

/** Innlogging på TV: QR-kode og kode først (å skrive passord med fjernkontroll er tungvint), passord som egen skjerm. */
@Composable
fun TvLoginScreen(navigator: TvNavigator) {
    val graph = Skjold.graph
    var info by remember { mutableStateOf<SystemInfo?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var usePassword by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        info = runCatching { graph.repo.systemInfo() }.getOrNull()
        loaded = true
    }
    val supportsCode = info?.auth?.deviceLogin == true
    when {
        !loaded -> TvOnboardingScaffold(warm = true, trailing = { TvServerChip() }) {}
        info?.setupRequired == true -> TvPasswordForm(navigator, setupMode = true, onUseCode = null)
        supportsCode && !usePassword -> TvCodeLogin(navigator, onUsePassword = { usePassword = true })
        else -> TvPasswordForm(navigator, setupMode = false, onUseCode = if (supportsCode) ({ usePassword = false }) else null)
    }
}

/** «Opprett administrator» på en ny server (samme skjerm som passordet, med servernavn). */
@Composable
fun TvSetupScreen(navigator: TvNavigator) {
    TvPasswordForm(navigator, setupMode = true, onUseCode = null)
}

/** Egen skjerm med store felt for brukernavn og passord (TVPasswordView). */
@Composable
private fun TvPasswordForm(navigator: TvNavigator, setupMode: Boolean, onUseCode: (() -> Unit)?) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    var serverName by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val firstFocus = remember { FocusRequester() }
    val passwordFocus = remember { FocusRequester() }
    val userFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        delay(350)
        runCatching { firstFocus.requestFocus() }
    }
    BackHandler(enabled = onUseCode != null) { onUseCode?.invoke() }

    fun submit() {
        if (busy) return
        if (username.isBlank() || password.isEmpty()) {
            error = if (username.isBlank()) "Skriv inn brukernavnet ditt." else "Skriv inn passordet ditt."
            runCatching { if (username.isBlank()) userFocus.requestFocus() else passwordFocus.requestFocus() }
            return
        }
        if (setupMode && password.length < 4) {
            error = "Passordet må ha minst 4 tegn."
            runCatching { passwordFocus.requestFocus() }
            return
        }
        busy = true
        error = null
        scope.launch {
            try {
                if (setupMode) {
                    graph.repo.setup(username.trim(), password, serverName.trim().ifBlank { null }, null)
                } else {
                    graph.repo.login(username.trim(), password)
                }
                navigator.afterSignIn()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    TvOnboardingScaffold(warm = true, trailing = { TvServerChip() }) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Onboarding.columnSpacing)) {
            Column(Modifier.weight(1f)) {
                TvOnboardingHeading(
                    if (setupMode) "Opprett\nadministrator" else "Logg inn\nmed passord",
                    if (setupMode) "Serveren er ny. Den første kontoen blir administrator." else "Logg inn med en eksisterende konto.",
                )
                Spacer(Modifier.height(20.dp))
                Text(
                    if (setupMode) "Du kan legge til flere brukere senere under Innstillinger." else "Glemt passordet? Spør administratoren av serveren.",
                    style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small),
                    color = TvColors.onboardingTertiary,
                )
                Spacer(Modifier.height(25.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (onUseCode != null) TvOnboardingButton("Logg inn med mobilen", onClick = onUseCode, icon = Icons.Rounded.QrCode)
                    TvOnboardingButton("Bytt server", onClick = { navigator.toConnect() }, icon = Icons.Rounded.SwapHoriz)
                }
            }
            Column(Modifier.width(410.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                TvFieldBox(isError = error != null) {
                    if (setupMode) {
                        TvFieldRow(Icons.Rounded.Dns, serverName, { serverName = it }, "Servernavn (valgfritt)", modifier = Modifier.focusRequester(firstFocus))
                    }
                    TvFieldRow(
                        Icons.Outlined.Person, username, { username = it; error = null }, "Brukernavn",
                        modifier = Modifier.focusRequester(userFocus).then(if (!setupMode) Modifier.focusRequester(firstFocus) else Modifier),
                    )
                    TvFieldRow(
                        Icons.Outlined.Lock, password, { password = it; error = null }, "Passord",
                        modifier = Modifier.focusRequester(passwordFocus),
                        password = true, imeAction = ImeAction.Go, onDone = { submit() },
                    )
                }
                TvOnboardingError(error)
                TvOnboardingButton(
                    when {
                        busy -> if (setupMode) "Oppretter …" else "Logger inn …"
                        setupMode -> "Opprett konto"
                        else -> "Logg inn"
                    },
                    onClick = { submit() },
                    primary = true,
                    fullWidth = true,
                    enabled = !busy,
                )
            }
        }
    }
}

/** «Skann med mobilen for å logge inn»: steg og knapper til venstre, det hvite QR-kortet til høyre (TVCodeLoginView). */
@Composable
private fun TvCodeLogin(navigator: TvNavigator, onUsePassword: () -> Unit) {
    val graph = Skjold.graph
    var attempt by remember { mutableIntStateOf(0) }
    var renewals by remember { mutableIntStateOf(0) }
    var state by remember { mutableStateOf<DeviceLoginState>(DeviceLoginState.Starting) }
    var waiting by remember { mutableStateOf<DeviceLoginState.Waiting?>(null) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val newCodeFocus = remember { FocusRequester() }

    LaunchedEffect(attempt) {
        waiting = null
        graph.repo.deviceLogin().collect {
            state = it
            if (it is DeviceLoginState.Waiting) waiting = it
            if (it is DeviceLoginState.SignedIn) navigator.afterSignIn()
        }
        // En utløpt kode byttes av seg selv noen ganger før vi spør.
        if (state == DeviceLoginState.Expired && renewals < 6) {
            renewals++
            attempt++
        }
    }
    LaunchedEffect(state) {
        while (state is DeviceLoginState.Waiting) {
            now = System.currentTimeMillis()
            delay(1000)
        }
    }
    var useWeb by remember { mutableStateOf(false) }
    val appFocus = remember { FocusRequester() }
    val qr = remember(waiting, useWeb) {
        waiting?.let { active ->
            // Behold samme kode og godkjenning ved bytte. Bare TV-en har pollToken.
            val payload = if (useWeb) {
                val url = android.net.Uri.parse(active.qrUrl)
                if (url.scheme == "https" || url.scheme == "http")
                    url.buildUpon().appendQueryParameter("web", "1").build().toString()
                else active.qrUrl
            } else {
                if (!DeviceCode.isValid(active.code)) return@let null
                "skjold://link?code=${DeviceCode.normalize(active.code)}"
            }
            DeviceCode.qrBitmap(payload)
        }
    }
    val address = waiting?.linkAddress ?: DeviceCode.linkAddress("", graph.session.current.serverUrl)
    val current = state
    val needsNewCode = current is DeviceLoginState.Expired || current is DeviceLoginState.Denied || current is DeviceLoginState.Failed
    val inactive = needsNewCode
    LaunchedEffect(needsNewCode) {
        delay(350)
        runCatching { if (needsNewCode) newCodeFocus.requestFocus() else appFocus.requestFocus() }
    }

    TvOnboardingScaffold(warm = true, trailing = { TvServerChip() }) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Onboarding.columnSpacing)) {
            Column(Modifier.weight(1f)) {
                TvOnboardingHeading("Logg inn på TV", "Velg hvor du vil åpne QR-koden.")
                Row(Modifier.padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    TvOnboardingButton("Skjold-appen", onClick = { useWeb = false }, primary = !useWeb,
                        icon = if (!useWeb) Icons.Rounded.Check else Icons.Rounded.Smartphone,
                        modifier = Modifier.focusRequester(appFocus))
                    TvOnboardingButton("Nettleser", onClick = { useWeb = true }, primary = useWeb,
                        icon = if (useWeb) Icons.Rounded.Check else Icons.Rounded.Language)
                }
                Column(Modifier.padding(top = 21.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Step(1, "Skann QR-koden med mobilkameraet")
                    Step(2, if (useWeb) "Åpne lenken i nettleseren" else "Åpne i Skjold Media på mobilen")
                    Step(3, "Sjekk TV-koden og velg Godkjenn")
                }
                Text(
                    if (useWeb) "Du kan også skrive inn koden på $address."
                    else "Bruk samme server på mobilen og TV-en. Velg Nettleser hvis appen ikke åpnes.",
                    style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small),
                    color = TvColors.onboardingTertiary,
                    modifier = Modifier.padding(top = 15.dp),
                )
                Row(Modifier.padding(top = 25.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (needsNewCode) {
                        TvOnboardingButton("Lag ny kode", onClick = { renewals = 0; attempt++ }, icon = Icons.Rounded.Refresh, primary = true, modifier = Modifier.focusRequester(newCodeFocus))
                    }
                    TvOnboardingButton("Passord", onClick = onUsePassword, icon = Icons.Rounded.Key)
                    TvOnboardingButton("Bytt server", onClick = { navigator.toConnect() }, icon = Icons.Rounded.SwapHoriz)
                }
            }
            // Det hvite kortet med QR-koden og koden.
            Column(
                Modifier
                    .width(300.dp)
                    .shadow(20.dp, RoundedCornerShape(28.dp))
                    .background(Color.White, RoundedCornerShape(28.dp))
                    .padding(start = 28.dp, end = 28.dp, top = 26.dp, bottom = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.size(200.dp), contentAlignment = Alignment.Center) {
                    if (qr != null) {
                        Image(
                            bitmap = qr.asImageBitmap(),
                            contentDescription = if (useWeb) "QR-kode for nettleser" else "QR-kode for Skjold Media-appen",
                            filterQuality = FilterQuality.None,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize().graphicsLayer { alpha = if (inactive) 0.12f else 1f },
                        )
                    } else if (!inactive) {
                        TvWaitingDots(Color.Black.copy(alpha = 0.55f))
                    }
                    if (inactive) TvIcon(Icons.Rounded.Refresh, Color.Black.copy(alpha = 0.55f), Modifier.size(55.dp))
                }
                Text(
                    waiting?.displayCode ?: "–––-–––",
                    style = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 38.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp),
                    color = if (inactive) Color.Black.copy(alpha = 0.3f) else Color.Black,
                    maxLines = 1,
                )
                Box(Modifier.heightIn(min = 42.dp), contentAlignment = Alignment.TopCenter) {
                    val small = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold)
                    when (current) {
                        DeviceLoginState.Starting -> StatusRow("Henter kode …")
                        is DeviceLoginState.Waiting -> Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            StatusRow("Venter på mobilen …")
                            Text("Ny kode om ${formatTvCountdown(current.expiresAtMillis - now)}", style = small.copy(fontWeight = FontWeight.Normal), color = Color.Black.copy(alpha = 0.45f))
                        }
                        DeviceLoginState.Approving, is DeviceLoginState.SignedIn -> StatusRow("Godkjent – logger inn …")
                        DeviceLoginState.Expired -> Text("Koden er utløpt. Lag en ny kode.", style = small, color = Color(0xFFC72924), textAlign = TextAlign.Center)
                        DeviceLoginState.Denied -> Text("Innloggingen ble avvist på mobilen.", style = small, color = Color(0xFFC72924), textAlign = TextAlign.Center)
                        is DeviceLoginState.Failed -> Text(current.message, style = small, color = Color(0xFFC72924), textAlign = TextAlign.Center)
                    }
                }
            }
        }
    }
}

@Composable
private fun Step(number: Int, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(29.dp).clip(CircleShape).background(TvColors.accentLight), contentAlignment = Alignment.Center) {
            Text("$number", style = TextStyle(fontFamily = TvSora, fontSize = 15.sp, fontWeight = FontWeight.Bold), color = Color.Black)
        }
        Spacer(Modifier.width(12.dp))
        Text(text, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.lead, fontWeight = FontWeight.SemiBold), color = Color.White)
    }
}

@Composable
private fun StatusRow(text: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        TvWaitingDots(Color.Black.copy(alpha = 0.55f))
        Spacer(Modifier.width(9.dp))
        Text(text, style = TextStyle(fontFamily = TvSora, fontSize = Onboarding.small, fontWeight = FontWeight.SemiBold), color = Color.Black.copy(alpha = 0.62f))
    }
}

private fun formatTvCountdown(millis: Long): String {
    val total = (millis.coerceAtLeast(0) / 1000).toInt()
    return "%d:%02d".format(total / 60, total % 60)
}
