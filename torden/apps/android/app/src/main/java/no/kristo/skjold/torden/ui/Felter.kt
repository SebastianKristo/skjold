package no.kristo.skjold.torden.ui

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import no.kristo.skjold.torden.data.Astro
import no.kristo.skjold.torden.data.Ekstra
import no.kristo.skjold.torden.data.OSLO
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesTid
import no.kristo.skjold.torden.data.naa
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/* ---------------- Skjold Torden: feltene ----------------
   Rutenettet under dagslista (TVFelter.swift): nedbørskartet, vind med kompass, månen, sola, UV, føles som,
   gjennomsnitt, nedbør, sikt, fuktighet, lufttrykk, luftkvalitet, badetemperatur og MET mot ECMWF. Hold inne på et felt
   for å redigere: dra feltene dit du vil ha dem, bytt mellom 1×1 og 1×2, skjul felt. Oppsettet huskes på enheten. */

/** Ett felt i oppsettet: hvilket felt, hvor stort og om det er skjult. */
data class FeltOppsett(val nokkel: String, val bred: Boolean, val skjult: Boolean = false)

/** Rekkefølgen og størrelsene på feltene, og hvor kortene fra toppen står. Lagres på enheten som JSON (som iOS). */
object FeltLager {
    const val NOKKEL = "torden.felter.oppsett"
    private var p: SharedPreferences? = null

    var lagret by mutableStateOf("")
        private set
    private val plasser = androidx.compose.runtime.mutableStateMapOf<String, String>()

    val standard = listOf(
        FeltOppsett("nedbor", false), FeltOppsett("vind", false), FeltOppsett("sol", false), FeltOppsett("uv", false),
        FeltOppsett("luft", false), FeltOppsett("sikt", false), FeltOppsett("fukt", false), FeltOppsett("trykk", false),
        FeltOppsett("foles", false), FeltOppsett("maane", false), FeltOppsett("snitt", false), FeltOppsett("bad", false),
        FeltOppsett("kart", true),
        // MET og ECMWF sto under feltene før det ble et felt.
        FeltOppsett("sammenlign", true),
        // Står øverst på siden til de flyttes ned hit (se ToppKort). Vises bare her når de er flyttet.
        FeltOppsett("farevarsel", true), FeltOppsett("naanedbor", true),
    )

    fun start(c: Context) {
        if (p != null) return
        val pr = c.applicationContext.getSharedPreferences("torden.felter", Context.MODE_PRIVATE)
        p = pr
        lagret = pr.getString(NOKKEL, "") ?: ""
        for (k in ToppKort.nokler) plasser[k] = pr.getString(ToppKort.plassNokkel(k), "topp") ?: "topp"
    }

    fun plass(nokkel: String): String = plasser[nokkel] ?: "topp"

    fun settPlass(nokkel: String, verdi: String) {
        plasser[nokkel] = verdi
        p?.edit()?.putString(ToppKort.plassNokkel(nokkel), verdi)?.apply()
    }

    /** Nedbørskartet og kortene fra toppen trenger hele bredden. */
    fun kanEndreStorrelse(nokkel: String) = nokkel !in listOf("kart", "farevarsel", "naanedbor")

    /** Det lagrede oppsettet. Nye felt legges til nederst, ukjente tas bort. */
    fun les(tekst: String = lagret): List<FeltOppsett> {
        val ut = mutableListOf<FeltOppsett>()
        try {
            val a = JSONArray(tekst)
            for (i in 0 until a.length()) {
                val o = a.optJSONObject(i) ?: continue
                val k = o.optString("nokkel")
                if (standard.none { it.nokkel == k } || ut.any { it.nokkel == k }) continue
                ut += FeltOppsett(k, o.optString("storrelse") == "bred", o.optBoolean("skjult", false))
            }
        } catch (_: Exception) {
            return standard
        }
        standard.forEach { f -> if (ut.none { it.nokkel == f.nokkel }) ut += f }
        return ut.map { if (!kanEndreStorrelse(it.nokkel)) it.copy(bred = true) else it }
    }

    fun skriv(oppsett: List<FeltOppsett>): String = JSONArray().apply {
        for (f in oppsett) put(JSONObject().put("nokkel", f.nokkel).put("storrelse", if (f.bred) "bred" else "liten").apply { if (f.skjult) put("skjult", true) })
    }.toString()

    fun lagre(oppsett: List<FeltOppsett>) {
        lagret = if (oppsett == standard) "" else skriv(oppsett)
        p?.edit()?.putString(NOKKEL, lagret)?.apply()
    }

    fun tilbakestill() {
        lagret = ""
        p?.edit()?.putString(NOKKEL, "")?.apply()
    }

    /** Et bredt felt får en rad alene, små står to og to. Står et lite felt alene foran et bredt, hentes det neste lille opp. */
    fun rader(oppsett: List<FeltOppsett>): List<List<FeltOppsett>> {
        val igjen = oppsett.toMutableList()
        val ut = mutableListOf<List<FeltOppsett>>()
        while (igjen.isNotEmpty()) {
            val f = igjen.removeAt(0)
            if (f.bred) { ut += listOf(f); continue }
            val i = igjen.indexOfFirst { !it.bred }
            ut += if (i >= 0) listOf(f, igjen.removeAt(i)) else listOf(f)
        }
        return ut
    }

