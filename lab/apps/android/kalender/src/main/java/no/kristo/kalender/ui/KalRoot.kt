package no.kristo.kalender.ui
import androidx.compose.ui.graphics.asImageBitmap

import android.app.Activity
import androidx.activity.compose.PredictiveBackHandler
import no.kristo.felles.navigasjon.Tilbakestabel
import no.kristo.felles.navigasjon.Tilbakesteg
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.draw.drawBehind
import no.kristo.kalender.ui.designsystem.DsSkjoldKonto
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.Text
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import no.kristo.kalender.KDark
import no.kristo.kalender.KLight
import no.kristo.kalender.KalVm
import no.kristo.kalender.LocalK
import no.kristo.kalender.MN
import no.kristo.kalender.MS
import no.kristo.kalender.Red
import no.kristo.kalender.WD
import no.kristo.kalender.dl
import no.kristo.kalender.hm
import no.kristo.kalender.isoW
import no.kristo.kalender.jsDay
import no.kristo.kalender.mon
import no.kristo.kalender.reduceMotion
import no.kristo.kalender.remL
import no.kristo.kalender.today
import java.time.LocalDate
import no.kristo.felles.navigasjon.Bladsveip

/*
 * Prompt 33 (KAL-ANDROID): skjermen i Kalender-appen (fasit: Kalender App.dc.html, platform="android").
 * Ingen navbar: toppfelt (☰, rød linje + stor tittel, ‹ › I dag, søk), visningsvelger, visningen, og nederst Glimt-feltet med rød +
 * (squircle 16). Sidemeny, ark og bakteppe dekker hele skjermen, også statuslinjen (edge-to-edge).
 */

val EASE = CubicBezierEasing(.2f, .8f, .2f, 1f)

@Composable
fun KalRoot(vm: KalVm, onBackToHomelab: () -> Unit) {
    val dark = when (vm.th) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    val k = if (dark) KDark else KLight
    val view = LocalView.current
    SideEffect {
        (view.context as? Activity)?.window?.let { w ->
            WindowCompat.getInsetsController(w, view).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
        }
    }
    CompositionLocalProvider(LocalK provides k) {
        Box(Modifier.fillMaxSize().background(k.bg)) {
            // Prompt 41: innlogging uten serveradresse (Fortsett som · Logg inn med Homelab-appen · passord).
            // Prompt 43: steg 2 av 2 (oppsett) og Telefon/Delt/Full skjerm når vinduet er minst 600 dp bredt.
            if (vm.session == null) LoginScreen41(vm) else Wide43(vm) { KalApp(vm, onBackToHomelab) }
            // Prompt 37: fagfarger synkes, og tastaturet lukkes når et hendelsesark åpnes.
            Kal37Effects(vm)
            // Prompt 51: «Nytt i denne versjonen» over alt annet (bare når det finnes noe nytt).
            if (vm.session != null) News51Host(vm)
            // «Hva er nytt»: arket én gang etter en oppdatering med nyheter (HvaErNyttArk.kt). Ikke under oppsettet på brede skjermer.
            if (vm.session != null && vm.k51.hvaErNytt.isNotEmpty()) BoxWithConstraints(Modifier.fillMaxSize()) {
                if (maxWidth < 600.dp || vm.k43.layDone) HvaErNyttArk(vm.k51.hvaErNytt, "Skjold Kalender") { vm.k51.lukkHvaErNytt() }
            }
            // Prompt 70: «Kalender på hjemskjermen» én gang etter oppdateringen.
            if (vm.session != null) Intro70Host(vm)
            // Prompt 86: bekreftelse før en lenke utenfra (kalender://ny?text=…) får lage en hendelse.
            if (vm.session != null) Link86Host(vm)
        }
    }
}

/**
 * Lagene tilbake lukker i Kalender-appen, øverst først (samme rekkefølge som den gamle when-kjeden). Ingen åpne lag = rotsiden,
 * og systemet tar tilbake (Homelab eller hjemskjermen).
 */
