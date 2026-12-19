package no.kristo.skjold.torden.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.R
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesDato
import no.kristo.skjold.torden.data.naa
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.ln
import kotlin.math.roundToInt

/* ---------------- Skjold Torden: farger, skrift og flater ----------------
   Skjold-merkevaren: Sora og IBM Plex Mono, Skjold-gull (#D9A441 / #F0C46A) som aksent og #0B0B0C som bunn. Appen er
   alltid mørk. Himmelen bak skifter med været. Android bruker fylte, tonale Material 3-flater og Skjolds egne farger over den levende himmelen. */

object T {
    val bunn = Color(0xFF0B0B0C)
    val gull = Color(0xFFD9A441)
    val gullLys = Color(0xFFF0C46A)
    val paGull = Color(0xFF16130C)
    val ark = Color(0xFF1C1C1F)
    val kort = Color(0xFF171D25)
    val kontroll = Color(0xFF303A45)
    val skyTone = Color(0xFF243144)
    val vindTone = Color(0xFF183837)
    val solTone = Color(0xFF392F22)
    val fuktTone = Color(0xFF20352D)
    val uvTone = Color(0xFF352A42)
    val vindLys = Color(0xFF9EE4D9)
    val uvLys = Color(0xFFE0C6FF)
    val fuktLys = Color(0xFFC0E5B5)
    val kortMork = Color(0xFF14171C)
    val fareTone = Color(0xFF442B28)
    val dempet = Color.White.copy(alpha = 0.68f)
    val svak = Color.White.copy(alpha = 0.45f)
    val linje = Color.White.copy(alpha = 0.12f)
    val kald = Color(0xFF8DB8FF)
    val varm = Color(0xFFF5A26B)
    val rod = Color(0xFFFF6B5E)
    val gronn = Color(0xFF4FC58A)
    val indigo = Color(0xFF4B4BD6)
    val regnBla = Color(0xFF5EC8F2)
    val vindTurkis = Color(0xFF2FC1D3)
    val lilla = Color(0xFFA77BF3)
}

val Sora = FontFamily(Font(R.font.sora_regular, FontWeight.Normal), Font(R.font.sora_semibold, FontWeight.SemiBold))
val PlexMono = FontFamily(Font(R.font.ibm_plex_mono_regular, FontWeight.Normal))

fun sora(storrelse: TextUnit, vekt: FontWeight = FontWeight.Normal, farge: Color = Color.White) =
    TextStyle(fontFamily = Sora, fontWeight = vekt, fontSize = storrelse, color = farge)

fun mono(storrelse: TextUnit, farge: Color = Color.White) = TextStyle(fontFamily = PlexMono, fontSize = storrelse, color = farge)

@Composable
fun TordenTema(innhold: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = T.gull, onPrimary = T.paGull, secondary = T.gullLys, background = T.bunn, surface = T.ark,
            onSurface = Color.White, onBackground = Color.White, surfaceVariant = T.kontroll, error = T.rod,
            primaryContainer = T.gullLys, onPrimaryContainer = T.paGull,
            secondaryContainer = T.kontroll, onSecondaryContainer = Color.White,
            surfaceContainerHigh = T.kontroll, surfaceContainerHighest = T.skyTone,
        ),
        typography = MaterialTheme.typography.let { t ->
            t.copy(
                bodyLarge = t.bodyLarge.copy(fontFamily = Sora), bodyMedium = t.bodyMedium.copy(fontFamily = Sora),
                bodySmall = t.bodySmall.copy(fontFamily = Sora), titleLarge = t.titleLarge.copy(fontFamily = Sora),
                titleMedium = t.titleMedium.copy(fontFamily = Sora), labelLarge = t.labelLarge.copy(fontFamily = Sora),
                labelMedium = t.labelMedium.copy(fontFamily = Sora), headlineMedium = t.headlineMedium.copy(fontFamily = Sora),
            )
        },
        content = innhold,
    )
}

/** Fylte tonale flater over værbakgrunnen, uten emulert glass eller kanter. */
fun Modifier.tonalFlate(form: Shape = CircleShape, tonet: Color? = null): Modifier =
    this.clip(form).background(tonet ?: T.kontroll, form)

/** Seksjon i et ark: en rolig fylt flate. */
fun Modifier.seksjon(radius: Dp = 20.dp): Modifier {
    val f = RoundedCornerShape(radius)
    return this.clip(f).background(T.kort, f)
}

