package no.kristo.skjold.torden.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import no.kristo.skjold.torden.data.Widgets
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.IconButton
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Tilstand
import no.kristo.skjold.torden.data.Torden

/* ---------------- Skjold Torden: skallet ----------------
   Innloggingen, eller værsiden: én side per sted (Min posisjon først) som du blar mellom, med himmelen bak. En flytende Material 3-verktøylinje
   gir tilgang til kart, stedsvalg og liste. Stedslista legges over, og
   detaljarkene, månen, sola, dagsvarselet, kartet og MET mot ECMWF åpnes herfra. */

/** Arkene som kan åpnes fra en side. */
sealed class Ark {
    data class Detalj(val maal: Maal, val dag: Int = 0, val foles: Boolean = false) : Ark()
    data class DagVarsel(val dag: Int) : Ark()
    data class DagOversikt(val dag: Int) : Ark()
    data class NedborOversikt(val dag: Int = 0, val fraDag: Boolean = false) : Ark()
    data object Maane : Ark()
    data object Sol : Ark()
    data object Sammenlign : Ark()
    data object Luft : Ark()
    data object Bad : Ark()
    data class Farevarsel(val id: String?) : Ark()
    /** «Vis flere dager»: 21 dager fra i dag. */
    data class TjueEn(val start: Int) : Ark()

    /** Arkene som fyller skjermen (som de egne arkene i iOS-appen). */
    val heltArk: Boolean get() = this is Luft || this is Bad || this is Farevarsel || this is TjueEn || this is DagOversikt || this is NedborOversikt
}

@Composable
fun Rot() {
    when (Torden.tilstand) {
        Tilstand.STARTER -> Box(Modifier.fillMaxSize()) {
            InnloggingBakgrunn(varm = false)
            CircularProgressIndicator(Modifier.align(Alignment.Center), color = Color.White)
        }
        // Velkomsten etter Studio-fasiten først (ui/Velkomst.kt). De andre valgene ligger bak «Andre måter å komme i gang på».
        Tilstand.SERVER, Tilstand.INNLOGGING, Tilstand.OPPSETT -> Oppkobling()
        Tilstand.KLAR -> VaerRot()
    }
}

