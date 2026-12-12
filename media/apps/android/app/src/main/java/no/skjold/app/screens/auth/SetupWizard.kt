package no.skjold.app.screens.auth

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.core.Skjold
import kotlin.math.tan

// Oppsettveiviseren for serveren (som /oppsett på web, ServerSetupWizard.tsx): kommer rett etter at administratoren
// er opprettet, og kan kjøres igjen fra Innstillinger › Oppsettveiviseren. Skjolds egen vri (12.12.2026): fremdriften
// er en vifte av skrå blader øverst (fargene fra Vifte-merket), ett tema per steg med store valgkort, og
// «Serverkortet» som fylles ut mens du svarer – trykk på en linje for å gå tilbake til steget. Knappene ligger i en
// flytende kapsel nederst. «Fortsett» lagrer det som er endret, «Hopp over» går videre uten å lagre. Bakgrunnen er den
// samme som på oppsett og innlogging (regel 3). Kontrollene er Material 3 Expressive i Skjold-fargene (regel 10).
// Bredt vindu (minst 840 dp): serverkortet står til høyre. Ellers vises kortet bare på «Ferdig».

/** Bladfargene i viften, de samme som i Vifte-merket: fra gull til blågrønt. Ett per steg. */
internal val BladeColors = listOf(
    Color(0xFFF0C46A), Color(0xFFE9975E), Color(0xFFE0705A), Color(0xFFC85A84),
    Color(0xFFB04A9A), Color(0xFF8E6BD8), Color(0xFF7A8CFF), Color(0xFF5FB3A1),
)

/** Plassen kapselen nederst tar, så innholdet kan rulles fram under den. */
private val DockSpace = 112.dp

/** Bredden der serverkortet får plass til høyre for innholdet. */
private val WideBreakpoint = 840.dp

/** Hintet under steget: hvor det samme finnes i innstillingene (som på web). */
private fun hintFor(step: WizardStep): String? = when (step) {
    WizardStep.SERVER -> "Alt her finnes i Innstillinger › Server › Generelt og Fjerntilgang."
    WizardStep.AVSPILLING -> "Mer i Innstillinger › Server › Transkoding."
    WizardStep.BIBLIOTEKER -> "Skanning og papirkurv finnes i Innstillinger › Biblioteker."
    WizardStep.METADATA -> "Plugins og flere kilder finnes i Innstillinger › Metadata og plugins."
    WizardStep.TILGANG -> "Skjold Cloud og lokal adresse finnes i Innstillinger › Fjerntilgang."
    WizardStep.FUNKSJONER -> "Mer i Innstillinger › Intro og forhåndsbilder og Planlagte oppgaver."
    else -> null
}

/** «03» for steg nummer tre. */
private fun twoDigits(n: Int): String = n.toString().padStart(2, '0')

/**
 * Oppsettveiviseren. [again] = åpnet fra innstillingene («Kjør veiviseren»): «Gå til Skjold» går da tilbake dit i
 * stedet for til Hjem.
 */