    fun navn(nokkel: String): String = when (nokkel) {
        "kart" -> "Nedbørskart"; "vind" -> "Vind"; "maane" -> "Månen"; "sol" -> "Sola"; "uv" -> "UV-indeks"
        "foles" -> "Føles som"; "snitt" -> "Gjennomsnitt"; "nedbor" -> "Nedbør"; "sikt" -> "Sikt"; "fukt" -> "Fuktighet"
        "trykk" -> "Lufttrykk"; "luft" -> "Luftkvalitet"; "bad" -> "Badetemperatur"; "sammenlign" -> "MET og ECMWF"
        "farevarsel" -> "Farevarsler"; "naanedbor" -> "Nedbør den neste timen"
        else -> nokkel
    }
}

/** Kortene øverst på siden (farevarsler og nedbør den neste timen). Hold inne for å flytte dem ned eller skjule dem. */
object ToppKort {
    val nokler = listOf("farevarsel", "naanedbor")
    fun plassNokkel(n: String) = "torden.plass.$n"
    fun flyttNed(n: String) = flytt(n, false)
    fun skjul(n: String) = flytt(n, true)
    fun tilToppen(n: String) = FeltLager.settPlass(n, "topp")

    private fun flytt(n: String, skjult: Boolean) {
        val o = FeltLager.les().toMutableList()
        val i = o.indexOfFirst { it.nokkel == n }
        if (i >= 0) { val f = o.removeAt(i); o.add(0, f.copy(skjult = skjult)) }
        FeltLager.lagre(o)
        FeltLager.settPlass(n, "felt")
    }
}

/** Et kort fra toppen som står øverst på siden. Hold inne for menyen «Flytt ned til feltene» / «Skjul». */
@Composable
fun ToppPlass(nokkel: String, innhold: @Composable () -> Unit) {
    FeltLager.start(LocalContext.current)
    if (FeltLager.plass(nokkel) == "felt") return
    var meny by remember { mutableStateOf(false) }
    val haptikk = LocalHapticFeedback.current
    Box(Modifier.fillMaxWidth().pointerInput(nokkel) {
        detectTapGestures(onLongPress = { haptikk.performHapticFeedback(HapticFeedbackType.LongPress); meny = true })
    }) {
        innhold()
        androidx.compose.material3.DropdownMenu(meny, { meny = false }, containerColor = T.ark, shape = RoundedCornerShape(26.dp)) {
            androidx.compose.material3.DropdownMenuItem(
                text = { Text("Flytt ned til feltene", style = sora(16.sp)) },
                leadingIcon = { GlyfIkon(Glyf.NED, 15.dp) },
                onClick = { meny = false; ToppKort.flyttNed(nokkel) },
            )
            androidx.compose.material3.DropdownMenuItem(
                text = { Text("Skjul", style = sora(16.sp, farge = T.rod)) },
                leadingIcon = { GlyfIkon(Glyf.SKJUL, 15.dp, T.rod) },
                onClick = { meny = false; ToppKort.skjul(nokkel) },
            )
        }
    }
}

/** Plassholderen mens du redigerer feltene og kortet ikke har noe å vise nå. */
@Composable
fun ToppKortTom(ikon: Glyf, tittel: String, tekst: String) {
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        KortTittel(ikon, tittel)
        Text(tekst, style = sora(15.sp, FontWeight.Medium, Color.White.copy(alpha = 0.75f)))
    }
}

