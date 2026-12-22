package no.skjold.app.screens.settings

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.theme.Skj

// Material 3 Expressive-utgaven av iOS-skjemaene (Form / List i .insetGrouped) for telefon og nettbrett
// (regel 10 i media/CLAUDE.md): samme seksjoner, rader, tekster og rekkefølge som på iPhone og iPad, men med tonale
// flater (surfaceContainer*), ekspressive former (stor ytre radius, små indre hjørner, 2 dp mellomrom mellom radene),
// ekspressive menyer, ark og dialoger i Skjold-fargene i stedet for Liquid Glass. Brukes av innstillingene,
// nedlastingene, «Koble til en enhet», forespørslene, Direkte-TV og «Se sammen».

/** Mål for skjemaene (iOS insetGrouped → Material 3 Expressive-liste). */
object FormMetrics {
    /** Ytre hjørner på en gruppe. */
    val outer: Dp = 24.dp
    /** Indre hjørner mellom radene i en gruppe. */
    val inner: Dp = 6.dp
    /** Mellomrom mellom radene (bakgrunnen synes). */
    val gap: Dp = 2.dp
    /** Høyeste bredde på skjemaene (iPad: lesbar bredde). */
    val maxWidth: Dp = 720.dp
}

/** Flaten bak radene. */
@Composable
fun formRowColor(): Color = MaterialTheme.colorScheme.surfaceContainerHigh

// ---------------------------------------------------------------- toppfelt

/**
 * Toppfeltet i et ark på iOS (stor tittel under en verktøyrad): [leading] øverst til venstre («Avbryt»),
 * [trailing] øverst til høyre («Ferdig»), og tittelen stor under.
 */
@Composable
fun FormLargeHeader(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Column(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(horizontal = Skj.gutter),
    ) {
        Row(Modifier.fillMaxWidth().height(52.dp), verticalAlignment = Alignment.CenterVertically) {
            leading?.invoke()
            Spacer(Modifier.weight(1f))
            trailing?.invoke(this)
        }
        Text(
            title,
            style = MaterialTheme.typography.headlineLarge,
            color = Skj.colors.label,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(bottom = if (subtitle == null) 4.dp else 0.dp),
        )
        subtitle?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel, modifier = Modifier.padding(bottom = 4.dp))
        }
    }
}

/** Liten tittel midt i toppfeltet (iOS `.inlineNavigationTitle()`), med knapper på hver side. */
@Composable
fun FormInlineHeader(
    title: String,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Box(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .height(56.dp)
            .padding(horizontal = Skj.gutter),
    ) {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            color = Skj.colors.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.align(Alignment.Center).padding(horizontal = 96.dp),
        )
        Box(Modifier.align(Alignment.CenterStart)) { leading?.invoke() }
        Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically) { trailing?.invoke(this) }
    }
}

/** «Ferdig» / «Avbryt» / «Lagre» i toppfeltet. [emphasized] = bekreftelse (halvfet). */
@Composable
fun HeaderTextButton(text: String, onClick: () -> Unit, emphasized: Boolean = false, enabled: Boolean = true) {
    TextButton(onClick = onClick, enabled = enabled, contentPadding = PaddingValues(horizontal = 12.dp)) {
        Text(
            text,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (emphasized) FontWeight.SemiBold else FontWeight.Normal,
            color = if (enabled) Skj.colors.accent else Skj.colors.secondaryLabel,
        )
    }
}

/** Rund tonal ikonknapp i toppfeltet (tilbake, lukk). */
@Composable
fun HeaderIconButton(icon: ImageVector, contentDescription: String?, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 40.dp) {
    FilledTonalIconButton(
        onClick = onClick,
        modifier = modifier.size(size),
        colors = IconButtonDefaults.filledTonalIconButtonColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
            contentColor = Skj.colors.label,
        ),
    ) {
        Icon(icon, contentDescription, modifier = Modifier.size(size * 0.5f))
    }
}

// ---------------------------------------------------------------- seksjoner og rader

/**
 * En seksjon i skjemaet: overskrift (Skjold-gull), radene som en sammenhengende ekspressiv gruppe og en fotnote.
 * Radene legger selv på flaten med små hjørner; gruppen klipper de ytre hjørnene store.
 */