@Composable
fun SetupWizardScreen(navigator: Navigator, again: Boolean) {
    val model: SetupWizardModel = viewModel()
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }

    fun finish() {
        if (again) navigator.back() else navigator.toHome()
    }

    fun openSettings() {
        if (again) {
            navigator.back()
        } else {
            navigator.toHome()
            navigator.settings()
        }
    }

    // Bare for administratorer
    LaunchedEffect(session.user?.isAdmin) {
        if (session.user != null && !session.isAdmin) finish()
    }
    LaunchedEffect(model) {
        snapshotFlow { model.notice }.filterNotNull().collect {
            model.notice = null
            snackbar.showSnackbar(it)
        }
    }
    // Systemets tilbake går ett steg tilbake (ikke til Konto)
    BackHandler(enabled = model.index > 1) { model.back() }

    val username = session.user?.username

    OnboardingSystemBarsEffect()
    SkjoldTheme("dark") {
        Box(Modifier.fillMaxSize()) {
            OnboardingBackground()
            BoxWithConstraints(
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
            ) {
                val wide = maxWidth >= WideBreakpoint
                val gutter = if (maxWidth >= 600.dp) 32.dp else 20.dp
                Column(
                    Modifier
                        .align(Alignment.TopCenter)
                        .widthIn(max = 1180.dp)
                        .fillMaxSize(),
                ) {
                    WizardTopBar(model, wide, gutter)
                    if (wide) {
                        WizardWideBody(model, username, navigator, gutter)
                    } else {
                        WizardContent(
                            model,
                            username,
                            navigator,
                            wide = false,
                            gutter = gutter,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth(),
                        )
                    }
                }
                // Kapselen skjules mens tastaturet er oppe, så den ikke dekker feltet du skriver i
                AnimatedVisibility(
                    visible = !WindowInsets.isImeVisible,
                    enter = fadeIn(),
                    exit = fadeOut(),
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .then(if (wide) Modifier else Modifier.fillMaxWidth()),
                ) {
                    WizardDock(
                        model = model,
                        wide = wide,
                        onFinish = { finish() },
                        onOpenSettings = { openSettings() },
                        modifier = Modifier
                            .navigationBarsPadding()
                            .padding(horizontal = if (wide) 0.dp else 12.dp)
                            .padding(bottom = 16.dp),
                    )
                }
            }
            SnackbarHost(
                snackbar,
                Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .imePadding()
                    .padding(start = 16.dp, end = 16.dp, bottom = DockSpace),
            )
        }
    }
}

// ---------------------------------------------------------------- toppen: merket, viften og «03 / 08»

@Composable
private fun WizardTopBar(model: SetupWizardModel, wide: Boolean, gutter: Dp) {
    val count = "${twoDigits(model.index + 1)} / ${twoDigits(WizardStep.entries.size)}"
    if (wide) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = gutter)
                .padding(top = 18.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BrandWordmark(22.dp)
            Spacer(Modifier.width(40.dp))
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                StepFan(model, Modifier.widthIn(max = 520.dp).fillMaxWidth())
            }
            Spacer(Modifier.width(40.dp))
            StepCount(count)
        }
    } else {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = gutter)
                .padding(top = 4.dp, bottom = 6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                OnboardingLogo()
                Spacer(Modifier.weight(1f))
                StepCount(count, Modifier.padding(top = 8.dp))
            }
            Spacer(Modifier.height(14.dp))
            StepFan(model, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun StepCount(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        color = OnboardingPalette.secondary,
        fontFamily = PlexMonoFamily,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
        letterSpacing = 0.08.em,
        maxLines = 1,
        modifier = modifier,
    )
}

/**
 * Viften: åtte skrå blader, ett per steg. Ferdige blader har stegets farge (75 %), det aktive er høyere og gløder,
 * resten er grå. Trykk på et besøkt blad for å gå til steget.
 */
@Composable
private fun StepFan(model: SetupWizardModel, modifier: Modifier = Modifier) {
    val steps = WizardStep.entries
    Row(
        modifier.semantics {
            contentDescription = "Steg ${model.index + 1} av ${steps.size}: ${model.step.label}"
        },
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        steps.forEachIndexed { i, s ->
            val current = s == model.step
            val done = !current && s in model.visited
            val blade = BladeColors[i % BladeColors.size]
            val color by animateColorAsState(
                when {
                    current -> blade
                    done -> blade.copy(alpha = 0.75f)
                    else -> Color.White.copy(alpha = 0.10f)
                },
                tween(350),
                label = "blade",
            )
            val bladeHeight by animateDpAsState(if (current) 14.dp else 10.dp, tween(350), label = "bladeHeight")
            Box(
                Modifier
                    .weight(1f)
                    .height(30.dp)
                    .clickable(
                        enabled = model.canOpen(s) && !current,
                        onClickLabel = s.label,
                        role = Role.Button,
                    ) { model.jump(s) },
                contentAlignment = Alignment.Center,
            ) {
                Canvas(
                    Modifier
                        .fillMaxWidth()
                        .height(bladeHeight),
                ) {
                    val r = 3.dp.toPx()
                    // Gløden bak det aktive bladet: noen lag som blir svakere utover
                    if (current) {
                        for (layer in 3 downTo 1) {
                            val grow = layer * 3.dp.toPx()
                            drawPath(
                                bladePath(size.width + grow * 2, size.height + grow * 2, r + grow, Offset(-grow, -grow)),
                                blade.copy(alpha = 0.10f + 0.04f * (3 - layer)),
                            )
                        }
                    }
                    drawPath(bladePath(size.width, size.height, r, Offset.Zero), color)
                }
            }
        }
    }
}