/** Feltene på værsiden. `apne` får nøkkelen til feltet («farevarsel:<id>» for et varsel). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Felter(w: Vaer, redigerer: Boolean, settRedigerer: (Boolean) -> Unit, apne: (String) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val enKolonne = maxWidth < 306.dp || LocalDensity.current.fontScale >= 1.4f
        FeltRutenett(w, redigerer, settRedigerer, apne, enKolonne, (maxWidth - 12.dp) / 2)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FeltRutenett(w: Vaer, redigerer: Boolean, settRedigerer: (Boolean) -> Unit, apne: (String) -> Unit, enKolonne: Boolean, ruteHoyde: Dp) {
    FeltLager.start(LocalContext.current)
    val haptikk = LocalHapticFeedback.current
    val oppsett = FeltLager.les(FeltLager.lagret)
    val harLuft = Ekstra.luft(w.lat, w.lon) != null
    val varsler = Ekstra.aktive(w.lat, w.lon)
    val naaRelevant = NaaNedbor.relevant(w)
    val synlige = oppsett.filter { f ->
        if (f.skjult) false else when (f.nokkel) {
            "luft" -> harLuft
            "farevarsel" -> FeltLager.plass("farevarsel") == "felt" && (redigerer || varsler.isNotEmpty())
            "naanedbor" -> FeltLager.plass("naanedbor") == "felt" && (redigerer || naaRelevant)
            "sammenlign" -> w.sammenligning != null || redigerer
            else -> true
        }
    }
    val skjulte = oppsett.filter { f ->
        f.skjult && (f.nokkel != "farevarsel" || FeltLager.plass("farevarsel") == "felt") && (f.nokkel != "naanedbor" || FeltLager.plass("naanedbor") == "felt")
    }
    androidx.compose.runtime.LaunchedEffect(w.lat, w.lon) {
        val la = w.lat; val lo = w.lon
        if (la != null && lo != null) Ekstra.hentForhold(la, lo)
    }

    // Dra og slipp: feltet som dras, hvor fingeren er (i skjermpunkter) og hvor på feltet du tok tak.
    var drar by remember { mutableStateOf<String?>(null) }
    var finger by remember { mutableStateOf(Offset.Zero) }
    var grep by remember { mutableStateOf(Offset.Zero) }
    val plass = remember { HashMap<String, Rect>() }
    val synligeNokler = remember { HashSet<String>() }
    synligeNokler.clear(); synligeNokler.addAll(synlige.map { it.nokkel })

    fun flytt(fra: String, til: String) {
        if (fra == til) return
        val o = FeltLager.les().toMutableList()
        val i = o.indexOfFirst { it.nokkel == fra }
        val j = o.indexOfFirst { it.nokkel == til }
        if (i < 0 || j < 0) return
        val f = o.removeAt(i)
        o.add(j, f)
        haptikk.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        FeltLager.lagre(o)
    }
    fun endre(n: String, e: (FeltOppsett) -> FeltOppsett) = FeltLager.lagre(FeltLager.les().map { if (it.nokkel == n) e(it) else it })

    // Draingen ligger på hele rutenettet, så den ikke avbrytes når feltet flytter seg til en annen rad.
    var rot by remember { mutableStateOf(Offset.Zero) }
    Column(
        Modifier.onGloballyPositioned { rot = it.boundsInRoot().topLeft }.pointerInput(redigerer) {
            if (redigerer) detectDragGestures(
                onDragStart = { o ->
                    val p = rot + o
                    val treff = plass.entries.firstOrNull { e -> e.value.contains(p) && synligeNokler.contains(e.key) } ?: return@detectDragGestures
                    drar = treff.key; finger = p; grep = p - treff.value.topLeft
                },
                onDrag = { e, d ->
                    val fra = drar ?: return@detectDragGestures
                    e.consume()
                    finger += d
                    val mal = plass.entries.firstOrNull { it.key != fra && synligeNokler.contains(it.key) && it.value.contains(finger) }?.key
                    if (mal != null) flytt(fra, mal)
                },
                onDragEnd = { drar = null },
                onDragCancel = { drar = null },
            )
        },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        AnimatedVisibility(redigerer, enter = fadeIn(), exit = fadeOut()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Dra feltene for å flytte dem. 1×1 og 1×2 endrer størrelsen, − skjuler feltet.",
                    style = sora(13.sp, FontWeight.Medium, Color.White.copy(alpha = 0.85f)))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.height(36.dp).tonalFlate(CircleShape).trykk { FeltLager.tilbakestill() }.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                        Text("Tilbakestill", style = sora(14.sp, FontWeight.SemiBold))
                    }
                    Box(Modifier.height(36.dp).background(gullFlate, CircleShape).trykk { drar = null; settRedigerer(false) }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                        Text("Ferdig", style = sora(14.sp, FontWeight.SemiBold, T.paGull))
                    }
                }
            }
        }
        // Behold lagret størrelse, men gi stor systemtekst en hel rad ved behov.
        val rader = if (enKolonne) synlige.map { listOf(it) } else FeltLager.rader(synlige)
        for (rad in rader) {
            val bredRad = enKolonne || rad.first().bred
            Row(
                (if (bredRad) Modifier.fillMaxWidth() else Modifier.fillMaxWidth().height(IntrinsicSize.Min)).zIndex(if (rad.any { it.nokkel == drar }) 1f else 0f),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                for (f in rad) {
                    val skala by animateFloatAsState(if (redigerer) 0.97f else 1f, spring(dampingRatio = 0.86f, stiffness = 400f), label = "skala")
                    Box(
                        Modifier.weight(1f).then(if (bredRad) Modifier else Modifier.fillMaxHeight())
                            .onGloballyPositioned { plass[f.nokkel] = it.boundsInRoot() }
                            .zIndex(if (drar == f.nokkel) 2f else 0f)
                            .graphicsLayer {
                                scaleX = skala; scaleY = skala
                                if (drar == f.nokkel) {
                                    val r = plass[f.nokkel]
                                    if (r != null) { translationX = finger.x - grep.x - r.left; translationY = finger.y - grep.y - r.top }
                                    alpha = 0.85f
                                }
                            }
                            .pointerInput(f.nokkel, redigerer) {
                                if (!redigerer) detectTapGestures(
                                    onTap = { apne(f.nokkel) },
                                    onLongPress = { haptikk.performHapticFeedback(HapticFeedbackType.LongPress); settRedigerer(true) },
                                )
                            },
                    ) {
                        if (!bredRad && LocalDensity.current.fontScale < 1.25f && f.nokkel in materialMaal)
                            MaterialMaal(f.nokkel, w, ruteHoyde)
                        else FeltInnhold(f, w, apne)
                        // Knappene i hjørnene mens du redigerer.
                        if (redigerer) {
                            Box(Modifier.align(Alignment.TopStart).offset((-8).dp, (-14).dp).size(28.dp).tonalFlate(CircleShape)
                                .background(Color.Black.copy(alpha = 0.35f), CircleShape).trykk { endre(f.nokkel) { it.copy(skjult = true) } },
                                contentAlignment = Alignment.Center) { GlyfIkon(Glyf.MINUS, 13.dp) }
                            if (FeltLager.kanEndreStorrelse(f.nokkel)) {
                                Box(Modifier.align(Alignment.TopEnd).offset(8.dp, (-14).dp).height(28.dp).tonalFlate(CircleShape)
                                    .background(Color.Black.copy(alpha = 0.35f), CircleShape).trykk { endre(f.nokkel) { it.copy(bred = !it.bred) } }
                                    .padding(horizontal = 11.dp), contentAlignment = Alignment.Center) {
                                    Text(if (f.bred) "1×2" else "1×1", style = sora(13.sp, FontWeight.SemiBold))
                                }
                            }
                            if (f.nokkel in ToppKort.nokler) {
                                Row(Modifier.align(Alignment.TopEnd).offset(6.dp, (-14).dp).height(30.dp).tonalFlate(CircleShape)
                                    .background(Color.Black.copy(alpha = 0.35f), CircleShape).trykk { ToppKort.tilToppen(f.nokkel) }
                                    .padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    GlyfIkon(Glyf.TIL_TOPPEN, 13.dp)
                                    Text("Øverst", style = sora(13.sp, FontWeight.SemiBold))
                                }
                            }
                        }
                    }
                }
                if (rad.size == 1 && !bredRad) Spacer(Modifier.weight(1f))
            }
        }
        AnimatedVisibility(redigerer && skjulte.isNotEmpty(), enter = fadeIn(), exit = fadeOut()) {
            Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                KortTittel(Glyf.SKJUL, "Skjulte felt")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (f in skjulte) Row(
                        Modifier.height(36.dp).background(Color.White.copy(alpha = 0.1f), CircleShape).clip(CircleShape)
                            .trykk { endre(f.nokkel) { it.copy(skjult = false) } }.padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(Modifier.size(15.dp).background(T.gronn, CircleShape), contentAlignment = Alignment.Center) { GlyfIkon(Glyf.PLUSS, 9.dp, Color.Black) }
                        Text(FeltLager.navn(f.nokkel), style = sora(15.sp, FontWeight.SemiBold))
                    }
                }
            }
        }
    }
}

@Composable
private fun FeltInnhold(f: FeltOppsett, w: Vaer, apne: (String) -> Unit) {
    when (f.nokkel) {
        "kart" -> RadarKort(w)
        "vind" -> if (f.bred) VindStor(w) else Felt(Glyf.VIND, "Vind") {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { Kompass(w.wind, w.windDir, Modifier.size(112.dp)) }
            FeltTekst("Kast ${F.vind(w.gust)} ${F.vindEnhet}" + (w.windDir?.let { " · fra " + F.retningOrd(it) } ?: ""))
        }
        "maane" -> MaaneFelt(w, f.bred)
        "sol" -> SolFelt(w)
        "uv" -> UvFelt(w)
        "foles" -> FolesFelt(w)
        "snitt" -> SnittFelt(w)
        "nedbor" -> NedborFelt(w)
        "sikt" -> SiktFelt(w)
        "fukt" -> FuktFelt(w)
        "trykk" -> TrykkFelt(w)
        "luft" -> Felt(Glyf.LUFT, "Luftkvalitet") { LuftInnhold(w) }
        // «Badetemperatur» får ikke plass i et 1×1-felt, så feltet heter «Bading» (arket heter Badetemperatur).
        "bad" -> Felt(Glyf.BOLGER, "Bading") { BadInnhold(w) }
        "sammenlign" -> if (f.bred) SammenlignKort(w) else Felt(Glyf.GRAF, "MET og ECMWF") { SammenlignInnhold(w) }
        "farevarsel" -> if (Ekstra.aktive(w.lat, w.lon).isEmpty()) ToppKortTom(Glyf.VARSEL, "Farevarsler", "Vises når MET har farevarsler for stedet.")
            else FarevarselKort(w) { id -> apne("farevarsel:$id") }
        "naanedbor" -> if (NaaNedbor.relevant(w)) NaaNedborKort(w)
            else ToppKortTom(Glyf.PARAPLY, "Nedbør den neste timen", "Vises når det regner, snør eller nedbør er på vei.")
    }
}

/** Tonale målefelt med egne former og farger, uten å endre lagrede feltvalg. */
@Composable
fun Felt(ikon: Glyf, tittel: String, modifier: Modifier = Modifier, innhold: @Composable ColumnScope.() -> Unit) {
    val (tone, form) = when (ikon) {
        Glyf.VIND -> T.kortMork to RoundedCornerShape(topStart = 44.dp, topEnd = 20.dp, bottomEnd = 44.dp, bottomStart = 20.dp)
        Glyf.UV -> T.uvTone to RoundedCornerShape(topStart = 20.dp, topEnd = 44.dp, bottomEnd = 20.dp, bottomStart = 44.dp)
        Glyf.OYE -> T.kortMork to RoundedCornerShape(48.dp)
        Glyf.TRYKK -> T.kortMork to RoundedCornerShape(topStart = 44.dp, topEnd = 44.dp, bottomEnd = 24.dp, bottomStart = 24.dp)
        Glyf.SOL_OPP, Glyf.SOL_NED -> T.solTone to RoundedCornerShape(topStart = 34.dp, topEnd = 34.dp, bottomEnd = 20.dp, bottomStart = 20.dp)
        Glyf.DRAAPE -> (if (tittel == "Fuktighet") T.fuktTone else T.skyTone) to RoundedCornerShape(28.dp)
        Glyf.MAANE -> T.skyTone to RoundedCornerShape(36.dp)
        Glyf.LUFT -> T.fuktTone to RoundedCornerShape(28.dp)
        else -> T.kort to RoundedCornerShape(28.dp)
    }
    Column(modifier.fillMaxWidth().fillMaxHeight().heightIn(min = 196.dp).kort(tone = tone, form = form).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        KortTittel(ikon, tittel, if (tittel == "Fuktighet") T.fuktLys else feltAksent(ikon))
        innhold()
    }
}

