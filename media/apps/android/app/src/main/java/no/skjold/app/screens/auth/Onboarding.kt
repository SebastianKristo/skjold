package no.skjold.app.screens.auth

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldBuffer
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SecureTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldColors
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import no.skjold.app.R
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.LocalSkjoldColors
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.trykkbar

// Byggeklossene for oppsett og innlogging (regel 3 i media/CLAUDE.md), som iOS-komponentene i
// apps/apple/Shared/Screens/OnboardingComponents.swift: svart bakgrunn med pustende glød øverst (indigo til venstre,
// Skjold-gul til høyre, varmere på innloggingen), logo eller toppfelt øverst, stor tung tittel og skjemaet nederst,
// hvit kapselknapp. Mål i pt fra iOS er dp her, skrift i pt er sp. Der iOS bruker Liquid Glass, bruker Android
// Material 3 Expressive i Skjold-fargene (felt, valgknapper, menyer, knapper og lasteindikatorer). Den hvite
// kapselknappen er lik iOS. Skjermene er alltid mørke, også når appen ellers står i lyst tema.

object OnboardingPalette {
    val errorRed = Color(0xFFFF665C)
    val fieldFill = Color.White.copy(alpha = 0.06f)
    val fieldStroke = Color.White.copy(alpha = 0.13f)
    val secondary = Color.White.copy(alpha = 0.62f)
    val tertiary = Color.White.copy(alpha = 0.45f)
    val indigo = Color(0xFF1C339E)
    val amber = Color(0xFFDB7A0D)
    val ember = Color(0xFF8C0D1F)
}

// MARK: - Bakgrunn

/** Svart flate med en langsom, pustende glød: dyp indigo fra venstre, Skjold-gul fra høyre. [warm] gir glødrødt. */
@Composable
fun OnboardingBackground(warm: Boolean = false, modifier: Modifier = Modifier) {
    val reduced = rememberReducedMotion()
    val transition = rememberInfiniteTransition(label = "glow")
    val animated by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(7000, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "breathe",
    )
    val breathe = if (reduced) 0f else animated
    Box(
        modifier
            .fillMaxSize()
            .background(Color.Black)
            .drawBehind {
                val m = maxOf(size.width, size.height)
                drawRect(
                    Brush.radialGradient(
                        listOf(OnboardingPalette.indigo.copy(alpha = 0.95f), Color.Transparent),
                        center = Offset(-0.05f * size.width, 0.08f * size.height),
                        radius = m * (0.55f + 0.07f * breathe),
                    ),
                )
                drawRect(
                    Brush.radialGradient(
                        listOf(OnboardingPalette.amber.copy(alpha = if (warm) 0.55f else 0.42f), Color.Transparent),
                        center = Offset(1.05f * size.width, 0f),
                        radius = m * (0.55f - 0.07f * breathe),
                    ),
                )
                if (warm) {
                    drawRect(
                        Brush.radialGradient(
                            listOf(OnboardingPalette.ember.copy(alpha = 0.55f), Color.Transparent),
                            center = Offset(0.5f * size.width, 0.14f * size.height),
                            radius = m * 0.38f,
                        ),
                    )
                }
                drawRect(
                    Brush.verticalGradient(
                        0f to Color.Transparent,
                        0.22f to Color.Transparent,
                        0.58f to Color.Black,
                    ),
                )
            },
    )
}

// MARK: - Merket

/** «Vifte»-logoen (fem trekanter, gul bakerst og hvit forrest), som MediaLogo i Design/Brand.swift. */
@Composable
fun MediaLogo(height: Dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(width = height * 1.2f, height = height)) {
        val s = size.height / 600f
        fun px(v: Float) = (v - 150f) * s
        fun py(v: Float) = (v - 222f) * s
        for (i in 0 until 5) {
            val x = 190f + i * 62f
            val path = Path().apply {
                moveTo(px(x), py(322f))
                quadraticTo(px(x), py(262f), px(x + 51.56f), py(292.69f))
                lineTo(px(x + 368.44f), py(481.31f))
                quadraticTo(px(x + 420f), py(512f), px(x + 368.44f), py(542.69f))
                lineTo(px(x + 51.56f), py(731.31f))
                quadraticTo(px(x), py(762f), px(x), py(702f))
                close()
            }
            val top = Offset(px(x), 40f * s)
            val bottom = Offset(px(x), 540f * s)
            // Skyggen skiller trekantene (iOS: svart 40 %, 20 enheter ned).
            translate(top = 14f * s) { drawPath(path, Color.Black.copy(alpha = 0.28f)) }
            val (c0, c1) = LogoColors[i]
            drawPath(path, Brush.linearGradient(listOf(c0, c1), start = top, end = bottom))
            drawPath(
                path,
                Brush.linearGradient(
                    0f to Color.White.copy(alpha = 0.5f),
                    0.45f to Color.White.copy(alpha = 0.06f),
                    1f to Color.Transparent,
                    start = top,
                    end = bottom,
                ),
            )
        }
    }
}