/** Et blad: et parallellogram skrådd −24° (som `skewX(-24deg)` på web) med avrundede hjørner. */
private fun bladePath(width: Float, height: Float, radius: Float, origin: Offset): Path {
    val skew = tan(Math.toRadians(24.0)).toFloat() * height / 2f
    val points = listOf(
        Offset(origin.x + skew, origin.y),
        Offset(origin.x + width, origin.y),
        Offset(origin.x + width - skew, origin.y + height),
        Offset(origin.x, origin.y + height),
    )
    // Bladet er smalt; radien kan ikke være mer enn halve høyden
    val r = radius.coerceAtMost(height / 2f)
    val path = Path()
    points.forEachIndexed { i, p ->
        val prev = points[(i + points.size - 1) % points.size]
        val next = points[(i + 1) % points.size]
        val toPrev = prev - p
        val toNext = next - p
        val a = p + toPrev * (r / toPrev.getDistance())
        val b = p + toNext * (r / toNext.getDistance())
        if (i == 0) path.moveTo(a.x, a.y) else path.lineTo(a.x, a.y)
        path.quadraticTo(p.x, p.y, b.x, b.y)
    }
    path.close()
    return path
}

// ---------------------------------------------------------------- innholdet

/** Bredt vindu: steget til venstre, serverkortet til høyre (ikke på «Ferdig», der er kortet selve innholdet). */
@Composable
private fun WizardWideBody(model: SetupWizardModel, username: String?, navigator: Navigator, gutter: Dp) {
    val final = model.step == WizardStep.FERDIG
    Row(
        Modifier
            .fillMaxSize()
            .padding(horizontal = gutter),
        horizontalArrangement = if (final) Arrangement.Center else Arrangement.Start,
    ) {
        WizardContent(
            model,
            username,
            navigator,
            wide = true,
            gutter = 0.dp,
            modifier = if (final) Modifier.widthIn(max = 720.dp) else Modifier.weight(1f),
        )
        if (!final) {
            Spacer(Modifier.width(56.dp))
            Column(
                Modifier
                    .width(340.dp)
                    .fillMaxHeight()
                    .verticalScroll(rememberScrollState())
                    .padding(top = 32.dp, bottom = DockSpace)
                    .navigationBarsPadding(),
            ) {
                if (model.base != null) ServerCard(model, username, done = false)
            }
        }
    }
}

/**
 * Steget som ruller. Hvert steg får sin egen rulling (det nye starter øverst) og glir inn: toner fram og flytter seg
 * 14 dp opp, som `swz-in` på web.
 */
@Composable
private fun WizardContent(
    model: SetupWizardModel,
    username: String?,
    navigator: Navigator,
    wide: Boolean,
    gutter: Dp,
    modifier: Modifier = Modifier,
) {
    val reduced = rememberReducedMotion()
    key(model.step) {
        val appear = remember { Animatable(if (reduced) 1f else 0f) }
        LaunchedEffect(Unit) {
            appear.animateTo(1f, tween(450, easing = CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)))
        }
        Column(
            modifier
                .fillMaxHeight()
                .imePadding()
                .verticalScroll(rememberScrollState()),
            // Telefon og smalt nettbrett: steget midt på. Bredt vindu: til venstre, med kortet til høyre.
            horizontalAlignment = if (wide) Alignment.Start else Alignment.CenterHorizontally,
        ) {
            Column(
                Modifier
                    .widthIn(max = 660.dp)
                    .fillMaxWidth()
                    .padding(horizontal = gutter)
                    .padding(top = if (wide) 32.dp else 18.dp, bottom = DockSpace)
                    .navigationBarsPadding()
                    .graphicsLayer {
                        alpha = appear.value
                        translationY = (1f - appear.value) * 14.dp.toPx()
                    },
                verticalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                WizardStepBody(model, username, navigator, wide)
                hintFor(model.step)?.let { OnboardingFootnote(it, Modifier.padding(top = 4.dp)) }
            }
        }
    }
}