@Composable
private fun TabellLinje(navn: String, verdi: String) {
    Row(Modifier.fillMaxWidth().heightIn(min = 40.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(navn, style = sora(17.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f), maxLines = 1)
        Text(verdi, style = sora(17.sp, farge = Color.White.copy(alpha = 0.6f)), maxLines = 1)
    }
}

@Composable
private fun Strek() = Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.14f)))

/** Nedbørskartet som felt: ikke interaktivt, trykk åpner kartet. */
@Composable
private fun RadarKort(w: Vaer) {
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        KortTittel(Glyf.PARAPLY, "Nedbørskart")
        Box(Modifier.fillMaxWidth().height(300.dp).clip(RoundedCornerShape(14.dp))) {
            KartFlate(w.lat ?: 59.91, w.lon ?: 10.75, startZoom = 6.5, interaktiv = false, lag = KartLag.NEDBOR, steg = 0.0, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun VindStor(w: Vaer) {
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        KortTittel(Glyf.VIND, "Vind")
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f)) {
                TabellLinje("Vind", F.vind(w.wind) + " " + F.vindEnhet)
                Strek()
                TabellLinje("Vindkast", F.vind(w.gust) + " " + F.vindEnhet)
                Strek()
                TabellLinje("Retning", w.windDir?.let { "${it.roundToInt()}° ${F.retning(it)}" } ?: "–")
            }
            Kompass(w.wind, w.windDir, Modifier.size(128.dp))
        }
    }
}