internal fun kalTilbakestabel(vm: KalVm): Tilbakestabel = Tilbakestabel(listOf(
    Tilbakesteg("ny-kalender", { vm.newCal }) { vm.newCal = false },
    Tilbakesteg("innstillinger", { vm.setOn }) { vm.closeSettings() },
    Tilbakesteg("sidemeny-legg-til", { vm.cs && vm.ac != null }) { vm.ac = null },
    Tilbakesteg("ny-hendelse", { vm.nf != null }) { vm.closeNew() },
    Tilbakesteg("hendelse", { vm.det != null && !vm.cs }) { vm.closeDet() },
    Tilbakesteg("glimt", { vm.glOpen }) { vm.closeGlimt() },
    Tilbakesteg("sidemeny", { vm.cs }) { vm.cs = false },
    Tilbakesteg("sok", { vm.so }) { vm.closeSearch() },
))

@Composable
private fun KalApp(vm: KalVm, onBackToHomelab: () -> Unit) {
    val k = LocalK.current
    val reduce = reduceMotion()
    val focus = LocalFocusManager.current
    LaunchedEffect(vm.data) { vm.resolvePending() }
    // Tilbake lukker det øverste: ark → sidemeny → søk. Samme tilbakestabel som Homelab-appen (:felles), og systemets
    // prediktive tilbake (Android 14+) følger gesten; slippes den før terskelen, skjer ingenting.
    val stabel = remember(vm) { kalTilbakestabel(vm) }
    PredictiveBackHandler(stabel.aktivt() != null) { progress ->
        progress.collect { }
        stabel.tilbake()
    }
    var composerH by remember { mutableIntStateOf(0) }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val splitDay = vm.v == "dag" && maxWidth >= 660.dp && vm.k43.wideLay != "tlf"
        val dayEvents = if (splitDay) vm.visible.filter { covers(it, vm.a) }.sortedBy { it.s ?: -1 } else emptyList()
        val inline = splitDay && !vm.so && !vm.glOpen && vm.det != null && dayEvents.any { it.id == vm.det }
        // Lukk valget ved datobytte eller filtrering. Behold det som ark når Fold lukkes.
        var previous by remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
        val stale = previous != null && previous == vm.det && !inline && (splitDay || vm.v != "dag")
        androidx.compose.runtime.SideEffect {
            if (stale) vm.det = null
            previous = if (inline) vm.det else null
        }
        val detailModal = vm.det != null && !inline && !stale
        Column(Modifier.fillMaxSize()) {
            Spacer(Modifier.windowInsetsTopHeight(WindowInsets.statusBars))
            TopBar(vm)
            // Q34 (E-B12): «Slå sammen kalenderne: 6 → 4?» med ja/nei, til brukeren har svart.
            MigForslag(vm)
            Row(Modifier.weight(1f).fillMaxWidth()) {
                Column(Modifier.weight(1f).fillMaxHeight()) {
                    DateNavigation(vm, splitDay)
                    // Visningen: sveip venstre/høyre bytter periode, sveip inn fra venstre kant (28 dp) åpner Kalendere.
                    // Prompt 35: zoom-animasjonen og pinch ligger rundt visningen (ZoomBox35); berøring lukker tastaturet.
                    ZoomBox35(vm, reduce, onTouch = { focus.clearFocus() }, modifier = Modifier.weight(1f).fillMaxWidth()) {
                    // Retningslås (Bladsveip.kt): vannrett blar og følger fingeren, loddrett ruller – aldri begge.
                    val blad = rememberBladsveip()
                    val kantPx = with(LocalDensity.current) { 28.dp.toPx() }
                    Box(
                        Modifier.fillMaxSize().bladsveip(
                            blad, reduce,
                            kanBla = { vm.v != "liste" },
                            bla = { d -> vm.step(d) },
                            // Prompt 44: trykk rett etter et sveip åpner ikke uke (KalVm.swRecent44).
                            vedBevegelse = { vm.swAt44 = System.currentTimeMillis() },
                            kant = { x -> x < kantPx },
                            vedKant = { no.kristo.kalender.Hap.tick(); vm.cs = true },
                        ),
                    ) {
                        // Sidebla: forrige og neste periode ligger ved siden av og følger fingeren (ingen tom skjerm mellom sveipene).
                        // Tidslinjens rulleposisjon deles, så klokkeslettet er det samme på alle tre sidene.
                        val rull = rememberTidslinjerull()
                        val v = vm.v
                        Bladsider(blad, naboer = v != "liste", anker = { d -> v to Bladsveip.sideAnker(v, vm.a, d) }) { d ->
                            val a = Bladsveip.sideAnker(v, vm.a, d)
                            when (v) {
                                "mnd" -> MonthView(vm, a)
                                "uke", "3d", "dag" -> GridView(vm, a, rull, nabo = d != 0)
                                "ar" -> YearView(vm, a)
                                else -> ListView(vm)
                            }
                        }
                        // Systemets tilbakegest tar ikke venstre kant midt på skjermen (Android tillater 200 dp).
                        Box(Modifier.align(Alignment.CenterStart).width(28.dp).height(200.dp).systemGestureExclusion())
                    }
                    }
                }
                if (splitDay) {
                    Box(Modifier.width(1.dp).fillMaxHeight().background(k.line))
                    DayEventsPane(vm, dayEvents, inline, Modifier.weight(1f).fillMaxHeight())
                }
            }
            Composer(vm, Modifier.onGloballyPositioned { composerH = it.size.height })
        }

        // Toast med Angre, rett over skrivefeltet.
        val density = LocalDensity.current
        AnimatedVisibility(vm.toast != null, Modifier.align(Alignment.BottomCenter).padding(bottom = with(density) { composerH.toDp() } + 10.dp, start = 14.dp, end = 14.dp),
            enter = fadeIn(tween(180)) + (if (reduce) fadeIn() else slideInVertically(tween(260, easing = EASE)) { it / 2 }), exit = fadeOut(tween(160))) {
            val t = vm.toast
            Row(
                Modifier.shadow(12.dp, RoundedCornerShape(50)).clip(RoundedCornerShape(50)).background(k.ink).padding(start = 16.dp, end = 10.dp, top = 10.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Tx(t?.t ?: "", man(KType.subheadline, FontWeight.SemiBold, k.bg), Modifier.weight(1f, fill = false))
                if (t?.undo != null) Box(Modifier.height(28.dp).clip(RoundedCornerShape(14.dp)).background(k.bg).tap("Angre") { vm.undoToast() }.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                    Tx("Angre", man(KType.footnote, FontWeight.Bold, k.ink))
                }
            }
        }

        // Søk: fullskjerm.
        AnimatedVisibility(vm.so, enter = fadeIn(tween(160)), exit = fadeOut(tween(140))) { SearchView(vm) }

        // Ark og sidemeny med bakteppe over hele skjermen (også statuslinjen).
        Scrim(vm.glOpen || detailModal || vm.nf != null || vm.cs || vm.newCal) {
            focus.clearFocus()
            when {
                vm.newCal -> vm.newCal = false
                vm.nf != null -> vm.closeNew()
                detailModal -> vm.closeDet()
                vm.glOpen -> vm.closeGlimt()
                else -> { no.kristo.kalender.Hap.dismiss(); vm.cs = false }
            }
        }
        Sheet(vm.glOpen && !detailModal && vm.nf == null, reduce) { GlimtPanel(vm) }
        Sheet(detailModal && vm.nf == null, reduce) { DetailSheet(vm) }
        Sheet(vm.nf != null, reduce) { NewSheet(vm) }
        AnimatedVisibility(vm.cs, enter = if (reduce) fadeIn() else slideInHorizontally(tween(300, easing = EASE)) { -it }, exit = if (reduce) fadeOut() else slideOutHorizontally(tween(300, easing = EASE)) { -it }) {
            Drawer(vm, onBackToHomelab)
        }
        // Prompt 35: Innstillinger (fra bunnen av sidemenyen) glir inn fra høyre over alt.
        AnimatedVisibility(vm.setOn, enter = if (reduce) fadeIn() else slideInHorizontally(tween(280, easing = EASE)) { it }, exit = if (reduce) fadeOut() else slideOutHorizontally(tween(240, easing = EASE)) { it }) {
            SettingsPage35(vm)
        }
        // Prompt 39: Kalendere (1a), Rediger (1b), Legg til (1c) og Google-velgeren over alt.
        Kal39Layer(vm)
        // Prompt 41: testvarselet vises også som banner i appen.
        TestBanner41(vm)
        if (vm.newCal) NewCalendarDialog(vm)
        // Prompt 44: «Endret et annet sted» og «Bare denne / Denne og fremtidige / Alle».
        Dialogs44(vm)
        // Prompt 46: arket kom ikke fram – feilmelding med «Prøv igjen» i stedet for grå skjerm, og «Logg inn på annen enhet».
        NewFail46(vm, Modifier.align(Alignment.BottomCenter).padding(bottom = 96.dp))
        ScanDialog46(vm)
    }
}