private val LogoColors = listOf(
    Color(0xFFFFE66D) to Color(0xFFFFB627),
    Color(0xFFFFB627) to Color(0xFFFF7B00),
    Color(0xFFFF7096) to Color(0xFFFF3D6E),
    Color(0xFFC77DFF) to Color(0xFF9D4EDD),
    Color.White to Color(0xFFE7DCFF),
)

/** Logoen og ordet SKJOLD i Sora SemiBold (BrandWordmark i iOS). [height] er høyden på bokstavene. */
@Composable
fun BrandWordmark(height: Dp = 30.dp, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.auth_brand_name)
    Row(
        modifier.clearAndSetSemantics { contentDescription = label },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        MediaLogo(height * 1.2f)
        Spacer(Modifier.width(height * 0.32f))
        Text(
            "SKJOLD",
            color = Color.White,
            fontFamily = SoraFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = (height.value * 1.05f).sp,
            letterSpacing = (height.value * 0.05f).sp,
            maxLines = 1,
            softWrap = false,
        )
    }
}

/** Skjold-logoen øverst til venstre (også i «Hvem ser på?»). */
@Composable
fun OnboardingLogo(modifier: Modifier = Modifier) {
    BrandWordmark(30.dp, modifier.padding(top = 8.dp))
}

/** Det lille appikonet «Vifte» i serverbrikken. */
@Composable
fun SkjoldAppIcon(size: Dp = 26.dp) {
    val shape = RoundedCornerShape(size * 0.26f)
    Image(
        painterResource(R.drawable.appikon_vifte),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = Modifier
            .size(size)
            .clip(shape)
            .border(0.5.dp, Color.White.copy(alpha = 0.18f), shape),
    )
}

// MARK: - Ramme

/** Hvor mange oppsettskjermer som vises (de overlapper når man går mellom dem), for lyse/mørke systemikoner. */
private object OnboardingSystemBars {
    var active = 0
}

private fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}

/**
 * Lyse systemikoner over den svarte bakgrunnen mens en oppsettskjerm vises (også oppsettveiviseren). Settes tilbake
 * etter appens tema når den siste oppsettskjermen er borte.
 */
@Composable
internal fun OnboardingSystemBarsEffect() {
    val appDark = LocalSkjoldColors.current.isDark
    val view = LocalView.current
    if (!view.isInEditMode) {
        DisposableEffect(Unit) {
            val window = view.context.findActivity()?.window
            val controller = window?.let { WindowCompat.getInsetsController(it, view) }
            OnboardingSystemBars.active++
            controller?.isAppearanceLightStatusBars = false
            controller?.isAppearanceLightNavigationBars = false
            onDispose {
                OnboardingSystemBars.active--
                if (OnboardingSystemBars.active <= 0) {
                    OnboardingSystemBars.active = 0
                    controller?.isAppearanceLightStatusBars = !appDark
                    controller?.isAppearanceLightNavigationBars = !appDark
                }
            }
        }
    }
}

/**
 * Toppfeltet øverst, alt annet festet nederst (OnboardingScaffold i iOS). Kant til kant: bakgrunnen går under
 * systemlinjene, innholdet holder seg innenfor dem og over tastaturet (safeDrawing). Ruller når tastaturet trenger plass.
 */
