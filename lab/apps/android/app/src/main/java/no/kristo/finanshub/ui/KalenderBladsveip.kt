package no.kristo.finanshub.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChangeIgnoreConsumed
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import no.kristo.felles.navigasjon.Bladsveip

/*
 * Sveip mellom perioder med retningslås (samme regler som iOS, logikken i :felles Bladsveip).
 * Årsak: sveipet var detectHorizontalDragGestures rundt visningen, mens Uke/Dag/År/Liste ruller loddrett inni. Rullingen
 * får hendelsene først, så litt loddrett drift i et sveip ble rulling (og sveipet ble borte), og bladingen fulgte ikke fingeren.
 * Nå leser sveipet hendelsene før innholdet (PointerEventPass.Initial) og bestemmer aksen etter touch slop:
 * vannrett låser – hendelsene forbrukes, så rullingen og trykk inni står stille – og innholdet følger fingeren; loddrett slipper
 * gesten helt til rullingen. Når fingeren slipper teller farten, så et raskt, kort sveip også blar. Én blading per gest.
 * Sidebla (Bladsider): forrige og neste periode ligger rett ved siden av og følger fingeren, så skjermen aldri er tom mellom
 * sveipene. Når fingeren slipper, glir raden med en fjær til neste/forrige (eller tilbake), og perioden byttes i samme bilde
 * som raden legges tilbake.
 */

/** Tilstanden til bladingen: hvor langt sidene er forskjøvet, om nabosidene er tegnet, og om en blading animeres. */
class Bladsveiptilstand internal constructor(internal val scope: CoroutineScope) {
    internal val x = Animatable(0f)
    /** true mens en blading animeres (ingen dobbel blading). */
    var opptatt by mutableStateOf(false)
        private set
    /** true mens forrige og neste periode er tegnet ved siden av (fra aksen låses vannrett til fjæren er ferdig). */
    var naboer by mutableStateOf(false)
        internal set
    /** Fingeren drar vannrett akkurat nå (en fjær som blir ferdig skal da ikke fjerne nabosidene). */
    internal var drar = false

    internal fun slipp(dir: Int, bredde: Float, fart: Float, redusert: Boolean, bla: (Int) -> Unit) {
        drar = false
        scope.launch {
            if (dir == 0) {
                x.animateTo(0f, spring(dampingRatio = 0.86f, stiffness = 700f), initialVelocity = fart)
                if (!drar) naboer = false
                return@launch
            }
            if (redusert) {
                // «Fjern animasjoner»: bare bytt periode.
                x.snapTo(0f)
                bla(dir)
                return@launch
            }
            opptatt = true
            try {
                // Hele raden (forrige, nå, neste) glir med en fjær til nabosiden ligger der den som vises lå.
                x.animateTo(Bladsveip.maal(dir, bredde), spring(dampingRatio = 1f, stiffness = 500f), initialVelocity = fart)
                // Samme bilde: bytt periode og legg raden tilbake. Nabosiden har samme nøkkel som den nye perioden (Bladsider),
                // så den blir stående med rulleposisjonen sin – ingen ny tegning og ingen blink.
                bla(dir)
                x.snapTo(0f)
                if (!drar) naboer = false
            } finally {
                opptatt = false
            }
        }
    }

    internal fun tilbake() {
        drar = false
        scope.launch {
            x.animateTo(0f, spring(dampingRatio = 0.86f, stiffness = 700f))
            if (!drar) naboer = false
        }
    }
}

@Composable
fun rememberBladsveip(): Bladsveiptilstand {
    val scope = rememberCoroutineScope()
    return remember(scope) { Bladsveiptilstand(scope) }
}

/**
 * Sidebla: perioden som vises, og mens det blas også forrige og neste rett ved siden av. Alle følger fingeren, så man ser
 * kalender hele veien. [anker] gir ankeret til siden dir (-1, 0, 1); det er også nøkkelen, så siden som glir inn beholder
 * tilstanden (rulleposisjonen) når den blir den som vises. Nabosidene tegnes bare mens det blas (lat), og de er skjult for
 * skjermleseren. [naboer] false (f.eks. Liste) tegner bare den som vises.
 */