/** Bakteppet (--dim) tones inn på 0,28 s. */
@Composable
private fun BoxScope.Scrim(on: Boolean, onTap: () -> Unit) {
    val k = LocalK.current
    val a by animateFloatAsState(if (on) 1f else 0f, tween(280), label = "dim")
    if (a > 0.01f) Box(Modifier.matchParentSize().background(k.dim.copy(alpha = k.dim.alpha * a)).tap("Lukk", onClick = onTap))
}

/** Ark nederfra (radius 28 28 0 0) som glir opp på 0,34 s. */
@Composable
private fun BoxScope.Sheet(on: Boolean, reduce: Boolean, content: @Composable () -> Unit) {
    AnimatedVisibility(on, Modifier.align(Alignment.BottomCenter),
        enter = if (reduce) fadeIn() else slideInVertically(tween(340, easing = EASE)) { it },
        exit = if (reduce) fadeOut() else slideOutVertically(tween(260, easing = EASE)) { it }) { content() }
}

/* ---------------- Toppfeltet ---------------- */

/** Fasitens hd: liten rød linje (år / uke / ukedag), stor tittel og om vi ser i dag. */
private class Hd(val k: String, val t: String, val inT: Boolean)

private fun rng(d0: LocalDate, d1: LocalDate): String = if (d0.monthValue == d1.monthValue) "${d0.dayOfMonth}.–${d1.dayOfMonth}. ${MS[d1.monthValue - 1]}"
    else "${d0.dayOfMonth}. ${MS[d0.monthValue - 1]}–${d1.dayOfMonth}. ${MS[d1.monthValue - 1]}"