/** Steghodet: stort stegnummer i mono og gull, tung tittel og en kort tekst. */
@Composable
internal fun WizardHead(step: WizardStep, title: String, text: String, wide: Boolean) {
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.padding(bottom = 6.dp),
    ) {
        Text(
            twoDigits(step.ordinal + 1),
            color = Brand.goldLight,
            fontFamily = PlexMonoFamily,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            letterSpacing = 0.14.em,
        )
        Text(
            title,
            color = Color.White,
            fontFamily = SoraFamily,
            fontSize = if (wide) 46.sp else 34.sp,
            lineHeight = if (wide) 49.sp else 37.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.025).em,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text,
            color = OnboardingPalette.secondary,
            fontSize = if (wide) 16.sp else 15.sp,
            lineHeight = if (wide) 25.sp else 22.sp,
        )
    }
}

// ---------------------------------------------------------------- serverkortet

/** En linje på serverkortet. [value] er null når det skal stå en liste med brikker (bibliotekene). */
private class CardLine(val step: WizardStep, val icon: ImageVector, val label: String, val value: String?)

/**
 * «Serverkortet»: et ID-kort for serveren som fylles ut steg for steg. Fargestripe øverst (viftens blader side om side),
 * navnet stort og adressen i mono. Linjene for steg du ikke har vært på ennå er en stiplet strek; trykk på en utfylt
 * linje for å gå tilbake til steget. På «Ferdig» ([done]) er alt utfylt, og et grønt «KLAR»-stempel spretter inn.
 */
