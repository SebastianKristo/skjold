package no.kristo.skjold.butikk.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import no.kristo.skjold.butikk.installasjon.Installerer
import no.kristo.skjold.butikk.installasjon.Installerer.Jobb
import no.kristo.skjold.butikk.kjerne.*
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun dato(app: KatalogApp): String = runCatching {
    Instant.parse(app.oppdatert).atZone(ZoneId.systemDefault())
        .format(DateTimeFormatter.ofPattern("d. MMM yyyy", Locale.forLanguageTag("nb-NO")))
}.getOrDefault("")

@Composable
internal fun Appside(
    app: KatalogApp, installert: Installert?, jobb: Jobb?, motor: Installerer,
    onInstaller: (KatalogApp) -> Unit, tilbake: () -> Unit, delt: Boolean,
) {
    var historikk by rememberSaveable { mutableStateOf(false) }
    var bilde by rememberSaveable { mutableIntStateOf(-1) }
    val tidligere = remember(app) { app.tidligere() }
    val bilder = app.bilder.filter { it.startsWith("https://raw.githubusercontent.com/SebastianKristo/skjold/") }
    val rull = rememberScrollState()
    fun lukk() {
        when {
            bilde >= 0 -> bilde = -1
            historikk -> historikk = false
            else -> tilbake()
        }
    }
    BackHandler { lukk() }
    Surface(Modifier.fillMaxSize(), shape = RoundedCornerShape(if (delt) 32.dp else 0.dp), color = if (delt) Farge.Panel else Farge.Bakgrunn, contentColor = Farge.Tekst) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(horizontal = 18.dp)) {
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (!delt || historikk || bilde >= 0) IconButton(onClick = ::lukk, modifier = Modifier.background(Farge.Flate2, RoundedCornerShape(50))) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, "Tilbake")
                    }
                    Spacer(Modifier.width(14.dp))
                    Text(when {
                        bilde in bilder.indices -> "Forhåndsvisning"
                        historikk -> "Bygghistorikk"
                        else -> if (delt) "Appdetaljer" else "Torget"
                    }, style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.weight(1f))
                    if (delt && !historikk && bilde < 0) {
                        IconButton(onClick = ::lukk) { Icon(Icons.Filled.Close, "Lukk appdetaljer") }
                    } else if (historikk || rull.value > 250) AppIkon(app.ikon, app.navn, 38.dp)
                }
                when {
                    bilde in bilder.indices -> {
                        val sider = rememberPagerState(initialPage = bilde) { bilder.size }
                        HorizontalPager(sider, Modifier.weight(1f)) { i -> Forhandsbilde(bilder[i], i, true) }
                        Text("${sider.currentPage + 1} av ${bilder.size}", Modifier.align(Alignment.CenterHorizontally).padding(16.dp))
                    }
                    historikk -> Historikk(app, tidligere, installert, jobb, motor, onInstaller)
                    else -> Column(Modifier.verticalScroll(rull), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            AppIkon(app.ikon, app.navn, 78.dp)
                            Spacer(Modifier.width(18.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(app.navn, style = MaterialTheme.typography.headlineMedium)
                                Text("Skjold Lab", color = Farge.Dempet)
                            }
                        }
                        if (!app.selv || Status.knapp(app, installert) == Knapp.Oppdater) {
                            Handling(Status.knapp(app, installert), jobb, { onInstaller(app) },
                                { motor.aapne(app.pakke) }, { motor.avinstaller(app.pakke) }, bred = true)
                        }
                        if (jobb != null) Framdrift(jobb, null)
                        if (installert != null && Status.annenNokkel(app, installert)) {
                            Text("Annen signeringsnøkkel. Ta sikkerhetskopi før du avinstallerer. Lokale data kan gå tapt.", color = Farge.Rod)
                        }
                        Text(app.beskrivelse, style = MaterialTheme.typography.bodyMedium)
                        Row(Modifier.fillMaxWidth().background(Farge.Flate2, RoundedCornerShape(22.dp))
                            .horizontalScroll(rememberScrollState()).padding(15.dp), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                            Fakta("VERSJON", app.versjon ?: "Kommer")
                            Fakta("STØRRELSE", Status.storrelse(app.storrelse))
                            Fakta("OPPDATERT", dato(app))
                            Fakta("BYGG", app.versjonskode.takeIf { it > 0 }?.toString().orEmpty())
                        }
                        if (bilder.isNotEmpty()) {
                            Text("Forhåndsvisning", style = MaterialTheme.typography.titleMedium)
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                itemsIndexed(bilder) { i, adresse ->
                                    Box(Modifier.clip(RoundedCornerShape(18.dp)).background(Farge.Flate).clickable { bilde = i }) {
                                        Forhandsbilde(adresse, i, false, delt)
                                    }
                                }
                            }
                            if (bilder.any { "/iphone-" in it }) Text("Vist på iPhone. Android kan se annerledes ut.", style = MaterialTheme.typography.bodySmall, color = Farge.Dempet)
                        }
                        Bolge()
                        if (app.kanInstalleres) {
                            Row(Modifier.fillMaxWidth().clickable { historikk = true }.heightIn(min = 48.dp),
                                verticalAlignment = Alignment.CenterVertically) {
                                Text("Hva er nytt", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                                Text("Bygghistorikk", color = Farge.GullLys, style = MaterialTheme.typography.labelLarge)
                                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Farge.GullLys)
                            }
                            Text(app.endringer.ifBlank { "Ingen endringslogg for dette bygget." },
                                style = MaterialTheme.typography.bodyMedium, color = Farge.Dempet)
                        }
                        Text("Appinfo", style = MaterialTheme.typography.titleMedium)
                        Info("Plattform", if (app.tv) "Android TV" else "Android")
                        Info("Installert", installert?.let { "${it.versjon.orEmpty()} · bygg ${it.versjonskode}" } ?: "Nei")
                        Info("Pakkenavn", app.pakke)
                        app.sha256?.let { Info("SHA-256", it) }
                        Spacer(Modifier.height(20.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun Info(navn: String, verdi: String) {
    HorizontalDivider(color = Farge.Linje)
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(navn, Modifier.width(90.dp), color = Farge.Dempet, style = MaterialTheme.typography.bodySmall)
        Text(verdi, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun Fakta(navn: String, verdi: String) {
    if (verdi.isNotBlank()) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(navn, color = Farge.Dempet, style = MaterialTheme.typography.labelSmall)
        Text(verdi, style = MaterialTheme.typography.titleSmall)
    }
}

@Composable
private fun Forhandsbilde(adresse: String, indeks: Int, stort: Boolean, delt: Boolean = false) {
    val ctx = LocalContext.current
    var feil by remember(adresse) { mutableStateOf(false) }
    val bilde by produceState<ImageBitmap?>(null, adresse) {
        value = Ikoner.hent(ctx, adresse)
        feil = value == null
    }
    val b = bilde
    val ramme = when {
        stort -> Modifier.fillMaxSize()
        b == null -> if (delt) Modifier.size(108.dp, 224.dp) else Modifier.size(158.dp, 300.dp)
        b.width > b.height -> Modifier.width(320.dp).aspectRatio(b.width.toFloat() / b.height)
        else -> Modifier.height(if (delt) 224.dp else 320.dp).aspectRatio(b.width.toFloat() / b.height)
    }
    Box(ramme, contentAlignment = Alignment.Center) {
        if (b != null) Image(b, "Forhåndsvisning ${indeks + 1}", Modifier.fillMaxSize())
        else if (feil) Text("Bildet er utilgjengelig", style = MaterialTheme.typography.bodySmall)
        else CircularProgressIndicator(Modifier.size(24.dp), color = Farge.Gull)
    }
}

@Composable
private fun Historikk(
    app: KatalogApp, tidligere: List<KatalogApp>, installert: Installert?,
    jobb: Jobb?, motor: Installerer, onInstaller: (KatalogApp) -> Unit,
) {
    var valgt by rememberSaveable { mutableLongStateOf(-1L) }
    var bekreft by remember { mutableStateOf<KatalogApp?>(null) }
    val klare by motor.klare.collectAsStateWithLifecycle()
    val opptatt = jobb != null && jobb !is Jobb.Feil
    Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(app.navn, style = MaterialTheme.typography.headlineMedium)
        if (jobb != null) Framdrift(jobb, null)
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Farge.Flate)) {
            for (bygg in listOf(app) + tidligere) {
                val aktiv = installert?.versjonskode == bygg.versjonskode && !Status.annenNokkel(bygg, installert)
                val vis = valgt == bygg.versjonskode
                if (bygg != app) HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = Farge.Linje)
                Row(Modifier.fillMaxWidth().clickable { valgt = if (vis) -1 else bygg.versjonskode }.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(bygg.versjon.orEmpty(), style = MaterialTheme.typography.titleMedium)
                        Text("Bygg ${bygg.versjonskode} · ${dato(bygg)}", style = MaterialTheme.typography.labelSmall,
                            color = Farge.Dempet)
                        if (aktiv || bygg == app) Text(listOfNotNull(if (aktiv) "Installert" else null,
                            if (bygg == app) "Nyeste" else null).joinToString(" · "),
                            color = Farge.GullLys, style = MaterialTheme.typography.bodySmall)
                    }
                    if (aktiv) Icon(Icons.Default.Check, null, tint = Farge.GullLys)
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, if (vis) "Skjul" else "Vis detaljer",
                        modifier = Modifier.rotate(if (vis) 90f else 0f), tint = Farge.Dempet)
                }
                if (vis) Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(bygg.endringer.ifBlank { "Ingen endringslogg for dette bygget." }, style = MaterialTheme.typography.bodyMedium)
                    Text(Status.storrelse(bygg.storrelse), color = Farge.Dempet, style = MaterialTheme.typography.labelSmall)
                    val fjern = installert != null && (installert.versjonskode > bygg.versjonskode ||
                        Status.annenNokkel(bygg, installert))
                    val klar = klare[app.pakke] == bygg.sha256 && motor.erKlar(bygg)
                    if (!aktiv && app.selv && fjern) {
                        Text("Torget kan ikke avinstallere seg selv og fullføre tilbakeføringen.")
                    } else if (!aktiv && !opptatt) {
                        if (fjern) Text("Android krever avinstallering først. Ta sikkerhetskopi av lokale data.",
                            color = Farge.GullLys, style = MaterialTheme.typography.bodySmall)
                        Button(onClick = {
                            when {
                                fjern && !klar -> motor.installer(bygg, bareHent = true)
                                fjern -> bekreft = bygg
                                else -> onInstaller(bygg)
                            }
                        }) {
                            Text(when {
                                fjern && !klar -> "Last ned og kontroller"
                                fjern -> "Fortsett til avinstallering"
                                else -> "Installer bygg ${bygg.versjonskode}"
                            })
                        }
                    }
                }
            }
        }
        if (tidligere.isEmpty()) Text("Ingen tidligere bygg er arkivert ennå.", color = Farge.Dempet)
    }
    bekreft?.let { bygg ->
        AlertDialog(
            onDismissRequest = { bekreft = null },
            title = { Text("Avinstaller ${app.navn}?") },
            text = { Text("Bygg ${bygg.versjonskode} er lastet ned og kontrollert. Avinstallering kan slette lokale data og innlogging. Ta sikkerhetskopi først. Etter avinstallering trykker du på Installer i denne listen.") },
            confirmButton = {
                TextButton(onClick = {
                    bekreft = null
                    if (motor.erKlar(bygg) && !opptatt) motor.avinstaller(app.pakke)
                }) { Text("Avinstaller", color = Farge.Rod) }
            },
            dismissButton = { TextButton(onClick = { bekreft = null }) { Text("Avbryt") } },
        )
    }
}
