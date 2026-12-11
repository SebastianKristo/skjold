package no.skjold.app.screens.party

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Tag
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormInlineHeader
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyMode
import no.skjold.core.party.PartyRoom

/**
 * «Se sammen»: start en visning («Verten velger» / «Alle stemmer» → «Lag rom») eller bli med med en kode på åtte tegn
 * («Lim inn» tar koden fra en invitasjonslenke). Rom du allerede er med i vises øverst.
 */
@Composable
fun PartyStartScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val clipboard = LocalClipboardManager.current
    var mode by rememberSaveable { mutableStateOf(PartyMode.HOST) }
    var code by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf<String?>(null) }
    var mine by remember { mutableStateOf<List<PartyRoom>>(emptyList()) }
    val active by graph.party.active.collectAsState()
    LaunchedEffect(Unit) { mine = graph.party.mine() }

    val noCode = stringResource(R.string.party_paste_none)
    fun create() {
        busy = "create"
        scope.launch {
            try {
                val session = graph.party.create(mode)
                navigator.partyRoom(session.code)
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            } finally {
                busy = null
            }
        }
    }
    fun join() {
        if (!PartyCode.isValid(code)) return
        navigator.partyRoom(code)
    }

    val play = rememberFirstAppearance()
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    var joinError by remember { mutableStateOf<String?>(null) }
    // «Se sammen» er alltid mørk, som på iOS.
    SkjoldTheme("dark") {
        Box(Modifier.fillMaxSize().background(Skj.colors.background)) {
            Column(Modifier.fillMaxSize()) {
                FormInlineHeader(
                    stringResource(R.string.party_title),
                    leading = { HeaderIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), { navigator.back() }) },
                )
                Column(
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                ) {
                    Column(
                        Modifier
                            .align(Alignment.CenterHorizontally)
                            .widthIn(max = 1060.dp)
                            .padding(horizontal = Skj.gutter)
                            .padding(top = 12.dp, bottom = 48.dp)
                            .navigationBarsPadding(),
                        verticalArrangement = Arrangement.spacedBy(26.dp),
                    ) {
                        Column(Modifier.staggeredEntrance(0, play), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            PartyEyebrow(stringResource(R.string.party_eyebrow))
                            Text(
                                stringResource(R.string.party_hero),
                                fontFamily = SoraFamily,
                                fontSize = 34.sp,
                                lineHeight = 40.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                            Text(stringResource(R.string.party_lead), style = MaterialTheme.typography.bodyLarge, color = Color.White.copy(alpha = 0.7f))
                        }

                        // Rom jeg allerede er med i.
                        val rooms = (listOfNotNull(active?.state?.value?.room) + mine).distinctBy { it.code }
                        if (rooms.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                rooms.forEach { r -> RejoinRow(r) { navigator.partyRoom(r.code) } }
                            }
                        }

                        val startCard: @Composable (Modifier) -> Unit = { m ->
                            PartyCard(m) {
                                PartyCardIcon(PartyIcons.Spark)
                                CardTitle(stringResource(R.string.party_start_title))
                                Text(stringResource(R.string.party_start_text), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.68f))
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    PartyModeTile(
                                        PartyIcons.Crown, stringResource(R.string.party_mode_host), stringResource(R.string.party_mode_host_text),
                                        selected = mode == PartyMode.HOST, onClick = { mode = PartyMode.HOST },
                                    )
                                    PartyModeTile(
                                        PartyIcons.Ballot, stringResource(R.string.party_mode_vote), stringResource(R.string.party_mode_vote_text),
                                        selected = mode == PartyMode.VOTE, onClick = { mode = PartyMode.VOTE },
                                    )
                                }
                                PartyCapsule(stringResource(R.string.party_create), onClick = { create() }, busy = busy == "create", modifier = Modifier.fillMaxWidth().height(54.dp))
                                Text(stringResource(R.string.party_start_note), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.5f))
                            }
                        }
                        val joinCard: @Composable (Modifier) -> Unit = { m ->
                            PartyCard(m) {
                                PartyCardIcon(PartyIcons.Ticket)
                                CardTitle(stringResource(R.string.party_join_title))
                                Text(stringResource(R.string.party_join_text), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.68f))
                                PartyCodeField(
                                    value = code,
                                    error = joinError != null,
                                    onValueChange = {
                                        code = PartyCode.clean(it)
                                        joinError = null
                                    },
                                    onPaste = {
                                        val text = clipboard.getText()?.text.orEmpty()
                                        val found = PartyCode.extract(text)
                                        if (found != null) {
                                            code = found
                                            joinError = null
                                        } else {
                                            joinError = noCode
                                        }
                                    },
                                    onDone = { join() },
                                )
                                joinError?.let { PartyErrorRow(it) }
                                PartyCapsule(
                                    stringResource(R.string.party_join),
                                    onClick = { join() },
                                    white = false,
                                    enabled = PartyCode.isValid(code),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                        if (wide) {
                            Row(Modifier.staggeredEntrance(1, play), horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.Top) {
                                startCard(Modifier.weight(1f))
                                joinCard(Modifier.weight(1f))
                            }
                        } else {
                            Column(Modifier.staggeredEntrance(1, play), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                                startCard(Modifier.fillMaxWidth())
                                joinCard(Modifier.fillMaxWidth())
                            }
                        }

                        Column(Modifier.padding(top = 6.dp).staggeredEntrance(2, play), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                            PartyStep(1, stringResource(R.string.party_step1_title), stringResource(R.string.party_step1_text))
                            PartyStep(2, stringResource(R.string.party_step2_title), stringResource(R.string.party_step2_text))
                            PartyStep(3, stringResource(R.string.party_step3_title), stringResource(R.string.party_step3_text))
                        }
                    }
                }
            }
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
        }
    }
}