@Composable
fun FormSection(
    header: String? = null,
    modifier: Modifier = Modifier,
    footer: String? = null,
    footerColor: Color? = null,
    footerContent: (@Composable ColumnScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(modifier.fillMaxWidth().padding(top = 22.dp)) {
        header?.let {
            Text(
                it,
                style = MaterialTheme.typography.labelLarge,
                color = Skj.colors.accent,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp),
            )
        }
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(FormMetrics.outer)),
            verticalArrangement = Arrangement.spacedBy(FormMetrics.gap),
            content = content,
        )
        if (footer != null || footerContent != null) {
            Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                footer?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = footerColor ?: Skj.colors.secondaryLabel)
                }
                footerContent?.invoke(this)
            }
        }
    }
}

/** Grunnraden: tonal flate med små hjørner, minst 56 dp høy, trykkbar når [onClick] er satt. */
@Composable
fun FormRow(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    enabled: Boolean = true,
    contentPadding: PaddingValues = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
    minHeight: Dp = 56.dp,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = minHeight)
            .clip(RoundedCornerShape(FormMetrics.inner))
            .background(formRowColor())
            .then(if (onClick != null) Modifier.clickable(enabled = enabled, onClick = onClick) else Modifier)
            .padding(contentPadding),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** Fri rad (kolonne) med samme flate, for eget innhold. */
@Composable
fun FormBlock(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(FormMetrics.inner))
            .background(formRowColor())
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(contentPadding),
        content = content,
    )
}

@Composable
private fun RowIcon(icon: ImageVector?, tint: Color) {
    if (icon == null) return
    Icon(icon, null, tint = tint, modifier = Modifier.size(22.dp))
    Spacer(Modifier.width(14.dp))
}

/** iOS `LabeledContent`: tittel til venstre, verdien grå til høyre. */
@Composable
fun FormValueRow(title: String, value: String, icon: ImageVector? = null, valueMaxLines: Int = 2) {
    FormRow {
        RowIcon(icon, Skj.colors.accent)
        Text(title, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label, maxLines = 1)
        Spacer(Modifier.width(16.dp))
        Text(
            value,
            style = MaterialTheme.typography.bodyLarge,
            color = Skj.colors.secondaryLabel,
            maxLines = valueMaxLines,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f),
        )
    }
}

/** Knapp i skjemaet (iOS `Button` i `Form`): aksentfarget tekst, rød når [destructive]. */
@Composable
fun FormButtonRow(
    title: String,
    onClick: () -> Unit,
    icon: ImageVector? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    busy: Boolean = false,
    value: String? = null,
) {
    val color = when {
        !enabled -> Skj.colors.secondaryLabel
        destructive -> MaterialTheme.colorScheme.error
        else -> Skj.colors.accent
    }
    FormRow(onClick = onClick, enabled = enabled && !busy) {
        RowIcon(icon, color)
        Text(title, style = MaterialTheme.typography.bodyLarge, color = color, modifier = Modifier.weight(1f))
        value?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.secondaryLabel, maxLines = 1) }
        if (busy) {
            Spacer(Modifier.width(8.dp))
            SkjoldLoading(size = 28.dp)
        }
    }
}

/** iOS `NavigationLink`: tittel og pil til høyre. */
@Composable
fun FormLinkRow(title: String, onClick: () -> Unit, icon: ImageVector? = null, value: String? = null) {
    FormRow(onClick = onClick) {
        RowIcon(icon, Skj.colors.accent)
        Text(title, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label, modifier = Modifier.weight(1f))
        value?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.secondaryLabel, maxLines = 1) }
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = Skj.colors.secondaryLabel)
    }
}

/** iOS `Toggle`: Material 3-bryter med hake i tommelen. */
@Composable
fun FormSwitchRow(title: String, checked: Boolean, onChange: (Boolean) -> Unit, subtitle: String? = null, enabled: Boolean = true, icon: ImageVector? = null) {
    FormRow(
        modifier = Modifier.semantics { role = Role.Switch },
        onClick = { onChange(!checked) },
        enabled = enabled,
        contentPadding = PaddingValues(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
    ) {
        RowIcon(icon, Skj.colors.label)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label)
            subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel) }
        }
        Spacer(Modifier.width(12.dp))
        SkjoldSwitch(checked, onChange, enabled = enabled)
    }
}

/** Material 3-bryteren i Skjold-gull, med hake når den er på. */
@Composable
fun SkjoldSwitch(checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean = true) {
    Switch(
        checked = checked,
        onCheckedChange = onChange,
        enabled = enabled,
        thumbContent = if (checked) {
            { Icon(Icons.Rounded.Check, null, modifier = Modifier.size(SwitchDefaults.IconSize)) }
        } else null,
        colors = SwitchDefaults.colors(
            checkedTrackColor = Skj.colors.accent,
            checkedThumbColor = Skj.colors.onAccent,
            checkedIconColor = Skj.colors.accent,
        ),
    )
}

