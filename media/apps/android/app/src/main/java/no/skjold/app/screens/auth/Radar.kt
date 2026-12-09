package no.skjold.app.screens.auth

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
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
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.trykkbar

// Oppsett og innlogging i «radar-stilen», felles for Skjold-appene på Android (eierens beslutning 09.12.2026, samme
// stil som Skjold Musikk og Skjold Drive): Skjold-merket i pulserende sirkler øverst, stor tittel, serverbrikke med
// adresse og «Bytt», «Logg inn med Skjold» først og så brukernavn og passord. Media bruker Skjold-gull som aksent.
// Skjermene er alltid mørke, også når appen ellers står i lyst tema.

object RadarPalette {
    val background = Brand.background
    val text = Color.White
    val dim = Color.White.copy(alpha = 0.64f)
    val faint = Color.White.copy(alpha = 0.42f)
    val fieldFill = Color.White.copy(alpha = 0.06f)
    val fieldStroke = Color.White.copy(alpha = 0.10f)
    val line = Color.White.copy(alpha = 0.16f)
    val accent = Brand.gold
    val accentLight = Brand.goldLight
    val indigo = Brand.indigo
    val ok = Brand.green
    val error = Color(0xFFFF665C)
}

/**
 * Rammen rundt oppsett og innlogging: mørk bakgrunn med en myk glød øverst, tilbakeknapp, radarsirklene og innholdet
 * under. Ruller når tastaturet tar plass (imePadding; aktiviteten har adjustResize), og sirklene skjules mens du skriver
 * så feltene aldri havner bak tastaturet.
 */
@Composable
fun RadarScaffold(
    onBack: (() -> Unit)? = null,
    backLabel: String = "",
    warm: Boolean = false,
    largeRings: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    Box(
        Modifier
            .fillMaxSize()
            .background(RadarPalette.background)
            .drawBehind {
                val glow = if (warm) RadarPalette.accent else RadarPalette.indigo
                drawRect(
                    Brush.verticalGradient(
                        0f to glow.copy(alpha = 0.30f),
                        0.30f to RadarPalette.accent.copy(alpha = 0.08f),
                        0.62f to Color.Transparent,
                    ),
                )
            },
    ) {
        BoxWithConstraints(
            Modifier
                .fillMaxSize()
                .systemBarsPadding()
                .imePadding(),
        ) {
            val minHeight = maxHeight
            val ringSize = minOf(maxWidth * 0.72f, maxHeight * 0.36f, 340.dp).let { if (largeRings) it else it * 0.66f }
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    Modifier
                        .heightIn(min = minHeight)
                        .widthIn(max = 480.dp)
                        .fillMaxWidth()
                        .padding(horizontal = 24.dp)
                        .padding(top = 8.dp, bottom = 24.dp),
                ) {
                    Box(Modifier.fillMaxWidth().height(48.dp)) {
                        if (onBack != null) RadarBackButton(backLabel, onBack)
                    }
                    // Den fleksible plassen står over sirklene, så skjemaet ligger nederst og sirklene rett over det.
                    // Er innholdet høyere enn skjermen, blir plassen null og siden ruller i stedet.
                    Spacer(Modifier.weight(1f))
                    if (!typing) {
                        Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                            RadarRings(ringSize)
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
                }
            }
        }
    }
}

/** Skjold-merket med tre sirkler som brer seg rolig utover, som en radar som leter etter serveren. */
@Composable
fun RadarRings(size: Dp) {
    val reduced = rememberReducedMotion()
    val transition = rememberInfiniteTransition(label = "radar")
    val t by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(3300, easing = LinearEasing), RepeatMode.Restart),
        label = "radar-t",
    )
    val colors = listOf(RadarPalette.accent, RadarPalette.indigo, RadarPalette.accentLight)
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val maxR = this.size.minDimension / 2f
            val stroke = Stroke(width = 2.dp.toPx())
            colors.forEachIndexed { i, color ->
                // Uten animasjoner: tre faste sirkler. Ellers vokser hver fra 30 % til full størrelse og toner ut.
                val p = if (reduced) (i + 1) / 3.5f else (t + i / 3f) % 1f
                val eased = 1f - (1f - p) * (1f - p)
                val alpha = if (reduced) 0.35f else if (p < 0.15f) p / 0.15f * 0.7f else 0.7f * (1f - (p - 0.15f) / 0.85f)
                drawCircle(color.copy(alpha = alpha.coerceIn(0f, 1f)), radius = maxR * (0.3f + 0.7f * eased), center = Offset(this.size.width / 2f, this.size.height / 2f), style = stroke)
            }
        }
        Box(
            Modifier
                .size(size * 0.3f)
                .clip(CircleShape)
                .background(Color(0xFF17140E))
                .border(1.dp, RadarPalette.accent.copy(alpha = 0.35f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            SkjoldMark(Modifier.size(width = size * 0.16f, height = size * 0.112f))
        }
    }
}

