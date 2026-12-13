package no.kristo.skjold.nettleser.ui

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import no.kristo.skjold.nettleser.BifrostApp
import no.kristo.skjold.nettleser.R
import no.kristo.skjold.nettleser.Tjeneste
import no.kristo.skjold.nettleser.Tjenester
import no.kristo.skjold.nettleser.kjerne.AndreFaner
import no.kristo.skjold.nettleser.kjerne.Bokmerke
import no.kristo.skjold.nettleser.motor.BFane
import no.kristo.skjold.nettleser.oppdatering.Oppdaterer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val norsk = Locale.forLanguageTag("nb-NO")

/**
 * Startsiden (ny fane), i samme ånd som Googles nye fane: stort merke i midten, en bred søkepille, en rad med runde
 * snarveier, og rutenettknappen øverst til høyre med Skjold-tjenestene. Under: klokka, «Ny versjon klar» når en
 * oppdatering finnes, og fanene på de andre enhetene dine.
 */
@Composable
fun Startside(app: BifrostApp, fane: BFane, aapne: (String) -> Unit, visInnstillinger: () -> Unit) {
    var visTjenester by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize().background(Farger.bakgrunn)) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(72.dp))
            Image(
                painterResource(R.drawable.ic_merke), contentDescription = "Skjold Bifrost",
                modifier = Modifier.size(104.dp),
            )
            Spacer(Modifier.height(14.dp))
            Text(
                "Bifrost",
                style = MaterialTheme.typography.displaySmall.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.5).sp),
                color = Farger.tekst,
            )
            Klokke()
            Spacer(Modifier.height(26.dp))
            Sokepille(app, fane, aapne)
            Spacer(Modifier.height(26.dp))
            if (fane.privat) {
                PrivatKort()
            } else {
                Snarveier(app, aapne)
                Spacer(Modifier.height(20.dp))
                OppdateringKort(app)
                AndreEnheter(app, aapne, visInnstillinger)
            }
            Spacer(Modifier.height(40.dp))
        }
        IconButton(
            onClick = { visTjenester = true },
            modifier = Modifier.align(Alignment.TopEnd).padding(10.dp),
        ) {
            Icon(Icons.Rounded.Apps, "Skjold-tjenestene", tint = Farger.tekst)
        }
    }
    if (visTjenester) {
        Tjenestepanel(app, lukk = { visTjenester = false }, aapne = { visTjenester = false; aapne(it) }, visInnstillinger = {
            visTjenester = false
            visInnstillinger()
        })
    }
}

@Composable
private fun Klokke() {
    var naa by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            naa = System.currentTimeMillis()
            delay(1000L - naa % 1000L)
        }
    }
    val tid = Instant.ofEpochMilli(naa).atZone(ZoneId.systemDefault())
    Text(
        tid.format(DateTimeFormatter.ofPattern("HH:mm", norsk)) + "  ·  " + tid.format(DateTimeFormatter.ofPattern("EEEE d. MMMM", norsk)),
        style = Mono.copy(color = Farger.dempet, fontSize = 13.sp),
        modifier = Modifier.padding(top = 6.dp),
    )
}

