package no.kristo.skjold.butikk.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import no.kristo.skjold.butikk.BuildConfig
import no.kristo.skjold.butikk.R
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.installasjon.Installerer
import no.kristo.skjold.butikk.installasjon.Installerer.Jobb
import no.kristo.skjold.butikk.kjerne.Installert
import no.kristo.skjold.butikk.kjerne.KatalogApp
import no.kristo.skjold.butikk.kjerne.Knapp
import no.kristo.skjold.butikk.kjerne.Status
import no.kristo.skjold.butikk.kjerne.deling
import no.kristo.skjold.butikk.varsel.SjekkArbeider

private val Norsk: Locale = Locale.forLanguageTag("nb-NO")

/**
 * Hovedskjermen: alle Skjold-appene i et rutenett som tilpasser seg bredden (én kolonne på telefonen, to eller tre
 * på nettbrett og utbrettede sammenleggbare).
 */
@Composable
fun TorgetSkjerm(aktivitet: MainActivity, butikk: Butikk, installerer: Installerer, harTillatelse: Boolean, onHvaErNytt: () -> Unit = {}, onKonto: () -> Unit = {}) {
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

    var valgt by rememberSaveable { mutableStateOf<String?>(null) }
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

    val rutenett = androidx.compose.foundation.lazy.grid.rememberLazyGridState()
    val ctx = LocalContext.current
    val vindu = remember(aktivitet) { WindowInfoTracker.getOrCreate(ctx).windowLayoutInfo(aktivitet) }
        .collectAsStateWithLifecycle(initialValue = null).value
    val hengsel = vindu?.displayFeatures?.filterIsInstance<FoldingFeature>()?.firstOrNull {
        it.orientation == FoldingFeature.Orientation.VERTICAL
    }
    var lukket by rememberSaveable { mutableStateOf(false) }
    val tetthet = LocalDensity.current
    val start = WindowInsets.safeDrawing.getLeft(tetthet, LocalLayoutDirection.current)
    BoxWithConstraints(Modifier.fillMaxSize().background(Farge.Bakgrunn).safeDrawingPadding()) {
        val panel = with(tetthet) {
            deling(maxWidth.value, butikk.erTv, start.toDp().value,
                hengsel?.bounds?.left?.toDp()?.value, hengsel?.bounds?.width()?.toDp()?.value ?: 0f)
        }
        val bred = panel != null
        val venstre = panel?.liste?.dp ?: maxWidth
        val mellom = panel?.mellomrom?.dp ?: 0.dp
        val standard = if (bred && !lukket) oppdateringer.firstOrNull() ?: apper.firstOrNull() else null
        val detalj = katalog?.apper?.find { it.id == valgt } ?: standard
        val delt = bred && detalj != null
        val flerkolonne = !delt && maxWidth >= 700.dp
        val marg = if (venstre < 370.dp) 12.dp else 16.dp
        Row(Modifier.fillMaxSize()) {
            if (detalj == null || delt) {
                LazyVerticalGrid(
                    state = rutenett,
                    columns = if (flerkolonne) GridCells.Adaptive(minSize = 330.dp) else GridCells.Fixed(1),
                    modifier = if (delt) Modifier.width(venstre).fillMaxHeight() else Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = marg, vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    hel("topp") { Topp(henter = t.henter, onSjekk = { butikk.hent() }) }

                    if (selvNy != null) hel("selv") {
                        Banner(
                            tittel = "Ny versjon av Skjold Torget",
                            tekst = "Versjon ${selvNy.versjon} er klar (${Status.storrelse(selvNy.storrelse)}). Torget lukker seg og starter på nytt.",
                            knapp = if (jobber[selvNy.pakke] == null) "Oppdater Torget" else null,
                            onKnapp = { start(listOf(selvNy)) },
                            jobb = jobber[selvNy.pakke],
                        )
                    }
                    if (!harTillatelse) hel("tillatelse") {
                        Banner(
                            tittel = "Gi Torget lov til å installere apper",
                            tekst = "Android spør én gang. Slå på «Tillat fra denne kilden» for Skjold Torget, og gå tilbake hit.",
                            knapp = "Åpne innstillinger",
                            onKnapp = { installerer.aapneTillatelse() },
                        )
                    }
                    t.feil?.let { feil -> hel("feil") { Feillinje(feil) } }

                    if (katalog != null) hel("oppsummering") {
                        Oppsummering(
                            antall = oppdateringer.size,
                            installert = apper.count { t.installert.containsKey(it.pakke) },
                            totalt = apper.count { !it.kommer },
                            sistSjekket = t.sistSjekket,
                            opptatt = oppdateringer.all { jobber[it.pakke] != null && jobber[it.pakke] !is Jobb.Feil },
                            onOppdaterAlle = { start(oppdateringer) },
                        )
                    } else if (t.henter) {
                        // Katalogen er på vei: skjelettkort med myk puls i samme form som appkortene, i stedet for en spinner.
                        items(4, key = { "skjelett$it" }) { Skjelettkort(Modifier.animateItem(fadeInSpec = Bevegelse.inn(Bevegelse.MIDDELS), fadeOutSpec = Bevegelse.ut(Bevegelse.MIDDELS_UT))) }
                    }

                    if (android.os.Build.VERSION.SDK_INT >= 31) hel("automatisk") {
                        var auto by remember { mutableStateOf(butikk.automatisk) }
                        Row(Modifier.fillMaxWidth().padding(top = 7.dp)
                            .background(Farge.Flate, RoundedCornerShape(25.dp)).padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Sync, null, tint = Farge.Gull)
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f).padding(end = 8.dp)) {
                                Text("Automatisk oppdatering", style = MaterialTheme.typography.titleSmall, color = Farge.Tekst)
                                Text(
                                    when {
                                        !auto -> "Du får varsel om nye versjoner."
                                        !harTillatelse -> "Gi Torget lov til å installere apper først."
                                        else -> "På nett uten datatak"
                                    },
                                    style = MaterialTheme.typography.bodySmall, color = Farge.Dempet,
                                )
                            }
                            Switch(checked = auto, thumbContent = if (auto) { { Icon(Icons.Default.Check, null, Modifier.size(16.dp)) } } else null, onCheckedChange = {
                                auto = it
                                butikk.automatisk = it
                                SjekkArbeider.planlegg(ctx)
                            }, modifier = Modifier.semantics { contentDescription = "Automatisk oppdatering" })
                        }
                    }

                    for ((tittel, liste) in grupper) {
                        if (liste.isEmpty()) continue
                        hel("seksjon:$tittel") { Seksjon(tittel, liste.size) }
                        items(liste, key = { it.id }) { app ->
                            AppKort(
                                modifier = Modifier.animateItem(
                                    fadeInSpec = Bevegelse.inn(Bevegelse.MIDDELS),
                                    placementSpec = Bevegelse.fjaer(),
                                    fadeOutSpec = Bevegelse.ut(Bevegelse.MIDDELS_UT),
                                ),
                                valgt = delt && app.id == detalj?.id,
                                forst = liste.first().id == app.id && !flerkolonne,
                                sist = liste.last().id == app.id && !flerkolonne,
                                rutenett = flerkolonne,
                                onDetaljer = { valgt = app.id; lukket = false },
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

                    hel("bunn") {
                        Column {
                            Text(
                                "Appene hentes fra utgivelsene på GitHub og sjekkes mot SHA-256 før de installeres. " +
                                    "Trykk på en app for å se bilder og bygghistorikk.\nSkjold Torget ${BuildConfig.VERSION_NAME}",
                                style = MaterialTheme.typography.labelSmall,
                                color = Farge.Dempet,
                                modifier = Modifier.padding(top = 12.dp),
                            )
                            if (selv != null) TextButton(onClick = { valgt = selv.id }) { Text("Om Skjold Torget") }
                            // «Hva er nytt»: hele lista, også det som er sett (HvaErNyttArk.kt).
                            TextButton(onClick = onHvaErNytt, modifier = Modifier.padding(top = 4.dp)) {
                                Text("Hva er nytt", style = MaterialTheme.typography.labelLarge, color = Farge.GullLys)
                            }
                            // Skjold-konto: åpner Studio-inngangen (servervalg, paring og utlogging). Kontoen er frivillig.
                            TextButton(onClick = onKonto) {
                                Text("Skjold-konto", style = MaterialTheme.typography.labelLarge, color = Farge.GullLys)
                            }
                        }
                    }
                }
            }

            if (delt) Spacer(Modifier.width(mellom))
            detalj?.let { app ->
                key(app.id) {
                    Box(Modifier.weight(1f).fillMaxHeight().padding(
                        end = if (delt) 16.dp else 0.dp, top = if (delt) 14.dp else 0.dp,
                    )) {
                        Appside(app, t.installert[app.pakke], jobber[app.pakke], installerer,
                            delt = delt, onInstaller = { start(listOf(it)) },
                            tilbake = { valgt = null; lukket = true })
                    }
                }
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

/** Et element over hele bredden i rutenettet. Toner inn og ut, og glir på plass når noe over endres. */
private fun LazyGridScope.hel(nokkel: String, innhold: @Composable () -> Unit) =
    item(key = nokkel, span = { GridItemSpan(maxLineSpan) }) {
        Box(
            Modifier.animateItem(
                fadeInSpec = Bevegelse.inn(Bevegelse.MIDDELS),
                placementSpec = Bevegelse.fjaer(),
                fadeOutSpec = Bevegelse.ut(Bevegelse.MIDDELS_UT),
            ),
        ) { innhold() }
    }

@Composable
private fun gullKnapp() = ButtonDefaults.buttonColors(containerColor = Farge.Gull, contentColor = Farge.Bakgrunn)

/** Knapp som krymper med en gang den trykkes (0,97) og slippes med fjær. */
@Composable
private fun Trykkknapp(onClick: () -> Unit, enabled: Boolean = true, colors: ButtonColors = gullKnapp(), bred: Boolean = false, innhold: @Composable RowScope.() -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    Button(onClick = onClick, contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp), enabled = enabled, colors = colors, interactionSource = kilde, modifier = (if (bred) Modifier.fillMaxWidth().heightIn(min = 52.dp) else Modifier).trykkSkala(kilde), content = innhold)
}

@Composable
private fun Kantknapp(onClick: () -> Unit, border: BorderStroke, innhold: @Composable RowScope.() -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    OutlinedButton(onClick = onClick, border = border, interactionSource = kilde, modifier = Modifier.trykkSkala(kilde), content = innhold)
}

/** Plassholder med kjent form mens katalogen hentes: pulserer mykt. */
@Composable
private fun Skjelettkort(modifier: Modifier = Modifier) {
    val puls = rememberInfiniteTransition(label = "skjelett")
    val a by puls.animateFloat(0.45f, 0.9f, infiniteRepeatable(tween(900, easing = Bevegelse.Inn), RepeatMode.Reverse), label = "puls")
    val rolig = roligBevegelse()
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = Farge.Flate,
        border = BorderStroke(1.dp, Farge.Linje),
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(16.dp).graphicsLayer { alpha = if (rolig) 0.7f else a }, verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(56.dp).background(Farge.Flate2, RoundedCornerShape(14.dp)))
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth(0.55f).height(14.dp).background(Farge.Flate2, RoundedCornerShape(7.dp)))
                Spacer(Modifier.height(8.dp))
                Box(Modifier.fillMaxWidth(0.85f).height(10.dp).background(Farge.Flate2, RoundedCornerShape(5.dp)))
                Spacer(Modifier.height(6.dp))
                Box(Modifier.fillMaxWidth(0.35f).height(10.dp).background(Farge.Flate2, RoundedCornerShape(5.dp)))
            }
            Spacer(Modifier.width(12.dp))
            Box(Modifier.size(width = 88.dp, height = 40.dp).background(Farge.Flate2, RoundedCornerShape(20.dp)))
        }
    }
}

