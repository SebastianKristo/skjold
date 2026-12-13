package no.kristo.finanshub.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.finanshub.*

/* ======================= Sveip bort: myk og elegant ======================= */

/** Rett etter et sveip: kortene under glir opp (animateItem i pageGridSecs) i 1,5 s, ellers ingen plasseringsanimasjon. */
internal object Swipe39 {
    var active by mutableStateOf(false)
    private val h = android.os.Handler(android.os.Looper.getMainLooper())
    fun pulse() { active = true; h.removeCallbacksAndMessages(null); h.postDelayed({ active = false }, 1500) }
}

private val FLY39 = CubicBezierEasing(.2f, .6f, .3f, 1f)

private val COLLAPSE39 = CubicBezierEasing(.3f, 0f, .15f, 1f)

private const val GREEN39 = 0xFF2F7A4F

private const val INK39 = 0xFF1B1A17

private const val PAPER39 = 0xFFF3EFE6

/**
 * Felles sveip mot høyre (claude-code-sveip-bort-smooth.md, fasit design/swipe-dismiss.js).
 *
 * Hvorfor det hakket før (SwipeBrief36 / SwipeAway37): off.value ble lest i komposisjonen, så hver fingerbevegelse
 * komponerte hele kortet og bakgrunnen på nytt; hver bevegelse startet en ny korutine (scope.launch { snapTo }); farten var
 * et snitt fra start (ikke siste 90 ms); utflyging hadde fast varighet; kollapsen (shrinkVertically fra AnimatedVisibility)
 * startet først etter en pause og mellomrommet i lista hoppet når kortet ble fjernet; i tillegg kom hint-animasjonen av seg selv.
 *
 * Nå: posisjonen ligger i en float-state som bare leses i graphicsLayer/layout (ingen rekomponering under draget), retningslås
 * etter 6 dp (|dx| > |dy| · 1,15 og dx > 0), gummistrikk mot venstre (−|dx|^0,7), terskel 38 % eller fart > 0,55 px/ms
 * (VelocityTracker) og dx > 36 px, fjær tilbake (0,72 / 380), fly ut med fartsstyrt varighet (170–320 ms), 260 ms pause,
 * så kollaps med målt høyde → 0 på 300 ms. Etiketter og grønn bakgrunn byttes med opacity. Ingen hint.
 */
