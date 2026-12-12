package no.kristo.skjold.butikk.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import no.kristo.skjold.butikk.BuildConfig
import no.kristo.skjold.butikk.R
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.installasjon.Installerer
import no.kristo.skjold.butikk.installasjon.Installerer.Jobb
import no.kristo.skjold.butikk.kjerne.Installert
import no.kristo.skjold.butikk.kjerne.KatalogApp
import no.kristo.skjold.butikk.kjerne.Knapp
import no.kristo.skjold.butikk.kjerne.Status
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Norsk: Locale = Locale.forLanguageTag("nb-NO")

/**
 * Hovedskjermen: alle Skjold-appene i et rutenett som tilpasser seg bredden (én kolonne på telefonen, to eller tre
 * på nettbrett og utbrettede sammenleggbare).
 */
@Composable
fun TorgetSkjerm(butikk: Butikk, installerer: Installerer, harTillatelse: Boolean) {
    val t by butikk.tilstand.collectAsStateWithLifecycle()
    val jobber by installerer.jobber.collectAsStateWithLifecycle()
    var ventende by remember { mutableStateOf<List<KatalogApp>>(emptyList()) }
    var visTillatelse by remember { mutableStateOf(false) }

    // Kommer brukeren tilbake med tillatelsen, starter det som ventet.
    LaunchedEffect(harTillatelse) {
        if (harTillatelse && ventende.isNotEmpty()) {
            installerer.installerAlle(ventende)
            ventende = emptyList()
            visTillatelse = false
        }
    }

    fun start(apper: List<KatalogApp>) {
        if (apper.isEmpty()) return
        if (harTillatelse) installerer.installerAlle(apper) else {
            ventende = apper
            visTillatelse = true
        }
    }

    val katalog = t.katalog
    val apper = katalog?.let { Status.synlige(it, butikk.erTv) } ?: emptyList()
    val knapper = apper.associate { it.id to Status.knapp(it, t.installert[it.pakke]) }
    val oppdateringer = apper.filter { knapper[it.id] == Knapp.Oppdater }
    val selv = katalog?.apper?.firstOrNull { it.selv }
    val selvNy = selv?.takeIf { Status.knapp(it, t.installert[it.pakke]) == Knapp.Oppdater }
    val grupper = listOf(
        "Nye versjoner" to apper.filter { knapper[it.id] == Knapp.Oppdater },
        "Må installeres på nytt" to apper.filter { knapper[it.id] == Knapp.AnnenNokkel },
        "Installert" to apper.filter { knapper[it.id] == Knapp.Aapne },
        "Hent flere" to apper.filter { knapper[it.id] == Knapp.Installer },
        "Kommer" to apper.filter { knapper[it.id] == Knapp.Kommer },
    )

    BoxWithConstraints(Modifier.fillMaxSize().background(Farge.Bakgrunn)) {
        val marg = when {
            maxWidth >= 840.dp -> 40.dp
            maxWidth >= 600.dp -> 28.dp
            else -> 16.dp
        }
        val innfelt = WindowInsets.safeDrawing.asPaddingValues()
        val retning = LocalLayoutDirection.current
        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 330.dp),
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = marg + innfelt.calculateStartPadding(retning),
                end = marg + innfelt.calculateEndPadding(retning),
                top = innfelt.calculateTopPadding() + 12.dp,
                bottom = innfelt.calculateBottomPadding() + 28.dp,
            ),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            hel { Topp(henter = t.henter, onSjekk = { butikk.hent() }) }

            if (selvNy != null) hel {
                Banner(
                    tittel = "Ny versjon av Skjold Torget",
                    tekst = "Versjon ${selvNy.versjon} er klar (${Status.storrelse(selvNy.storrelse)}). Torget lukker seg og starter på nytt.",
                    knapp = if (jobber[selvNy.pakke] == null) "Oppdater Torget" else null,
                    onKnapp = { start(listOf(selvNy)) },
                    jobb = jobber[selvNy.pakke],
                )
            }
            if (!harTillatelse) hel {
                Banner(
                    tittel = "Gi Torget lov til å installere apper",
                    tekst = "Android spør én gang. Slå på «Tillat fra denne kilden» for Skjold Torget, og gå tilbake hit.",
                    knapp = "Åpne innstillinger",
                    onKnapp = { installerer.aapneTillatelse() },
                )
            }
            t.feil?.let { feil -> hel { Feillinje(feil) } }

            if (katalog != null) hel {
                Oppsummering(
                    antall = oppdateringer.size,
                    navn = oppdateringer.map { it.navn },
                    installert = apper.count { t.installert.containsKey(it.pakke) },
                    totalt = apper.count { !it.kommer },
                    sistSjekket = t.sistSjekket,
                    opptatt = oppdateringer.all { jobber[it.pakke] != null && jobber[it.pakke] !is Jobb.Feil },
                    onOppdaterAlle = { start(oppdateringer) },
                )
            } else if (t.henter) hel {
                Row(Modifier.fillMaxWidth().padding(vertical = 48.dp), horizontalArrangement = Arrangement.Center) {
                    CircularProgressIndicator(color = Farge.Gull)
                }
            }

            for ((tittel, liste) in grupper) {
                if (liste.isEmpty()) continue
                hel { Seksjon(tittel, liste.size) }
                items(liste, key = { it.id }) { app ->
                    AppKort(
                        app = app,
                        installert = t.installert[app.pakke],
                        knapp = knapper[app.id] ?: Knapp.Kommer,
                        jobb = jobber[app.pakke],
                        onInstaller = { start(listOf(app)) },
                        onAapne = { installerer.aapne(app.pakke) },
                        onAvinstaller = { installerer.avinstaller(app.pakke) },
                    )
                }
            }

            hel {
                Text(
                    "Appene hentes fra utgivelsene på GitHub og sjekkes mot SHA-256 før de installeres. " +
                        "Alle er signert med den samme Skjold-nøkkelen.\nSkjold Torget ${BuildConfig.VERSION_NAME}",
                    style = MaterialTheme.typography.labelSmall,
                    color = Farge.Dempet,
                    modifier = Modifier.padding(top = 12.dp),
                )
            }
        }
    }

    if (visTillatelse) {
        AlertDialog(
            onDismissRequest = { visTillatelse = false; ventende = emptyList() },
            containerColor = Farge.Flate2,
            title = { Text("Tillat installasjon", style = MaterialTheme.typography.titleMedium) },
            text = {
                Text(
                    "Android må vite at du stoler på Skjold Torget. Det gjør du bare én gang.\n\n" +
                        "1. Trykk «Åpne innstillinger».\n2. Slå på «Tillat fra denne kilden».\n" +
                        "3. Gå tilbake. Installasjonen starter av seg selv.",
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                Button(onClick = { installerer.aapneTillatelse() }, colors = gullKnapp()) { Text("Åpne innstillinger") }
            },
            dismissButton = {
                TextButton(onClick = { visTillatelse = false; ventende = emptyList() }) { Text("Ikke nå", color = Farge.Dempet) }
            },
        )
    }
}

