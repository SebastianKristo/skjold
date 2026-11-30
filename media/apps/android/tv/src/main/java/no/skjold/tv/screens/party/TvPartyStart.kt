package no.skjold.tv.screens.party

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Groups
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.party.PartyCode
import no.skjold.core.party.PartyMode
import no.skjold.core.party.PartyRoom
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.TvPageHeader
import no.skjold.tv.ui.TvButton
import no.skjold.tv.ui.TvChip
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.rememberedFocus

/**
 * «Se sammen» i sidemenyen: tre store fliser – «Verten velger» og «Alle stemmer» lager et rom med en gang, «Bli med»
 * åpner kodefeltet med skjermtastatur (bokstaver og tall fra fjernkontrollen eller et tastatur skrives rett inn).
 */
@Composable
fun TvPartyStart(navigator: TvNavigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    var joining by rememberSaveable { mutableStateOf(false) }
    var code by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var mine by remember { mutableStateOf<List<PartyRoom>>(emptyList()) }
    val active by graph.party.active.collectAsState()
    val tileFocus = remember { FocusRequester() }
    val keyFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { mine = graph.party.mine() }
    LaunchedEffect(joining) {
        delay(80)
        runCatching { if (joining) keyFocus.requestFocus() else tileFocus.requestFocus() }
    }
    BackHandler(enabled = joining) { joining = false }

    fun create(mode: String) {
        if (busy != null) return
        busy = mode
        error = null
        scope.launch {
            try {
                navigator.partyRoom(graph.party.create(mode).code)
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = null
            }
        }
    }
    fun type(ch: String) {
        code = PartyCode.clean(code + ch)
    }

    val rooms = (listOfNotNull(active?.state?.value?.room) + mine).distinctBy { it.code }
    LazyColumn(
        Modifier
            .fillMaxSize()
            .onPreviewKeyEvent { e ->
                if (!joining || e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                val native = e.nativeKeyEvent
                if (native.keyCode == android.view.KeyEvent.KEYCODE_DEL) {
                    code = code.dropLast(1)
                    return@onPreviewKeyEvent true
                }
                val ch = native.unicodeChar
                if (ch != 0 && Character.isLetterOrDigit(ch)) {
                    type(String(Character.toChars(ch)))
                    true
                } else {
                    false
                }
            },
        contentPadding = PaddingValues(bottom = 48.dp),
    ) {
        item("header") { TvPageHeader(stringResource(R.string.party_title)) }
        item("hero") {
            Column(Modifier.padding(start = TvGutter, end = 48.dp).widthIn(max = 900.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                TvPartyEyebrow(stringResource(R.string.party_eyebrow))
                Text(stringResource(R.string.party_hero), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.SemiBold, color = TvColors.label)
                Text(stringResource(R.string.party_lead), style = MaterialTheme.typography.bodyLarge, color = TvColors.secondaryLabel)
            }
        }
        if (rooms.isNotEmpty()) {
            item("rejoin") {
                LazyRow(contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(rooms, key = { it.code }) { r ->
                        TvChip(
                            listOfNotNull(stringResource(R.string.party_rejoin, PartyCode.display(r.code)), r.item?.displayTitle).joinToString(" – "),
                            onClick = { navigator.partyRoom(r.code) },
                            icon = Icons.Rounded.Groups,
                            containerColor = TvColors.chip,
                        )
                    }
                }
            }
        }
        if (!joining) {
            item("tiles") {
                Row(Modifier.padding(start = TvGutter, end = 48.dp, top = 28.dp), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    TvPartyTile(
                        PartyIcons.Crown,
                        stringResource(R.string.party_mode_host),
                        stringResource(R.string.party_mode_host_text),
                        onClick = { create(PartyMode.HOST) },
                        busy = busy == PartyMode.HOST,
                        modifier = Modifier.size(width = 300.dp, height = 220.dp).focusRequester(tileFocus).rememberedFocus(),
                    )
                    TvPartyTile(
                        PartyIcons.Ballot,
                        stringResource(R.string.party_mode_vote),
                        stringResource(R.string.party_mode_vote_text),
                        onClick = { create(PartyMode.VOTE) },
                        busy = busy == PartyMode.VOTE,
                        modifier = Modifier.size(width = 300.dp, height = 220.dp).rememberedFocus(),
                    )
                    TvPartyTile(
                        PartyIcons.Ticket,
                        stringResource(R.string.party_join_title),
                        stringResource(R.string.party_join_text),
                        onClick = { joining = true },
                        modifier = Modifier.size(width = 300.dp, height = 220.dp).rememberedFocus(),
                    )
                }
            }
        } else {
            item("join") {
                Column(Modifier.padding(start = TvGutter, end = 48.dp, top = 28.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    Text(stringResource(R.string.party_join_text), style = MaterialTheme.typography.titleMedium, color = TvColors.label)
                    TvCodeSlots(code)
                    TvPartyKeyboard(
                        keys = PartyCode.ALPHABET.map { it.toString() },
                        perRow = 11,
                        onKey = { type(it) },
                        onDelete = { code = code.dropLast(1) },
                        firstFocus = keyFocus,
                        deleteLabel = stringResource(R.string.party_delete),
                        extra = {
                            Spacer(Modifier.width(8.dp))
                            if (PartyCode.isValid(code)) {
                                TvButton(stringResource(R.string.party_join), onClick = { navigator.partyRoom(code) }, accent = true)
                            }
                        },
                    )
                }
            }
        }
        error?.let { e ->
            item("error") { Text(e, color = TvColors.red, modifier = Modifier.padding(start = TvGutter, top = 16.dp)) }
        }
        item("steps") {
            Row(Modifier.padding(start = TvGutter, end = 48.dp, top = 36.dp), horizontalArrangement = Arrangement.spacedBy(40.dp)) {
                TvPartyStep(1, stringResource(R.string.party_step1_title), stringResource(R.string.party_step1_text), Modifier.width(280.dp))
                TvPartyStep(2, stringResource(R.string.party_step2_title), stringResource(R.string.party_step2_text), Modifier.width(280.dp))
                TvPartyStep(3, stringResource(R.string.party_step3_title), stringResource(R.string.party_step3_text), Modifier.width(280.dp))
            }
        }
        item("space") { Spacer(Modifier.height(24.dp)) }
    }
}
