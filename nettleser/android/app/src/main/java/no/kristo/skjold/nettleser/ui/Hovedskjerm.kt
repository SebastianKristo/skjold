package no.kristo.skjold.nettleser.ui

import android.app.Activity
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Bookmarks
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import no.kristo.skjold.nettleser.BifrostApp
import no.kristo.skjold.nettleser.motor.BFane
import org.mozilla.geckoview.GeckoView

enum class Skjerm { NETTLESER, FANER, BOKMERKER, HISTORIKK, INNSTILLINGER }

/** Hele appen: nettsiden (eller startsiden), adressefeltet og skjermene over. */
@Composable
fun Hovedskjerm(app: BifrostApp, aktivitet: Activity) {
    val faner = app.faner
    val fane = faner.valgt ?: return
    var skjerm by rememberSaveable { mutableStateOf(Skjerm.NETTLESER) }
    var redigerer by remember { mutableStateOf(false) }
    val endret by app.lager.endret.collectAsState()
    // Nettbrett, brettbare og Chromebook (bredde ≥ 600 dp): adressefeltet øverst med tilbake, fram og last på nytt,
    // som i nettlesere på store skjermer. Telefon: nederst, nær tommelen (eller øverst hvis valgt i Innstillinger).
    val bred = LocalConfiguration.current.screenWidthDp >= 600
    val overst = remember(endret) { app.lager.adressefeltOverst } || bred

    // Fullskjerm (video): skjul systemlinjene og våre egne linjer.
    LaunchedEffect(fane.fullskjerm) {
        val vindu = aktivitet.window
        val k = WindowCompat.getInsetsController(vindu, vindu.decorView)
        if (fane.fullskjerm) {
            k.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            k.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            k.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    BackHandler(enabled = fane.fullskjerm) { fane.session?.exitFullScreen() }
    BackHandler(enabled = !fane.fullskjerm && redigerer) { redigerer = false }
    BackHandler(enabled = !fane.fullskjerm && !redigerer && skjerm != Skjerm.NETTLESER) { skjerm = Skjerm.NETTLESER }
    BackHandler(enabled = !fane.fullskjerm && !redigerer && skjerm == Skjerm.NETTLESER && fane.kanTilbake) { fane.session?.goBack() }

    val aapne: (String) -> Unit = { adresse ->
        val f = faner.valgt
        if (f != null && f.erStartside) faner.last(f, adresse) else faner.last(fane, adresse)
        redigerer = false
        skjerm = Skjerm.NETTLESER
    }
    val aapneNyFane: (String) -> Unit = { adresse ->
        faner.ny(adresse, privat = fane.privat)
        skjerm = Skjerm.NETTLESER
    }

    Box(Modifier.fillMaxSize().background(Farger.bakgrunn)) {
        Column(
            Modifier.fillMaxSize()
                .then(if (fane.fullskjerm) Modifier else Modifier.statusBarsPadding().navigationBarsPadding().imePadding()),
        ) {
            if (overst && !fane.fullskjerm) {
                Adresselinje(app, fane, redigerer, { redigerer = it }, aapne, { skjerm = it }, overst = true, bred = bred)
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                GeckoFlate(app, fane)
                // Fullt navn: i Box inne i Column ville ColumnScope-utgaven ellers blitt valgt.
                androidx.compose.animation.AnimatedVisibility(
                    visible = fane.erStartside,
                    enter = fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)),
                    exit = fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)),
                ) {
                    Startside(app, fane, aapne = aapne, visInnstillinger = { skjerm = Skjerm.INNSTILLINGER })
                }
                // Fullt navn: i Box inne i Column ville ColumnScope-utgaven ellers blitt valgt.
                androidx.compose.animation.AnimatedVisibility(
                    visible = redigerer,
                    enter = fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)),
                    exit = fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)),
                ) { Forslag(app, fane, overst) { aapne(it) } }
            }
            if (!overst && !fane.fullskjerm) {
                Adresselinje(app, fane, redigerer, { redigerer = it }, aapne, { skjerm = it }, overst = false, bred = bred)
            }
        }

        // Skjermene over nettsiden vokser ut fra knappene i adresselinja (0,96 → 1 og toning) og krymper tilbake når de lukkes.
        val rolig = roligBevegelse()
        val anker = TransformOrigin(0.88f, if (overst) 0.04f else 0.96f)
        AnimatedContent(
            targetState = skjerm,
            transitionSpec = {
                val skala = if (rolig) 1f else Bevegelse.SKALA_INN
                when {
                    initialState == Skjerm.NETTLESER -> ContentTransform(
                        fadeIn(Bevegelse.inn(Bevegelse.LANG)) + scaleIn(Bevegelse.inn(Bevegelse.LANG), initialScale = skala, transformOrigin = anker),
                        fadeOut(Bevegelse.ut(Bevegelse.KORT_UT)),
                        targetContentZIndex = 1f,
                        sizeTransform = null,
                    )
                    targetState == Skjerm.NETTLESER -> ContentTransform(
                        fadeIn(Bevegelse.inn(Bevegelse.KORT)),
                        fadeOut(Bevegelse.ut(Bevegelse.LANG_UT)) + scaleOut(Bevegelse.ut(Bevegelse.LANG_UT), targetScale = skala, transformOrigin = anker),
                        targetContentZIndex = -1f,
                        sizeTransform = null,
                    )
                    else -> ContentTransform(fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)), fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)), sizeTransform = null)
                }
            },
            modifier = Modifier.fillMaxSize(),
            label = "skjerm",
        ) { s ->
            when (s) {
                Skjerm.NETTLESER -> Unit
                Skjerm.FANER -> Faneoversikt(app, lukk = { skjerm = Skjerm.NETTLESER })
                Skjerm.BOKMERKER -> Bokmerkeliste(app, aapne = aapne, lukk = { skjerm = Skjerm.NETTLESER })
                Skjerm.HISTORIKK -> Historikkliste(app, aapne = aapne, lukk = { skjerm = Skjerm.NETTLESER })
                Skjerm.INNSTILLINGER -> Innstillinger(app, aapneNyFane = aapneNyFane, lukk = { skjerm = Skjerm.NETTLESER })
            }
        }

        faner.dialog?.let { NettsideDialog(it) }
    }
}