/** Et element over hele bredden i rutenettet. */
private fun LazyGridScope.hel(innhold: @Composable () -> Unit) =
    item(span = { GridItemSpan(maxLineSpan) }) { innhold() }

@Composable
private fun gullKnapp() = ButtonDefaults.buttonColors(containerColor = Farge.Gull, contentColor = Farge.Bakgrunn)

@Composable
private fun Topp(henter: Boolean, onSjekk: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.ic_merke), contentDescription = null, modifier = Modifier.size(34.dp))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("SKJOLD", style = MaterialTheme.typography.labelSmall, color = Farge.Gull, letterSpacing = 3.sp)
            Text("Torget", style = MaterialTheme.typography.headlineMedium, color = Farge.Tekst)
        }
        if (henter) {
            CircularProgressIndicator(Modifier.size(22.dp).padding(2.dp), color = Farge.Gull, strokeWidth = 2.dp)
            Spacer(Modifier.width(13.dp))
        } else {
            IconButton(onClick = onSjekk) {
                Icon(Icons.Filled.Refresh, contentDescription = "Sjekk etter nye versjoner", tint = Farge.Tekst)
            }
        }
    }
}

@Composable
private fun Banner(tittel: String, tekst: String, knapp: String?, onKnapp: () -> Unit, jobb: Jobb? = null) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = Farge.Flate2,
        border = BorderStroke(1.dp, Farge.Gull.copy(alpha = 0.55f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(18.dp)) {
            Text(tittel, style = MaterialTheme.typography.titleMedium, color = Farge.GullLys)
            Spacer(Modifier.height(4.dp))
            Text(tekst, style = MaterialTheme.typography.bodyMedium, color = Farge.Tekst)
            if (jobb != null) {
                Spacer(Modifier.height(10.dp))
                Framdrift(jobb, null)
            }
            if (knapp != null) {
                Spacer(Modifier.height(12.dp))
                Button(onClick = onKnapp, colors = gullKnapp()) { Text(knapp) }
            }
        }
    }
}

