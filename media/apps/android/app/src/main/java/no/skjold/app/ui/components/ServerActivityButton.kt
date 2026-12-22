package no.skjold.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.ActivityTask

@Composable
internal fun ServerActivityButton() {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    if (!session.isAdmin) return
    var open by remember(session.user) { mutableStateOf(false) }
    val tint = Skj.colors.label
    IconButton(onClick = { open = true }, modifier = Modifier.size(44.dp).semantics { contentDescription = "Serveraktivitet" }) {
        Canvas(Modifier.size(24.dp)) {
            val u = size.width / 24f
            val pulse = Path().apply {
                moveTo(u, 12*u)
                lineTo(6*u, 12*u)
                lineTo(9*u, 2*u)
                lineTo(13*u, 22*u)
                lineTo(16*u, 8*u)
                lineTo(18*u, 12*u)
                lineTo(23*u, 12*u)
            }
            drawPath(pulse, tint, style = Stroke(2.4f*u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
    if (!open) return
    val tasks by produceState<Result<List<ActivityTask>>?>(null) {
        while (true) {
            try {
                value = Result.success(Skjold.graph.api.activityTasks())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                value = Result.failure(error)
                break
            }
            delay(3000)
        }
    }
    AlertDialog(
        onDismissRequest = { open = false },
        title = { Text("Serveraktivitet") },
        text = {
            val list = tasks?.getOrNull()
            when {
                tasks == null -> CircularProgressIndicator()
                list == null -> Text("Kunne ikke hente serveraktivitet. Åpne på nytt for å prøve igjen.")
                list.isEmpty() -> Text("Ingen nylige oppgaver.")
                else -> LazyColumn {
                    items(list) { task ->
                        val status = when (task.status) {
                            "running" -> if (task.progress > 0) "Pågår · ${(task.progress * 100).toInt()} %" else "Pågår"
                            "queued", "pending" -> "I kø"
                            "failed" -> "Mislyktes"
                            "done" -> "Ferdig"
                            else -> task.status
                        }
                        ListItem(
                            headlineContent = { Text(task.label.ifBlank { task.title.ifBlank { "Oppgave" } }) },
                            supportingContent = { Text(listOfNotNull(status, task.result ?: task.item).joinToString(" · ")) },
                        )
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = { open = false }) { Text("Lukk") } },
    )
}