@Composable
fun OnboardingScaffold(
    warm: Boolean = false,
    top: @Composable () -> Unit,
    intro: (@Composable () -> Unit)? = null,
    bottom: @Composable ColumnScope.() -> Unit,
) {
    OnboardingSystemBarsEffect()
    SkjoldTheme("dark") {
        Box(Modifier.fillMaxSize()) {
            OnboardingBackground(warm)
            androidx.compose.foundation.Image(
                painter = androidx.compose.ui.res.painterResource(no.skjold.app.R.drawable.fjord),
                contentDescription = null,
                modifier = Modifier.matchParentSize(),
                contentScale = ContentScale.Crop,
            )
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(
                listOf(Color(0x4403171C), Color(0x7703171C), Color(0xFC021417)),
            )))
            // safeDrawing inkluderer tastaturet. Bruk høyden etter innrykk, også i delt vindu.
            BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                val split = maxWidth >= 680.dp && androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.35f
                val compact = maxHeight < 500.dp
                val edge = if (split) 28.dp else 20.dp
                val gap = if (compact) 6.dp else 14.dp
                Column(Modifier.fillMaxSize().padding(horizontal = edge, vertical = gap)) {
                    top()
                    Spacer(Modifier.height(gap))
                    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                        val viewport = maxHeight
                        val panelPadding = if (maxWidth >= 900.dp) 24.dp else 12.dp
                        Column(
                            Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            // Samme felter beholder fokus når tastaturet endrer høyden.
                            Column(
                                Modifier.widthIn(max = if (split) 1056.dp else 464.dp)
                                    .fillMaxWidth().heightIn(min = viewport),
                                verticalArrangement = if (split) Arrangement.Center else Arrangement.Bottom,
                            ) {
                                if (split) {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(48.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(Modifier.weight(1f)) { if (intro != null) intro() else OnboardingTitle("Skjold Media", "Logg inn med kode") }
                                        Column(Modifier.weight(1f)
                                            .background(Color.Black.copy(alpha = 0.36f), RoundedCornerShape(28.dp))
                                            .border(1.dp, Color.White.copy(alpha = 0.20f), RoundedCornerShape(28.dp))
                                            .padding(panelPadding),
                                            verticalArrangement = Arrangement.spacedBy(10.dp), content = bottom)
                                    }
                                } else {
                                    if (!compact || intro == null) intro?.invoke()
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp), content = bottom)
                                    if (!compact) Spacer(Modifier.height(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Tung tittel på to linjer og en undertittel (34 sp og 15 sp). */
@Composable
fun OnboardingTitle(title: String, subtitle: String, modifier: Modifier = Modifier) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = modifier) {
        Text(
            title,
            color = Color.White,
            fontSize = 34.sp,
            lineHeight = 39.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.9).sp,
            modifier = Modifier.semantics { heading() },
        )
        Text(subtitle, color = OnboardingPalette.secondary, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
    }
}

// MARK: - Felt

/** Avrundet feltgruppe (22 dp): tonal flate, rød ramme og rødlig fyll når [isError]. */
@Composable
fun OnboardingFieldBox(isError: Boolean = false, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    val error by animateFloatAsState(if (isError) 1f else 0f, tween(200), label = "fieldError")
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(lerpColor(OnboardingPalette.fieldFill, OnboardingPalette.errorRed.copy(alpha = 0.07f), error))
            .border(1.dp, lerpColor(OnboardingPalette.fieldStroke, OnboardingPalette.errorRed.copy(alpha = 0.65f), error), shape),
        content = content,
    )
}

private fun lerpColor(a: Color, b: Color, t: Float): Color = androidx.compose.ui.graphics.lerp(a, b, t)

/** Material 3-feltet uten egen flate (gruppen tegner den), gul markør og gul linje når feltet har fokus. */
@Composable
internal fun onboardingFieldColors(): TextFieldColors = TextFieldDefaults.colors(
    focusedTextColor = Color.White,
    unfocusedTextColor = Color.White,
    disabledTextColor = OnboardingPalette.secondary,
    errorTextColor = Color.White,
    focusedContainerColor = Color.Transparent,
    unfocusedContainerColor = Color.Transparent,
    disabledContainerColor = Color.Transparent,
    errorContainerColor = Color.Transparent,
    cursorColor = Brand.goldLight,
    errorCursorColor = Brand.goldLight,
    selectionColors = TextSelectionColors(handleColor = Brand.gold, backgroundColor = Brand.gold.copy(alpha = 0.35f)),
    focusedIndicatorColor = Brand.gold.copy(alpha = 0.85f),
    unfocusedIndicatorColor = Color.Transparent,
    disabledIndicatorColor = Color.Transparent,
    errorIndicatorColor = Color.Transparent,
    focusedPlaceholderColor = OnboardingPalette.tertiary,
    unfocusedPlaceholderColor = OnboardingPalette.tertiary,
    disabledPlaceholderColor = OnboardingPalette.tertiary,
    errorPlaceholderColor = OnboardingPalette.tertiary,
)

private val FieldTextStyle = TextStyle(fontSize = 17.sp, lineHeight = 22.sp)
private val FieldPadding = PaddingValues(start = 0.dp, end = 0.dp, top = 16.dp, bottom = 16.dp)

/** Én rad i en feltgruppe: ikonet foran (24 dp bredt, 14 dp luft), feltet og en valgfri knapp bak. */
@Composable
private fun OnboardingFieldRowLayout(
    icon: ImageVector,
    trailing: (@Composable RowScope.() -> Unit)?,
    field: @Composable RowScope.() -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(start = 18.dp, end = if (trailing != null) 6.dp else 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(24.dp), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = OnboardingPalette.tertiary, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(14.dp))
        field()
        if (trailing != null) trailing()
    }
}

/** Tekstfelt med ikon foran (adresse, brukernavn, servernavn, nøkkel). [contentType] gir autofyll. */
@Composable
fun OnboardingTextRow(
    icon: ImageVector,
    state: TextFieldState,
    placeholder: String,
    modifier: Modifier = Modifier,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    onKeyboardAction: KeyboardActionHandler? = null,
    contentType: ContentType? = null,
    enabled: Boolean = true,
) {
    OnboardingFieldRowLayout(icon, trailing = null) {
        TextField(
            state = state,
            modifier = modifier
                .weight(1f)
                .semantics {
                    contentDescription = placeholder
                    if (contentType != null) this.contentType = contentType
                },
            enabled = enabled,
            textStyle = FieldTextStyle,
            placeholder = { Text(placeholder, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            keyboardOptions = keyboardOptions,
            onKeyboardAction = onKeyboardAction,
            lineLimits = TextFieldLineLimits.SingleLine,
            colors = onboardingFieldColors(),
            contentPadding = FieldPadding,
        )
    }
}

/** Passordfelt med lås foran og øyet bak (vis/skjul), som SecureField + knappen i iOS. */
@Composable
fun OnboardingPasswordRow(
    icon: ImageVector,
    state: TextFieldState,
    placeholder: String,
    visible: Boolean,
    onToggleVisible: () -> Unit,
    modifier: Modifier = Modifier,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    onKeyboardAction: KeyboardActionHandler? = null,
    contentType: ContentType = ContentType.Password,
) {
    OnboardingFieldRowLayout(
        icon,
        trailing = {
            IconButton(onClick = onToggleVisible, modifier = Modifier.size(44.dp)) {
                Icon(
                    if (visible) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                    contentDescription = stringResource(if (visible) R.string.hide_password else R.string.show_password),
                    tint = OnboardingPalette.secondary,
                    modifier = Modifier.size(22.dp),
                )
            }
        },
    ) {
        SecureTextField(
            state = state,
            modifier = modifier
                .weight(1f)
                .semantics {
                    contentDescription = placeholder
                    this.contentType = contentType
                },
            textStyle = FieldTextStyle,
            placeholder = { Text(placeholder, fontSize = 17.sp, maxLines = 1) },
            textObfuscationMode = if (visible) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
            keyboardOptions = keyboardOptions,
            onKeyboardAction = onKeyboardAction,
            colors = onboardingFieldColors(),
            contentPadding = FieldPadding,
        )
    }
}

@Composable
fun OnboardingFieldDivider() {
    Box(
        Modifier
            .fillMaxWidth()
            .height(0.5.dp)
            .background(Color.White.copy(alpha = 0.10f)),
    )
}

/** Bare sifre, høyst fem (porten). */
internal object PortInputTransformation : InputTransformation {
    override fun TextFieldBuffer.transformInput() {
        val current = asCharSequence().toString()
        val digits = current.filter(Char::isDigit).take(5)
        if (digits != current) replace(0, length, digits)
    }
}

/** Rød feillinje med ⓘ-merket ring foran. Gir et feil-dunk når den dukker opp eller endres. */
@Composable
fun OnboardingErrorRow(message: String) {
    val view = LocalView.current
    LaunchedEffect(message) {
        if (message.isNotEmpty()) {
            view.performHapticFeedback(
                if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS,
            )
        }
    }
    Row(verticalAlignment = Alignment.Top, modifier = Modifier.padding(horizontal = 6.dp)) {
        Icon(
            Icons.Rounded.ErrorOutline,
            contentDescription = null,
            tint = OnboardingPalette.errorRed,
            modifier = Modifier.padding(top = 1.dp).size(18.dp),
        )
        Spacer(Modifier.width(7.dp))
        Text(message, color = OnboardingPalette.errorRed, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
    }
}

/** Feillinjen som tones og glir inn under feltene, og ut igjen når feilen er borte. */
@Composable
fun ColumnScope.OnboardingErrorSlot(message: String?) {
    var last by remember { mutableStateOf("") }
    LaunchedEffect(message) { if (message != null) last = message }
    AnimatedVisibility(
        visible = message != null,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically(),
    ) {
        OnboardingErrorRow(message ?: last)
    }
}

// MARK: - Knapper

/** Hvit kapselknapp i full bredde (lik iOS). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun OnboardingPrimaryButton(
    text: String,
    onClick: () -> Unit,
    loading: Boolean = false,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .clip(CircleShape)
            .background(Color(0xFFF0C46A).copy(alpha = if (enabled) 1f else 0.5f))
            .trykkbar(enabled = enabled && !loading, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            color = Color.Black.copy(alpha = if (loading) 0f else 1f),
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
        )
        if (loading) LoadingIndicator(color = Color.Black, modifier = Modifier.size(34.dp))
    }
}

/** Kapselknapp for andre valg («Logg inn med kode», passkey …): Material 3 Expressive, tonal i Skjold-fargene. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun OnboardingSecondaryButton(
    text: String,
    icon: ImageVector?,
    onClick: () -> Unit,
    loading: Boolean = false,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    FilledTonalButton(
        onClick = onClick,
        shapes = ButtonDefaults.shapes(),
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        enabled = enabled && !loading,
        colors = ButtonDefaults.filledTonalButtonColors(
            containerColor = Color.White.copy(alpha = 0.08f),
            contentColor = Color.White,
            disabledContainerColor = Color.White.copy(alpha = 0.06f),
            disabledContentColor = Color.White.copy(alpha = 0.55f),
        ),
        border = BorderStroke(1.dp, OnboardingPalette.fieldStroke),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 10.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.semantics(mergeDescendants = true) {},
            ) {
                if (icon != null) {
                    Icon(icon, contentDescription = null, modifier = Modifier.size(19.dp))
                    Spacer(Modifier.width(10.dp))
                }
                Text(
                    text,
                    color = if (loading) Color.Transparent else Color.Unspecified,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (loading) LoadingIndicator(color = Color.White, modifier = Modifier.size(30.dp))
        }
    }
}

/** Tynn «eller»-strek mellom skjemaet og de andre innloggingsvalgene. */
@Composable
fun OnboardingOrDivider(label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) {
        Box(Modifier.weight(1f).height(0.5.dp).background(Color.White.copy(alpha = 0.14f)))
        Text(
            label,
            color = OnboardingPalette.tertiary,
            fontSize = 16.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.padding(horizontal = 14.dp),
        )
        Box(Modifier.weight(1f).height(0.5.dp).background(Color.White.copy(alpha = 0.14f)))
    }
}

/** Rund tilbakeknapp (Material 3 Expressive, former som endrer seg ved trykk). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun OnboardingBackButton(contentDescription: String, onClick: () -> Unit) {
    FilledTonalIconButton(
        onClick = onClick,
        shapes = IconButtonDefaults.shapes(),
        modifier = Modifier.size(48.dp),
        colors = IconButtonDefaults.filledTonalIconButtonColors(
            containerColor = Color(0x88081C21),
            contentColor = Color.White,
        ),
    ) {
        Icon(
            Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
            contentDescription = contentDescription,
            modifier = Modifier.size(30.dp),
        )
    }
}

/**
 * Serverbrikken øverst til høyre på innloggingen: appikonet, servernavnet og en pil. Åpner en meny med adressen og
 * «Bytt server» (Material 3 Expressive-meny).
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun OnboardingServerChip(name: String, address: String?, onChangeServer: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = stringResource(R.string.auth_server_label, name)
    Box {
        FilledTonalButton(
            onClick = { open = true },
            shapes = ButtonDefaults.shapes(),
            colors = ButtonDefaults.filledTonalButtonColors(
                containerColor = Color(0x88081C21),
                contentColor = Color.White,
            ),
            border = BorderStroke(0.5.dp, Color.White.copy(alpha = 0.18f)),
            contentPadding = PaddingValues(start = 7.dp, end = 14.dp, top = 7.dp, bottom = 7.dp),
            modifier = Modifier
                .heightIn(min = 40.dp)
                .semantics { contentDescription = label },
        ) {
            SkjoldAppIcon(26.dp)
            Spacer(Modifier.width(10.dp))
            Text(
                name,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 180.dp),
            )
            Spacer(Modifier.width(10.dp))
            Icon(
                Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = OnboardingPalette.secondary,
                modifier = Modifier.size(18.dp),
            )
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            shape = RoundedCornerShape(20.dp),
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        ) {
            if (!address.isNullOrEmpty()) {
                Text(
                    address,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .widthIn(max = 280.dp)
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
            DropdownMenuItem(
                text = { Text(stringResource(R.string.change_server)) },
                leadingIcon = { Icon(Icons.Rounded.SwapHoriz, contentDescription = null) },
                onClick = {
                    open = false
                    onChangeServer()
                },
            )
        }
    }
}

/** Toppfeltet på innloggingen: rund tilbakeknapp til venstre, serverbrikken til høyre. */
@Composable
fun OnboardingTopBar(onBack: () -> Unit, serverName: String, serverAddress: String?, onChangeServer: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(top = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OnboardingBackButton(stringResource(R.string.back), onBack)
        Spacer(Modifier.weight(1f))
        OnboardingServerChip(serverName, serverAddress, onChangeServer)
    }
}

/** «Avanserte valg» med tannhjul og en pil som snur seg. */
@Composable
fun OnboardingAdvancedToggle(expanded: Boolean, onToggle: () -> Unit) {
    val rotation by animateFloatAsState(if (expanded) 180f else 0f, label = "advancedChevron")
    val state = stringResource(if (expanded) R.string.auth_shown else R.string.auth_hidden)
    TextButton(
        onClick = onToggle,
        colors = ButtonDefaults.textButtonColors(contentColor = OnboardingPalette.secondary),
        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 4.dp),
        modifier = Modifier.semantics { stateDescription = state },
    ) {
        Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(19.dp))
        Spacer(Modifier.width(10.dp))
        Text(stringResource(R.string.advanced_options), fontSize = 16.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.width(10.dp))
        Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = null, modifier = Modifier.size(18.dp).rotate(rotation))
    }
}