/**
 * Skjold-merket (brand/logo/skjold-merke-mork-bakgrunn.svg): fem stolper som henger fra en felles topp og danner et
 * skjold, den midterste i gull. Tegnes direkte, så det er skarpt i alle størrelser.
 */
@Composable
fun SkjoldMark(modifier: Modifier = Modifier, color: Color = Color(0xFFF2F2EE), middle: Color = RadarPalette.accent) {
    Canvas(modifier) {
        // Merket er 169,12 × 117,65 i SVG-en: stolper 22,06 brede med 14,7 mellom, høyder 58,82 / 88,24 / 117,65.
        val scale = minOf(this.size.width / 169.12f, this.size.height / 117.65f)
        val dx = (this.size.width - 169.12f * scale) / 2f
        val dy = (this.size.height - 117.65f * scale) / 2f
        val bar = 22.06f * scale
        listOf(0f to 58.82f, 36.76f to 88.24f, 73.53f to 117.65f, 110.29f to 88.24f, 147.06f to 58.82f).forEachIndexed { i, (x, h) ->
            drawRoundRect(
                color = if (i == 2) middle else color,
                topLeft = Offset(dx + x * scale, dy),
                size = androidx.compose.ui.geometry.Size(bar, h * scale),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(bar / 2f, bar / 2f),
            )
        }
    }
}

@Composable
fun RadarTitle(title: String, lead: String?) {
    Column(Modifier.padding(bottom = 6.dp)) {
        Text(title, color = RadarPalette.text, fontSize = 36.sp, lineHeight = 42.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-1.2).sp)
        if (!lead.isNullOrBlank()) {
            Spacer(Modifier.height(8.dp))
            Text(lead, color = RadarPalette.dim, fontSize = 15.sp, lineHeight = 22.sp)
        }
    }
}

/** Rundt tekstfelt med ikon foran. Aksentkant når det har fokus, rød kant ved feil. */
@Composable
fun RadarField(
    icon: ImageVector,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    password: Boolean = false,
    isError: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onAction: () -> Unit = {},
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = RoundedCornerShape(18.dp)
    val stroke = when {
        isError -> RadarPalette.error.copy(alpha = 0.75f)
        focused -> RadarPalette.accent
        else -> RadarPalette.fieldStroke
    }
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .clip(shape)
            .background(if (isError) RadarPalette.error.copy(alpha = 0.07f) else if (focused) RadarPalette.accent.copy(alpha = 0.07f) else RadarPalette.fieldFill)
            .border(1.dp, stroke, shape)
            .padding(start = 18.dp, end = if (trailing != null) 6.dp else 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (focused) RadarPalette.accent else RadarPalette.dim, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) {
                Text(placeholder, color = RadarPalette.faint, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                interactionSource = interaction,
                textStyle = TextStyle(color = RadarPalette.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
                cursorBrush = SolidColor(RadarPalette.accent),
                visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = KeyboardOptions(
                    keyboardType = if (password) KeyboardType.Password else keyboardType,
                    imeAction = imeAction,
                    autoCorrectEnabled = false,
                ),
                keyboardActions = KeyboardActions(onDone = { onAction() }, onGo = { onAction() }, onNext = { onAction() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = placeholder },
            )
        }
        if (trailing != null) trailing()
    }
}

/** Rød feillinje med ⓘ foran. */
@Composable
fun RadarError(message: String) {
    Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(horizontal = 4.dp)) {
        Icon(Icons.Rounded.Info, contentDescription = null, tint = RadarPalette.error, modifier = Modifier.size(18.dp).padding(top = 1.dp))
        Spacer(Modifier.width(8.dp))
        Text(message, color = RadarPalette.error, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Medium)
    }
}