/**
 * iOS `Picker` i et skjema (menystil): verdien til høyre med ⇅, og en ekspressiv meny med hake ved det valgte.
 */
@Composable
fun <T> FormPickerRow(title: String, options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit, icon: ImageVector? = null) {
    var open by remember { mutableStateOf(false) }
    val label = options.firstOrNull { it.first == selected }?.second ?: "–"
    FormRow(onClick = { open = true }) {
        RowIcon(icon, Skj.colors.label)
        Text(title, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(12.dp))
        Box {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    label,
                    style = MaterialTheme.typography.bodyLarge,
                    color = Skj.colors.secondaryLabel,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = if (icon == null) 200.dp else 132.dp),
                )
                Icon(Icons.Rounded.KeyboardArrowDown, null, tint = Skj.colors.secondaryLabel, modifier = Modifier.size(18.dp))
            }
            SkjoldMenu(expanded = open, onDismiss = { open = false }) {
                options.forEach { (value, text) ->
                    SkjoldMenuItem(text, checked = value == selected, onClick = {
                        open = false
                        if (value != selected) onSelect(value)
                    })
                }
            }
        }
    }
}

/** Tekstfelt som rad (iOS `TextField` / `SecureField` i et skjema): plassholderen står i feltet. */
@Composable
fun FormTextFieldRow(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    password: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
    imeAction: ImeAction = ImeAction.Done,
    onSubmit: () -> Unit = {},
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    leadingIcon: ImageVector? = null,
) {
    val c = Skj.colors
    FormRow(modifier, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp)) {
        RowIcon(leadingIcon, c.secondaryLabel)
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = textStyle.copy(color = c.label),
            cursorBrush = SolidColor(c.accent),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(
                capitalization = capitalization,
                autoCorrectEnabled = false,
                keyboardType = if (password && keyboardType == KeyboardType.Text) KeyboardType.Password else keyboardType,
                imeAction = imeAction,
            ),
            keyboardActions = KeyboardActions(onDone = { onSubmit() }, onGo = { onSubmit() }, onSearch = { onSubmit() }, onNext = { onSubmit() }),
            modifier = Modifier.weight(1f).padding(vertical = 16.dp),
            decorationBox = { inner ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) Text(placeholder, style = textStyle, color = c.secondaryLabel.copy(alpha = 0.7f), maxLines = 1)
                    inner()
                }
            },
        )
    }
}

/** Liten forklaring som egen rad (iOS: `Text(note).font(.footnote)` i seksjonen). */
@Composable
fun FormNoteRow(text: String, color: Color = Skj.colors.secondaryLabel) {
    FormRow(minHeight = 0.dp, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)) {
        Text(text, style = MaterialTheme.typography.bodySmall, color = color)
    }
}

// ---------------------------------------------------------------- menyer

/** Ekspressiv meny: store hjørner, tonal flate i Skjold-fargene. */
@Composable
fun SkjoldMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    offset: DpOffset = DpOffset(0.dp, 0.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss,
        modifier = modifier.widthIn(min = 200.dp),
        offset = offset,
        shape = RoundedCornerShape(20.dp),
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        shadowElevation = 8.dp,
        content = content,
    )
}

/** Valg i en ekspressiv meny; det valgte får tonal flate og hake, destruktive er røde. */
@Composable
fun SkjoldMenuItem(
    text: String,
    onClick: () -> Unit,
    icon: ImageVector? = null,
    checked: Boolean = false,
    destructive: Boolean = false,
    enabled: Boolean = true,
) {
    val color = if (destructive) MaterialTheme.colorScheme.error else Skj.colors.label
    DropdownMenuItem(
        text = { Text(text, style = MaterialTheme.typography.bodyLarge, fontWeight = if (checked) FontWeight.SemiBold else null) },
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier
            .padding(horizontal = 6.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(if (checked) Skj.colors.accent.copy(alpha = 0.16f) else Color.Transparent),
        leadingIcon = icon?.let { { Icon(it, null) } },
        trailingIcon = if (checked) {
            { Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) }
        } else null,
        colors = MenuDefaults.itemColors(
            textColor = color,
            leadingIconColor = if (destructive) color else Skj.colors.secondaryLabel,
        ),
    )
}