/** GeckoView med fanens session. Byttes når en annen fane velges. */
@Composable
private fun GeckoFlate(app: BifrostApp, fane: BFane) {
    AndroidView(
        factory = { ctx -> GeckoView(ctx).apply { coverUntilFirstPaint(Farger.bakgrunn.toArgb()) } },
        update = { v -> visSession(v, app.faner.sikreSession(fane)) },
        onRelease = { v -> if (v.session != null) v.releaseSession() },
        modifier = Modifier.fillMaxSize(),
    )
}

/**
 * Kobler sessionen til visningen. En fane fra en lenke med target=_blank åpnes av GeckoView selv litt etter
 * onNewSession; da venter vi til den er åpen (setSession på en lukket session ville åpnet den en gang til).
 */
private fun visSession(v: GeckoView, s: org.mozilla.geckoview.GeckoSession, forsok: Int = 0) {
    if (forsok == 0) v.tag = s
    if (v.tag !== s || v.session === s) return // en annen fane er valgt i mellomtiden, eller allerede koblet
    if (!s.isOpen) {
        if (forsok < 40) v.postDelayed({ visSession(v, s, forsok + 1) }, 25)
        return
    }
    if (v.session != null) v.releaseSession()
    v.setSession(s)
}

/** Adressefeltet med knappene. Nederst som standard, øverst som valg (Innstillinger). */
@Composable
private fun Adresselinje(
    app: BifrostApp,
    fane: BFane,
    redigerer: Boolean,
    settRedigerer: (Boolean) -> Unit,
    aapne: (String) -> Unit,
    visSkjerm: (Skjerm) -> Unit,
    overst: Boolean,
    bred: Boolean = false,
) {
    val faner = app.faner
    val aksent = if (fane.privat) Farger.aksentDyp else Farger.aksent
    Column(Modifier.fillMaxWidth().background(Farger.bakgrunn)) {
        if (!overst) Fremdrift(fane, aksent)
        if (!overst) HorizontalDivider(color = Farger.kant, thickness = 0.5.dp)
        AnimatedContent(
            targetState = redigerer,
            transitionSpec = { fadeIn(Bevegelse.inn(Bevegelse.MIDDELS)) togetherWith fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)) using SizeTransform(clip = false) },
            modifier = Modifier.fillMaxWidth().height(60.dp),
            label = "adresselinje",
        ) { redigerer ->
        Row(
            Modifier.fillMaxWidth().height(60.dp).padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (redigerer) {
                Redigeringsfelt(fane, aapne, Modifier.weight(1f))
                TextButton(onClick = { settRedigerer(false) }) { Text("Avbryt", color = Farger.tekst) }
            } else {
                IconButton(onClick = { fane.session?.goBack() }, enabled = fane.kanTilbake) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Tilbake")
                }
                if (bred) {
                    IconButton(onClick = { fane.session?.goForward() }, enabled = fane.kanFram) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowForward, "Fram")
                    }
                    IconButton(onClick = { if (fane.laster) fane.session?.stop() else fane.session?.reload() }, enabled = !fane.erStartside) {
                        Icon(if (fane.laster) Icons.Rounded.Close else Icons.Rounded.Refresh, if (fane.laster) "Stopp" else "Last inn på nytt")
                    }
                }
                Adressepille(fane, aksent, Modifier.weight(1f)) { settRedigerer(true) }
                Fanetall(faner.alle.count { it.privat == fane.privat }, fane.privat) { visSkjerm(Skjerm.FANER) }
                Meny(app, fane, aapne, visSkjerm)
            }
        }
        }
        if (overst) HorizontalDivider(color = Farger.kant, thickness = 0.5.dp)
        if (overst) Fremdrift(fane, aksent)
    }
}

