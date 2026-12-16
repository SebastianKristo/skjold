package no.kristo.skjold.torden.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Tilstand
import no.kristo.skjold.torden.data.Torden

/* ---------------- Skjold Torden: skallet ----------------
   Innloggingen, eller værsiden: én side per sted (Min posisjon først) som du blar mellom, med himmelen bak. Linja nederst
   har kartknapp til venstre, sidepunkter i midten og listeknapp til høyre (TVSider.swift). Stedslista legges over, og
   detaljarkene, månen, sola, dagsvarselet, kartet og MET mot ECMWF åpnes herfra. */

/** Arkene som kan åpnes fra en side. */
sealed class Ark {
    data class Detalj(val maal: Maal, val dag: Int = 0, val foles: Boolean = false) : Ark()
    data class DagVarsel(val dag: Int) : Ark()
    data object Maane : Ark()
    data object Sol : Ark()
    data object Sammenlign : Ark()
}

@Composable
fun Rot() {
    when (Torden.tilstand) {
        Tilstand.STARTER -> Box(Modifier.fillMaxSize()) {
            InnloggingBakgrunn(varm = false)
            CircularProgressIndicator(Modifier.align(Alignment.Center), color = Color.White)
        }
        Tilstand.SERVER, Tilstand.INNLOGGING, Tilstand.OPPSETT -> InnloggingSkjerm()
        Tilstand.KLAR -> VaerRot()
    }
}

@Composable
fun VaerRot() {
    val kontekst = LocalContext.current
    var visListe by remember { mutableStateOf(false) }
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
    // Et sted valgt i lista (eller et nytt sted): bla dit.
    LaunchedEffect(Torden.valgt, sider.size) {
        val i = Torden.sider.indexOfFirst { it.id == Torden.valgt }
        if (i >= 0 && i != pager.currentPage) pager.scrollToPage(i)
    }

    val gjeldende: Sted? = sider.getOrNull(pager.currentPage)
    val w = gjeldende?.let { Torden.vaer[it.id] }
    val dekket = ark != null || kart || visListe

    Box(Modifier.fillMaxSize().background(T.bunn)) {
        val valg = remember(w) { SkyValg.fra(w) }
        Crossfade(targetState = valg, animationSpec = tween(600), label = "himmel") { v ->
            Himmel(v, Modifier.fillMaxSize(), pause = dekket)
        }
        if (sider.isEmpty()) {
            Text("Ingen steder ennå. Legg til et sted i lista.", style = sora(16.sp, farge = T.dempet),
                modifier = Modifier.align(Alignment.Center).padding(32.dp))
        } else {
            HorizontalPager(state = pager, modifier = Modifier.fillMaxSize(), key = { i -> Torden.sider.getOrNull(i)?.id ?: "$i" }, beyondViewportPageCount = 1) { i ->
                val s = Torden.sider.getOrNull(i)
                if (s != null) Side(s, apne = { ark = it }, apneKart = { kart = true })
            }
        }
        Bunnlinje(
            sider = sider, valgt = pager.currentPage,
            velg = { i -> scope.launch { pager.animateScrollToPage(i) } },
            kart = { kart = true }, liste = { visListe = true },
            modifier = Modifier.align(Alignment.BottomCenter),
        )
        Toast(Modifier.align(Alignment.TopCenter))

        AnimatedVisibility(visListe, enter = fadeIn(tween(220)) + scaleIn(initialScale = 1.04f), exit = fadeOut(tween(200)) + scaleOut(targetScale = 1.04f)) {
            Stedsliste(lukk = { visListe = false }, apne = { id -> Torden.velg(id); visListe = false })
        }
        AnimatedVisibility(kart, enter = slideInVertically { it } + fadeIn(), exit = slideOutVertically { it } + fadeOut()) {
            Kart(
                navn = w?.stedNavn ?: gjeldende?.navn ?: "Kart",
                lat = w?.lat ?: gjeldende?.lat ?: 59.91, lon = w?.lon ?: gjeldende?.lon ?: 10.75,
                lukk = { kart = false },
            )
        }
    }

    if (w != null) ark?.let { a -> ArkVisning(a, w, lukk = { ark = null }) }

    BackHandler(enabled = kart) { kart = false }
}

/** Linja nederst: kart, sidepunktene og lista. */
@Composable
private fun Bunnlinje(sider: List<Sted>, valgt: Int, velg: (Int) -> Unit, kart: () -> Unit, liste: () -> Unit, modifier: Modifier) {
    Row(
        modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 18.dp).padding(bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        GlassKnapp(50.dp, "Kart", kart) { GlyfIkon(Glyf.KART, 22.dp) }
        Spacer(Modifier.weight(1f))
        if (sider.size > 1) {
            Row(
                Modifier.height(50.dp).glass(CircleShape).padding(horizontal = 18.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                sider.take(12).forEachIndexed { i, s ->
                    val a = if (i == valgt) 1f else 0.4f
                    Box(Modifier.size(14.dp, 30.dp).trykk { velg(i) }, contentAlignment = Alignment.Center) {
                        if (s.id == Sted.GPS) GlyfIkon(Glyf.POSISJON, 11.dp, Color.White.copy(alpha = a))
                        else Box(Modifier.size(8.dp).background(Color.White.copy(alpha = a), CircleShape))
                    }
                }
            }
        }
        Spacer(Modifier.weight(1f))
        GlassKnapp(50.dp, "Steder", liste) { GlyfIkon(Glyf.LISTE, 20.dp) }
    }
}

/** Meldingen øverst. */
@Composable
fun Toast(modifier: Modifier = Modifier) {
    val t = Torden.toast
    AnimatedVisibility(t != null, modifier = modifier.statusBarsPadding().padding(top = 8.dp), enter = fadeIn() + slideInVertically { -it }, exit = fadeOut()) {
        Text(t ?: "", style = sora(15.sp, FontWeight.SemiBold),
            modifier = Modifier.glass(RoundedCornerShape(50)).background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(50))
                .padding(horizontal = 18.dp, vertical = 10.dp))
    }
}

@Composable
fun Mellomrom(b: Int) = Spacer(Modifier.width(b.dp))
