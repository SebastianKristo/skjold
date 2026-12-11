package no.skjold.app.screens.detail

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import no.skjold.app.R
import no.skjold.core.model.SegmentType

// Dialogene (Material 3 Expressive): tonal flate (`surfaceContainerHigh`) med store hjørner (28). Arkene på
// detaljsiden ligger i DetailSheets.kt. Brukes også av nedlastingene, innstillingene og profilene.

@Composable
fun SkjoldAlertDialog(
    title: String,
    onDismiss: () -> Unit,
    confirmText: String?,
    onConfirm: () -> Unit,
    confirmEnabled: Boolean = true,
    dismissText: String = stringResource(R.string.cancel),
    content: @Composable () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        titleContentColor = MaterialTheme.colorScheme.onSurface,
        textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        shape = RoundedCornerShape(28.dp),
        title = { Text(title, style = MaterialTheme.typography.headlineSmall) },
        text = content,
        confirmButton = {
            if (confirmText != null) {
                TextButton(onClick = onConfirm, enabled = confirmEnabled) {
                    Text(confirmText, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(dismissText, color = MaterialTheme.colorScheme.onSurface) }
        },
    )
}

@Composable
fun ConfirmDialog(title: String, message: String, confirmText: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    SkjoldAlertDialog(title, onDismiss, confirmText, onConfirm = {
        onConfirm()
        onDismiss()
    }) {
        Text(message, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun segmentLabel(type: String): String = when (type) {
    SegmentType.INTRO -> stringResource(R.string.segment_intro)
    SegmentType.CREDITS -> stringResource(R.string.segment_credits)
    SegmentType.RECAP -> stringResource(R.string.segment_recap)
    SegmentType.PREVIEW -> stringResource(R.string.segment_preview)
    SegmentType.COMMERCIAL -> stringResource(R.string.segment_commercial)
    else -> type
}