@Composable
private fun Fremdrift(fane: BFane, aksent: androidx.compose.ui.graphics.Color) {
    val synlig = fane.laster && fane.fremdrift < 100
    val andel = remember(fane) { Animatable(if (synlig) fane.fremdrift / 100f else 0f) }
    val synlighet = remember(fane) { Animatable(if (synlig) 1f else 0f) }
    LaunchedEffect(fane, fane.fremdrift, fane.laster) {
        val maal = if (fane.laster) fane.fremdrift / 100f else 1f
        // Ny innlasting: start fra null med en gang. Ellers glir linja fram.
        if (maal < andel.value) andel.snapTo(maal) else andel.animateTo(maal, Bevegelse.inn(Bevegelse.MIDDELS))
    }
    LaunchedEffect(fane, synlig) {
        if (synlig) synlighet.animateTo(1f, Bevegelse.inn(Bevegelse.KORT))
        else synlighet.animateTo(0f, Bevegelse.ut(Bevegelse.LANG_UT))
    }
    LinearProgressIndicator(
        progress = { andel.value },
        modifier = Modifier.fillMaxWidth().height(2.dp).graphicsLayer { alpha = synlighet.value },
        color = aksent,
        trackColor = Farger.bakgrunn,
    )
}

@Composable
private fun Adressepille(fane: BFane, aksent: androidx.compose.ui.graphics.Color, modifier: Modifier, trykk: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    Surface(
        onClick = trykk,
        interactionSource = kilde,
        shape = RoundedCornerShape(999.dp),
        color = Farger.flate2,
        border = BorderStroke(1.dp, if (fane.privat) Farger.aksentDyp.copy(alpha = .6f) else Farger.kant),
        modifier = modifier.height(42.dp).padding(horizontal = 4.dp).trykkSkala(kilde, Bevegelse.TRYKK_STOR),
    ) {
        Row(Modifier.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            val ikon = when {
                fane.erStartside -> Icons.Rounded.Search
                fane.privat -> Icons.Rounded.VisibilityOff
                fane.url.startsWith("https://") && fane.sikker -> Icons.Rounded.Lock
                fane.url.startsWith("http://") -> Icons.Rounded.LockOpen
                else -> Icons.Rounded.Public
            }
            Icon(ikon, null, Modifier.size(16.dp), tint = if (fane.privat) aksent else Farger.dempet)
            Spacer(Modifier.width(8.dp))
            Text(
                if (fane.erStartside) "Søk eller skriv en adresse" else fane.vertsnavn,
                color = if (fane.erStartside) Farger.dempet else Farger.tekst,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

@Composable
private fun Redigeringsfelt(fane: BFane, aapne: (String) -> Unit, modifier: Modifier) {
    val start = if (fane.erStartside) "" else fane.url
    var verdi by remember { mutableStateOf(TextFieldValue(start, TextRange(0, start.length))) }
    val fokus = remember { FocusRequester() }
    LaunchedEffect(Unit) { fokus.requestFocus() }
    Surface(shape = RoundedCornerShape(999.dp), color = Farger.flate2, border = BorderStroke(1.dp, Farger.aksent), modifier = modifier.height(42.dp)) {
        Row(Modifier.padding(start = 14.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Search, null, Modifier.size(16.dp), tint = Farger.dempet)
            Spacer(Modifier.width(8.dp))
            Box(Modifier.weight(1f)) {
                if (verdi.text.isEmpty()) Text("Søk eller skriv en adresse", color = Farger.dempet, style = MaterialTheme.typography.bodyMedium)
                BasicTextField(
                    value = verdi,
                    onValueChange = { verdi = it; Forslagstekst.tekst = it.text },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = Farger.tekst),
                    cursorBrush = SolidColor(Farger.aksent),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, autoCorrectEnabled = false),
                    keyboardActions = KeyboardActions(onGo = { if (verdi.text.isNotBlank()) aapne(verdi.text) }),
                    modifier = Modifier.fillMaxWidth().focusRequester(fokus),
                )
            }
            if (verdi.text.isNotEmpty()) {
                IconButton(onClick = { verdi = TextFieldValue(""); Forslagstekst.tekst = "" }, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.Close, "Tøm", Modifier.size(18.dp))
                }
            }
        }
    }
    LaunchedEffect(Unit) { Forslagstekst.tekst = "" }
}

/** Teksten i adressefeltet, delt med forslagslisten. */
private object Forslagstekst {
    var tekst by mutableStateOf("")
}

/** Forslag fra bokmerker og historikk mens du skriver. */
@Composable
private fun Forslag(app: BifrostApp, fane: BFane, overst: Boolean, velg: (String) -> Unit) {
    val bokmerker by app.lager.bokmerkerFlyt.collectAsState()
    val historikk by app.lager.historikkFlyt.collectAsState()
    val q = Forslagstekst.tekst.trim().lowercase()
    val treff = remember(q, bokmerker, historikk) {
        if (q.isEmpty()) emptyList()
        else (bokmerker.map { Triple(it.tittel, it.url, true) } + historikk.map { Triple(it.tittel, it.url, false) })
            .filter { (t, u, _) -> t.lowercase().contains(q) || u.lowercase().contains(q) }
            .distinctBy { it.second }
            .take(8)
    }
    Surface(color = Farger.bakgrunn.copy(alpha = .97f), modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            reverseLayout = !overst,
            verticalArrangement = if (overst) Arrangement.Top else Arrangement.Bottom,
        ) {
            if (q.isNotEmpty()) {
                item {
                    Forslagsrad(Icons.Rounded.Search, "Søk etter «${Forslagstekst.tekst.trim()}»", app.lager.sokemotor.navn) {
                        velg(Forslagstekst.tekst)
                    }
                }
            }
            items(treff) { (tittel, url, bokmerke) ->
                Forslagsrad(if (bokmerke) Icons.Rounded.Star else Icons.Rounded.History, tittel.ifBlank { url }, url) { velg(url) }
            }
        }
    }
}

