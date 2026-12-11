package no.skjold.app.screens.arr

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.downloads.RequestRow
import no.skjold.app.screens.settings.FormEmptyState
import no.skjold.app.screens.settings.FormLargeHeader
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.screens.settings.SkjoldFilledButton
import no.skjold.app.screens.settings.SkjoldLoadingBox
import no.skjold.app.screens.settings.SkjoldSegmented
import no.skjold.app.screens.settings.SkjoldTonalButton
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.rememberAsync
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ArrRequestStatus
import no.skjold.core.ui.Async

/** Admin «Forespørsler»: everyone's Sonarr/Radarr requests with «Godkjenn» / «Avvis» for pending ones. */
@Composable
fun RequestsScreen(navigator: Navigator) {
    val repo = Skjold.graph.repo
    val vm = rememberAsync("admin-requests") { repo.arrRequests(mine = false) }
    val state by vm.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var pendingOnly by rememberSaveable { mutableStateOf(true) }
    var busy by remember { mutableStateOf(setOf<String>()) }

    fun decide(id: String, approve: Boolean) {
        busy = busy + id
        scope.launch {
            try {
                if (approve) repo.approveRequest(id) else repo.declineRequest(id)
                vm.update { list ->
                    list.map {
                        if (it.idText == id) it.copy(status = if (approve) ArrRequestStatus.APPROVED else ArrRequestStatus.DECLINED) else it
                    }
                }
                vm.reload(silent = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            } finally {
                busy = busy - id
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            FormLargeHeader(
                stringResource(R.string.requests),
                leading = { HeaderIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), { navigator.back() }) },
            )
            SkjoldSegmented(
                listOf(stringResource(R.string.requests_pending), stringResource(R.string.arr_filter_all)),
                if (pendingOnly) 0 else 1,
                { pendingOnly = it == 0 },
                Modifier
                    .align(Alignment.CenterHorizontally)
                    .widthIn(max = FormMetrics.maxWidth)
                    .fillMaxWidth()
                    .padding(horizontal = Skj.gutter)
                    .padding(top = 8.dp),
            )
            when (val s = state) {
                is Async.Loading -> SkjoldLoadingBox()
                is Async.Failure -> ErrorBox(s.message, offline = s.offline, onRetry = { vm.reload() })
                is Async.Success -> {
                    val list = s.value.filter { !pendingOnly || it.isPending }
                    if (list.isEmpty()) {
                        FormEmptyState(
                            stringResource(if (pendingOnly) R.string.requests_none_pending else R.string.requests_none),
                            null,
                            Icons.Rounded.Inbox,
                        )
                    } else {
                        LazyColumn(
                            Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            item("list") {
                                FormSection(modifier = Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth()) {
                                    list.forEach { r ->
                                        val id = r.idText
                                        androidx.compose.runtime.key(id ?: r.title) {
                                            RequestRow(
                                                r,
                                                footer = {
                                                    if (r.isPending && id != null) {
                                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                                            SkjoldFilledButton(
                                                                stringResource(R.string.approve),
                                                                { decide(id, true) },
                                                                Modifier.weight(1f),
                                                                busy = id in busy,
                                                            )
                                                            SkjoldTonalButton(
                                                                stringResource(R.string.deny),
                                                                { decide(id, false) },
                                                                Modifier.weight(1f),
                                                                enabled = id !in busy,
                                                                destructive = true,
                                                            )
                                                        }
                                                    }
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }
}
