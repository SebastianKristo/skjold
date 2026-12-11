package no.kristo.finanshub.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
 */

/** Tilstanden til bladingen: hvor langt innholdet er forskjøvet, og om en blading animeres. */
class Bladsveiptilstand internal constructor(internal val scope: CoroutineScope) {
    internal val x = Animatable(0f)
    /** true mens en blading animeres (ingen dobbel blading). */
    var opptatt by mutableStateOf(false)
        private set

    internal fun slipp(dir: Int, bredde: Float, redusert: Boolean, bla: (Int) -> Unit) {
        scope.launch {
            if (dir == 0) {
                x.animateTo(0f, spring(dampingRatio = 0.86f, stiffness = 700f))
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
                // Ut i sveipets retning, så kommer den nye perioden inn fra motsatt side med en fjær.
                x.animateTo(if (dir > 0) -bredde else bredde, tween(160, easing = LinearOutSlowInEasing))
                x.snapTo(if (dir > 0) bredde else -bredde)
                bla(dir)
                x.animateTo(0f, spring(dampingRatio = 0.88f, stiffness = 700f))
            } finally {
                opptatt = false
            }
        }
    }

    internal fun tilbake() {
        scope.launch { x.animateTo(0f, spring(dampingRatio = 0.86f, stiffness = 700f)) }
    }
}

@Composable
fun rememberBladsveip(): Bladsveiptilstand {
    val scope = rememberCoroutineScope()
    return remember(scope) { Bladsveiptilstand(scope) }
}

/** Forskyver innholdet mens det blas (på innholdet inni flaten som har [bladsveip]). */
fun Modifier.bladForskyvning(t: Bladsveiptilstand): Modifier = this.graphicsLayer { translationX = t.x.value }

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
                if (akse == Bladsveip.Akse.VANNRETT) t.tilbake()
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
        val dir = Bladsveip.retning(dx - lasDx, fart.calculateVelocity().x, size.width.toFloat())
        t.slipp(dir, size.width.toFloat(), redusert, bla)
    }
}
