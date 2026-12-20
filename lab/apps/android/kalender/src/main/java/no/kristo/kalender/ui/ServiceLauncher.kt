package no.kristo.kalender.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import no.kristo.kalender.KalSession
import no.kristo.kalender.LocalK
import no.kristo.kalender.R
import no.kristo.kalender.ui.designsystem.DsSkjoldKonto
import org.json.JSONObject
import java.net.URI

internal data class Service(val id: String, val icon: Int, val scheme: String? = null) {
    val name = id.replaceFirstChar { it.uppercaseChar() }
    val packageName = if (id == "lab") "no.kristo.finanshub" else "no.kristo.skjold.$id"
}

internal val services = listOf(
    Service("musikk", R.drawable.kal_service_musikk, "skjoldklang"),
    Service("media", R.drawable.kal_service_media, "skjoldmedia"),
    Service("bilder", R.drawable.kal_service_bilder, "skjoldbilder"),
    Service("drive", R.drawable.kal_service_drive, "skjolddrive"),
    Service("kontor", R.drawable.kal_service_kontor, "skjoldkontor"),
    Service("skriv", R.drawable.kal_service_skriv, "skjoldskriv"),
    Service("notat", R.drawable.kal_service_notat, "skjoldnotat"),
    Service("glimt", R.drawable.kal_service_glimt),
    Service("torden", R.drawable.kal_service_torden),
    Service("stack", R.drawable.kal_service_stack),
    Service("backup", R.drawable.kal_service_backup),
    Service("lab", R.drawable.kal_service_lab, "homelab"),
    Service("kalender", R.drawable.kal_service_kalender),
    Service("huske", R.drawable.kal_service_huske, "huske"),
    Service("cloud", R.drawable.kal_service_cloud),
    Service("konto", R.drawable.kal_service_konto)
)

internal fun favorites(saved: String?): List<Service> =
    saved?.split(',')?.distinct()?.mapNotNull { id -> services.find { it.id == id } } ?: services.take(6)

internal fun serviceLinks(server: String, json: String): Map<String, String> {
    val base = URI(server)
    val apps = JSONObject(json).getJSONArray("apps")
    return buildMap {
        for (i in 0 until apps.length()) {
            val entry = apps.optJSONObject(i) ?: continue
            val id = entry.optString("id")
            if (entry.isNull("url") || services.none { it.id == id }) continue
            val path = entry.optString("url").trim()
            if (path.isEmpty() || path.startsWith("//")) continue
            val uri = runCatching { URI(path) }.getOrNull() ?: continue
            val url = if (path.startsWith('/')) base.resolve(uri) else uri
            if (url.scheme in listOf("http", "https") && url.host != null && url.userInfo == null) {
                put(id, url.toString())
            }
        }
    }
}

private fun Context.launch(service: Service, web: String?): Boolean {
    if (service.id == "kalender") return true
    fun start(intent: Intent) = runCatching { startActivity(intent) }.isSuccess
    if (service.scheme != null && start(Intent(Intent.ACTION_VIEW, Uri.parse(service.scheme + "://"))
            .setPackage(service.packageName))) return true
    return web != null && start(Intent(Intent.ACTION_VIEW, Uri.parse(web)))
}

@Composable
internal fun ServiceLauncher(session: KalSession, label: String) {
    val k = LocalK.current
    var open by rememberSaveable(session.username, session.server) { mutableStateOf(false) }
    Box {
        Box(Modifier.size(44.dp).clip(CircleShape).background(if (open) k.chip else androidx.compose.ui.graphics.Color.Transparent)
            .semantics { contentDescription = label }.tap(label) { open = true }, contentAlignment = Alignment.Center) {
            Canvas(Modifier.size(20.dp)) {
                repeat(9) { i -> drawCircle(k.ink, 1.65.dp.toPx(), Offset(
                    (3 + i % 3 * 7).dp.toPx(), (3 + i / 3 * 7).dp.toPx())) }
            }
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false },
            shape = RoundedCornerShape(24.dp), containerColor = k.bg, modifier = Modifier.width(356.dp)) {
            ServiceMenu(session) { open = false }
        }
    }
}