/** Hovedknappen: kapsel i Skjold-gull. */
@Composable
fun RadarPrimaryButton(text: String, onClick: () -> Unit, loading: Boolean = false, enabled: Boolean = true) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(56.dp)
            .clip(CircleShape)
            .background(Brush.horizontalGradient(listOf(RadarPalette.accentLight, RadarPalette.accent)), alpha = if (enabled) 1f else 0.45f)
            .trykkbar(enabled = enabled && !loading, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = RadarPalette.background, strokeWidth = 2.5.dp, modifier = Modifier.size(24.dp))
        } else {
            Text(text, color = RadarPalette.background, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold)
        }
    }
}

/** «Logg inn med Skjold»: hovedvalget når serveren er koblet til Skjold, med Skjold-merket foran. */
@Composable
fun RadarSkjoldButton(text: String, onClick: () -> Unit, loading: Boolean = false) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(54.dp)
            .clip(CircleShape)
            .background(RadarPalette.accent)
            .trykkbar(enabled = !loading, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = RadarPalette.background, strokeWidth = 2.5.dp, modifier = Modifier.size(22.dp))
        } else {
            // Ensfarget mørkt merke på den gule knappen, som i Skjold Drive
            SkjoldMark(Modifier.size(width = 22.dp, height = 16.dp), color = RadarPalette.background, middle = RadarPalette.background)
            Spacer(Modifier.width(10.dp))
            Text(text, color = RadarPalette.background, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/** Andre valg («Logg inn med kode», passkey, «Logg inn» når Skjold er hovedvalget): kapsel med tynn kant. */
@Composable
fun RadarSecondaryButton(text: String, icon: ImageVector?, onClick: () -> Unit, loading: Boolean = false, enabled: Boolean = true) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(50.dp)
            .clip(CircleShape)
            .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape)
            .trykkbar(enabled = enabled && !loading, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = RadarPalette.text, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
        } else {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = RadarPalette.text.copy(alpha = if (enabled) 1f else 0.45f), modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, color = RadarPalette.text.copy(alpha = if (enabled) 1f else 0.45f), fontSize = 15.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
fun RadarOrDivider(label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
        Box(Modifier.weight(1f).height(0.5.dp).background(RadarPalette.line))
        Text(label, color = RadarPalette.faint, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 10.dp))
        Box(Modifier.weight(1f).height(0.5.dp).background(RadarPalette.line))
    }
}

/** Serverbrikken: grønn prikk, adressen (uten http://), versjonen og «Bytt». */
@Composable
fun RadarServerChip(address: String, version: String?, changeLabel: String, contentDescription: String, onChange: () -> Unit) {
    Row(
        Modifier
            .heightIn(min = 34.dp)
            .clip(RoundedCornerShape(17.dp))
            .background(Color.White.copy(alpha = 0.07f))
            .border(1.dp, RadarPalette.fieldStroke, RoundedCornerShape(17.dp))
            .trykkbar(onClickLabel = contentDescription, onClick = onChange)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(RadarPalette.ok))
        Spacer(Modifier.width(8.dp))
        Text(
            address.removePrefix("https://").removePrefix("http://").trimEnd('/'),
            color = RadarPalette.text,
            fontSize = 13.sp,
            fontFamily = PlexMonoFamily,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (!version.isNullOrBlank()) {
            Spacer(Modifier.width(8.dp))
            Text("v$version", color = RadarPalette.faint, fontSize = 11.sp, fontFamily = PlexMonoFamily, maxLines = 1)
        }
        Spacer(Modifier.width(10.dp))
        Text(changeLabel, color = RadarPalette.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

/** Rund tilbakeknapp øverst til venstre. */
@Composable
fun RadarBackButton(contentDescription: String, onClick: () -> Unit) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.08f))
            .border(1.dp, RadarPalette.fieldStroke, CircleShape)
            .trykkbar(onClickLabel = contentDescription, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = contentDescription, tint = RadarPalette.text, modifier = Modifier.size(26.dp))
    }
}

/** Liten valgknapp (protokoll i «Avanserte valg»). */
@Composable
fun RadarChoice(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier
            .height(40.dp)
            .clip(CircleShape)
            .background(if (selected) RadarPalette.accent.copy(alpha = 0.18f) else RadarPalette.fieldFill)
            .border(1.dp, if (selected) RadarPalette.accent else RadarPalette.fieldStroke, CircleShape)
            .trykkbar(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (selected) RadarPalette.accentLight else RadarPalette.dim, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}
