package no.skjold.app.screens.auth

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.filterNotNull
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.core.Skjold

// Oppsettveiviseren for serveren (som /oppsett på web, ServerSetupWizard.tsx): kommer rett etter at administratoren
// er opprettet, og kan kjøres igjen fra Innstillinger › Oppsettveiviseren. Ett tema per steg; «Fortsett» lagrer det som
// er endret og går videre, «Hopp over» går videre uten å lagre. Samme mal som oppsett og innlogging (regel 3):
// svart bakgrunn med pustende glød, Skjold-logoen, stor tung tittel, hvit kapselknapp og rund tilbakeknapp.
// Telefon: fremdriftslinje øverst. Nettbrett: steglisten til venstre, som på web og iPad.

/** Hintet under knappene: hvor det samme finnes i innstillingene (som på web). */
private fun hintFor(step: WizardStep): String? = when (step) {
    WizardStep.SERVER -> "Alt her finnes i Innstillinger › Server › Generelt og Fjerntilgang."
    WizardStep.AVSPILLING -> "Mer i Innstillinger › Server › Transkoding."
    WizardStep.BIBLIOTEKER -> "Skanning og papirkurv finnes i Innstillinger › Biblioteker."
    WizardStep.METADATA -> "Plugins og flere kilder finnes i Innstillinger › Metadata og plugins."
    WizardStep.TILGANG -> "Skjold Cloud og lokal adresse finnes i Innstillinger › Fjerntilgang."
    WizardStep.FUNKSJONER -> "Mer i Innstillinger › Intro og forhåndsbilder og Planlagte oppgaver."
    else -> null
}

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
                    .windowInsetsPadding(WindowInsets.safeDrawing),
            ) {
                val wide = Skj.tablet && maxWidth >= 600.dp
                if (wide) {
                    WizardTablet(model, username, navigator, onFinish = { finish() }, onOpenSettings = { openSettings() })
                } else {
                    WizardPhone(model, username, navigator, onFinish = { finish() }, onOpenSettings = { openSettings() })
                }
            }
            SnackbarHost(
                snackbar,
                Modifier
                    .align(Alignment.BottomCenter)
                    .windowInsetsPadding(WindowInsets.safeDrawing)
                    .padding(16.dp),
            )
        }
    }
}

// ---------------------------------------------------------------- telefon

@Composable
private fun WizardPhone(
    model: SetupWizardModel,
    username: String?,
    navigator: Navigator,
    onFinish: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    Column(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
                .padding(top = 8.dp),
        ) {
            Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                if (model.index > 1) {
                    OnboardingBackButton("Tilbake") { model.back() }
                    Spacer(Modifier.width(14.dp))
                }
                BrandWordmark(22.dp)
            }
            Spacer(Modifier.height(14.dp))
            WizardProgress(model.step)
        }
        // Hvert steg får sin egen rulling, så det nye steget starter øverst
        key(model.step) {
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp)
                    .padding(top = 22.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                WizardStepBody(model, username, navigator, wide = false)
                hintFor(model.step)?.let { OnboardingFootnote(it, Modifier.padding(horizontal = 6.dp)) }
            }
        }
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
                .padding(top = 8.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            WizardActions(model, onFinish, onOpenSettings, wide = false)
        }
    }
}

/** «Steg 3 av 8 · Avspilling» med en tynn gul linje under (telefon). */
@Composable
private fun WizardProgress(step: WizardStep) {
    val total = WizardStep.entries.size
    val fraction by animateFloatAsState((step.ordinal + 1f) / total, tween(300), label = "wizardProgress")
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            "Steg ${step.ordinal + 1} av $total · ${step.label}",
            color = OnboardingPalette.secondary,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
        )
        Box(
            Modifier
                .fillMaxWidth()
                .height(3.dp)
                .clip(RoundedCornerShape(2.dp))
                .background(Color.White.copy(alpha = 0.08f)),
        ) {
            Box(
                Modifier
                    .fillMaxWidth(fraction)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(2.dp))
                    .background(Brand.gold),
            )
        }
    }
}

// ---------------------------------------------------------------- nettbrett

@Composable
private fun WizardTablet(
    model: SetupWizardModel,
    username: String?,
    navigator: Navigator,
    onFinish: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxSize()
            .padding(horizontal = 40.dp),
    ) {
        Column(
            Modifier
                .width(250.dp)
                .fillMaxHeight()
                .verticalScroll(rememberScrollState())
                .padding(top = 56.dp, bottom = 24.dp),
        ) {
            BrandWordmark(24.dp)
            Spacer(Modifier.height(6.dp))
            Text("Førstegangsoppsett", color = OnboardingPalette.secondary, fontSize = 13.sp)
            Spacer(Modifier.height(40.dp))
            WizardStepList(model, username)
        }
        Spacer(Modifier.width(56.dp))
        Column(
            Modifier
                .weight(1f)
                .fillMaxHeight(),
        ) {
            key(model.step) {
                Column(
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(top = 40.dp, bottom = 16.dp),
                ) {
                    Column(
                        Modifier.widthIn(max = 720.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        if (model.index > 1) {
                            OnboardingBackButton("Tilbake") { model.back() }
                        } else {
                            Spacer(Modifier.height(48.dp))
                        }
                        WizardStepBody(model, username, navigator, wide = true)
                    }
                }
            }
            Column(
                Modifier
                    .widthIn(max = 720.dp)
                    .padding(top = 8.dp, bottom = 24.dp),
            ) {
                WizardActions(model, onFinish, onOpenSettings, wide = true)
            }
        }
    }
}