@Composable
private fun Topp(henter: Boolean, onSjekk: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.ic_merke), contentDescription = null, modifier = Modifier.size(40.dp).background(Color.White, RoundedCornerShape(14.dp)).padding(5.dp))
        Spacer(Modifier.width(12.dp))
        Text("Skjold Torget", Modifier.weight(1f), style = MaterialTheme.typography.headlineMedium, color = Farge.Tekst)
        val haptikk = rememberHaptikk()
        AnimatedContent(
            targetState = henter,
            transitionSpec = { fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)) togetherWith fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)) },
            contentAlignment = Alignment.Center,
            label = "henter",
        ) { h ->
            if (h) {
                Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(22.dp).padding(2.dp), color = Farge.Gull, strokeWidth = 2.dp)
                }
            } else {
                val kilde = remember { MutableInteractionSource() }
                IconButton(onClick = { haptikk.lett(); onSjekk() }, interactionSource = kilde, modifier = Modifier.trykkSkala(kilde).background(Farge.Flate2, RoundedCornerShape(50))) {
                    Icon(Icons.Filled.Refresh, contentDescription = "Sjekk etter nye versjoner", tint = Farge.Tekst)
                }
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
                Trykkknapp(onClick = onKnapp) { Text(knapp) }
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
    installert: Int,
    totalt: Int,
    sistSjekket: Long,
    opptatt: Boolean,
    onOppdaterAlle: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(32.dp),
        color = Farge.Gull, contentColor = Farge.Blekk,
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp).animateContentSize(Bevegelse.fjaer()),
    ) {
        BoxWithConstraints {
            val merket = minOf(148.dp, maxWidth * .41f, maxWidth - 184.dp)
            Row(Modifier.padding(start = 18.dp, end = 8.dp, top = 15.dp, bottom = 15.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(when (antall) {
                        0 -> "Alt er oppdatert"
                        1 -> "1 ny versjon"
                        else -> "$antall nye\nversjoner"
                    }, style = MaterialTheme.typography.headlineMedium)
                    Spacer(Modifier.height(12.dp))
                    if (antall > 0) {
                        Trykkknapp(onClick = onOppdaterAlle, enabled = !opptatt,
                            colors = ButtonDefaults.buttonColors(containerColor = Farge.Blekk, contentColor = Farge.GullLys)) {
                            Icon(Icons.Default.Download, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Oppdater alle")
                        }
                    } else {
                        val tid = if (sistSjekket > 0) SimpleDateFormat("d. MMM 'kl.' HH:mm", Norsk).format(Date(sistSjekket)) else "aldri"
                        Text("$installert av $totalt installert · sjekket $tid", style = MaterialTheme.typography.bodySmall)
                    }
                }
                if (LocalDensity.current.fontScale <= 1.15f && merket >= 85.dp) {
                    Oppdateringsmerke(antall == 0, Modifier.width(merket))
                }
            }
        }
    }
}