private fun header(v: String, A: LocalDate, sun: Boolean = false): Hd {
    val T = today()
    // Prompt 35: «Uken starter» gjelder også tittelens ukenummer og ukas datoer.
    val wk = no.kristo.kalender.wkNo35(no.kristo.kalender.wkStart35(A, sun), sun)
    return when (v) {
        "mnd" -> Hd(A.year.toString(), no.kristo.kalender.cap(MN[A.monthValue - 1]), A.monthValue == T.monthValue && A.year == T.year)
        "uke" -> { val m0 = no.kristo.kalender.wkStart35(A, sun); Hd("UKE $wk · ${m0.year}", rng(m0, m0.plusDays(6)), no.kristo.kalender.wkStart35(T, sun) == m0) }
        "3d" -> Hd("UKE $wk", rng(A, A.plusDays(2)), !T.isBefore(A) && !T.isAfter(A.plusDays(2)))
        "dag" -> Hd(WD[A.jsDay].uppercase() + " · UKE " + wk, "${A.dayOfMonth}. ${MN[A.monthValue - 1]}", A == T)
        "ar" -> Hd("ÅR", A.year.toString(), A.year == T.year)
        else -> Hd("NESTE 6 UKER", "Agenda", true)
    }
}

internal fun todayBrush() = androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Red, androidx.compose.ui.graphics.lerp(Red, Color.White, .17f)))