/** Kompasset: 180 streker, N Ø S V, pila der vinden blåser og farten i midten (TVKompass). */
@Composable
fun Kompass(fart: Double, retning: Double?, modifier: Modifier) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension / 2
            val c = center
            drawCircle(T.vindTone, r * 0.70f, c)
            drawCircle(T.vindLys.copy(alpha = 0.20f), r - 2.dp.toPx(), c, style = Stroke(2.dp.toPx()))
            for (i in 0 until 24) {
                val v = i * 2.0 * PI / 24
                val lang = i % 6 == 0
                val a = r - (if (lang) 10.dp.toPx() else 5.dp.toPx())
                drawLine(T.vindLys.copy(alpha = if (lang) 0.9f else 0.4f),
                    Offset(c.x + (sin(v) * a).toFloat(), c.y - (cos(v) * a).toFloat()),
                    Offset(c.x + (sin(v) * r).toFloat(), c.y - (cos(v) * r).toFloat()), if (lang) 1.4.dp.toPx() else 0.8.dp.toPx())
            }
            if (retning != null) {
                rotate((retning + 180).toFloat(), c) {
                    // Pila (18 × 112, peker opp): hale med prikk nederst, spiss øverst.
                    val b = 18.dp.toPx(); val h = 112.dp.toPx() * (size.minDimension / 128.dp.toPx()).coerceAtMost(1f)
                    val l = c.x - b / 2; val t = c.y - h / 2; val bunn = c.y + h / 2
                    val st = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    val p = Path().apply {
                        moveTo(c.x, bunn); lineTo(c.x, bunn - h * 0.32f)
                        moveTo(c.x, t + h * 0.32f); lineTo(c.x, t)
                        moveTo(l, t + 9.dp.toPx()); lineTo(c.x, t); lineTo(l + b, t + 9.dp.toPx())
                    }
                    drawPath(p, Color.White, style = st)
                    drawCircle(Color.White, 3.dp.toPx(), Offset(c.x, bunn - 3.dp.toPx()), style = st)
                }
            }
        }
        val skala = 1f
        listOf("N", "Ø", "S", "V").forEachIndexed { i, t ->
            Text(t, style = sora(12.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f)),
                modifier = Modifier.offset((sin(i * PI / 2) * 45 * skala).dp, (-cos(i * PI / 2) * 45 * skala).dp))
        }
        Column(Modifier.background(T.vindTone, CircleShape).padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(F.vind(fart), style = sora(29.sp, FontWeight.SemiBold, T.vindLys).copy(lineHeight = 31.sp))
            Text(F.vindEnhet, style = sora(12.sp, FontWeight.SemiBold).copy(lineHeight = 13.sp))
        }
    }
}

@Composable
private fun MaaneFelt(w: Vaer, bred: Boolean) {
    val nu = System.currentTimeMillis()
    val (fase, belyst) = remember(nu / 600_000) { Astro.maaneFase(nu) }
    val tilFull = remember(nu / 3_600_000) { Astro.dagerTilFullmaane(nu) }
    if (!bred) {
        Felt(Glyf.MAANE, Astro.faseNavn(fase)) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { MaaneFase(fase, Modifier.size(84.dp)) }
            FeltTekst("Belysning ${(belyst * 100).roundToInt()} %. Fullmåne om $tilFull dager.")
        }
        return
    }
    val lat = w.lat ?: 59.91
    val lon = w.lon ?: 10.75
    val dag = naa().toLocalDate().atStartOfDay(OSLO).toInstant().toEpochMilli()
    val (opp, ned) = remember(dag, lat, lon) { Astro.maane(dag, lat, lon) }
    val visOpp = opp?.let { it > nu } ?: false
    fun klokke(ms: Long?) = ms?.let { F.klokke(java.time.Instant.ofEpochMilli(it).atZone(OSLO)) } ?: "–"
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        KortTittel(Glyf.MAANE, Astro.faseNavn(fase))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f)) {
                TabellLinje("Belysning", "${(belyst * 100).roundToInt()} %")
                Strek()
                TabellLinje(if (visOpp) "Måneoppgang" else "Månenedgang", klokke(if (visOpp) opp else (ned ?: opp)))
                Strek()
                TabellLinje("Neste fullmåne", "$tilFull dager")
            }
            MaaneFase(fase, Modifier.size(120.dp))
        }
    }
}