@Composable
private fun ServiceMenu(session: KalSession, dismiss: () -> Unit) {
    val context = LocalContext.current
    val k = LocalK.current
    val gold = DsSkjoldKonto.ringCloud
    val prefs = remember { context.getSharedPreferences("kal.serviceFavorites", Context.MODE_PRIVATE) }
    val key = session.server + "/" + session.username
    var selected by remember(key) { mutableStateOf(favorites(prefs.getString(key, null))) }
    var editing by rememberSaveable(key) { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var links by remember(key) { mutableStateOf<Map<String, String>?>(null) }
    LaunchedEffect(session) {
        links = try {
            serviceLinks(session.server, session.api.get("/api/apps?her=kalender", timeout = 8000))
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (_: Exception) { emptyMap() }
        message = ""
    }
    val choose: (Service) -> Unit = { service ->
        if (editing) {
            selected = if (service in selected) selected - service else selected + service
            prefs.edit().putString(key, selected.joinToString(",") { it.id }).apply()
        } else if (context.launch(service, links?.get(service.id))) dismiss()
        else message = if (links == null) "Henter tjenester …" else service.name + " er ikke tilgjengelig. Sjekk appen eller Skjold Cloud."
    }
    val shape = RoundedCornerShape(18.dp)
    Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Row(Modifier.fillMaxWidth().background(k.card, shape).padding(start = 12.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(18.dp).background(Brush.sweepGradient(with(DsSkjoldKonto) {
                listOf(ringCloud, ringBilder, ringMedia, ringSkriv, ringNotat, ringCloud)
            }), CircleShape))
            Column(Modifier.weight(1f)) {
                Tx("Skjold-tjenestene", man(16.sp, FontWeight.Bold, k.ink))
                Tx("Åpnes gjennom Skjold Cloud", man(12.sp, FontWeight.Medium, k.mut), maxLines = 2)
            }
            RoundBtn("Lukk", Ic.CLOSE, dismiss)
        }
        if (message.isNotEmpty()) Tx(message, man(13.sp, FontWeight.Medium, k.acc), maxLines = 3)
        Column(Modifier.fillMaxWidth().background(gold.copy(alpha = .09f), shape)
            .border(1.dp, gold.copy(alpha = .45f), shape).padding(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Tx("Favoritter", man(15.sp, FontWeight.Bold, if (k.dark) gold else k.ink), Modifier.weight(1f).padding(start = 6.dp))
                RoundBtn(if (editing) "Ferdig" else "Rediger favoritter",
                    if (editing) "M4 12l5 5L20 6" else "M4 16L16 4l4 4L8 20H4zM14 6l4 4",
                    { editing = !editing; message = "" }, bg = gold.copy(alpha = .13f))
            }
            if (selected.isEmpty()) Tx("Velg favoritter med blyanten", man(13.sp, FontWeight.Medium, k.mut))
            ServiceGrid(selected, editing, true, choose)
        }
        if (selected.size < services.size) {
            Column(Modifier.fillMaxWidth().background(k.card, shape).padding(8.dp)) {
                Tx("FLERE TJENESTER", monoX(11.sp, k.mut, .08f), Modifier.padding(6.dp))
                ServiceGrid(services - selected.toSet(), editing, false, choose)
            }
        }
    }
}

@Composable
private fun ServiceGrid(items: List<Service>, editing: Boolean, favorite: Boolean, choose: (Service) -> Unit) {
    val k = LocalK.current
    items.chunked(3).forEach { row ->
        Row(Modifier.fillMaxWidth()) {
            row.forEach { service ->
                val action = if (!editing) "Åpne" else if (favorite) "Fjern fra favoritter" else "Legg til i favoritter"
                Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).tap(action) { choose(service) }
                    .padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Box {
                        Image(painterResource(service.icon), null, Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)))
                        if (editing) Box(Modifier.align(Alignment.TopEnd).offset(5.dp, (-4).dp)
                            .size(19.dp).background(k.ink, CircleShape), contentAlignment = Alignment.Center) {
                            Tx(if (favorite) "−" else "+", man(13.sp, FontWeight.Bold, k.bg))
                        }
                    }
                    Tx(service.name, man(14.sp, FontWeight.SemiBold, k.ink))
                }
            }
            repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}