@Composable
private fun Feillinje(tekst: String) {
    Row(
        Modifier.fillMaxWidth().background(Farge.Rod.copy(alpha = 0.12f), RoundedCornerShape(14.dp)).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Warning, contentDescription = null, tint = Farge.Rod, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(tekst, style = MaterialTheme.typography.bodySmall, color = Farge.Tekst)
    }
}

@Composable
private fun Oppsummering(
    antall: Int,
    navn: List<String>,
    installert: Int,
    totalt: Int,
    sistSjekket: Long,
    opptatt: Boolean,
    onOppdaterAlle: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = Farge.Flate,
        border = BorderStroke(1.dp, Farge.Linje),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    when (antall) {
                        0 -> "Alt er oppdatert"
                        1 -> "1 ny versjon"
                        else -> "$antall nye versjoner"
                    },
                    style = MaterialTheme.typography.titleMedium,
                    color = if (antall > 0) Farge.GullLys else Farge.Tekst,
                )
                if (navn.isNotEmpty()) {
                    Text(
                        navn.joinToString(", ") { it.removePrefix("Skjold ") },
                        style = MaterialTheme.typography.bodySmall,
                        color = Farge.Tekst,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.height(4.dp))
                val tid = if (sistSjekket > 0) SimpleDateFormat("d. MMM 'kl.' HH:mm", Norsk).format(Date(sistSjekket)) else "aldri"
                Text(
                    "$installert av $totalt installert · sjekket $tid",
                    style = MaterialTheme.typography.labelSmall,
                    color = Farge.Dempet,
                )
            }
            if (antall > 0) {
                Spacer(Modifier.width(12.dp))
                Button(onClick = onOppdaterAlle, enabled = !opptatt, colors = gullKnapp()) { Text("Oppdater alle") }
            }
        }
    }
}

@Composable
private fun Seksjon(tittel: String, antall: Int) {
    Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 2.dp), verticalAlignment = Alignment.Bottom) {
        Text(tittel, style = MaterialTheme.typography.titleSmall, color = Farge.Tekst)
        Spacer(Modifier.width(8.dp))
        Text("$antall", style = MaterialTheme.typography.labelSmall, color = Farge.Dempet)
    }
}

@Composable
private fun AppKort(
    app: KatalogApp,
    installert: Installert?,
    knapp: Knapp,
    jobb: Jobb?,
    onInstaller: () -> Unit,
    onAapne: () -> Unit,
    onAvinstaller: () -> Unit,
) {
    val annenNokkel = knapp == Knapp.AnnenNokkel || (jobb as? Jobb.Feil)?.annenNokkel == true
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = Farge.Flate,
        border = BorderStroke(1.dp, if (annenNokkel) Farge.Rod.copy(alpha = 0.5f) else Farge.Linje),
        modifier = Modifier.fillMaxWidth().animateContentSize(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = 64.dp)) {
                AppIkon(app.ikon, app.navn, 56.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(app.navn, style = MaterialTheme.typography.titleMedium, color = Farge.Tekst, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (app.beskrivelse.isNotBlank()) {
                        Text(
                            app.beskrivelse,
                            style = MaterialTheme.typography.bodySmall,
                            color = Farge.Dempet,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        meta(app, installert, knapp),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (knapp == Knapp.Oppdater) Farge.Gull else Farge.Dempet,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.width(12.dp))
                Handling(knapp, jobb, onInstaller, onAapne, onAvinstaller)
            }
            if (jobb != null && jobb !is Jobb.Feil) {
                Spacer(Modifier.height(12.dp))
                Framdrift(jobb, app.storrelse)
            }
            if (annenNokkel) {
                Spacer(Modifier.height(12.dp))
                Text(
                    "Appen på telefonen er signert med en annen nøkkel enn den i Torget (en eldre utgave eller et annet " +
                        "repo). Avinstaller den én gang, så kan Torget installere og oppdatere den. Du må logge inn på nytt; " +
                        "ingenting forsvinner fra serveren.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Farge.Tekst,
                )
            } else if (jobb is Jobb.Feil) {
                Spacer(Modifier.height(10.dp))
                Text(jobb.melding, style = MaterialTheme.typography.bodySmall, color = Farge.Rod)
            }
        }
    }
}