@Composable
internal fun SwipeDismiss39(
    enabled: Boolean,
    radius: Dp,
    idle: String,
    armed: String,
    done: String,
    sub: String,
    onGone: () -> Unit,
    onTap: (() -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    val x = remember { mutableFloatStateOf(0f) }
    val fold = remember { mutableFloatStateOf(1f) }
    // 0 hviler, 1 drar, 2 flyr ut / ferdig, 3 kollapser, 4 borte
    val phase = remember { mutableIntStateOf(0) }
    val w = remember { floatArrayOf(1f) }
    val job = remember { arrayOfNulls<Job>(1) }
    val lastDrag = remember { longArrayOf(0L) }
    val scope = rememberCoroutineScope()
    val goneCb by rememberUpdatedState(onGone)
    val tapCb by rememberUpdatedState(onTap)
    val dens = LocalContext.current.resources.displayMetrics.density
    if (phase.intValue == 4) return
    val shape = RoundedCornerShape(radius)

    fun springBack(v: Float) {
        job[0]?.cancel()
        job[0] = scope.launch {
            animate(x.floatValue, 0f, initialVelocity = v * 1000f, animationSpec = no.kristo.finanshub.ui.designsystem.DsMotion.spring()) { value, _ -> x.floatValue = value }
            if (phase.intValue == 1) phase.intValue = 0
        }
    }

    fun dismiss(v: Float) {
        job[0]?.cancel()
        phase.intValue = 2
        Haptics.success()
        job[0] = scope.launch {
            val from = x.floatValue
            val to = w[0] * 1.15f
            val dur = ((to - from) / v.coerceAtLeast(1.2f)).roundToInt().coerceIn(170, 320)
            animate(from, to, animationSpec = tween(dur, easing = FLY39)) { value, _ -> x.floatValue = value }
            delay(260)
            Swipe39.pulse()
            phase.intValue = 3
            animate(1f, 0f, animationSpec = tween(300, easing = COLLAPSE39)) { value, _ -> fold.floatValue = value }
            phase.intValue = 4
            goneCb()
        }
    }

    Box(
        Modifier.fillMaxWidth()
            .onSizeChanged { w[0] = it.width.toFloat().coerceAtLeast(1f) }
            // Kollaps med målt høyde: bare layout-fasen leser fold (ingen rekomponering).
            .layout { m, c ->
                val p = m.measure(c)
                val f = fold.floatValue
                val h = if (f >= 1f) p.height else (p.height * f).roundToInt()
                layout(p.width, h) { p.placeRelative(0, 0) }
            }
            .graphicsLayer {
                val f = fold.floatValue
                if (f < 1f) { alpha = f; clip = true }
            },
    ) {
        if (phase.intValue > 0) {
            // Bakgrunnslaget: mørkt → grønt over terskelen, med opacity (ikke ny tekst midt i gesten).
            Box(Modifier.matchParentSize().graphicsLayer {
                val pr = (x.floatValue / (w[0] * .38f)).coerceIn(0f, 1f)
                alpha = if (phase.intValue >= 2) 1f else (x.floatValue / (12f * dens)).coerceIn(0f, 1f) * (.35f + .65f * pr)
            }.clip(shape).background(Color(INK39)))
            Box(Modifier.matchParentSize().graphicsLayer {
                val pr = x.floatValue / (w[0] * .38f)
                alpha = if (phase.intValue >= 2) 1f else ((pr - .88f) / .12f).coerceIn(0f, 1f)
            }.clip(shape).background(Color(GREEN39)))
            Row(Modifier.matchParentSize().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(30.dp).graphicsLayer {
                    val pr = (x.floatValue / (w[0] * .38f)).coerceIn(0f, 1f)
                    val k = if (phase.intValue >= 2) 1.1f else .72f + pr * .33f
                    scaleX = k; scaleY = k
                }.clip(CircleShape).background(Color.White.copy(alpha = .14f)), contentAlignment = Alignment.Center) {
                    WxIcon("M5 12.5l4.5 4.5L19 7.5", Color(PAPER39), 15.dp, stroke = 2.8f)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Box {
                        val pr = { (x.floatValue / (w[0] * .38f)).coerceIn(0f, 1.2f) }
                        if (phase.intValue >= 2) SwLabel39(done) { 1f }
                        else {
                            SwLabel39(idle) { 1f - ((pr() - .88f) / .12f).coerceIn(0f, 1f) }
                            SwLabel39(armed) { ((pr() - .88f) / .12f).coerceIn(0f, 1f) }
                        }
                    }
                    Text(sub, color = Color(PAPER39).copy(alpha = .7f), fontFamily = PaperFonts.sans, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        Box(
            Modifier.fillMaxWidth()
                .graphicsLayer {
                    val v = x.floatValue
                    translationX = v
                    rotationZ = (v / w[0]) * 4f
                }
                .pointerInput(enabled) {
                    // Prompt 42 (claude-code-bibelvers-scroll-fiks.md): retningen låses etter 9 dp (8–10 pt). Loddrett eller skrått
                    // (|dx| ≤ |dy| · 1,15) slipper gesten uten å konsumere, så listen på Hjem scroller uansett hvor fingeren starter.
                    val slop = 9.dp.toPx()
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                        if (phase.intValue >= 2) return@awaitEachGesture
                        // Fingeren tar kortet midt i fjæra: fortsetter derfra uten hopp.
                        val wasMoving = job[0]?.isActive == true
                        job[0]?.cancel()
                        val start = x.floatValue
                        val vt = VelocityTracker()
                        vt.addPosition(down.uptimeMillis, down.position)
                        var lock: Char? = if (wasMoving && start != 0f && enabled) 'x' else null
                        var passed = start >= w[0] * .38f
                        while (true) {
                            val ev = awaitPointerEvent(PointerEventPass.Initial)
                            val ch = ev.changes.firstOrNull { it.id == down.id }
                            if (ch == null) { if (lock == 'x' || x.floatValue != 0f) springBack(0f); break }
                            vt.addPosition(ch.uptimeMillis, ch.position)
                            val rdx = ch.position.x - down.position.x
                            val rdy = ch.position.y - down.position.y
                            if (lock == null && (abs(rdx) > slop || abs(rdy) > slop)) lock = if (enabled && abs(rdx) > abs(rdy) * 1.15f && rdx > 0) 'x' else 'y'
                            if (lock == 'y') {
                                // Prompt 40 (claude-code-brief-sveip-og-wiggle-scroll.md): en bevegelse over 6 dp er aldri et trykk, uansett
                                // hvor lenge fingeren holdes. Resten av berøringen følges; tok ikke listen (scroll) over, spises slippet
                                // så kortets eget klikk (åpne briefen) ikke går gjennom. Scroll og fling påvirkes ikke.
                                if (x.floatValue != 0f) springBack(0f)
                                var took = false
                                while (true) {
                                    val fin = awaitPointerEvent(PointerEventPass.Final)
                                    if (fin.changes.any { it.id == down.id && it.isConsumed }) took = true
                                    val e = awaitPointerEvent(PointerEventPass.Initial)
                                    val c2 = e.changes.firstOrNull { it.id == down.id } ?: break
                                    if (!c2.pressed) { if (!took) c2.consume(); break }
                                }
                                break
                            }
                            if (!ch.pressed) {
                                if (lock == 'x') {
                                    ch.consume()
                                    lastDrag[0] = System.currentTimeMillis()
                                    val v = vt.calculateVelocity().x / 1000f
                                    val cur = x.floatValue
                                    if (cur >= w[0] * .38f || (v > .55f && cur > 36f * dens)) dismiss(v) else springBack(v)
                                } else if (lock == null && (ch.position - down.position).getDistance() <= slop && System.currentTimeMillis() - lastDrag[0] > 350) tapCb?.invoke()
                                break
                            }
                            if (lock == 'x') {
                                ch.consume()
                                if (phase.intValue == 0) phase.intValue = 1
                                val dx = start + rdx
                                x.floatValue = if (dx >= 0f) dx else -(abs(dx).pow(.7f))
                                val over = x.floatValue >= w[0] * .38f
                                if (over != passed) { passed = over; if (over) Haptics.select() }
                            }
                        }
                    }
                },
        ) { content() }
    }
}

/** Etikett i bakgrunnslaget; alpha leses i graphicsLayer (ingen rekomponering under draget). */
@Composable
private fun SwLabel39(t: String, a: () -> Float) {
    Text(t, color = Color(PAPER39), fontFamily = PaperFonts.sans, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, maxLines = 1,
        modifier = Modifier.graphicsLayer { alpha = a() })
}
