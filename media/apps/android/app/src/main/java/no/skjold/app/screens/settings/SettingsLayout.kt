package no.skjold.app.screens.settings

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import no.skjold.app.nav.navigationAccent
import no.skjold.app.ui.theme.LocalSkjoldColors
import no.skjold.app.ui.theme.Skj

internal fun useSettingsPanes(tablet: Boolean, widthDp: Float) = tablet && widthDp >= 600f

internal enum class SettingsPage(val title: String, val icon: ImageVector, val tint: Color, val keywords: String) {
    Playback("Avspilling", Icons.Rounded.PlayArrow, Color(0xFFFF9986),
        "videokvalitet kvalitet på wi-fi mobildata intro sammendrag rulletekst automatikk hopp over reklame spill neste episode lydspråk"),
    Subtitles("Undertekster", Icons.Rounded.Subtitles, Color(0xFFC19AF9), "vis foretrukket språk teksting tvungne"),
    Downloads("Nedlastinger", Icons.Rounded.Download, Color(0xFF94D982), "på enheten lagringsplass ledig slett etter sett"),
    Account("Konto og profil", Icons.Rounded.PersonOutline, Color(0xFF89BCFC),
        "bruker rolle bytt del husstanden endre passord koble til enhet påloggede enheter logg ut passkey skjold cloud"),
    Server("Server", Icons.Rounded.Dns, Color(0xFFC19AF9),
        "navn adresse versjon tilkobling lokal forbindelse forespørsler oppdater administrasjon bytt oppsettveiviser"),
    AppIcon("Appikon", Icons.Rounded.Palette, Color(0xFF94D982), "ikon hjemskjerm"),
    About("Om appen", Icons.Rounded.Info, Color(0xFF89BCFC),
        "utseende tema mørkt lyst systemet bildebuffer tøm hva er nytt versjon krasjrapport");

    fun matches(query: String): Boolean {
        val index = normalize("$title $keywords")
        return normalize(query).split(' ').all { it in index }
    }

    private fun normalize(value: String) = value.lowercase().replace("-", "").replace("‑", "")
}

@Composable
internal fun SettingsLayout(close: () -> Unit, content: @Composable (SettingsPage) -> Unit) {
    var selected by rememberSaveable { mutableStateOf<SettingsPage?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val dark = Skj.colors.isDark
    val accent = navigationAccent()
    val background = if (dark) Color(0xFF110F11) else Color(0xFFFFF8F6)
    val surface = if (dark) Color(0xFF251F20) else Color(0xFFF6EAE7)
    val colors = Skj.colors.copy(background = background, accent = accent, onAccent = if (dark) Color(0xFF471B14) else Color.White)
    CompositionLocalProvider(LocalSkjoldColors provides colors) {
        MaterialTheme(colorScheme = MaterialTheme.colorScheme.copy(
            primary = accent, onPrimary = colors.onAccent, background = background, surfaceContainerHigh = surface,
        )) {
            BoxWithConstraints(Modifier.fillMaxSize().background(background).safeDrawingPadding()) {
                val split = useSettingsPanes(Skj.tablet, maxWidth.value)
                val paneWidth = (maxWidth * 0.4f).coerceIn(248.dp, 380.dp)
                val matches = SettingsPage.entries.filter { it.matches(query) }
                fun choose(page: SettingsPage) {
                    focus.clearFocus()
                    selected = page
                }
                fun back() {
                    focus.clearFocus()
                    when {
                        !split && selected != null -> selected = null
                        query.isNotEmpty() -> query = ""
                        else -> close()
                    }
                }
                BackHandler(enabled = (!split && selected != null) || query.isNotEmpty()) { back() }
                val menuScroll = rememberScrollState()
                Row(Modifier.fillMaxSize()) {
                    if (split || selected == null) {
                        val menuWidth = if (split) Modifier.width(paneWidth)
                            else Modifier.fillMaxWidth()
                        Column(menuWidth.fillMaxHeight().verticalScroll(menuScroll).padding(horizontal = 16.dp, vertical = 8.dp)) {
                            SettingsBack(::back)
                            Text("Innstillinger", Modifier.semantics { heading() }, color = colors.label,
                                style = if (split && paneWidth < 288.dp) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
                            TextField(
                                value = query, onValueChange = { query = it },
                                modifier = Modifier.fillMaxWidth().padding(vertical = 20.dp),
                                placeholder = { Text("Søk i innstillinger", style = MaterialTheme.typography.bodyMedium) },
                                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                                trailingIcon = if (query.isEmpty()) null else ({
                                    IconButton(onClick = { query = "" }) { Icon(Icons.Rounded.Close, "Tøm søk") }
                                }),
                                singleLine = true, shape = CircleShape,
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = {
                                    matches.firstOrNull()?.let { choose(it) } ?: focus.clearFocus()
                                }),
                                colors = TextFieldDefaults.colors(
                                    focusedContainerColor = surface, unfocusedContainerColor = surface,
                                    focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
                                ),
                            )
                            if (matches.isEmpty()) Text("Ingen treff", color = colors.secondaryLabel)
                            matches.groupBy { it.ordinal < SettingsPage.Account.ordinal }.values.forEach { group ->
                                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    group.forEach { page ->
                                        val active = split && (selected ?: SettingsPage.Playback) == page
                                        SettingsMenuRow(page, active) { choose(page) }
                                    }
                                }
                                Spacer(Modifier.height(20.dp))
                            }
                        }
                    }
                    if (split) VerticalDivider(color = colors.separator)
                    if (split || selected != null) {
                        val page = selected ?: SettingsPage.Playback
                        key(page) {
                            Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState())
                                .padding(horizontal = 16.dp).padding(top = 8.dp, bottom = 32.dp)) {
                                if (split) Spacer(Modifier.height(32.dp)) else SettingsBack(::back)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    PageIcon(page, true)
                                    Spacer(Modifier.width(12.dp))
                                    Text(page.title, Modifier.semantics { heading() }, color = colors.label,
                                        style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                                }
                                content(page)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsBack(back: () -> Unit) {
    IconButton(onClick = back) {
        Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Tilbake", tint = Skj.colors.label)
    }
}

@Composable
private fun PageIcon(page: SettingsPage, large: Boolean) {
    Box(Modifier.size(if (large) 44.dp else 36.dp)
        .background(page.tint, if (large) CircleShape else RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
        Icon(page.icon, null, Modifier.size(if (large) 28.dp else 22.dp), tint = Color(0xFF24191A))
    }
}

@Composable
private fun SettingsMenuRow(page: SettingsPage, active: Boolean, onClick: () -> Unit) {
    val text = if (active) Color.White else Skj.colors.label
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(if (active) 22.dp else 4.dp))
        .background(if (active) Color(0xFFA8483B) else formRowColor())
        .selectable(active, onClick = onClick).heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        PageIcon(page, false)
        Text(page.title, Modifier.weight(1f).padding(horizontal = 12.dp), color = text,
            style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = text)
    }
}