@Composable
fun Bladsider(
    t: Bladsveiptilstand,
    naboer: Boolean,
    anker: (Int) -> Any,
    modifier: Modifier = Modifier,
    side: @Composable (Int) -> Unit,
) {
    Box(modifier.fillMaxSize()) {
        for (d in Bladsveip.sider(naboer && t.naboer)) {
            key(anker(d)) {
                Box(
                    Modifier.fillMaxSize()
                        .graphicsLayer { translationX = Bladsveip.forskyvning(d, t.x.value, size.width) }
                        .then(if (d != 0) Modifier.clearAndSetSemantics { } else Modifier),
                ) { side(d) }
            }
        }
    }
}

/** Rulleposisjonen i tidslinjen (px), delt mellom sidene så klokkeslettet er det samme i forrige, nå og neste periode. */
class Tidslinjerull {
    var y: Int = 0
}

@Composable
fun rememberTidslinjerull(): Tidslinjerull = remember { Tidslinjerull() }

/**
 * Sveip venstre/høyre blar én periode ([bla] med 1 = neste, -1 = forrige). [kanBla] false (f.eks. Liste) slipper vannrette
 * sveip til innholdet. [kant] sier om et sveip som starter ved x (px) og går mot høyre skal åpne menyen ([vedKant]) i stedet.
 * [vedBevegelse] kalles når aksen er bestemt (trykk rett etter et sveip skal ikke åpne noe).
 */
fun Modifier.bladsveip(
    t: Bladsveiptilstand,
    redusert: Boolean,
    kanBla: () -> Boolean,
    bla: (Int) -> Unit,
    vedBevegelse: () -> Unit = {},
    kant: (Float) -> Boolean = { false },
    vedKant: () -> Unit = {},
): Modifier = this.clipToBounds().pointerInput(t, redusert) {
    val slop = viewConfiguration.touchSlop
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val id = down.id
        val fart = VelocityTracker()
        fart.addPosition(down.uptimeMillis, down.position)
        var dx = 0f
        var dy = 0f
        var lasDx = 0f
        var akse = Bladsveip.Akse.UBESTEMT
        var kantSveip = false
        while (true) {
            val ev = awaitPointerEvent(PointerEventPass.Initial)
            // To fingre er zoom (ZoomBox), ikke sveip.
            if (ev.changes.count { it.pressed } > 1) {
                if (akse == Bladsveip.Akse.VANNRETT && !kantSveip) t.tilbake()
                return@awaitEachGesture
            }
            val ch = ev.changes.firstOrNull { it.id == id } ?: break
            if (!ch.pressed) {
                // Slippet hører til sveipet: trykk inni skal ikke utløses.
                if (akse == Bladsveip.Akse.VANNRETT) ch.consume()
                break
            }
            val d = ch.positionChangeIgnoreConsumed()
            dx += d.x
            dy += d.y
            fart.addPosition(ch.uptimeMillis, ch.position)
            if (akse == Bladsveip.Akse.UBESTEMT) {
                akse = Bladsveip.akse(dx, dy, slop)
                if (akse == Bladsveip.Akse.UBESTEMT) continue
                vedBevegelse()
                // Loddrett: rullingen inni tar resten av gesten (awaitEachGesture venter til fingeren slipper).
                if (akse == Bladsveip.Akse.LODDRETT) return@awaitEachGesture
                kantSveip = dx > 0f && kant(down.position.x)
                if (!kantSveip && (t.opptatt || !kanBla())) return@awaitEachGesture
                lasDx = dx
                if (!kantSveip && !redusert) {
                    // Tegn forrige og neste periode ved siden av (lat: bare når det faktisk blas).
                    t.drar = true
                    t.naboer = true
                }
            }
            // Vannrett er låst: forbruk hendelsen, så rullingen og trykk inni står stille.
            ch.consume()
            if (!kantSveip && !redusert) {
                val naa = dx - lasDx
                t.scope.launch { t.x.snapTo(naa) }
            }
        }
        if (akse != Bladsveip.Akse.VANNRETT) return@awaitEachGesture
        if (kantSveip) {
            if (dx > 50.dp.toPx()) vedKant()
            return@awaitEachGesture
        }
        val v = fart.calculateVelocity().x
        val dir = Bladsveip.retning(dx - lasDx, v, size.width.toFloat())
        t.slipp(dir, size.width.toFloat(), v, redusert, bla)
    }
}