@Composable
private fun Sokepille(app: BifrostApp, fane: BFane, aapne: (String) -> Unit) {
    var tekst by remember { mutableStateOf("") }
    val endret by app.lager.endret.collectAsState()
    val motor = remember(endret) { app.lager.sokemotor }
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = Farger.flate2,
        border = BorderStroke(1.dp, if (fane.privat) Farger.aksentDyp else Farger.kant),
        modifier = Modifier.fillMaxWidth().widthIn(max = 640.dp).height(54.dp),
    ) {
        Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Search, null, tint = Farger.dempet)
            Spacer(Modifier.width(12.dp))
            Box(Modifier.weight(1f)) {
                if (tekst.isEmpty()) {
                    Text("Søk med ${motor.navn} eller skriv en adresse", color = Farger.dempet, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                BasicTextField(
                    value = tekst,
                    onValueChange = { tekst = it },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = Farger.tekst),
                    cursorBrush = SolidColor(Farger.aksent),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Search, autoCorrectEnabled = false),
                    keyboardActions = KeyboardActions(onSearch = { if (tekst.isNotBlank()) aapne(tekst) }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Snarveiene: bokmerkene i «Verktøylinje», ellers de mest besøkte nettstedene. */
@Composable
private fun Snarveier(app: BifrostApp, aapne: (String) -> Unit) {
    val bokmerker by app.lager.bokmerkerFlyt.collectAsState()
    val historikk by app.lager.historikkFlyt.collectAsState()
    var leggTil by remember { mutableStateOf(false) }
    var fjern by remember { mutableStateOf<Bokmerke?>(null) }
    val haptikk = rememberHaptikk()
    val snarveier: List<Triple<String, String, Bokmerke?>> = remember(bokmerker, historikk) {
        val fraLinja = bokmerker.filter { it.sti.firstOrNull() == "Verktøylinje" }.map { Triple(it.tittel, it.url, it as Bokmerke?) }
        if (fraLinja.isNotEmpty()) fraLinja.take(8)
        else historikk.groupBy { vert(it.url) }.entries.sortedByDescending { it.value.size }.take(8)
            .map { (v, poster) -> Triple(v, poster.first().url, null) }
    }
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        maxItemsInEachRow = 5,
        modifier = Modifier.fillMaxWidth().widthIn(max = 640.dp),
    ) {
        snarveier.forEach { (tittel, url, bokmerke) ->
            Snarvei(tittel.ifBlank { vert(url) }, vert(url), trykk = { aapne(url) }, langt = { if (bokmerke != null) fjern = bokmerke })
        }
        val leggTilKilde = remember { MutableInteractionSource() }
        Column(
            Modifier.width(64.dp).trykkSkala(leggTilKilde).clip(RoundedCornerShape(12.dp))
                .clickable(leggTilKilde, LocalIndication.current) { leggTil = true }.padding(vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.size(52.dp).background(Farger.flate2, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.Add, null, tint = Farger.dempet)
            }
            Text("Legg til", fontSize = 11.sp, color = Farger.dempet, modifier = Modifier.padding(top = 6.dp))
        }
    }
    if (leggTil) LeggTilSnarvei(lukk = { leggTil = false }) { navn, adresse ->
        app.lager.leggTilBokmerke(app.faner.tilAdresse(adresse), navn, listOf("Verktøylinje"))
        haptikk.suksess()
        leggTil = false
    }
    fjern?.let { b ->
        AlertDialog(
            onDismissRequest = { fjern = null },
            title = { Text("Fjerne snarveien?") },
            text = { Text("«${b.tittel.ifBlank { b.url }}» fjernes fra Verktøylinje-bokmerkene, også på de andre enhetene dine.") },
            confirmButton = { TextButton(onClick = { app.lager.fjernBokmerke(b); fjern = null; haptikk.advarsel() }) { Text("Fjern") } },
            dismissButton = { TextButton(onClick = { fjern = null }) { Text("Avbryt") } },
            containerColor = Farger.flate2,
        )
    }
}

fun vert(url: String): String = runCatching { java.net.URI(url).host?.removePrefix("www.") }.getOrNull() ?: url

@Composable
private fun Snarvei(tittel: String, vertsnavn: String, trykk: () -> Unit, langt: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    // Langt trykk gir selv middels haptikk (combinedClickable).
    Column(
        Modifier.width(64.dp).trykkSkala(kilde).clip(RoundedCornerShape(12.dp))
            .combinedClickable(kilde, LocalIndication.current, onClick = trykk, onLongClick = langt).padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Bokstavmerke(vertsnavn, storrelse = 52)
        Text(
            tittel, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
            color = Farger.tekst, modifier = Modifier.padding(top = 6.dp),
        )
    }
}

@Composable
private fun LeggTilSnarvei(lukk: () -> Unit, lagre: (String, String) -> Unit) {
    var navn by remember { mutableStateOf("") }
    var adresse by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = lukk,
        title = { Text("Ny snarvei") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(navn, { navn = it }, label = { Text("Navn") }, singleLine = true)
                OutlinedTextField(
                    adresse, { adresse = it }, label = { Text("Adresse") }, singleLine = true,
                    placeholder = { Text("musikk.eksempel.no") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                )
            }
        },
        confirmButton = { TextButton(onClick = { lagre(navn, adresse) }, enabled = adresse.isNotBlank()) { Text("Legg til") } },
        dismissButton = { TextButton(onClick = lukk) { Text("Avbryt") } },
        containerColor = Farger.flate2,
    )
}

@Composable
private fun PrivatKort() {
    Surface(shape = RoundedCornerShape(20.dp), color = Farger.privat.copy(alpha = .35f), border = BorderStroke(1.dp, Farger.aksentDyp.copy(alpha = .6f)), modifier = Modifier.widthIn(max = 640.dp)) {
        Row(Modifier.padding(18.dp)) {
            Icon(Icons.Rounded.VisibilityOff, null, tint = Farger.aksent)
            Spacer(Modifier.width(14.dp))
            Column {
                Text("Privat fane", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Historikk, informasjonskapsler og skjemaer glemmes når du lukker de private fanene. " +
                        "Private faner synkes aldri med Skjold Cloud. Nettstedene og nettverket ditt kan fortsatt se hva du gjør.",
                    color = Farger.dempet, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

/** «Ny versjon klar» på startsiden når en oppdatering finnes. */
@Composable
private fun OppdateringKort(app: BifrostApp) {
    val t by app.oppdaterer.tilstand.collectAsState()
    val (tekst, andel) = when (t) {
        is Oppdaterer.Tilstand.Klar -> "Ny versjon klar: ${(t as Oppdaterer.Tilstand.Klar).info.versjon}" to null
        is Oppdaterer.Tilstand.TrengerTillatelse -> "Gi Skjold Bifrost lov til å installere apper, og trykk Oppdater igjen." to null
        is Oppdaterer.Tilstand.Laster -> "Laster ned ${(t as Oppdaterer.Tilstand.Laster).info.versjon} …" to (t as Oppdaterer.Tilstand.Laster).andel
        is Oppdaterer.Tilstand.Installerer -> "Installerer …" to null
        else -> return
    }
    Surface(
        shape = RoundedCornerShape(20.dp), color = Farger.flate, border = BorderStroke(1.dp, Farger.aksent.copy(alpha = .5f)),
        modifier = Modifier.fillMaxWidth().widthIn(max = 640.dp).padding(bottom = 16.dp),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.SystemUpdate, null, tint = Farger.aksent)
                Spacer(Modifier.width(12.dp))
                Text(tekst, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
                if (t is Oppdaterer.Tilstand.Klar || t is Oppdaterer.Tilstand.TrengerTillatelse) {
                    Button(
                        onClick = { app.oppdaterer.installer() },
                        colors = ButtonDefaults.buttonColors(containerColor = Farger.tekst, contentColor = Farger.bakgrunn),
                    ) { Text("Oppdater") }
                }
            }
            if (andel != null) {
                LinearProgressIndicator(progress = { andel }, color = Farger.aksent, trackColor = Farger.flate2, modifier = Modifier.fillMaxWidth().padding(top = 12.dp))
            }
        }
    }
}

/** «Faner på de andre enhetene dine» fra Skjold Cloud. */
@Composable
private fun AndreEnheter(app: BifrostApp, aapne: (String) -> Unit, visInnstillinger: () -> Unit) {
    val status by app.synk.status.collectAsState()
    val andre by app.lager.andreFanerFlyt.collectAsState()
    Column(Modifier.fillMaxWidth().widthIn(max = 640.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 10.dp, top = 4.dp)) {
            Icon(Icons.Rounded.Devices, null, tint = Farger.aksent, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Faner på de andre enhetene dine", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold))
        }
        when {
            !status.koblet || !status.harNokkel -> Surface(
                onClick = visInnstillinger, shape = RoundedCornerShape(18.dp), color = Farger.flate,
                border = BorderStroke(1.dp, Farger.kant), modifier = Modifier.fillMaxWidth(),
            ) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Cloud, null, tint = Farger.dempet)
                    Spacer(Modifier.width(12.dp))
                    Text(
                        if (!status.koblet) "Koble til Skjold Cloud for å se fanene, bokmerkene og historikken fra Mac, PC og de andre telefonene dine."
                        else "Skriv synkfrasen for å se fanene fra de andre enhetene dine.",
                        color = Farger.dempet, style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            andre.all { it.faner.isEmpty() } -> Text(
                "Ingen andre enheter har åpne faner ennå.", color = Farger.dempet, style = MaterialTheme.typography.bodyMedium,
            )
            else -> andre.filter { it.faner.isNotEmpty() }.forEach { EnhetMedFaner(it, aapne) }
        }
    }
}

@Composable
private fun EnhetMedFaner(enhet: AndreFaner, aapne: (String) -> Unit) {
    var alle by remember { mutableStateOf(false) }
    Surface(shape = RoundedCornerShape(18.dp), color = Farger.flate, border = BorderStroke(1.dp, Farger.kant), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
        Column(Modifier.padding(vertical = 8.dp)) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(enhet.navn, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(siden(enhet.t), style = Mono.copy(color = Farger.dempet, fontSize = 11.sp))
            }
            val vis = if (alle) enhet.faner else enhet.faner.take(5)
            vis.forEach { f ->
                Row(
                    Modifier.fillMaxWidth().clickable { aapne(f.url) }.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Bokstavmerke(vert(f.url), storrelse = 28)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(f.tittel.ifBlank { f.url }, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                        Text(vert(f.url), maxLines = 1, style = Mono.copy(color = Farger.dempet, fontSize = 11.sp))
                    }
                }
            }
            if (enhet.faner.size > 5 && !alle) {
                TextButton(onClick = { alle = true }, modifier = Modifier.padding(start = 6.dp)) {
                    Text("Vis alle ${enhet.faner.size}", color = Farger.aksent)
                }
            }
        }
    }
}

/** «nå», «for 5 min siden», «i går 21:14», «3. des.». */
fun siden(t: Long): String {
    if (t <= 0) return ""
    val diff = System.currentTimeMillis() - t
    val tid = Instant.ofEpochMilli(t).atZone(ZoneId.systemDefault())
    return when {
        diff < 60_000 -> "nå"
        diff < 3600_000 -> "for ${diff / 60_000} min siden"
        tid.toLocalDate() == LocalDate.now() -> "i dag " + tid.format(DateTimeFormatter.ofPattern("HH:mm"))
        tid.toLocalDate() == LocalDate.now().minusDays(1) -> "i går " + tid.format(DateTimeFormatter.ofPattern("HH:mm"))
        else -> tid.format(DateTimeFormatter.ofPattern("d. MMM", norsk))
    }
}

// ---------- Skjold-tjenestene ----------

@Composable
private fun Tjenestepanel(app: BifrostApp, lukk: () -> Unit, aapne: (String) -> Unit, visInnstillinger: () -> Unit) {
    val ctx = LocalContext.current
    val tilstand = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = lukk, sheetState = tilstand, containerColor = Farger.flate) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 28.dp)) {
            Text("Skjold-tjenestene", style = MaterialTheme.typography.titleLarge)
            Text(
                "Tjenestene på Skjold-serverne dine. Adressene legger du inn i Innstillinger.",
                color = Farger.dempet, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp, bottom = 18.dp),
            )
            FlowRow(
                maxItemsInEachRow = 4,
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(18.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Tjenester.alle.forEach { t ->
                    val adresse = Tjenester.adresse(t, app.lager)
                    Tjenesteflis(t, adresse != null) {
                        if (adresse != null) aapne(adresse)
                        else {
                            Toast.makeText(ctx, "Legg inn adressen til Skjold ${t.navn} i Innstillinger", Toast.LENGTH_SHORT).show()
                            visInnstillinger()
                        }
                    }
                }
            }
            TextButton(onClick = visInnstillinger, modifier = Modifier.align(Alignment.End).padding(top = 12.dp)) {
                Text("Endre adressene", color = Farger.aksent)
            }
        }
    }
}