/** Månen med riktig fase (0 = ny, 0,5 = full). */
@Composable
fun MaaneFase(fase: Double, modifier: Modifier) {
    Canvas(modifier) {
        val r = size.minDimension / 2
        val c = center
        drawCircle(Color.White.copy(alpha = 0.14f), r, c)
        val belyst = (1 - cos(2 * PI * fase)) / 2
        if (belyst < 0.01) return@Canvas
        val voksende = fase < 0.5
        val k = (cos(2 * PI * fase)).toFloat()
        val p = Path()
        val steg = 48
        for (i in 0..steg) {
            val v = -PI / 2 + PI * i / steg
            val x = (cos(v) * r).toFloat() * (if (voksende) 1 else -1)
            val y = (sin(v) * r).toFloat()
            if (i == 0) p.moveTo(c.x + x, c.y + y) else p.lineTo(c.x + x, c.y + y)
        }
        for (i in steg downTo 0) {
            val v = -PI / 2 + PI * i / steg
            val x = (cos(v) * r).toFloat() * k * (if (voksende) 1 else -1)
            val y = (sin(v) * r).toFloat()
            p.lineTo(c.x + x, c.y + y)
        }
        p.close()
        drawPath(p, Brush.radialGradient(listOf(Color(0xFFFFF6DA), Color(0xFFE6DCC0)), c, r))
    }
}

@Composable
private fun SolFelt(w: Vaer) {
    val nu = naa()
    val opp = w.oppgang
    val ned = w.nedgang
    val visNed = opp?.let { !nu.isBefore(it) } ?: true
    Felt(if (visNed) Glyf.SOL_NED else Glyf.SOL_OPP, if (visNed) "Solnedgang" else "Soloppgang") {
        SolBue(opp, ned, Modifier.fillMaxWidth().height(60.dp))
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GlyfIkon(Glyf.SOL_OPP, 15.dp, T.gullLys)
                Text(F.klokke(opp), style = sora(19.sp, FontWeight.SemiBold, if (!visNed) T.gullLys else Color.White))
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GlyfIkon(Glyf.SOL_NED, 15.dp, T.gullLys)
                Text(F.klokke(ned), style = sora(19.sp, FontWeight.SemiBold, if (visNed) T.gullLys else Color.White))
            }
        }
    }
}

/** Sola som en bue over horisonten, med prikken der sola er nå. */
@Composable
fun SolBue(opp: java.time.ZonedDateTime?, ned: java.time.ZonedDateTime?, modifier: Modifier) {
    Canvas(modifier) {
        val hz = size.height * 0.62f
        val p = Path()
        for (i in 0..60) {
            val x = size.width * i / 60
            val y = hz - (sin(2 * PI * (i / 60.0 - 0.25)) * hz * 0.9).toFloat()
            if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
        }
        val dagslys = Path().apply {
            moveTo(size.width * 0.25f, hz)
            for (i in 15..45) {
                val x = size.width * i / 60
                val y = hz - (sin(2 * PI * (i / 60.0 - 0.25)) * hz * 0.9).toFloat()
                lineTo(x, y)
            }
            close()
        }
        if (opp != null && ned != null) drawPath(dagslys, T.gullLys.copy(alpha = 0.55f))
        drawPath(p, T.gullLys.copy(alpha = 0.75f), style = Stroke(2.dp.toPx()))
        drawLine(Color.White.copy(alpha = 0.4f), Offset(0f, hz), Offset(size.width, hz), 1.dp.toPx())
        if (opp != null && ned != null) {
            val nu = naa()
            val dag = java.time.Duration.between(opp, ned).seconds.toDouble().coerceAtLeast(1.0)
            // Bølgen går fra midnatt til midnatt: soloppgang ved 0,25 og solnedgang ved 0,75.
            val fra = java.time.Duration.between(opp, nu).seconds / dag
            val x = (0.25 + 0.5 * fra).coerceIn(0.0, 1.0)
            val y = hz - (sin(2 * PI * (x - 0.25)) * hz * 0.9).toFloat()
            drawCircle(Color.White, 5.dp.toPx(), Offset((size.width * x).toFloat(), y))
        }
    }
}