@Composable
private fun Forslagsrad(ikon: androidx.compose.ui.graphics.vector.ImageVector, tittel: String, under: String, trykk: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = trykk).padding(horizontal = 18.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(ikon, null, Modifier.size(20.dp), tint = Farger.dempet)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(tittel, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyLarge)
            Text(under, maxLines = 1, overflow = TextOverflow.Ellipsis, style = Mono.copy(color = Farger.dempet, fontSize = 12.sp))
        }
    }
}

/** Antall faner (vanlige eller private), som en liten firkant. Åpner faneoversikten. */
@Composable
private fun Fanetall(antall: Int, privat: Boolean, trykk: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    val haptikk = rememberHaptikk()
    IconButton(onClick = { haptikk.lett(); trykk() }, interactionSource = kilde, modifier = Modifier.trykkSkala(kilde)) {
        Box(
            Modifier.size(24.dp)
                .background(if (privat) Farger.privat else androidx.compose.ui.graphics.Color.Transparent, RoundedCornerShape(7.dp))
                .border(1.6.dp, if (privat) Farger.aksent else Farger.tekst, RoundedCornerShape(7.dp)),
            contentAlignment = Alignment.Center,
        ) {
            AnimatedContent(
                targetState = antall,
                transitionSpec = {
                    val opp = targetState > initialState
                    (slideInVertically(Bevegelse.inn(Bevegelse.MIDDELS)) { h -> if (opp) h / 2 else -h / 2 } + fadeIn(Bevegelse.inn(Bevegelse.MIDDELS))) togetherWith
                        (slideOutVertically(Bevegelse.ut(Bevegelse.MIDDELS_UT)) { h -> if (opp) -h / 2 else h / 2 } + fadeOut(Bevegelse.ut(Bevegelse.MIDDELS_UT)))
                },
                label = "fanetall",
            ) { n ->
                Text(
                    if (n > 99) "∞" else n.toString(),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Farger.tekst,
                )
            }
        }
    }
}