@Composable
private fun TopBar(vm: KalVm) {
    val k = LocalK.current
    var viewsOpen by remember { androidx.compose.runtime.mutableStateOf(false) }
    fun viewName(id: String, short: String) = when (id) {
        "mnd" -> "Måned"
        "3d" -> "3 dager"
        else -> short
    }
    val label = viewName(vm.v, KalVm.VIEWS.firstOrNull { it.first == vm.v }?.second ?: "Liste")
    Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            RoundBtn("Meny", Ic.MENU, { no.kristo.kalender.Hap.tick(); vm.cs = true }, icon = 19.dp)
            Box(Modifier.weight(1f).height(48.dp), contentAlignment = Alignment.CenterStart) {
                Row(Modifier.clip(RoundedCornerShape(18.dp)).background(k.chip)
                    .tap("Velg visning, $label") { viewsOpen = true }.padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Tx(label, man(KType.footnote, FontWeight.Bold, k.ink), Modifier.weight(1f, fill = false))
                    Tx(if (viewsOpen) " ⌃" else " ⌄", man(KType.footnote, FontWeight.Bold, k.mut))
                }
                androidx.compose.material3.DropdownMenu(
                    expanded = viewsOpen, onDismissRequest = { viewsOpen = false },
                    shape = RoundedCornerShape(20.dp), containerColor = k.card,
                    modifier = Modifier.width(184.dp)
                ) {
                    KalVm.VIEWS.forEach { (id, short) ->
                        val selected = id == vm.v
                        androidx.compose.material3.DropdownMenuItem(
                            text = { Tx(viewName(id, short), man(KType.callout, FontWeight.SemiBold, if (selected) k.acc else k.ink)) },
                            trailingIcon = { if (selected) Svg("M5 12l5 5L20 5", 18.dp, k.acc) },
                            modifier = Modifier.padding(horizontal = 8.dp).clip(RoundedCornerShape(14.dp))
                                .background(if (selected) k.acc.copy(alpha = .12f) else Color.Transparent),
                            onClick = { viewsOpen = false; vm.setView(id) }
                        )
                    }
                }
            }
            Box(Modifier.height(48.dp).tap("I dag") { vm.goToday() }, contentAlignment = Alignment.Center) {
                Box(Modifier.height(34.dp).clip(RoundedCornerShape(13.dp))
                    .background(todayBrush())
                    .padding(horizontal = 11.dp), contentAlignment = Alignment.Center) {
                    Text("I dag", style = man(14.sp, FontWeight.Bold, Color.White), maxLines = 1, softWrap = false)
                }
            }
            RoundBtn("Søk", Ic.SEARCH, { vm.openSearch() }, icon = 16.dp)
            CloudProfile(vm)
        }
    }
}

@Composable
private fun DateNavigation(vm: KalVm, splitDay: Boolean) {
    val k = LocalK.current
    val hd = header(vm.v, vm.a, vm.sun)
    // Pilspissenes nedre kant ligger ca. 5 dp under midten av 15 dp-ikonet.
    val arrowBottom = with(LocalDensity.current) { 5.dp.roundToPx() }
    Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).then(if (splitDay) Modifier.alignBy(androidx.compose.ui.layout.LastBaseline) else Modifier).tap("Zoom ut") { vm.titleTap() }.padding(start = 6.dp)) {
            Tx(hd.k, mono(KType.caption, k.acc, .12f))
            Text(hd.t, style = news(KType.title2, k.ink, 33.sp), maxLines = 2)
        }
        if (vm.v != "liste") {
            Row(if (splitDay) Modifier.alignBy { it.measuredHeight / 2 + arrowBottom } else Modifier) {
                RoundBtn("Forrige", Ic.PREV, { vm.step(-1) })
                RoundBtn("Neste", Ic.NEXT, { vm.step(1) })
            }
        }
    }
}

@Composable
internal fun ViewPicker(vm: KalVm) {
    val k = LocalK.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(50)).background(k.chip).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        KalVm.VIEWS.forEach { (key, n) ->
            val on = vm.v == key
            Box(
                Modifier.weight(1f).height(38.dp).then(if (on) Modifier.shadow(1.5.dp, RoundedCornerShape(50)) else Modifier).clip(RoundedCornerShape(50))
                    .background(if (on) k.card else Color.Transparent).tap(n, androidx.compose.ui.semantics.Role.Tab) { vm.cs = false; vm.setView(key) },
                contentAlignment = Alignment.Center,
            ) { Tx(n, man(KType.footnote, FontWeight.Bold, if (on) k.ink else k.mut)) }
        }
    }
}

/* ---------------- Glimt-feltet nederst ---------------- */