@Composable
internal fun ServerCard(model: SetupWizardModel, username: String?, done: Boolean) {
    val remoteUrl = model.string("remoteUrl")
    val shortRemote = remoteUrl.replace(Regex("^https?://"), "")
    val cloudPaired = model.string("cloudPairedAt").isNotBlank()
    val features = model.enabledFeatures()
    val lines = listOf(
        CardLine(WizardStep.KONTO, Icons.Rounded.Person, "Administrator", username ?: "—"),
        CardLine(
            WizardStep.AVSPILLING,
            Icons.Rounded.Memory,
            "Transkoding",
            when (model.playbackMode) {
                PlaybackMode.OFF -> "Ikke video"
                PlaybackMode.GPU -> model.string("hwAccel").let { HwLabels[it] ?: it }
                PlaybackMode.CPU -> "Prosessoren"
            },
        ),
        CardLine(WizardStep.BIBLIOTEKER, Icons.Rounded.VideoLibrary, "Biblioteker", if (model.libraries.isEmpty()) "Ingen ennå" else null),
        CardLine(
            WizardStep.METADATA,
            Icons.Rounded.ClosedCaption,
            "Språk",
            "${model.languageLabel()} · ${model.string("subtitleLanguages").ifBlank { "nor" }}",
        ),
        CardLine(
            WizardStep.TILGANG,
            Icons.Rounded.Public,
            "Utenfra",
            when {
                remoteUrl.isNotBlank() -> shortRemote
                cloudPaired -> "Skjold Cloud"
                else -> "Bare hjemme"
            },
        ),
        CardLine(WizardStep.FUNKSJONER, Icons.Rounded.Tune, "Funksjoner", features.joinToString(" · ").ifEmpty { "Ingen" }),
    )
    val shape = RoundedCornerShape(24.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .shadow(24.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(shape)
            .background(Brush.verticalGradient(listOf(Color(0xDB222028), Color(0xE6121216))))
            .border(1.dp, Color.White.copy(alpha = 0.10f), shape),
    ) {
        // Fargestripen: bladene side om side
        Box(
            Modifier
                .fillMaxWidth()
                .height(5.dp)
                .background(Brush.horizontalGradient(BladeColors)),
        )
        Box(
            Modifier
                .fillMaxWidth()
                .dashedBottomLine(Color.White.copy(alpha = 0.12f)),
        ) {
            Column(
                Modifier.padding(start = 22.dp, end = 22.dp, top = 20.dp, bottom = 18.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    "SERVERKORT",
                    color = OnboardingPalette.tertiary,
                    fontFamily = PlexMonoFamily,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 0.16.em,
                )
                Text(
                    model.string("serverName").ifBlank { "Skjold" },
                    color = if (model.step == WizardStep.SERVER) Brand.goldLight else Color.White,
                    fontFamily = SoraFamily,
                    fontSize = if (done) 32.sp else 26.sp,
                    lineHeight = if (done) 36.sp else 30.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.02).em,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .padding(end = if (done) 84.dp else 0.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .clickable(enabled = model.canOpen(WizardStep.SERVER), role = Role.Button) { model.jump(WizardStep.SERVER) },
                )
                Text(
                    if (remoteUrl.isNotBlank()) shortRemote else "bare på hjemmenettet",
                    color = OnboardingPalette.secondary,
                    fontFamily = PlexMonoFamily,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (done) ReadyStamp(Modifier.align(Alignment.TopEnd).padding(top = 18.dp, end = 18.dp))
        }
        Column(Modifier.padding(start = 10.dp, end = 10.dp, top = 8.dp, bottom = 12.dp)) {
            lines.forEach { line -> CardLineRow(model, line, done) }
        }
    }
}

@Composable
private fun CardLineRow(model: SetupWizardModel, line: CardLine, done: Boolean) {
    val current = line.step == model.step
    val known = done || line.step in model.visited || current
    val enabled = known && model.canOpen(line.step) && !current
    val value = line.value
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (current) Brand.goldLight.copy(alpha = 0.10f) else Color.Transparent)
            .clickable(enabled = enabled, onClickLabel = "Gå til ${line.step.label}", role = Role.Button) { model.jump(line.step) }
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            line.icon,
            contentDescription = null,
            tint = if (known) Brand.goldLight else OnboardingPalette.tertiary,
            modifier = Modifier.size(16.dp),
        )
        Spacer(Modifier.width(10.dp))
        Text(
            line.label,
            color = if (current) Color.White else OnboardingPalette.tertiary,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
            when {
                // Ikke besøkt ennå: en stiplet strek
                !known -> Canvas(Modifier.width(70.dp).height(1.dp)) {
                    drawLine(
                        Color.White.copy(alpha = 0.2f),
                        start = Offset(0f, size.height / 2f),
                        end = Offset(size.width, size.height / 2f),
                        strokeWidth = 1.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx())),
                    )
                }
                value == null -> FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.End),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    model.libraries.forEach { lib ->
                        Text(
                            lib.name,
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.10f))
                                .padding(horizontal = 8.dp, vertical = 1.dp),
                        )
                    }
                }
                else -> Text(
                    value,
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.End,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Grønt, skrått «KLAR»-stempel som spretter inn (stort og gjennomsiktig til vanlig størrelse). */
@Composable
private fun ReadyStamp(modifier: Modifier = Modifier) {
    val reduced = rememberReducedMotion()
    val scale = remember { Animatable(if (reduced) 1f else 1.8f) }
    val fade = remember { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(Unit) {
        delay(200)
        launch { fade.animateTo(1f, tween(200)) }
        scale.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = Spring.StiffnessMediumLow))
    }
    val green = Color(0xFF4ADE80)
    Text(
        "KLAR",
        color = green,
        fontFamily = PlexMonoFamily,
        fontSize = 13.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.18.em,
        modifier = modifier
            .graphicsLayer {
                rotationZ = -8f
                scaleX = scale.value
                scaleY = scale.value
                alpha = fade.value
            }
            .border(2.dp, green, RoundedCornerShape(8.dp))
            .padding(horizontal = 12.dp, vertical = 4.dp),
    )
}