/** Overskrift øverst i en meny (navnet på profilen). */
@Composable
fun SkjoldMenuHeader(title: String, subtitle: String? = null) {
    Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall, color = Skj.colors.label)
        subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel) }
    }
}

@Composable
fun SkjoldMenuDivider() {
    HorizontalDivider(Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Skj.colors.separator)
}

// ---------------------------------------------------------------- dialoger og ark

/** Ekspressiv bekreftelse (iOS `alert`): tittel, tekst, «Avbryt» og en fylt knapp (rød når [destructive]). */
@Composable
fun SkjoldConfirmDialog(
    title: String,
    message: String?,
    confirmText: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = true,
    dismissText: String = "Avbryt",
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(28.dp),
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        title = { Text(title, style = MaterialTheme.typography.titleLarge) },
        text = message?.let { { Text(it, style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel) } },
        confirmButton = {
            Button(
                onClick = {
                    onDismiss()
                    onConfirm()
                },
                colors = if (destructive) {
                    ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = Color.White)
                } else {
                    ButtonDefaults.buttonColors(containerColor = Skj.colors.accent, contentColor = Skj.colors.onAccent)
                },
            ) { Text(confirmText) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(dismissText, color = Skj.colors.label) } },
    )
}

/** Et valg i [SkjoldActionSheet]. */
data class SheetAction(
    val title: String,
    val icon: ImageVector? = null,
    val destructive: Boolean = false,
    val onClick: () -> Unit,
)

/**
 * iOS `confirmationDialog` (handlingsark nederst på iPhone): tittel og tekst øverst, valgene som en ekspressiv gruppe
 * og «Avbryt» under. Arket lukkes med animasjon før valget utføres.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SkjoldActionSheet(
    title: String?,
    message: String?,
    actions: List<SheetAction>,
    onDismiss: () -> Unit,
    cancelText: String = "Avbryt",
) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    fun close(after: () -> Unit = {}) {
        scope.launch { state.hide() }.invokeOnCompletion {
            onDismiss()
            after()
        }
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = state,
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 16.dp)
                .navigationBarsPadding(),
        ) {
            if (title != null || message != null) {
                Column(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    title?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.titleMedium, color = Skj.colors.label, textAlign = TextAlign.Center)
                    }
                    message?.takeIf { it.isNotBlank() }?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodyMedium,
                            color = Skj.colors.secondaryLabel,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(FormMetrics.outer)),
                verticalArrangement = Arrangement.spacedBy(FormMetrics.gap),
            ) {
                actions.forEach { action ->
                    FormRow(onClick = { close(action.onClick) }) {
                        val color = if (action.destructive) MaterialTheme.colorScheme.error else Skj.colors.label
                        action.icon?.let {
                            Icon(it, null, tint = color, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.width(14.dp))
                        }
                        Text(action.title, style = MaterialTheme.typography.bodyLarge, color = color)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            FilledTonalButton(
                onClick = { close() },
                modifier = Modifier.fillMaxWidth().height(56.dp),
                colors = ButtonDefaults.filledTonalButtonColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                    contentColor = Skj.colors.label,
                ),
            ) { Text(cancelText, style = MaterialTheme.typography.labelLarge) }
        }
    }
}

/**
 * iOS-ark med eget innhold (`.sheet { NavigationStack { … } }`): ekspressivt bunnark som går helt opp. [content] får
 * `close`, som lukker arket med animasjon.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FormSheet(
    onDismiss: () -> Unit,
    containerColor: Color = MaterialTheme.colorScheme.surfaceContainerLow,
    content: @Composable ColumnScope.(close: () -> Unit) -> Unit,
) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val close: () -> Unit = {
        scope.launch { state.hide() }.invokeOnCompletion { onDismiss() }
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = state,
        containerColor = containerColor,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(Modifier.fillMaxWidth()) { content(close) }
    }
}

/** Toppfeltet i et [FormSheet]: knapp til venstre, tittel i midten, knapp til høyre (uten statuslinjeplass). */
@Composable
fun FormSheetHeader(
    title: String,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Box(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp)) {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            color = Skj.colors.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.align(Alignment.Center).padding(horizontal = 96.dp),
        )
        Box(Modifier.align(Alignment.CenterStart)) { leading?.invoke() }
        Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically) { trailing?.invoke(this) }
    }
}

// ---------------------------------------------------------------- segmentvalg og knapper

