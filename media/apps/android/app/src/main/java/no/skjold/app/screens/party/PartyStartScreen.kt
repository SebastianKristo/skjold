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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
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
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.GlassIconButton
import no.skjold.app.ui.components.LargeTitle
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyMode
import no.skjold.core.party.PartyRoom
import no.skjold.app.ui.trykkbar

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

    val c = Skj.colors
    val play = rememberFirstAppearance()
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            LargeTitle(stringResource(R.string.party_title)) {
                GlassIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), onClick = { navigator.back() })
            }
            Column(
                Modifier
                    .padding(horizontal = Skj.gutter)
                    .padding(top = 4.dp, bottom = 40.dp)
                    .widthIn(max = 720.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(Modifier.staggeredEntrance(0, play), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    PartyEyebrow(stringResource(R.string.party_eyebrow))
                    Text(stringResource(R.string.party_hero), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold, color = c.label)
                    Text(stringResource(R.string.party_lead), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
                }

                // Rom jeg allerede er med i.
                val rooms = (listOfNotNull(active?.state?.value?.room) + mine).distinctBy { it.code }
                rooms.forEach { r ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(c.accent.copy(alpha = 0.12f))
                            .border(0.5.dp, c.accent.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
                            .clickable { navigator.partyRoom(r.code) }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.Groups, null, tint = c.accent, modifier = Modifier.size(22.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.party_rejoin, PartyCode.display(r.code)), style = MaterialTheme.typography.bodyMedium, color = c.label)
                            r.item?.let { Text(it.displayTitle, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1) }
                        }
                        Text(stringResource(R.string.party_go_to_room), style = MaterialTheme.typography.labelMedium, color = c.accent)
                        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = c.accent)
                    }
                }

                PartyCard(Modifier.fillMaxWidth().staggeredEntrance(1, play)) {
                    PartyCardIcon(PartyIcons.Spark)
                    Text(stringResource(R.string.party_start_title), style = MaterialTheme.typography.titleLarge, color = c.label)
                    Text(stringResource(R.string.party_start_text), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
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
                    PartyCapsule(stringResource(R.string.party_create), onClick = { create() }, busy = busy == "create", modifier = Modifier.fillMaxWidth())
                    Text(stringResource(R.string.party_start_note), style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel)
                }

                PartyCard(Modifier.fillMaxWidth().staggeredEntrance(2, play)) {
                    PartyCardIcon(PartyIcons.Ticket)
                    Text(stringResource(R.string.party_join_title), style = MaterialTheme.typography.titleLarge, color = c.label)
                    Text(stringResource(R.string.party_join_text), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
                    PartyCodeField(
                        value = code,
                        onValueChange = { code = PartyCode.clean(it) },
                        onPaste = {
                            val text = clipboard.getText()?.text.orEmpty()
                            val found = PartyCode.extract(text)
                            if (found != null) code = found
                            else scope.launch { snackbar.showSnackbar(noCode) }
                        },
                        onDone = { join() },
                    )
                    PartyCapsule(
                        stringResource(R.string.party_join),
                        onClick = { join() },
                        white = false,
                        enabled = PartyCode.isValid(code),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Column(Modifier.padding(top = 8.dp).staggeredEntrance(3, play), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    PartyStep(1, stringResource(R.string.party_step1_title), stringResource(R.string.party_step1_text))
                    PartyStep(2, stringResource(R.string.party_step2_title), stringResource(R.string.party_step2_text))
                    PartyStep(3, stringResource(R.string.party_step3_title), stringResource(R.string.party_step3_text))
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }
}

/** Kodefelt i Plex Mono med «Lim inn» til høyre. */
@Composable
private fun PartyCodeField(value: String, onValueChange: (String) -> Unit, onPaste: () -> Unit, onDone: () -> Unit) {
    val c = Skj.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(c.glass)
                .border(0.5.dp, c.separator, RoundedCornerShape(14.dp)),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                placeholder = { Text("ABCD1234", fontFamily = PlexMonoFamily, fontSize = 22.sp, letterSpacing = 3.sp, color = c.secondaryLabel.copy(alpha = 0.5f)) },
                label = { Text(stringResource(R.string.party_code_label)) },
                textStyle = TextStyle(fontFamily = PlexMonoFamily, fontSize = 22.sp, letterSpacing = 3.sp, color = c.label),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Go,
                    autoCorrectEnabled = false,
                ),
                keyboardActions = KeyboardActions(onGo = { onDone() }, onDone = { onDone() }),
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                    cursorColor = c.accent,
                    focusedLabelColor = c.accent,
                    unfocusedLabelColor = c.secondaryLabel,
                ),
                modifier = Modifier.weight(1f),
            )
            Row(
                Modifier
                    .padding(end = 8.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .trykkbar(onClick = onPaste)
                    .padding(horizontal = 10.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(PartyIcons.Paste, null, tint = c.accent, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.party_paste), style = MaterialTheme.typography.labelLarge, color = c.accent)
            }
        }
        Text(stringResource(R.string.party_code_hint), style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, modifier = Modifier.padding(start = 4.dp))
    }
}