@Composable
private fun UvFelt(w: Vaer) = Felt(Glyf.UV, "UV-indeks") {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("${w.uv.roundToInt()}", style = sora(34.sp, FontWeight.SemiBold, T.uvLys))
        Text(F.uvNiva(w.uv), style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
    }
    val farger = listOf(T.gronn, T.gullLys, T.varm, T.rod, T.lilla)
    val aktiv = when { w.uv < 3 -> 0; w.uv < 6 -> 1; w.uv < 8 -> 2; w.uv < 11 -> 3; else -> 4 }
    Canvas(Modifier.fillMaxWidth().height(26.dp)) {
        val gap = 4.dp.toPx()
        val del = ((size.width - 4 * gap) / 5).coerceAtLeast(0f)
        farger.forEachIndexed { i, farge ->
            val h = if (i == aktiv) size.height else size.height * 0.52f
            val x = i * (del + gap)
            drawRoundRect(farge.copy(alpha = if (i == aktiv) 1f else 0.45f),
                Offset(x, (size.height - h) / 2), Size(del, h), CornerRadius(minOf(del, h) / 2))
            if (i == aktiv) drawCircle(T.kortMork, 3.dp.toPx(), Offset(x + del / 2, size.height / 2))
        }
    }
    val maks = w.dager.firstOrNull()?.uvMax ?: 0.0
    FeltTekst(if (maks < 3) "Lav resten av dagen." else "Høyest ${maks.roundToInt()} i dag. Bruk solkrem.")
}

