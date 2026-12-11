package no.skjold.app.screens.link

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Laptop
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PhoneIphone
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormBlock
import no.skjold.app.screens.settings.FormButtonRow
import no.skjold.app.screens.settings.FormInlineHeader
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormRow
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.FormTextFieldRow
import no.skjold.app.screens.settings.FormValueRow
import no.skjold.app.screens.settings.HeaderTextButton
import no.skjold.app.screens.settings.SkjoldFilledButton
import no.skjold.app.screens.settings.SkjoldTonalButton
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.auth.DeviceCode
import no.skjold.core.model.DeviceLinkInfo
import no.skjold.core.util.formatDate
import retrofit2.HttpException

/**
 * «Koble til en enhet»: type or scan (Google code scanner) the code another device shows under «Logg inn med kode»,
 * see what it is, then «Godkjenn» / «Avvis». Opened from Settings, the Home screen and `skjold://link?code=…`.
 */
@Composable
fun LinkDeviceScreen(initialCode: String?, navigator: Navigator) {
    val graph = Skjold.graph
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by rememberSaveable { mutableStateOf(initialCode?.let { DeviceCode.display(it) }.orEmpty()) }
    var lookedUp by rememberSaveable { mutableStateOf("") }
    var info by remember { mutableStateOf<DeviceLinkInfo?>(null) }
    var outcome by remember { mutableStateOf<Boolean?>(null) } // true = approved, false = denied
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val codeLength = "Koden har seks tegn, for eksempel K7Q-4MX."
    val notFound = "Fant ingen enhet med denne koden. Den kan være utløpt – lag en ny kode på den nye enheten."
    val expired = "Koden er utløpt. Lag en ny kode på den nye enheten."
    val scanFailed = stringResource(R.string.link_scan_failed)
    val notSkjold = "QR-koden er ikke en Skjold-innloggingskode."

    fun lookup() {
        val clean = DeviceCode.normalize(code)
        if (busy) return
        if (clean.length != 6) {
            error = codeLength
            return
        }
        busy = true
        error = null
        scope.launch {
            try {
                info = graph.repo.deviceLinkInfo(clean)
                lookedUp = clean
            } catch (e: HttpException) {
                error = if (e.code() == 404 || e.code() == 410) notFound else e.userMessage()
            } catch (e: Throwable) {
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    fun decide(approve: Boolean) {
        if (busy || lookedUp.isEmpty()) return
        busy = true
        error = null
        scope.launch {
            try {
                if (approve) graph.repo.approveDevice(lookedUp) else graph.repo.denyDevice(lookedUp)
                outcome = approve
            } catch (e: HttpException) {
                error = if (e.code() == 404 || e.code() == 410) expired else e.userMessage()
            } catch (e: Throwable) {
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    fun scan() {
        error = null
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .build()
        runCatching {
            GmsBarcodeScanning.getClient(context, options)
                .startScan()
                .addOnSuccessListener { barcode ->
                    val scanned = barcode.rawValue?.let { DeviceCode.extract(it) }
                    if (scanned == null) {
                        error = notSkjold
                    } else {
                        code = DeviceCode.display(scanned)
                        lookup()
                    }
                }
                .addOnFailureListener { error = scanFailed }
        }.onFailure { error = scanFailed }
    }

    fun reset() {
        info = null
        outcome = null
        code = ""
        lookedUp = ""
        error = null
    }

    LaunchedEffect(Unit) {
        if (!initialCode.isNullOrBlank() && info == null) lookup()
    }

    val c = Skj.colors
    val current = info
    val result = outcome
    Column(Modifier.fillMaxSize().background(c.background)) {
        FormInlineHeader(
            "Koble til en enhet",
            leading = { HeaderTextButton(if (result == null) "Avbryt" else "Ferdig", { navigator.back() }, emphasized = result != null) },
        )
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            Column(
                Modifier
                    .align(Alignment.CenterHorizontally)
                    .widthIn(max = FormMetrics.maxWidth)
                    .padding(horizontal = Skj.gutter)
                    .padding(bottom = 32.dp)
                    .navigationBarsPadding(),
            ) {
                when {
                    current != null && result != null -> {
                        // Ferdig: godkjent eller avvist
                        FormSection {
                            FormBlock(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 24.dp)) {
                                Column(
                                    Modifier.fillMaxWidth(),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    Icon(
                                        if (result) Icons.Rounded.CheckCircle else Icons.Rounded.Cancel,
                                        contentDescription = null,
                                        tint = if (result) c.success else MaterialTheme.colorScheme.error,
                                        modifier = Modifier.size(54.dp),
                                    )
                                    Text(
                                        if (result) "${current.deviceName} er logget inn" else "Forespørselen ble avvist",
                                        style = MaterialTheme.typography.titleLarge,
                                        color = c.label,
                                        textAlign = TextAlign.Center,
                                    )
                                    Text(
                                        if (result) {
                                            "Du finner enheten under «Påloggede enheter» og kan logge den ut der."
                                        } else {
                                            "Enheten ble ikke logget inn."
                                        },
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = c.secondaryLabel,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            }
                            FormButtonRow("Koble til en enhet til", { reset() })
                        }
                    }
                    current != null -> {
                        // Bekreft: hvilken enhet, koden, IP-adressen og når
                        FormSection(
                            "Vil du logge inn denne enheten?",
                            footer = "Enheten blir logget inn som ${graph.session.current.user?.username ?: "deg"}. " +
                                "Godkjenn bare enheter du kjenner igjen.",
                        ) {
                            FormRow(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)) {
                                Box(
                                    Modifier
                                        .size(52.dp)
                                        .background(MaterialTheme.colorScheme.surfaceContainerHighest, CircleShape),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(deviceIcon(current.deviceType), contentDescription = null, tint = c.accent, modifier = Modifier.size(28.dp))
                                }
                                Spacer(Modifier.width(16.dp))
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(current.deviceName.ifBlank { "–" }, style = MaterialTheme.typography.titleMedium, color = c.label)
                                    val type = deviceTypeLabel(current.deviceType)
                                    if (type.isNotBlank()) Text(type, style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel)
                                }
                            }
                            FormValueRow("Kode", DeviceCode.display(lookedUp))
                            current.ip?.takeIf { it.isNotBlank() }?.let { FormValueRow("IP-adresse", it) }
                            formatDate(current.createdAt)?.let { FormValueRow("Forespurt", it) }
                        }
                        Row(
                            Modifier.fillMaxWidth().padding(top = 22.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            SkjoldTonalButton("Avvis", { decide(false) }, Modifier.weight(1f), enabled = !busy, destructive = true)
                            SkjoldFilledButton("Godkjenn", { decide(true) }, Modifier.weight(1f), busy = busy)
                        }
                    }
                    else -> {
                        // Skriv inn koden
                        FormSection(
                            "Koden fra den nye enheten",
                            footer = "Velg «Logg inn med kode» på TV-en, telefonen eller nettleseren du vil logge inn. " +
                                "Skriv inn koden den viser, eller skann QR-koden.",
                        ) {
                            FormTextFieldRow(
                                value = code,
                                onValueChange = {
                                    code = it.uppercase()
                                    error = null
                                },
                                placeholder = "K7Q-4MX",
                                keyboardType = KeyboardType.Ascii,
                                capitalization = KeyboardCapitalization.Characters,
                                imeAction = ImeAction.Go,
                                onSubmit = { lookup() },
                                textStyle = MaterialTheme.typography.headlineSmall.copy(
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                ),
                            )
                            FormButtonRow(
                                "Fortsett",
                                { lookup() },
                                enabled = !busy && DeviceCode.normalize(code).length == 6,
                                busy = busy,
                            )
                        }
                        FormSection {
                            FormButtonRow("Skann QR-kode", { scan() }, icon = Icons.Rounded.QrCodeScanner)
                        }
                    }
                }
                error?.let {
                    FormSection {
                        FormRow {
                            Icon(Icons.Rounded.ErrorOutline, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.width(14.dp))
                            Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

private fun deviceIcon(type: String): ImageVector = when (type.lowercase()) {
    "ios" -> Icons.Rounded.PhoneIphone
    "android" -> Icons.Rounded.PhoneAndroid
    "androidtv", "tvos" -> Icons.Rounded.Tv
    "macos" -> Icons.Rounded.Laptop
    "web", "browser" -> Icons.Rounded.Language
    else -> Icons.Rounded.Devices
}

private fun deviceTypeLabel(type: String): String = when (type.lowercase()) {
    "ios" -> "iPhone / iPad"
    "android" -> "Android"
    "androidtv" -> "Android TV"
    "tvos" -> "Apple TV"
    "macos" -> "Mac"
    "web", "browser" -> "Nettleser"
    else -> type
}