@Composable
fun VaerRot() {
    val kontekst = LocalContext.current
    SisteHimmel.start(kontekst)
    var visListe by rememberSaveable { mutableStateOf(false) }
    var skjulSidepanel by rememberSaveable { mutableStateOf(false) }
    var ark by remember { mutableStateOf<Ark?>(null) }
    var kart by remember { mutableStateOf(false) }
    val sider = Torden.sider
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) { if (Torden.posisjonPa) Torden.oppdaterPosisjon(kontekst) }

    val startSide = sider.indexOfFirst { it.id == Torden.valgt }.coerceAtLeast(0)
    val pager = rememberPagerState(initialPage = startSide) { sider.size }

    // Valgt sted lagres når bladingen har stoppet (ikke midt i den), og været hentes for det.
    LaunchedEffect(pager) {
        snapshotFlow { pager.settledPage }.collect { i ->
            Torden.sider.getOrNull(i)?.let { s -> if (s.id != Torden.valgt) Torden.velg(s.id) }
        }
    }
    // Widgetene skrives ikke mens du sveiper (det ga hakk).
    LaunchedEffect(pager) { snapshotFlow { pager.isScrollInProgress }.collect { Widgets.sveiper = it } }
    // Et sted valgt i lista (eller et nytt sted): bla dit.
    LaunchedEffect(Torden.valgt, sider.size) {
        val i = Torden.sider.indexOfFirst { it.id == Torden.valgt }
        if (i >= 0 && i != pager.currentPage) pager.scrollToPage(i)
    }

    // Himmelen byttes først når sveipet har stoppet, så den ikke bygges på nytt midt i (som himmelSted i iOS-appen).
    val gjeldende: Sted? = sider.getOrNull(pager.settledPage) ?: sider.getOrNull(pager.currentPage)
    val w = gjeldende?.let { Torden.vaer[it.id] }
    val dekket = ark != null || kart || visListe

    BoxWithConstraints(Modifier.fillMaxSize().background(T.bunn)) {
        // Foldbar telefon: bruk hele den åpne skjermen til værkort. En fast stedsliste får plass på store nettbrett.
        val kanSidepanel = maxWidth >= 1200.dp
        val sidepanel = kanSidepanel && !skjulSidepanel
        val bred = maxWidth - (if (sidepanel) 341.dp else 0.dp) >= 600.dp && LocalDensity.current.fontScale < 1.5f
        Row(Modifier.fillMaxSize()) {
            if (sidepanel) {
                Box(Modifier.width(340.dp).fillMaxHeight().background(Color(0xFF1A1F27))) {
                    Stedsliste(lukk = {}, apne = { id -> Torden.velg(id) }, smal = true, valgt = gjeldende?.id)
                }
                Box(Modifier.width(1.dp).fillMaxHeight().background(Color.White.copy(alpha = 0.08f)))
            }
            Box(Modifier.weight(1f).fillMaxHeight()) {
                val valg = remember(w) { SkyValg.fra(w, husk = true) }
                Crossfade(targetState = valg, animationSpec = tween(600), label = "himmel") { v ->
                    Himmel(v, Modifier.fillMaxSize(), pause = dekket)
                }
                if (sider.isEmpty()) {
                    Text("Ingen steder ennå. Legg til et sted i lista.", style = sora(16.sp, farge = T.dempet),
                        modifier = Modifier.align(Alignment.Center).padding(32.dp))
                } else {
                    HorizontalPager(state = pager, modifier = Modifier.fillMaxSize(), key = { i -> Torden.sider.getOrNull(i)?.id ?: "$i" },
                        beyondViewportPageCount = 1, userScrollEnabled = !FeltRedigering.pa) { i ->
                        val s = Torden.sider.getOrNull(i)
                        if (s != null) Side(s, apne = { ark = it }, apneKart = { kart = true }, bred = bred, stille = dekket || i != pager.currentPage)
                    }
                }
                Bunnlinje(
                    sider = sider, valgt = pager.currentPage,
                    velg = { i -> scope.launch { pager.animateScrollToPage(i) } },
                    kart = { kart = true },
                    liste = { if (kanSidepanel) skjulSidepanel = !skjulSidepanel else visListe = true },
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }
        Toast(Modifier.align(Alignment.TopCenter))

        AnimatedVisibility(visListe, enter = fadeIn(tween(180)), exit = fadeOut(tween(150))) {
            Stedsliste(lukk = { visListe = false }, apne = { id -> Torden.velg(id); visListe = false })
        }
        AnimatedVisibility(kart, enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut()) {
            Kart(
                navn = w?.stedNavn ?: gjeldende?.navn ?: "Kart",
                lat = w?.lat ?: gjeldende?.lat ?: 59.91, lon = w?.lon ?: gjeldende?.lon ?: 10.75,
                lukk = { kart = false },
            )
        }
        // Arkene som fyller skjermen glir opp nedenfra.
        var sisteHelt by remember { mutableStateOf<Ark?>(null) }
        val helt = ark?.takeIf { it.heltArk }
        if (helt != null) sisteHelt = helt
        AnimatedVisibility(helt != null && w != null, enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut()) {
            val a = sisteHelt
            if (a != null && w != null) {
                val lukk = { ark = if (a is Ark.NedborOversikt && a.fraDag) Ark.DagOversikt(a.dag) else null }
                when (a) {
                    is Ark.DagOversikt -> DagsprognoseArk(w, a.dag, lukk, { dag -> ark = Ark.NedborOversikt(dag, fraDag = true) }, { ark = Ark.TjueEn(9) })
                    is Ark.NedborOversikt -> NedborsprognoseArk(w, a.dag, lukk)
                    is Ark.Luft -> LuftArk(w, lukk)
                    is Ark.Bad -> BadArk(w, lukk)
                    is Ark.Farevarsel -> FarevarselArk(w, a.id, lukk)
                    is Ark.TjueEn -> Box(Modifier.fillMaxSize().background(Color(0.03f, 0.05f, 0.12f)).statusBarsPadding()
                        .verticalScroll(rememberScrollState())) { TjueEnDagerArk(w, lukk) }
                    else -> {}
                }
            }
        }
    }

    if (w != null) ark?.takeIf { !it.heltArk }?.let { a -> ArkVisning(a, w, lukk = { ark = null }) }

    BackHandler(enabled = kart) { kart = false }
    BackHandler(enabled = ark?.heltArk == true) {
        val a = ark
        ark = if (a is Ark.NedborOversikt && a.fraDag) Ark.DagOversikt(a.dag) else null
    }
    BackHandler(enabled = FeltRedigering.pa && ark == null && !kart) { FeltRedigering.pa = false }
}

/** Material 3 Expressive sin flytende verktøylinje. Stedsvelgeren har plass til alle lagrede steder. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Bunnlinje(sider: List<Sted>, valgt: Int, velg: (Int) -> Unit, kart: () -> Unit, liste: () -> Unit, modifier: Modifier) {
    var meny by remember { mutableStateOf(false) }
    val sted = sider.getOrNull(valgt)
    HorizontalFloatingToolbar(
        expanded = true,
        modifier = modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp),
        colors = FloatingToolbarDefaults.standardFloatingToolbarColors(),
    ) {
        IconButton(onClick = kart, modifier = Modifier.semantics { contentDescription = "Kart" }) {
            GlyfIkon(Glyf.KART, 23.dp)
        }
        Box {
            TextButton(onClick = { meny = true }, enabled = sider.isNotEmpty(),
                shape = RoundedCornerShape(24.dp),
                colors = ButtonDefaults.textButtonColors(containerColor = T.gullLys, contentColor = T.paGull),
                modifier = Modifier.widthIn(max = 166.dp).semantics { contentDescription = "Velg aktivt sted: ${sted?.navn ?: "Ingen steder"}" }) {
                val farge = if (sider.isEmpty()) T.dempet else T.paGull
                if (sted?.id == Sted.GPS) GlyfIkon(Glyf.POSISJON, 16.dp, farge)
                Text(sted?.navn ?: "Steder", style = sora(14.sp, FontWeight.SemiBold, farge), maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false).padding(horizontal = 6.dp))
                GlyfIkon(Glyf.NED, 12.dp, farge)
            }
            DropdownMenu(expanded = meny, onDismissRequest = { meny = false }, containerColor = T.ark, shape = RoundedCornerShape(26.dp)) {
                sider.forEachIndexed { i, s ->
                    DropdownMenuItem(
                        text = { Text(s.navn, style = sora(15.sp, FontWeight.SemiBold, if (i == valgt) T.gullLys else Color.White)) },
                        leadingIcon = { FeltIkon(if (s.id == Sted.GPS) Glyf.POSISJON else Glyf.SKY, if (i == valgt) T.gullLys else T.kald) },
                        trailingIcon = if (i == valgt) ({ Text("✓", style = sora(17.sp, FontWeight.SemiBold, T.gullLys)) }) else null,
                        onClick = { meny = false; velg(i) },
                    )
                }
            }
        }
        IconButton(onClick = liste, modifier = Modifier.semantics { contentDescription = "Stedsliste" }) {
            GlyfIkon(Glyf.LISTE, 23.dp)
        }
    }
}

/** Meldingen øverst. */
@Composable
fun Toast(modifier: Modifier = Modifier) {
    val t = Torden.toast
    AnimatedVisibility(t != null, modifier = modifier.statusBarsPadding().padding(top = 8.dp), enter = fadeIn() + slideInVertically { -it }, exit = fadeOut()) {
        Text(t ?: "", style = sora(15.sp, FontWeight.SemiBold),
            modifier = Modifier.tonalFlate(RoundedCornerShape(50)).background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(50))
                .padding(horizontal = 18.dp, vertical = 10.dp))
    }
}

@Composable
fun Mellomrom(b: Int) = Spacer(Modifier.width(b.dp))