@Composable
private fun FolesFelt(w: Vaer) = Felt(Glyf.TERMOMETER, "Føles som") {
    val d = w.feels - w.temp
    StorVerdi(F.grad(w.feels), farge = if (d < 0) T.kald else T.gullLys)
    Row(Modifier.fillMaxWidth().background(T.kontroll, RoundedCornerShape(18.dp)).padding(8.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text("Faktisk", style = sora(12.sp, farge = T.dempet))
        Text(F.grad(w.temp), style = sora(16.sp, FontWeight.SemiBold))
    }
    Spacer(Modifier.weight(1f))
    FeltTekst(when {
        abs(d) < 1.5 -> "Omtrent som den faktiske temperaturen."
        d < 0 && w.wind > 3 -> "Vinden gjør at det føles kaldere."
        d < 0 -> "Føles kaldere enn det er."
        (w.humidity ?: 0.0) > 70 -> "Fuktigheten gjør at det føles varmere."
        else -> "Føles varmere enn det er."
    })
}

@Composable
private fun SnittFelt(w: Vaer) = Felt(Glyf.GRAF, "Gjennomsnitt") {
    val snitt = w.snittHoy
    val hi = w.hi
    if (snitt == null || hi == null) { StorVerdi("–"); return@Felt }
    val d = hi - snitt
    StorVerdi(F.gradForskjell(d))
    FeltTekst(if (abs(d) < 1) "Dagens høyeste er omtrent som snittet for dagene rundt." else
        "Dagens høyeste er ${if (d > 0) "over" else "under"} snittet for dagene rundt.")
    Spacer(Modifier.weight(1f))
    Row { Text("I dag", style = sora(13.sp, farge = T.dempet), modifier = Modifier.weight(1f)); Text("H:${F.grad(hi)}", style = sora(13.sp, FontWeight.SemiBold)) }
    Row { Text("Snitt", style = sora(13.sp, farge = T.dempet), modifier = Modifier.weight(1f)); Text("H:${F.grad(snitt)}", style = sora(13.sp, FontWeight.SemiBold)) }
}

@Composable
private fun NedborFelt(w: Vaer) = Felt(Glyf.DRAAPE, "Nedbør") {
    val (regn, sno) = w.sisteDogn
    val (nRegn, nSno) = w.nesteDogn
    StorVerdi(if (sno > regn) F.cm(sno) else F.mm(regn))
    Text("Siste 24 t", style = sora(14.sp, FontWeight.SemiBold, T.dempet))
    Canvas(Modifier.fillMaxWidth().height(28.dp)) {
        val maxMm = maxOf(regn + sno, nRegn + nSno, 0.1)
        val rader = listOf(regn + sno, nRegn + nSno)
        rader.forEachIndexed { i, mm ->
            val h = 9.dp.toPx()
            val y = i * (h + 5.dp.toPx())
            drawRoundRect(T.regnBla.copy(alpha = 0.14f), Offset(0f, y), Size(size.width, h), CornerRadius(h / 2))
            if (mm > 0) drawRoundRect(if (i == 0) T.regnBla else T.kald,
                Offset(0f, y), Size((mm / maxMm).toFloat() * size.width, h), CornerRadius(h / 2))
        }
    }
    Text("Siste / neste døgn", style = sora(11.sp, farge = T.dempet))
    Spacer(Modifier.weight(1f))
    FeltTekst(when {
        nRegn + nSno < 0.1 -> "Ingen nedbør ventet de neste 24 timene."
        nSno > nRegn -> "${F.cm(nSno)} snø ventet neste 24 t."
        else -> "${F.mm(nRegn)} ventet neste 24 t."
    })
}

@Composable
private fun SiktFelt(w: Vaer) = Felt(Glyf.OYE, "Sikt") {
    val km = w.visibility?.let { if (it > 200) it / 1000 else it }
    Box(Modifier.fillMaxWidth().heightIn(min = 92.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension / 2
            drawCircle(T.vindTone, r, center)
            drawCircle(T.vindLys.copy(alpha = 0.35f), r * 0.84f, center, style = Stroke(2.dp.toPx()))
            if (km != null) {
                val andel = (km / 20.0).toFloat().coerceIn(0f, 1f)
                drawArc(T.vindLys, -90f, andel * 360f, false, Offset(center.x - r * 0.84f, center.y - r * 0.84f),
                    Size(r * 1.68f, r * 1.68f), style = Stroke(5.dp.toPx(), cap = StrokeCap.Round))
            }
        }
        Text(km?.let { F.sikt(it) } ?: "–", style = sora(23.sp, FontWeight.SemiBold, T.vindLys), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
    Spacer(Modifier.weight(1f))
    FeltTekst(km?.let { F.siktTekst(it) } ?: "Sikten er ikke kjent.")
}

@Composable
private fun FuktFelt(w: Vaer) = Felt(Glyf.DRAAPE, "Fuktighet") {
    val f = w.humidity
    Box(Modifier.fillMaxWidth().heightIn(min = 90.dp).clip(RoundedCornerShape(24.dp)).background(T.kortMork),
        contentAlignment = Alignment.Center) {
        if (f != null) Canvas(Modifier.matchParentSize()) {
            val andel = (f / 100).toFloat().coerceIn(0f, 1f)
            if (andel > 0) {
                val y = size.height * (1 - andel)
                val b = minOf(6.dp.toPx(), y, size.height - y)
                val flate = Path().apply {
                    moveTo(0f, y)
                    quadraticTo(size.width * 0.25f, y - b, size.width * 0.5f, y)
                    quadraticTo(size.width * 0.75f, y + b, size.width, y)
                    lineTo(size.width, size.height); lineTo(0f, size.height); close()
                }
                drawPath(flate, T.fuktLys.copy(alpha = 0.30f))
            }
        }
        Text(f?.let { F.prosent(it) } ?: "–", style = sora(32.sp, FontWeight.SemiBold, T.fuktLys),
            modifier = Modifier.padding(vertical = 18.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
    Spacer(Modifier.weight(1f))
    val dugg = w.dew ?: f?.let { F.duggpunkt(w.temp, it) }
    FeltTekst(dugg?.let { "Duggpunktet er ${F.grad(it)} nå." } ?: "")
}

@Composable
private fun TrykkFelt(w: Vaer) = Felt(Glyf.TRYKK, "Lufttrykk") {
    Box(Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
        val p = w.pressure
        Canvas(Modifier.size(112.dp)) {
            val r = size.minDimension / 2 - 7.dp.toPx()
            drawArc(T.kald.copy(alpha = 0.18f), 135f, 270f, false, Offset(center.x - r, center.y - r), Size(r * 2, r * 2),
                style = Stroke(6.dp.toPx(), cap = StrokeCap.Round))
            if (p != null) {
                val k = ((p - 960) / 90).coerceIn(0.0, 1.0)
                drawArc(T.kald, 135f, (270 * k).toFloat(), false, Offset(center.x - r, center.y - r), Size(r * 2, r * 2),
                    style = Stroke(6.dp.toPx(), cap = StrokeCap.Round))
                val v = (135 + 270 * k) * PI / 180
                drawCircle(Color.White, 5.dp.toPx(), Offset(center.x + (cos(v) * r).toFloat(), center.y + (sin(v) * r).toFloat()))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(when (w.pressureTrend) { "rising" -> "↑"; "falling" -> "↓"; else -> if (p == null) "–" else "=" }, style = sora(14.sp, FontWeight.SemiBold))
            Text(p?.roundToInt()?.toString() ?: "–", style = sora(26.sp, FontWeight.SemiBold, T.kald))
            Text("hPa", style = sora(12.sp, farge = T.dempet))
        }
    }
    Text(when (w.pressureTrend) { "rising" -> "Stigende"; "falling" -> "Synkende"; else -> if (w.pressure == null) "Ukjent" else "Stabilt" },
        style = sora(13.sp, farge = T.dempet))
}

/** MET mot ECMWF som 1×2-felt: enigheten og makstemperaturen for sju dager. */
@Composable
private fun SammenlignKort(w: Vaer) {
    val s = w.sammenligning
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        KortTittel(Glyf.GRAF, "MET og ECMWF")
        if (s == null || s.dager.isEmpty()) {
            Text(s?.feil ?: if (s == null) "Henter …" else "ECMWF svarte ikke.", style = sora(15.sp, farge = T.dempet))
            return@Column
        }
        val enighet = when (s.enighet) { "good" -> "God enighet"; "mid" -> "Middels enighet"; "bad" -> "Lite enighet"; else -> "Enighet" }
        val farge = when (s.enighet) { "good" -> T.gronn; "mid" -> T.gullLys; "bad" -> T.rod; else -> Color.White }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(10.dp).background(farge, CircleShape))
            Text(enighet, style = sora(18.sp, FontWeight.SemiBold))
            s.snittAvvik?.let { Text("· snitt ${F.f1(it)}° avvik", style = sora(14.sp, farge = T.dempet)) }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            s.dager.take(7).forEach { d ->
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(F.kortDag(d.date, w.iDag).take(5), style = sora(11.sp, FontWeight.SemiBold, T.dempet))
                    Text(d.metMaks?.let { F.grad(it) } ?: "–", style = sora(14.sp, FontWeight.SemiBold, Color(0xFF7FD6F5)))
                    Text(d.ecMaks?.let { F.grad(it) } ?: "–", style = sora(14.sp, FontWeight.SemiBold, Color(0xFFFFB27A)))
                }
            }
        }
        Text("Øverst MET Norway, under ECMWF (Open-Meteo). Makstemperatur per dag.", style = sora(12.sp, farge = T.svak))
    }
}