@Composable
private fun Composer(vm: KalVm, modifier: Modifier) {
    val k = LocalK.current
    val fr = remember { FocusRequester() }
    val kb = LocalSoftwareKeyboardController.current
    val focus = LocalFocusManager.current
    LaunchedEffect(vm.focusComposer) { if (vm.focusComposer > 0) runCatching { fr.requestFocus(); kb?.show() } }
    val pv0 = vm.preview
    val isQ = vm.isQuestion
    // Prompt 46: Glimt tolker teksten 400 ms etter siste tastetrykk; lokal dato/tid vinner, Glimt bestemmer tittel og sted.
    LaunchedEffect(vm.ct) { no.kristo.kalender.Kal46Rask.preview(vm, vm.ct) }
    val mg = pv0?.let { no.kristo.kalender.Kal46Rask.merged(vm, it, vm.ct) }
    val pv = mg?.first
    // Innlimt melding (SMS om en time): notatet, og om brukeren må velge tid eller hele dagen før «Legg til».
    val info = if (pv != null) no.kristo.kalender.Kal46Rask.meldingInfo(vm.ct) else null
    val choose = info != null && no.kristo.kalender.Kal46Rask.needsChoice(vm.ct)
    val send = { vm.composerSend(); focus.clearFocus(); kb?.hide() }
    Column(
        modifier.fillMaxWidth().background(k.bg).border(width = 0.dp, color = Color.Transparent).imePadding().windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(k.line2))
        Column(Modifier.padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (isQ) Row(
                Modifier.fillMaxWidth().shadow(10.dp, RoundedCornerShape(20.dp), ambientColor = KLight.ink.copy(alpha = .1f), spotColor = KLight.ink.copy(alpha = .1f)).clip(RoundedCornerShape(20.dp))
                    .background(k.card).border(1.dp, k.line, RoundedCornerShape(20.dp)).tap("Spør Glimt") { send() }.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Spark(22.dp, true)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Tx("SPØR GLIMT", mono(KType.caption, k.acc, .14f))
                    Tx(vm.ct.trim(), man(KType.callout, FontWeight.Bold, k.ink))
                }
                Tx("Enter ›", man(KType.caption, FontWeight.Medium, k.mut2))
            }
            if (vm.cf && vm.ct.isBlank()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                no.kristo.kalender.KalAsk.SUG.take(4).forEach { s -> Chip(s, false, { vm.ct = ""; focus.clearFocus(); vm.glSend(s) }, h = 32.dp, bgOff = k.card) }
            }
            if (pv != null) {
                val c = vm.cal(pv.cal)
                Column(
                    Modifier.fillMaxWidth().shadow(10.dp, RoundedCornerShape(20.dp), ambientColor = KLight.ink.copy(alpha = .1f), spotColor = KLight.ink.copy(alpha = .1f)).clip(RoundedCornerShape(20.dp))
                        .background(k.card).border(1.dp, k.line, RoundedCornerShape(20.dp)).padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Tx("GLIMT FORSTÅR", mono(KType.caption, k.acc, .14f))
                        Spacer(Modifier.width(8.dp))
                        RaskBadge46(mg?.second?.third == true)
                        Spacer(Modifier.weight(1f))
                        Box(Modifier.size(8.dp).clip(CircleShape).background(c.col))
                        Spacer(Modifier.width(5.dp))
                        Tx(c.n, man(KType.footnote, FontWeight.Bold, c.fg(k)))
                    }
                    Tx(pv.t, news(KType.title3, k.ink, 25.sp))
                    Tx(dl(pv.d) + if (choose) " · tid ikke oppgitt" else if (pv.all) " · hele dagen" else " · " + hm(pv.s ?: 0) + "–" + hm(pv.e ?: 0), man(KType.subheadline, FontWeight.SemiBold, k.ink))
                    Tx((if (choose) "Velg tid eller hele dagen" else if (pv.all) "Heldags" else "Varsel " + remL(pv.rem)) + " · " + c.n, man(KType.footnote, FontWeight.Medium, k.mut))
                    RaskPlace46(mg?.second?.first.orEmpty(), mg?.second?.second.orEmpty())
                    if (info != null) Tx("📝 " + (if (info.phone.isNotBlank()) "Tlf " + info.phone + " · " else "") + "meldingen legges i notatet", man(KType.footnote, FontWeight.Medium, k.mut), maxLines = 2)
                    Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (choose) {
                            Spacer(Modifier.weight(1f))
                            Chip("Hele dagen", false, { vm.meldingHeleDagen(); focus.clearFocus(); kb?.hide() }, h = 34.dp)
                            InkPill("Velg tid", { vm.meldingVelgTid(); focus.clearFocus(); kb?.hide() }, h = 34.dp, padH = 16.dp, fs = KType.subheadline)
                        } else {
                            Tx("Enter for å legge til", man(KType.caption, FontWeight.Medium, k.mut2), Modifier.weight(1f))
                            InkPill("Legg til", { send() }, h = 34.dp, padH = 16.dp, fs = KType.subheadline)
                        }
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.weight(1f).height(50.dp).clip(RoundedCornerShape(28.dp)).background(k.card).border(1.dp, k.line, RoundedCornerShape(28.dp)).padding(start = 14.dp, end = 6.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(Modifier.tap("Åpne Glimt") { vm.openGlimt() }) { Spark(20.dp, vm.thinking || pv != null || isQ) }
                    Box(Modifier.weight(1f)) {
                        if (vm.ct.isEmpty()) Tx("Spør Glimt eller skriv en hendelse …", man(KType.body, FontWeight.Medium, k.mut2))
                        BasicTextField(
                            vm.ct, { vm.ct = it }, Modifier.fillMaxWidth().focusRequester(fr).onFocusChanged { vm.cf = it.isFocused }.semantics { contentDescription = "Spør Glimt eller skriv en hendelse" },
                            textStyle = man(KType.body, FontWeight.Medium, k.ink), singleLine = true, cursorBrush = SolidColor(Red),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { send() }),
                        )
                    }
                    if (pv != null || isQ) Box(Modifier.size(38.dp).clip(RoundedCornerShape(14.dp)).background(k.ink).tap("Send") { send() }, contentAlignment = Alignment.Center) {
                        Svg(no.kristo.kalender.ui.Ic.UP, 16.dp, k.bg, 2.6f)
                    }
                }
                // Rød + (squircle 16 på Android) med rød skygge.
                Box(
                    Modifier.size(50.dp).shadow(4.dp, RoundedCornerShape(16.dp), ambientColor = Red.copy(alpha = .35f), spotColor = Red.copy(alpha = .5f)).clip(RoundedCornerShape(16.dp))
                        .background(Red).tap("Ny hendelse") { focus.clearFocus(); vm.openNew() },
                    contentAlignment = Alignment.Center,
                ) { Svg(no.kristo.kalender.ui.Ic.PLUS, 20.dp, Color.White, 2.8f) }
            }
        }
    }
}