private fun meta(app: KatalogApp, installert: Installert?, knapp: Knapp): String {
    val storrelse = Status.storrelse(app.storrelse)
    val ny = app.versjon ?: app.versjonskode.toString()
    return when (knapp) {
        Knapp.Kommer -> if (installert != null) "Installert ${installert.versjon ?: ""} · ikke i Torget ennå" else "Kommer snart"
        Knapp.Installer -> listOf(ny, storrelse).filter { it.isNotBlank() }.joinToString(" · ")
        Knapp.Oppdater -> "${installert?.versjon ?: "?"} → $ny · $storrelse"
        Knapp.AnnenNokkel -> "Annen nøkkel · ${installert?.versjon ?: ""}"
        Knapp.Aapne -> "${installert?.versjon ?: ny} · nyeste"
    }
}

@Composable
private fun Handling(knapp: Knapp, jobb: Jobb?, onInstaller: () -> Unit, onAapne: () -> Unit, onAvinstaller: () -> Unit) {
    when {
        jobb is Jobb.Laster -> Text("${(jobb.andel * 100).toInt()} %", style = MaterialTheme.typography.labelSmall, color = Farge.GullLys)
        jobb is Jobb.IKo || jobb is Jobb.Installeres ->
            CircularProgressIndicator(Modifier.size(22.dp), color = Farge.Gull, strokeWidth = 2.dp)
        knapp == Knapp.AnnenNokkel || (jobb as? Jobb.Feil)?.annenNokkel == true ->
            OutlinedButton(onClick = onAvinstaller, border = BorderStroke(1.dp, Farge.Rod)) { Text("Avinstaller", color = Farge.Rod) }
        jobb is Jobb.Feil -> Button(onClick = onInstaller, colors = gullKnapp()) { Text("Prøv igjen") }
        knapp == Knapp.Installer -> Button(onClick = onInstaller, colors = gullKnapp()) { Text("Installer") }
        knapp == Knapp.Oppdater -> Button(onClick = onInstaller, colors = gullKnapp()) { Text("Oppdater") }
        knapp == Knapp.Aapne -> OutlinedButton(onClick = onAapne, border = BorderStroke(1.dp, Farge.Linje)) {
            Text("Åpne", color = Farge.Tekst)
        }
        else -> Text("Kommer", style = MaterialTheme.typography.labelSmall, color = Farge.Dempet)
    }
}

@Composable
private fun Framdrift(jobb: Jobb, storrelse: Long?) {
    val tekst = when (jobb) {
        is Jobb.IKo -> "Venter på tur …"
        is Jobb.Laster -> "Laster ned" + (storrelse?.takeIf { it > 0 }?.let { " ${Status.storrelse(it)}" } ?: "") + " …"
        is Jobb.Installeres -> "Installerer …"
        is Jobb.Feil -> jobb.melding
    }
    Column {
        if (jobb is Jobb.Laster) {
            LinearProgressIndicator(
                progress = { jobb.andel },
                modifier = Modifier.fillMaxWidth().height(4.dp),
                color = Farge.Gull,
                trackColor = Farge.Linje,
                gapSize = 0.dp,
                drawStopIndicator = {},
            )
        } else if (jobb !is Jobb.Feil) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth().height(4.dp), color = Farge.Gull, trackColor = Farge.Linje)
        }
        Spacer(Modifier.height(6.dp))
        Text(tekst, style = MaterialTheme.typography.labelSmall, color = if (jobb is Jobb.Feil) Farge.Rod else Farge.Dempet)
    }
}