/** Steglisten (nettbrett): gul hake og sammendrag under ferdige steg, ring rundt det gjeldende, linje mellom. */
@Composable
private fun WizardStepList(model: SetupWizardModel, username: String?) {
    val steps = WizardStep.entries
    Column {
        steps.forEachIndexed { i, s ->
            val current = s == model.step
            val done = !current && s in model.visited
            val enabled = s != WizardStep.KONTO && (s in model.visited || i <= model.index)
            val sub = if (done) model.summary(s, username) else null
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(enabled = enabled && !current, role = Role.Button) { model.jump(s) }
                    .padding(vertical = 2.dp),
            ) {
                // Prikken og linjen ned til neste steg
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Spacer(Modifier.height(8.dp))
                    StepDot(current = current, done = done)
                    if (i < steps.lastIndex) {
                        Box(
                            Modifier
                                .padding(top = 4.dp)
                                .width(2.dp)
                                .height(if (sub != null) 34.dp else 18.dp)
                                .background(if (done) Brand.gold.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.07f)),
                        )
                    }
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.padding(top = 8.dp)) {
                    Text(
                        s.label,
                        color = if (current || done) Color.White else OnboardingPalette.secondary,
                        fontSize = 16.sp,
                        lineHeight = 22.sp,
                        fontWeight = if (current) FontWeight.Bold else FontWeight.Medium,
                    )
                    sub?.let { Text(it, color = OnboardingPalette.secondary, fontSize = 13.sp, lineHeight = 16.sp, maxLines = 2) }
                }
            }
        }
    }
}

@Composable
private fun StepDot(current: Boolean, done: Boolean) {
    Box(
        Modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(
                when {
                    done -> Brand.gold
                    current -> Color.Transparent
                    else -> Color.White.copy(alpha = 0.06f)
                },
            )
            .border(
                width = if (current) 2.dp else if (done) 0.dp else 1.dp,
                color = if (current) Color.White else if (done) Color.Transparent else Color.White.copy(alpha = 0.10f),
                shape = CircleShape,
            ),
        contentAlignment = Alignment.Center,
    ) {
        when {
            done -> Icon(Icons.Rounded.Check, contentDescription = null, tint = Color(0xFF111111), modifier = Modifier.size(14.dp))
            current -> Box(Modifier.size(10.dp).clip(CircleShape).background(Color.White))
        }
    }
}

// ---------------------------------------------------------------- knappene nederst

/** «Fortsett» (hvit kapsel) og «Hopp over»; på det siste steget «Gå til Skjold» og «Åpne innstillingene». */
@Composable
private fun ColumnScope.WizardActions(
    model: SetupWizardModel,
    onFinish: () -> Unit,
    onOpenSettings: () -> Unit,
    wide: Boolean,
) {
    OnboardingErrorSlot(model.saveError)
    val last = model.step == WizardStep.FERDIG
    val primaryText = if (last) "Gå til Skjold" else "Fortsett"
    val secondaryText = if (last) "Åpne innstillingene" else "Hopp over"
    val primary: () -> Unit = if (last) onFinish else ({ model.saveAndNext() })
    val secondary: () -> Unit = if (last) onOpenSettings else ({ model.skip() })
    val enabled = last || model.base != null
    if (wide) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            OnboardingPrimaryButton(
                primaryText,
                onClick = primary,
                loading = model.saving,
                enabled = enabled,
                modifier = Modifier.width(220.dp),
            )
            WizardTextButton(secondaryText, secondary)
            Spacer(Modifier.weight(1f))
            if (!last) {
                hintFor(model.step)?.let {
                    OnboardingFootnote(it, Modifier.widthIn(max = 300.dp), textAlign = TextAlign.End)
                }
            }
        }
    } else {
        OnboardingPrimaryButton(primaryText, onClick = primary, loading = model.saving, enabled = enabled)
        WizardTextButton(secondaryText, secondary)
    }
}

@Composable
private fun WizardTextButton(text: String, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        colors = ButtonDefaults.textButtonColors(contentColor = Color.White),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
        modifier = Modifier.heightIn(min = 48.dp),
    ) {
        Text(text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** Tung tittel og forklaringen under (steghodet). */
@Composable
internal fun WizardHead(title: String, text: String, wide: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            title,
            color = Color.White,
            fontSize = if (wide) 44.sp else 34.sp,
            lineHeight = if (wide) 48.sp else 39.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.9).sp,
            modifier = Modifier.semantics { heading() },
        )
        Text(text, color = OnboardingPalette.secondary, fontSize = if (wide) 17.sp else 15.sp, lineHeight = if (wide) 25.sp else 21.sp, fontWeight = FontWeight.Medium)
    }
}