/** Fargeprikk/ring for en kalender. */
@Composable
fun Dot(c: Color, size: androidx.compose.ui.unit.Dp = 8.dp) = Box(Modifier.size(size).clip(CircleShape).background(c))

/** Datoen som tekst over arkene. */
fun longDate(d: LocalDate): String = no.kristo.kalender.cap(WD[d.jsDay]) + " " + d.dayOfMonth + ". " + MN[d.monthValue - 1]

@Composable
internal fun CloudAvatar(vm: KalVm, large: Boolean) {
    val session = vm.session ?: return
    val k = LocalK.current
    val name = session.name.ifBlank { session.username }
    val initials = name.trim().split(Regex("\\s+")).let { parts ->
        listOfNotNull(parts.first().firstOrNull(), parts.last().firstOrNull()?.takeIf { parts.size > 1 })
            .joinToString("").uppercase()
    }
    val ring = with(DsSkjoldKonto) { listOf(ringCloud, ringBilder, ringMedia, ringSkriv, ringNotat) }
    val photo = remember(session) { androidx.compose.runtime.mutableStateOf<android.graphics.Bitmap?>(null) }
    LaunchedEffect(session) {
        val data = no.kristo.kalender.Kal41.bytes(session, "/api/me/avatar?v=" + java.util.UUID.randomUUID())
        if (data != null) photo.value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            android.graphics.BitmapFactory.decodeByteArray(data, 0, data.size)
        }
    }
    Box(Modifier.size(if (large) 72.dp else 34.dp).drawBehind {

        val w = 2.dp.toPx()

        ring.forEachIndexed { i, color ->

            drawArc(color, -123f + 72f * i, 66f, false,

                androidx.compose.ui.geometry.Offset(w / 2, w / 2),

                androidx.compose.ui.geometry.Size(size.width - w, size.height - w),

                style = androidx.compose.ui.graphics.drawscope.Stroke(w))

        }

    }

        .padding(3.dp).clip(CircleShape).background(k.chip), contentAlignment = Alignment.Center) {

        val bitmap = photo.value

        if (bitmap == null) Tx(initials.ifEmpty { "?" }, man(if (large) 24.sp else 11.sp, FontWeight.Bold, k.ink))

        else androidx.compose.foundation.Image(bitmap.asImageBitmap(), null, Modifier.fillMaxSize(),

            contentScale = androidx.compose.ui.layout.ContentScale.Crop)

    }
}