@Composable
private fun Meny(app: BifrostApp, fane: BFane, aapne: (String) -> Unit, visSkjerm: (Skjerm) -> Unit) {
    var apen by remember { mutableStateOf(false) }
    val bokmerker by app.lager.bokmerkerFlyt.collectAsState()
    val bokmerket = !fane.erStartside && bokmerker.any { it.url == fane.url }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val haptikk = rememberHaptikk()
    Box {
        IconButton(onClick = { apen = true }) { Icon(Icons.Rounded.MoreVert, "Meny") }
        DropdownMenu(expanded = apen, onDismissRequest = { apen = false }, containerColor = Farger.flate2) {
            // Snarveier øverst, som i de fleste mobilnettlesere.
            Row(Modifier.padding(horizontal = 6.dp)) {
                IconButton(onClick = { fane.session?.goForward(); apen = false }, enabled = fane.kanFram) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, "Fram")
                }
                IconButton(
                    onClick = {
                        if (bokmerket) { app.lager.fjernBokmerkerFor(fane.url); haptikk.advarsel() }
                        else { app.lager.leggTilBokmerke(fane.url, fane.tittel); haptikk.suksess() }
                        apen = false
                    },
                    enabled = !fane.erStartside,
                ) {
                    Icon(if (bokmerket) Icons.Rounded.Star else Icons.Rounded.StarBorder, if (bokmerket) "Fjern bokmerke" else "Bokmerk", tint = if (bokmerket) Farger.aksent else Farger.tekst)
                }
                IconButton(onClick = { if (fane.laster) fane.session?.stop() else fane.session?.reload(); apen = false }, enabled = !fane.erStartside) {
                    Icon(if (fane.laster) Icons.Rounded.Close else Icons.Rounded.Refresh, if (fane.laster) "Stopp" else "Last inn på nytt")
                }
                IconButton(
                    onClick = {
                        apen = false
                        val del = Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT, fane.url).putExtra(Intent.EXTRA_SUBJECT, fane.tittel)
                        ctx.startActivity(Intent.createChooser(del, "Del siden"))
                    },
                    enabled = !fane.erStartside,
                ) { Icon(Icons.Rounded.Share, "Del") }
            }
            HorizontalDivider(color = Farger.kant)
            DropdownMenuItem(text = { Text("Ny fane") }, leadingIcon = { Icon(Icons.Rounded.Add, null) }, onClick = { app.faner.ny(); apen = false })
            DropdownMenuItem(
                text = { Text("Ny privat fane") },
                leadingIcon = { Icon(Icons.Rounded.VisibilityOff, null) },
                onClick = { app.faner.ny(privat = true); apen = false },
            )
            DropdownMenuItem(text = { Text("Bokmerker") }, leadingIcon = { Icon(Icons.Rounded.Bookmarks, null) }, onClick = { visSkjerm(Skjerm.BOKMERKER); apen = false })
            DropdownMenuItem(text = { Text("Historikk") }, leadingIcon = { Icon(Icons.Rounded.History, null) }, onClick = { visSkjerm(Skjerm.HISTORIKK); apen = false })
            DropdownMenuItem(text = { Text("Innstillinger") }, leadingIcon = { Icon(Icons.Rounded.Settings, null) }, onClick = { visSkjerm(Skjerm.INNSTILLINGER); apen = false })
        }
    }
}

/** Liten rund flis med forbokstaven i vertsnavnet (brukes i lister og snarveier). */
@Composable
fun Bokstavmerke(tekst: String, storrelse: Int = 36, farge: androidx.compose.ui.graphics.Color = Farger.aksent) {
    val bokstav = tekst.removePrefix("www.").firstOrNull { it.isLetterOrDigit() }?.uppercaseChar()?.toString() ?: "•"
    Box(
        Modifier.size(storrelse.dp).background(Farger.flate2, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(bokstav, color = farge, fontWeight = FontWeight.SemiBold, fontSize = (storrelse * 0.42f).sp)
    }
}