/** Androids krusning gir respons ved berøring og tastatur. */
@Composable
fun Modifier.trykk(handling: () -> Unit): Modifier {
    return this.clickable(onClick = handling)
}

/** Hold inne (0,45 s, som på iOS). */
@Composable
fun Modifier.trykkLenge(handling: () -> Unit): Modifier =
    this.pointerInput(handling) { detectTapGestures(onLongPress = { handling() }) }

/** Tonal Material-knapp med et ikon og minst 48 dp trefflate. */
@Composable
fun TonalKnapp(storrelse: Dp = 46.dp, beskrivelse: String, handling: () -> Unit, ikon: @Composable () -> Unit) {
    FilledTonalIconButton(
        onClick = handling,
        modifier = Modifier.size(maxOf(48.dp, storrelse)).semantics { contentDescription = beskrivelse },
        colors = IconButtonDefaults.filledTonalIconButtonColors(containerColor = T.kontroll, contentColor = Color.White),
    ) { ikon() }
}

/** Skjold-gull som flate (hovedknappene). */
val gullFlate = Brush.verticalGradient(listOf(T.gullLys, T.gull))

/* ---------------- formatering (som TVF i iOS-appen) ---------------- */

object F {
    private val nb = Locale.forLanguageTag("nb-NO")

    fun temp(c: Double): Double = if (Torden.fahrenheit) c * 9 / 5 + 32 else c

    /** «-2°». */
    fun grad(c: Double): String = "${temp(c).roundToInt()}°"

    fun gradValgfri(c: Double?): String = c?.let { grad(it) } ?: "–"

    /** Forskjell i grader (uten å legge til 32 for °F). */
    fun gradForskjell(c: Double): String {
        val n = (if (Torden.fahrenheit) c * 9 / 5 else c).roundToInt()
        return if (n > 0) "+$n°" else "$n°"
    }

    val tempEnhet: String get() = if (Torden.fahrenheit) "°F" else "°C"

    fun vindVerdi(ms: Double): Double = if (Torden.kmt) ms * 3.6 else ms
    fun vind(ms: Double): String = "${vindVerdi(ms).roundToInt()}"
    val vindEnhet: String get() = if (Torden.kmt) "km/t" else "m/s"

    /** Ett desimal med komma, uten «,0». */
    fun f1(v: Double): String {
        val r = Math.round(v * 10) / 10.0
        return if (r == Math.floor(r)) "${r.toLong()}" else String.format(nb, "%.1f", r)
    }

    /** «1,5 mm» / «<1 mm». */
    fun mm(v: Double): String = if (v > 0 && v < 0.95) "<1 mm" else f1(v) + " mm"

    /** Snø i cm (1 mm vann gir omtrent 1 cm snø). */
    fun cm(mmVann: Double): String = if (mmVann > 0 && mmVann < 0.95) "<1 cm" else f1(mmVann) + " cm"

    fun prosent(v: Double): String = "${v.roundToInt()} %"

    private val d16 = listOf("N", "NNØ", "NØ", "ØNØ", "Ø", "ØSØ", "SØ", "SSØ", "S", "SSV", "SV", "VSV", "V", "VNV", "NV", "NNV")

    /** Kompassretning (der vinden kommer fra), «V». */
    fun retning(grader: Double): String = d16[((((grader % 360) + 360) % 360) / 22.5).roundToInt() % 16]

    /** «vest». */
    fun retningOrd(grader: Double): String {
        val ord = listOf("nord", "nordøst", "øst", "sørøst", "sør", "sørvest", "vest", "nordvest")
        return ord[((((grader % 360) + 360) % 360) / 45).roundToInt() % 8]
    }

    /** Duggpunktet (Magnus-formelen). */
    fun duggpunkt(temp: Double, fukt: Double): Double {
        val rh = fukt.coerceIn(1.0, 100.0)
        val g = ln(rh / 100) + 17.62 * temp / (243.12 + temp)
        return 243.12 * g / (17.62 - g)
    }

    fun uvNiva(x: Double): String = when {
        x < 3 -> "Lav"
        x < 6 -> "Moderat"
        x < 8 -> "Høy"
        x < 11 -> "Svært høy"
        else -> "Ekstrem"
    }

    fun siktTekst(km: Double): String = when {
        km < 1 -> "Tett tåke gir dårlig sikt."
        km < 4 -> "Dis eller tåke gjør sikten kortere."
        km < 10 -> "Grei sikt."
        km < 20 -> "God sikt."
        else -> "Svært god sikt."
    }