/**
 * iOS segmentert `Picker` / pillevelger → Material 3 Expressive koblet knappegruppe: det valgte segmentet blir en
 * fylt pille i Skjold-gull (hjørnene spretter rundt), de andre er tonale med små indre hjørner.
 * [fill] = segmentene deler bredden; ellers så brede som teksten.
 */
@Composable
fun SkjoldSegmented(
    count: Int,
    selected: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    fill: Boolean = true,
    height: Dp = 40.dp,
    label: @Composable RowScope.(index: Int, selected: Boolean) -> Unit,
) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(FormMetrics.gap)) {
        for (i in 0 until count) {
            val on = i == selected
            val full = height / 2
            val bounce = spring<Dp>(dampingRatio = 0.55f, stiffness = Spring.StiffnessMediumLow)
            val inner by animateDpAsState(if (on) full else 8.dp, bounce, label = "segment-corner")
            val start = if (i == 0) full else inner
            val end = if (i == count - 1) full else inner
            val shape = RoundedCornerShape(topStart = start, bottomStart = start, topEnd = end, bottomEnd = end)
            val bg = if (on) Skj.colors.accent else MaterialTheme.colorScheme.surfaceContainerHighest
            val fg = if (on) Skj.colors.onAccent else Skj.colors.label
            Row(
                (if (fill) Modifier.weight(1f) else Modifier)
                    .height(height)
                    .clip(shape)
                    .background(bg)
                    .clickable(role = Role.Tab) { onSelect(i) }
                    .semantics { this.selected = on }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            ) {
                CompositionLocalProvider(LocalContentColor provides fg) {
                    label(i, on)
                }
            }
        }
    }
}

/** Enkel utgave med tekster. */
@Composable
fun SkjoldSegmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier, fill: Boolean = true) {
    SkjoldSegmented(options.size, selected, onSelect, modifier, fill) { i, on ->
        Text(
            options[i],
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium,
            color = LocalContentColor.current,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Hovedknapp (iOS `skjoldPrimaryButton`): fylt pille i Skjold-gull; rød når [destructive]. */
@Composable
fun SkjoldFilledButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    busy: Boolean = false,
    destructive: Boolean = false,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = modifier.heightIn(min = 52.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (destructive) MaterialTheme.colorScheme.error else Skj.colors.accent,
            contentColor = if (destructive) Color.White else Skj.colors.onAccent,
        ),
        contentPadding = PaddingValues(horizontal = 24.dp),
    ) {
        if (busy) {
            SkjoldLoading(size = 28.dp, color = if (destructive) Color.White else Skj.colors.onAccent)
        } else {
            icon?.let {
                Icon(it, null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
    }
}

/** Sekundærknapp (iOS `skjoldSecondaryButton`): tonal pille. [destructive] = rød tekst. */
@Composable
fun SkjoldTonalButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    busy: Boolean = false,
    destructive: Boolean = false,
    height: Dp = 52.dp,
) {
    FilledTonalButton(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = modifier.heightIn(min = height),
        colors = ButtonDefaults.filledTonalButtonColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
            contentColor = if (destructive) MaterialTheme.colorScheme.error else Skj.colors.label,
        ),
        contentPadding = PaddingValues(horizontal = 20.dp),
    ) {
        if (busy) {
            SkjoldLoading(size = 28.dp)
        } else {
            icon?.let {
                Icon(it, null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
    }
}

// ---------------------------------------------------------------- lasting og tomme sider

/** Material 3 Expressive lasteindikator (formene som skifter) i Skjold-gull. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SkjoldLoading(modifier: Modifier = Modifier, size: Dp = 48.dp, color: Color = Skj.colors.accent) {
    LoadingIndicator(modifier = modifier.size(size), color = color)
}

/** Lasteindikatoren midt på siden. */
@Composable
fun SkjoldLoadingBox(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) { SkjoldLoading() }
}

/** iOS `ContentUnavailableView`: ikon, tittel og forklaring midt på siden. */
@Composable
fun FormEmptyState(title: String, message: String?, icon: ImageVector, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 32.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, tint = Skj.colors.secondaryLabel, modifier = Modifier.size(48.dp))
        Spacer(Modifier.height(4.dp))
        Text(
            title,
            fontFamily = SoraFamily,
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
            color = Skj.colors.label,
            textAlign = TextAlign.Center,
        )
        message?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel, textAlign = TextAlign.Center)
        }
    }
}