/** Valg i én rad (Protokoll: Auto / HTTPS / HTTP) som tilkoblede Material 3 Expressive-knapper. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun <T> OnboardingSegmented(options: List<Pair<T, String>>, selection: T, onSelect: (T) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
        options.forEachIndexed { index, (value, label) ->
            val checked = selection == value
            ToggleButton(
                checked = checked,
                onCheckedChange = { onSelect(value) },
                shapes = when (index) {
                    0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                    options.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                },
                colors = ToggleButtonDefaults.toggleButtonColors(
                    containerColor = Color.White.copy(alpha = 0.08f),
                    contentColor = Color.White.copy(alpha = 0.85f),
                    checkedContainerColor = Brand.gold,
                    checkedContentColor = Color(0xFF1A1200),
                ),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                modifier = Modifier
                    .heightIn(min = 40.dp)
                    .semantics {
                        role = Role.RadioButton
                        selected = checked
                    },
            ) {
                Text(label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
        }
    }
}

/** Liten fotnote-tekst (13 sp) i tertiærfarge. */
@Composable
fun OnboardingFootnote(text: String, modifier: Modifier = Modifier, textAlign: TextAlign? = null) {
    Text(
        text,
        color = OnboardingPalette.tertiary,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        textAlign = textAlign,
        modifier = modifier,
    )
}

// MARK: - Kode

/** QR-koden (én piksel per modul) skalert skarpt opp i et avrundet hvitt kort med skygge. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun QrCard(bitmap: Bitmap?, size: Dp, contentDescription: String) {
    val shape = RoundedCornerShape(size * 0.12f)
    Box(
        Modifier
            .size(size)
            .shadow(18.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(shape)
            .background(Color.White)
            .padding(size * 0.06f)
            .semantics { this.contentDescription = contentDescription },
        contentAlignment = Alignment.Center,
    ) {
        if (bitmap != null) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = null,
                filterQuality = FilterQuality.None,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            LoadingIndicator(color = Color.Black, modifier = Modifier.size(40.dp))
        }
    }
}

/** "9:42" */
fun formatCountdown(millis: Long): String {
    val total = (millis.coerceAtLeast(0) / 1000).toInt()
    return "%d:%02d".format(total / 60, total % 60)
}