    fun sikt(km: Double): String = if (km < 1) "${(km * 1000).roundToInt()} m" else f1(if (km < 10) km else Math.round(km).toDouble()) + " km"

    fun beaufort(ms: Double): Int {
        val grenser = listOf(0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7)
        grenser.forEachIndexed { i, g -> if (ms < g) return i }
        return 12
    }

    val beaufortNavn = listOf("Stille", "Flau vind", "Svak vind", "Lett bris", "Laber bris", "Frisk bris", "Liten kuling",
        "Stiv kuling", "Sterk kuling", "Liten storm", "Full storm", "Sterk storm", "Orkan")

    /** WMO-koden med norsk tekst (som serveren). */
    fun beskrivelse(code: Int): String = when (code) {
        0 -> "Klart"; 1 -> "Stort sett klart"; 2 -> "Delvis skyet"; 3 -> "Skyet"; 45 -> "Tåke"; 48 -> "Rimtåke"
        51 -> "Lett duskregn"; 53 -> "Duskregn"; 55 -> "Kraftig duskregn"; 56 -> "Underkjølt duskregn"; 57 -> "Kraftig underkjølt duskregn"
        61 -> "Lett regn"; 63 -> "Regn"; 65 -> "Kraftig regn"; 66 -> "Underkjølt regn"; 67 -> "Kraftig underkjølt regn"
        71 -> "Lett snø"; 73 -> "Snø"; 75 -> "Kraftig snø"; 77 -> "Snøkorn"; 80 -> "Lette regnbyger"; 81 -> "Regnbyger"; 82 -> "Kraftige regnbyger"
        85 -> "Snøbyger"; 86 -> "Kraftige snøbyger"; 95 -> "Tordenvær"; 96 -> "Tordenvær med hagl"; 99 -> "Kraftig tordenvær med hagl"
        else -> "Skyet"
    }

    /* ---- tid ---- */

    fun tekst(t: ZonedDateTime, monster: String): String = t.format(DateTimeFormatter.ofPattern(monster, nb))

    fun klokke(t: ZonedDateTime?): String = t?.let { tekst(it, "HH:mm") } ?: "–"

    /** «Ons» (kort ukedag med stor forbokstav). */
    fun ukedag(dag: String): String {
        val d = lesDato(dag) ?: return dag
        val s = d.format(DateTimeFormatter.ofPattern("EEE", nb)).trimEnd('.')
        return s.replaceFirstChar { it.uppercase() }
    }

    /** «I dag», ellers «Ons». */
    fun kortDag(dag: String, iDag: String): String = if (dag == iDag) "I dag" else ukedag(dag)

    /** «Onsdag 16. desember 2026». */
    fun langDato(dag: String): String {
        val d = lesDato(dag) ?: return dag
        return d.format(DateTimeFormatter.ofPattern("EEEE d. MMMM yyyy", nb)).replaceFirstChar { it.uppercase() }
    }

    /** «16. des.». */
    fun kortDato(dag: String): String {
        val d = lesDato(dag) ?: return dag
        return d.format(DateTimeFormatter.ofPattern("d. MMM", nb))
    }

    fun varighet(minutter: Int): String {
        val m = maxOf(0, minutter)
        return if (m < 60) "$m min" else "${m / 60} t ${m % 60} min"
    }

    fun klokkeNaa(): String = tekst(naa(), "HH:mm")
}

/** Fargen på temperaturstolpene: blå når det er kaldt, grønn, gul og oransje når det er varmt. */
object TempFarge {
    private val stopp = listOf(
        -20.0 to Color(0xFF6A8CFF), -5.0 to Color(0xFF5EC8F2), 5.0 to Color(0xFF7ED9B4), 12.0 to Color(0xFFC6E26B),
        20.0 to Color(0xFFF5C84B), 28.0 to Color(0xFFF5934B), 35.0 to Color(0xFFEF5A4B),
    )

    fun farge(c: Double): Color {
        if (c <= stopp[0].first) return stopp[0].second
        for (s in stopp) if (c <= s.first) return s.second
        return stopp.last().second
    }

    fun gradient(lo: Double, hi: Double): Brush = Brush.horizontalGradient((0..4).map { farge(lo + (hi - lo) * it / 4.0) })
}

/** Snø i dag (koden eller kalde timer med nedbør). */
fun Vaer.snoNeste(): Boolean = neste24.any { it.erSno && it.precip > 0 } || code in 71..86

val tittelStil = sora(19.sp, FontWeight.SemiBold)