@Composable
private fun CloudProfile(vm: KalVm) {
    val session = vm.session ?: return
    val k = LocalK.current
    val name = session.name.ifBlank { session.username }
    val apps = remember { androidx.compose.runtime.mutableStateOf(false) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 660
    val open = remember(session) { androidx.compose.runtime.mutableStateOf(false) }
    Box(Modifier.size(44.dp).tap("Skjold-apper") { apps.value = true; open.value = true }, contentAlignment = Alignment.Center) {
        androidx.compose.foundation.Canvas(Modifier.size(20.dp)) {
            repeat(9) { i -> drawCircle(k.ink, 1.65.dp.toPx(),
                androidx.compose.ui.geometry.Offset((3 + i % 3 * 7).dp.toPx(), (3 + i / 3 * 7).dp.toPx())) }
        }
    }
    Box(Modifier.size(48.dp).tap("Skjold Cloud-profil, $name") {
        apps.value = false
        if (wide) vm.openSettings() else open.value = true
    }, contentAlignment = Alignment.Center) { CloudAvatar(vm, false) }
    if (open.value) androidx.compose.ui.window.Dialog(
        onDismissRequest = { open.value = false },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)
    ) {
        val expanded = remember { androidx.compose.runtime.mutableStateOf(false) }
        Column(Modifier.padding(14.dp).widthIn(max = 420.dp).fillMaxWidth()
            .clip(RoundedCornerShape(32.dp)).background(k.card)
            .verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (apps.value) Tx("Skjold-apper", man(KType.callout, FontWeight.Bold, k.ink))
                Spacer(Modifier.weight(1f))
                RoundBtn("Lukk", Ic.CLOSE, { open.value = false }, bg = Color.Transparent)
            }
            val group = Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(k.bg)
            @Composable fun item(label: String, path: String? = null, action: () -> Unit) {
                Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).tap(label) { open.value = false; action() }
                    .padding(horizontal = 18.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (path != null) Svg(path, 21.dp, k.ink)
                    else if (!apps.value) Spark(22.dp, false)
                    Tx(label, man(KType.callout, FontWeight.SemiBold, k.ink), Modifier.weight(1f), maxLines = 2)
                    if (apps.value) Chevron(k.mut)
                }
            }
            if (apps.value) {
                Column(group) {
                    listOf("Bilder", "Drive", "Media", "Notat", "Skriv", "Musikk").forEach { app ->
                        item(app) {
                            val scheme = if (app == "Musikk") "skjoldklang" else "skjold" + app.lowercase()
                            val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("$scheme://"))
                                .setPackage("no.kristo.skjold." + app.lowercase())
                            runCatching { context.startActivity(intent) }.onFailure { vm.showToast("Kunne ikke åpne $app. Er appen installert?") }
                        }
                    }
                }
            } else {
                Column(group) {
                    Row(Modifier.fillMaxWidth().tap("Vis konto og sikkerhet") { expanded.value = !expanded.value }.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        CloudAvatar(vm, true)
                        Column(Modifier.weight(1f)) {
                            Tx(name, man(KType.callout, FontWeight.Bold, k.ink))
                            Tx(session.username.takeUnless { it == name || it.isBlank() } ?: "Skjold Cloud", man(KType.subheadline, FontWeight.Medium, k.mut))
                        }
                        Box(Modifier.width(28.dp).height(38.dp).clip(CircleShape).background(k.chip), contentAlignment = Alignment.Center) {
                            Svg(if (expanded.value) "M6 15l6-6 6 6" else "M6 9l6 6 6-6", 18.dp, k.ink)
                        }
                    }
                    if (expanded.value) item("Konto og sikkerhet", "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3") {
                        vm.openSettings(account = true)
                    }
                }
                Column(group) { item("Kontoer og synk", "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0Z") { vm.openAccounts() } }
                Column(group) { item("Glimt") { vm.openGlimt() } }
                Column(group) {
                    item("Administrer kalendere", "M3 5h18v16H3zM3 10h18M7 3v4M17 3v4") { vm.k39.open() }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(k.line))
                    item("Innstillinger", Ic.GEAR) { vm.openSettings() }
                }
            }
        }
    }
}