/** Stiplet strek langs bunnen (under hodet på serverkortet). */
private fun Modifier.dashedBottomLine(color: Color): Modifier = drawBehind {
    val y = size.height - 0.5.dp.toPx()
    drawLine(
        color,
        start = Offset(0f, y),
        end = Offset(size.width, y),
        strokeWidth = 1.dp.toPx(),
        pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx())),
    )
}

// ---------------------------------------------------------------- knappekapselen nederst

/**
 * Den flytende kapselen nederst (Material 3-flate, helt avrundet): rund ←, «Hopp over» og hvit «Fortsett ›». På
 * «Ferdig»: «Åpne innstillingene» og «Gå til Skjold». Feilen fra lagringen vises rett over kapselen.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun WizardDock(
    model: SetupWizardModel,
    wide: Boolean,
    onFinish: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val last = model.step == WizardStep.FERDIG
    var lastError by remember { mutableStateOf("") }
    LaunchedEffect(model.saveError) { model.saveError?.let { lastError = it } }
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        AnimatedVisibility(
            visible = model.saveError != null,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            Box(
                Modifier
                    .padding(bottom = 10.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                    .padding(horizontal = 10.dp, vertical = 10.dp),
            ) {
                OnboardingErrorRow(model.saveError ?: lastError)
            }
        }
        val shape = CircleShape
        Row(
            Modifier
                .then(if (wide) Modifier else Modifier.fillMaxWidth())
                .shadow(18.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
                .clip(shape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.94f))
                .border(1.dp, Color.White.copy(alpha = 0.12f), shape)
                .padding(6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (last) {
                DockTextButton("Åpne innstillingene", onOpenSettings)
                DockPrimaryButton(
                    text = "Gå til Skjold",
                    icon = Icons.AutoMirrored.Rounded.OpenInNew,
                    onClick = onFinish,
                    enabled = true,
                    modifier = if (wide) Modifier else Modifier.weight(1f),
                )
            } else {
                FilledTonalIconButton(
                    onClick = { model.back() },
                    enabled = model.index > 1,
                    shapes = IconButtonDefaults.shapes(),
                    colors = IconButtonDefaults.filledTonalIconButtonColors(
                        containerColor = Color.White.copy(alpha = 0.08f),
                        contentColor = Color.White,
                        disabledContainerColor = Color.White.copy(alpha = 0.04f),
                        disabledContentColor = Color.White.copy(alpha = 0.3f),
                    ),
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = "Tilbake", modifier = Modifier.size(26.dp))
                }
                DockTextButton("Hopp over", { model.skip() }, enabled = !model.saving)
                DockPrimaryButton(
                    text = if (model.saving) "Lagrer …" else "Fortsett",
                    icon = if (model.saving) null else Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                    onClick = { model.saveAndNext() },
                    enabled = !model.saving && model.base != null,
                    modifier = if (wide) Modifier else Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun DockTextButton(text: String, onClick: () -> Unit, enabled: Boolean = true) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        colors = ButtonDefaults.textButtonColors(contentColor = Color.White, disabledContentColor = Color.White.copy(alpha = 0.4f)),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
        modifier = Modifier.heightIn(min = 48.dp),
    ) {
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

/** Den hvite kapselknappen i kapselen (Material 3 Expressive-knapp med former som endrer seg ved trykk). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DockPrimaryButton(
    text: String,
    icon: ImageVector?,
    onClick: () -> Unit,
    enabled: Boolean,
    modifier: Modifier = Modifier,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        shapes = ButtonDefaults.shapes(),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.White,
            contentColor = Color(0xFF111111),
            disabledContainerColor = Color.White.copy(alpha = 0.6f),
            disabledContentColor = Color(0xFF111111).copy(alpha = 0.7f),
        ),
        contentPadding = PaddingValues(start = 24.dp, end = if (icon != null) 18.dp else 24.dp),
        modifier = modifier.heightIn(min = 48.dp),
    ) {
        Text(text, fontSize = 15.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
        if (icon != null) {
            Spacer(Modifier.width(4.dp))
            Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
        }
    }
}