@Composable
private fun CardTitle(text: String) {
    Text(text, fontFamily = SoraFamily, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
}

/** «Du er med i rommet ABCD1234 – Tittel  Gå til rommet ›» (iOS: gull-tonet rad). */
@Composable
private fun RejoinRow(room: PartyRoom, onClick: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brand.gold.copy(alpha = 0.10f))
            .border(1.dp, Brand.goldLight.copy(alpha = 0.25f), shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Groups, null, tint = Brand.goldLight, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(12.dp))
        Text(
            buildAnnotatedString {
                append("Du er med i rommet ")
                withStyle(SpanStyle(fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium)) { append(room.code) }
                room.item?.let { append(" – ${it.displayTitle}") }
            },
            style = MaterialTheme.typography.bodyMedium,
            color = Color.White,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        Text(stringResource(R.string.party_go_to_room), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = Brand.goldLight)
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = Brand.goldLight)
    }
}

/** Rød feillinje med ⓘ (som på innloggingen). */
@Composable
internal fun PartyErrorRow(message: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(Icons.Rounded.Info, null, tint = Color(0xFFFF6B5E), modifier = Modifier.size(16.dp))
        Text(message, style = MaterialTheme.typography.bodyMedium, color = Color(0xFFFF6B5E))
    }
}

/** Kodefeltet (iOS `OnboardingFieldBox`): «#»-ikon, koden i Plex Mono med sperring og «Lim inn» til høyre. */
@Composable
private fun PartyCodeField(value: String, error: Boolean, onValueChange: (String) -> Unit, onPaste: () -> Unit, onDone: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 58.dp)
                .clip(shape)
                .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                .border(1.dp, if (error) Color(0xFFFF6B5E) else Color.White.copy(alpha = 0.1f), shape)
                .padding(start = 16.dp, end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Tag, null, tint = Color.White.copy(alpha = 0.55f), modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(12.dp))
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = TextStyle(fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 20.sp, letterSpacing = 3.sp, color = Color.White),
                cursorBrush = SolidColor(Brand.goldLight),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Go,
                    autoCorrectEnabled = false,
                ),
                keyboardActions = KeyboardActions(onGo = { onDone() }, onDone = { onDone() }),
                modifier = Modifier.weight(1f).semantics { contentDescription = "Romkode, åtte tegn" },
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (value.isEmpty()) {
                            Text("ABCD1234", fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 20.sp, letterSpacing = 3.sp, color = Color.White.copy(alpha = 0.3f))
                        }
                        inner()
                    }
                },
            )
            Row(
                Modifier
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.2f))
                    .clickable(onClick = onPaste)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(PartyIcons.Paste, null, tint = Color.White, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.party_paste), style = MaterialTheme.typography.labelLarge, color = Color.White)
            }
        }
        Text(stringResource(R.string.party_code_hint), style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.5f), modifier = Modifier.padding(start = 4.dp))
    }
}