@Composable
private fun Seksjon(tittel: String, antall: Int) {
    Row(Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 7.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(tittel, style = MaterialTheme.typography.titleMedium.copy(fontSize = 20.sp), color = Farge.Tekst)
        Spacer(Modifier.width(8.dp))
        Text("$antall", Modifier.background(Farge.Linje, RoundedCornerShape(50)).padding(horizontal = 9.dp, vertical = 4.dp),
            style = MaterialTheme.typography.labelSmall, color = Farge.GullLys)
    }
}

@Composable
private fun AppKort(
    modifier: Modifier = Modifier,
    valgt: Boolean, forst: Boolean, sist: Boolean, rutenett: Boolean,
    onDetaljer: () -> Unit,
    app: KatalogApp,
    installert: Installert?,
    knapp: Knapp,
    jobb: Jobb?,
    onInstaller: () -> Unit,
    onAapne: () -> Unit,
    onAvinstaller: () -> Unit,
) {
    val annenNokkel = knapp == Knapp.AnnenNokkel || (jobb as? Jobb.Feil)?.annenNokkel == true
    // Haptikk: suksess når appen er installert, advarsel når noe feiler.
    val haptikk = rememberHaptikk()
    var forrige by remember { mutableStateOf(jobb) }
    LaunchedEffect(jobb) {
        if (jobb is Jobb.Feil && forrige !is Jobb.Feil) haptikk.advarsel()
        if (jobb == null && forrige != null && forrige !is Jobb.Feil) haptikk.suksess()
        forrige = jobb
    }
    val topp = if (forst || rutenett) 26.dp else 6.dp
    val bunn = if (sist || rutenett) 26.dp else 6.dp
    Surface(
        onClick = onDetaljer,
        shape = RoundedCornerShape(topp, topp, bunn, bunn),
        color = if (valgt) Farge.Valgt else Farge.Flate,
        border = if (annenNokkel) BorderStroke(1.dp, Farge.Rod) else null,
        modifier = modifier.fillMaxWidth().semantics { selected = valgt }.animateContentSize(Bevegelse.fjaer()),
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            val stor = LocalDensity.current.fontScale > 1.25f
            val handling: @Composable () -> Unit = {
                Handling(knapp, jobb, { haptikk.lett(); onInstaller() }, onAapne,
                    { haptikk.advarsel(); onAvinstaller() }, tonet = !valgt)
            }
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = 58.dp)) {
                AppIkon(app.ikon, app.navn, 46.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(app.navn, style = MaterialTheme.typography.titleSmall, color = Farge.Tekst)
                    Spacer(Modifier.height(4.dp))
                    Text(meta(app, installert, knapp), style = MaterialTheme.typography.bodySmall, color = Farge.Dempet)
                }
                Spacer(Modifier.width(6.dp))
                if (!stor) handling()
            }
            if (stor) handling()
            // Siste aktive jobb huskes, så framdriften kan tone ut i stedet for å forsvinne brått.
            val aktiv = jobb != null && jobb !is Jobb.Feil
            val sisteJobb = remember { arrayOfNulls<Jobb>(1) }
            if (aktiv) sisteJobb[0] = jobb
            AnimatedVisibility(
                visible = aktiv,
                enter = fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)) + expandVertically(Bevegelse.inn(Bevegelse.MIDDELS)),
                exit = fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)) + shrinkVertically(Bevegelse.ut(Bevegelse.MIDDELS_UT)),
            ) {
                Column {
                    Spacer(Modifier.height(12.dp))
                    sisteJobb[0]?.let { Framdrift(it, app.storrelse) }
                }
            }
            if (annenNokkel) {
                Spacer(Modifier.height(12.dp))
                Text(
                    "Appen på telefonen er signert med en annen nøkkel enn den i Torget (en eldre utgave eller et annet " +
                        "repo). Avinstaller den én gang, så kan Torget installere og oppdatere den. Lokale data kan gå tapt. Ta sikkerhetskopi først.",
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

private enum class Handlingsform { Prosent, Hjul, Avinstaller, ProvIgjen, Installer, Oppdater, Aapne, Kommer }

@Composable
internal fun Handling(knapp: Knapp, jobb: Jobb?, onInstaller: () -> Unit, onAapne: () -> Unit, onAvinstaller: () -> Unit, tonet: Boolean = false, bred: Boolean = false) {
    val farger = if (tonet) ButtonDefaults.buttonColors(containerColor = Farge.Tonet, contentColor = Farge.GullLys) else gullKnapp()
    val form = when {
        jobb is Jobb.Laster -> Handlingsform.Prosent
        jobb is Jobb.IKo || jobb is Jobb.Installeres -> Handlingsform.Hjul
        knapp == Knapp.AnnenNokkel || (jobb as? Jobb.Feil)?.annenNokkel == true -> Handlingsform.Avinstaller
        jobb is Jobb.Feil -> Handlingsform.ProvIgjen
        knapp == Knapp.Installer -> Handlingsform.Installer
        knapp == Knapp.Oppdater -> Handlingsform.Oppdater
        knapp == Knapp.Aapne -> Handlingsform.Aapne
        else -> Handlingsform.Kommer
    }
    val rolig = roligBevegelse()
    AnimatedContent(
        targetState = form,
        transitionSpec = {
            val skala = if (rolig) 1f else Bevegelse.SKALA_INN
            ContentTransform(
                fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)) + scaleIn(Bevegelse.inn(Bevegelse.MIDDELS), initialScale = skala),
                fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)) + scaleOut(Bevegelse.ut(Bevegelse.MIDDELS_UT), targetScale = skala),
            )
        },
        contentAlignment = Alignment.CenterEnd,
        label = "handling",
    ) { f ->
        when (f) {
            Handlingsform.Prosent -> {
                val andel = (jobb as? Jobb.Laster)?.andel ?: 1f
                Text("${(andel * 100).toInt()} %", style = MaterialTheme.typography.labelSmall, color = Farge.GullLys)
            }
            Handlingsform.Hjul -> CircularProgressIndicator(Modifier.size(22.dp), color = Farge.Gull, strokeWidth = 2.dp)
            Handlingsform.Avinstaller -> Kantknapp(onClick = onAvinstaller, border = BorderStroke(1.dp, Farge.Rod)) { Text("Avinstaller", color = Farge.Rod) }
            Handlingsform.ProvIgjen -> Trykkknapp(onClick = onInstaller, colors = farger, bred = bred) { Text("Prøv igjen") }
            Handlingsform.Installer -> Trykkknapp(onClick = onInstaller, colors = farger, bred = bred) { Text("Installer") }
            Handlingsform.Oppdater -> Trykkknapp(onClick = onInstaller, colors = farger, bred = bred) { Text("Oppdater") }
            Handlingsform.Aapne -> Trykkknapp(onClick = onAapne, colors = farger, bred = bred) { Text("Åpne") }
            Handlingsform.Kommer -> Text("Kommer", style = MaterialTheme.typography.labelSmall, color = Farge.Dempet)
        }
    }
}

@Composable
internal fun Framdrift(jobb: Jobb, storrelse: Long?) {
    val tekst = when (jobb) {
        is Jobb.IKo -> "Venter på tur …"
        is Jobb.Laster -> "Laster ned" + (storrelse?.takeIf { it > 0 }?.let { " ${Status.storrelse(it)}" } ?: "") + " …"
        is Jobb.Installeres -> "Installerer …"
        is Jobb.Feil -> jobb.melding
    }
    val andel by animateFloatAsState((jobb as? Jobb.Laster)?.andel ?: 0f, Bevegelse.inn(Bevegelse.MIDDELS), label = "andel")
    Column {
        if (jobb is Jobb.Laster) {
            LinearProgressIndicator(
                progress = { andel },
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