@Composable
private fun Tjenesteflis(t: Tjeneste, harAdresse: Boolean, trykk: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    Column(
        Modifier.width(76.dp).trykkSkala(kilde).clip(RoundedCornerShape(14.dp)).clickable(kilde, LocalIndication.current, onClick = trykk).padding(vertical = 6.dp).alpha(if (harAdresse) 1f else 0.45f),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (t.logo != null) {
            Image(painterResource(t.logo), null, Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)))
        } else {
            Glyfflis(t.farge, Tjenester.KONTO_GLYF, Modifier.size(52.dp))
        }
        Text(t.navn, fontSize = 12.sp, color = Farger.tekst, modifier = Modifier.padding(top = 6.dp), maxLines = 1)
    }
}

/** Flis tegnet som i Drive (art.tsx): mørk flis med fargetone og en glyf i tjenestens farge. */
@Composable
private fun Glyfflis(farge: Color, glyf: String, modifier: Modifier) {
    val sti = remember(glyf) { PathParser().parsePathString(glyf).toPath() }
    Canvas(modifier.clip(RoundedCornerShape(14.dp))) {
        drawRect(Brush.linearGradient(0f to farge.copy(alpha = .45f), .6f to Color(0xFF18181A), 1f to Color(0xFF0B0B0C), start = Offset.Zero, end = Offset(size.width, size.height)))
        scale(size.width / 40f, size.height / 40f, pivot = Offset.Zero) {
            drawPath(sti, farge, style = Stroke(width = 2.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}
