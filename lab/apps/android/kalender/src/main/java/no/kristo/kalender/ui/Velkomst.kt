package no.kristo.kalender.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleStartEffect
import kotlinx.coroutines.launch
import no.kristo.kalender.KDark
import no.kristo.kalender.KLight
import no.kristo.kalender.KalVm
import no.kristo.kalender.LocalK
import no.kristo.kalender.Manrope
import no.kristo.kalender.Newsreader
import no.kristo.kalender.PlexMono
import no.kristo.kalender.reduceMotion
import no.kristo.kalender.SkjoldInnlogging
import no.kristo.kalender.skjoldKodeVist
import no.kristo.kalender.InnloggingFeil

/**
 * Velkomst og innlogging for Skjold Kalender, bygget i Compose etter Studio (Skjold-OS/Studio/Velkomst.html og
 * Innlogging.html). Bakgrunnen går helt ut bak statusfeltet og navigasjonsfeltet, og innholdet holder seg innenfor de
 * trygge områdene. «Logg inn med Skjold» parer appen mot Skjold OS (SkjoldInnlogging).
 */

/** Studio-fargene for Kalender-velkomsten. De finnes ikke i tokensettet ennå og er samlet her (som Illustrasjon i KalTheme). */
private object StudioKalender {
    val aksent = Color(0xFFFF826B)
    val aksentDyp = Color(0xFFCD6651)
    val scene = Color(0xFF813D2B)
    val natt = Color(0xFF090B14)
    val lysFlate = Color(0xFFFFFCF8)
    val blekk = Color(0xFF141419)
    val dempetLys = Color(0xFF5B5D6B)
    val dempetMork = Color(0xFFB5BAC6)
    val merkeFlate = Color(0xFF111111)
    val ark = Color(0xFFFFFFFF)
    val arkBlekk = Color(0xFF161728)
    val arkTopp = Color(0xFFB23A2A)
    val gull = Color(0xFFF2C14E)
}


private enum class Ark { Ingen, Velg, Server, Lokal }

@Composable
fun SkjoldVelkomst(vm: KalVm) {
    // Oppstart, velkomst og innlogging følger systemets lyse eller mørke tema.
    val dark = isSystemInDarkTheme()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val paring = remember(vm) { SkjoldInnlogging(vm, scope) }
    val reduser = reduceMotion()
    var ark by rememberSaveable { mutableStateOf(Ark.Ingen) }
    var cloud by rememberSaveable { mutableStateOf(false) }
    val steg = paring.steg
    val starter = steg == SkjoldInnlogging.Steg.Starter
    val parer = steg == SkjoldInnlogging.Steg.Kode || steg == SkjoldInnlogging.Steg.Venter
    var leser by remember { mutableStateOf(false) }
    var hint by remember { mutableStateOf("") }
    val utløpt = vm.lErr?.contains("utløpt") == true
    var aktiv by remember { mutableStateOf(false) }
    var treg by remember(steg) { mutableStateOf(false) }
    LifecycleStartEffect(paring) {
        aktiv = true
        paring.lesDomene(ctx)
        onStopOrDispose { aktiv = false }
    }
    // Behold koden mens brukeren godkjenner i nettleseren.
    LaunchedEffect(steg, aktiv) {
        if (venterPåSkjold(steg, aktiv)) {
            kotlinx.coroutines.delay(20_000)
            treg = true
        }
    }
    LaunchedEffect(paring.feil) { if (paring.feil != null) ark = Ark.Server }
    fun medDomene(neste: () -> Unit) {
        if (leser || starter || parer) return
        leser = true
        hint = ""
        paring.feil = null
        paring.medDomene(ctx) {
            leser = false
            neste()
        }
    }
    fun konto(glemt: Boolean) = medDomene {
        if (!paring.aapneKontoHosSkjold(ctx, glemt)) {
            hint = if (paring.domene(ctx).isBlank()) "Velg serveren din først." else "Kunne ikke åpne nettleseren."
            ark = Ark.Server
        }
    }
    CompositionLocalProvider(LocalK provides if (dark) KDark else KLight) {
        Box(Modifier.fillMaxSize()) {
            Forside(dark, reduser, utløpt, onLoggInn = { hint = ""; ark = Ark.Velg },
                onAndre = { medDomene { ark = Ark.Server } })
            Bunnark(ark == Ark.Velg && !parer, reduser, { if (!leser && !starter) ark = Ark.Ingen }) {
                Arktittel("Logg inn med Skjold", "Godkjenn med en kode i nettleseren på Skjold OS.")
                val klar = !leser && !starter && !parer
                Hovedknapp(if (klar) "Fortsett med kode" else "Venter på Skjold …", klar) {
                    medDomene { if (!paring.fortsett(ctx)) ark = Ark.Server }
                }
                Valg("Finn eller bytt server", klar) { medDomene { ark = Ark.Server } }
                Valg("Passnøkkel", klar) { hint = "Skjold OS støtter ikke passnøkkel her ennå. Velg «Fortsett med kode»." }
                Valg("QR-kode", klar) { hint = "Skjold OS støtter ikke QR-kode her ennå. Du kan bruke QR-kode fra Kalender nedenfor." }
                Valg("Passord og tofaktor", klar) { hint = "Skriv passord og eventuell engangskode hos Skjold OS i nettleseren. Velg «Fortsett med kode»." }
                Feilmelding(hint)
                Text("Konto og passord administreres på forsiden til Skjold OS.", color = LocalK.current.mut)
                Valg("Opprett konto", klar) { konto(false) }
                Valg("Glemt passordet?", klar) { konto(true) }
                Valg("Bruk lokal server", klar) { vm.lErr = null; ark = Ark.Lokal }
                Valg("Logg inn med QR-kode fra Kalender", klar) { vm.k41.phase = "qr" }
                Valg(if (cloud) "Skjul Skjold Cloud" else "Skjold Cloud", klar) {
                    cloud = !cloud
                    if (cloud) vm.k41.sjekkSkjold()
                }
                if (cloud && klar) SkjoldCloudValg(vm)
            }
            Bunnark(ark == Ark.Server && !parer, reduser, { if (!starter) ark = Ark.Ingen }) {
                ServerSteg(
                    paring = paring,
                    hint = hint,
                    start = { adresse -> hint = ""; !starter && paring.loggInnMedSkjold(ctx, adresse) },
                    lokal = { vm.lErr = null; ark = Ark.Lokal },
                )
            }
            Bunnark(ark == Ark.Lokal, reduser, { ark = Ark.Velg }) {
                LokalSteg(vm, paring, tilbake = { ark = Ark.Velg })
            }
            Bunnark(parer, reduser, { paring.avbryt() }) {
                KodeSteg(paring) {
                    hint = "Kunne ikke åpne nettleseren. Sjekk at du har en nettleser installert."
                    ark = Ark.Server
                }
            }
            if (treg) {
                androidx.compose.material3.AlertDialog(
                    onDismissRequest = { treg = false },
                    title = { Text("Venter fortsatt på Skjold") },
                    text = { Text("Ingen bekreftelse etter 20 sekunder. Sjekk nettet og godkjenningen i nettleseren.") },
                    confirmButton = { Tekstknapp("Prøv igjen") {
                        treg = false
                        paring.avbryt()
                        ark = Ark.Server
                    } },
                    dismissButton = { Tekstknapp("Vent videre") { treg = false } },
                )
            }
        }
    }
}

/* ---------------- Forsiden ---------------- */

@Composable
private fun Forside(dark: Boolean, reduser: Boolean, utløpt: Boolean, onLoggInn: () -> Unit, onAndre: () -> Unit) {
    val blekk = if (dark) Color.White else StudioKalender.blekk
    val dempet = if (dark) StudioKalender.dempetMork else StudioKalender.dempetLys
    BoxWithConstraints(
        Modifier.fillMaxSize().background(
            if (dark) Brush.verticalGradient(0f to StudioKalender.natt, .65f to StudioKalender.scene, 1f to StudioKalender.natt)
            else SolidColor(StudioKalender.lysFlate),
        ),
    ) {
        val hoyde = maxHeight
        val scenehoyde = (hoyde * .52f).coerceAtLeast(260.dp)
        // Scenen ligger under statusfeltet. I lyst tema er den en farget flate med avrundet underkant, i mørkt en glød.
        if (dark) {
            Box(Modifier.fillMaxSize().background(Brush.radialGradient(
                listOf(StudioKalender.aksent.copy(alpha = .52f), Color.Transparent),
                center = Offset(constraints.maxWidth * .6f, constraints.maxHeight * .5f),
                radius = constraints.maxWidth * .75f,
            )))
        } else {
            Box(Modifier.fillMaxWidth().height(scenehoyde).clip(RoundedCornerShape(bottomStart = 36.dp, bottomEnd = 36.dp))
                .background(Brush.linearGradient(listOf(StudioKalender.aksent, StudioKalender.aksentDyp))))
        }
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).heightIn(min = hoyde).windowInsetsPadding(WindowInsets.safeDrawing),
            verticalArrangement = Arrangement.SpaceBetween,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Merke()
                }
                Box(Modifier.fillMaxWidth().height(scenehoyde - 96.dp), contentAlignment = Alignment.Center) { Arkbunke(reduser) }
                Column(Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 28.dp)) {
                    Text(
                        "Din dag i balanse", Modifier.semantics { heading() },
                        color = blekk, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = 38.sp, lineHeight = 42.sp, letterSpacing = (-.05).em,
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(if (utløpt) "Innloggingen er utløpt. Logg inn på nytt." else "Se avtaler og del planer med familien.", color = dempet, fontFamily = Manrope, fontWeight = FontWeight.Medium, fontSize = 17.sp, lineHeight = 24.sp)
                }
            }
            Column(Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(horizontal = 24.dp, vertical = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Skyveknapp(dark, reduser, onLoggInn)
                Text(
                    "Finn eller bytt server",
                    Modifier.padding(top = 10.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onAndre).padding(horizontal = 16.dp, vertical = 14.dp),
                    color = blekk, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 15.sp, textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun Merke() {
    Row(
        Modifier.clip(CircleShape).background(StudioKalender.merkeFlate).padding(start = 7.dp, end = 16.dp, top = 6.dp, bottom = 6.dp)
            .semantics(mergeDescendants = true) { contentDescription = "Skjold Kalender" },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Column(Modifier.size(28.dp).clip(RoundedCornerShape(7.dp)).background(StudioKalender.ark), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.fillMaxWidth().height(8.dp).background(StudioKalender.arkTopp))
            Text("19", Modifier.clearAndSetSemantics { }, color = StudioKalender.arkBlekk, fontFamily = Newsreader, fontSize = 15.sp, lineHeight = 18.sp)
        }
        Text("Kalender", Modifier.clearAndSetSemantics { }, color = Color.White, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp, letterSpacing = (-.04).em)
    }
}

/** Arket fra Studio («23 Onsdag» og fire linjer) som duver rolig. Står stille ved redusert bevegelse. */
@Composable
private fun Arkbunke(reduser: Boolean) {
    val duv = if (reduser) 0f else {
        val t = rememberInfiniteTransition(label = "duv")
        val v by t.animateFloat(-1f, 1f, infiniteRepeatable(tween(5000), RepeatMode.Reverse), label = "duv")
        v
    }
    Box(Modifier.size(230.dp, 214.dp).graphicsLayer { translationY = -7.dp.toPx() * duv; rotationZ = -.5f + 3.5f * duv }.clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
        Box(Modifier.size(196.dp, 192.dp).graphicsLayer { rotationZ = 9f }.clip(RoundedCornerShape(18.dp)).background(StudioKalender.aksent.copy(alpha = .24f)))
        Column(Modifier.size(196.dp, 192.dp).graphicsLayer { rotationZ = -8f; shadowElevation = 18.dp.toPx(); shape = RoundedCornerShape(18.dp); clip = true }
            .background(StudioKalender.ark).padding(20.dp)) {
            Text("23   Onsdag", color = StudioKalender.arkBlekk, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = 21.sp, letterSpacing = (-.04).em, maxLines = 1)
            for (bredde in listOf(1f, .77f, 1f, .55f)) {
                Spacer(Modifier.height(14.dp))
                Box(Modifier.fillMaxWidth(bredde).height(9.dp).clip(CircleShape).background(StudioKalender.arkBlekk.copy(alpha = .19f)))
            }
        }
    }
}

/** «Logg inn med Skjold»: dra håndtaket mot høyre, eller trykk på det. Skjermlesere får en vanlig knapp. */
@Composable
private fun Skyveknapp(dark: Boolean, reduser: Boolean, onFerdig: () -> Unit) {
    val scope = rememberCoroutineScope()
    val flytt = remember { Animatable(0f) }
    var bredde by remember { mutableIntStateOf(0) }
    var haandtak by remember { mutableIntStateOf(0) }
    val spor = if (dark) Color.White.copy(alpha = .2f) else StudioKalender.blekk
    val polstring = with(androidx.compose.ui.platform.LocalDensity.current) { 10.dp.roundToPx() }
    fun maks() = (bredde - haandtak).coerceAtLeast(0).toFloat()
    fun slipp() {
        scope.launch {
            if (maks() > 0f && flytt.value >= maks() * .8f) {
                if (!reduser) flytt.animateTo(maks(), tween(120))
                onFerdig()
                flytt.snapTo(0f)
            } else if (reduser) flytt.snapTo(0f) else flytt.animateTo(0f, tween(240))
        }
    }
    Box(
        Modifier.fillMaxWidth().heightIn(min = 64.dp).clip(CircleShape).background(spor).padding(5.dp).onSizeChanged { bredde = it.width - polstring }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(onDragEnd = { slipp() }, onDragCancel = { slipp() }) { endring, dx ->
                    endring.consume()
                    scope.launch { flytt.snapTo((flytt.value + dx).coerceIn(0f, maks())) }
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        Row(Modifier.align(Alignment.CenterEnd).padding(end = 20.dp).clearAndSetSemantics { }, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val puls = if (reduser) 1f else {
                val t = rememberInfiniteTransition(label = "hint")
                val v by t.animateFloat(.42f, 1f, infiniteRepeatable(tween(1150, easing = LinearEasing), RepeatMode.Reverse), label = "hint")
                v
            }
            repeat(3) { i ->
                Canvas(Modifier.size(11.dp).graphicsLayer { alpha = if (i == 1) puls else .42f + (1f - puls) * .3f }) {
                    val s = 2.6.dp.toPx()
                    drawLine(Color.White, Offset(size.width * .25f, 0f), Offset(size.width * .8f, size.height / 2), s, StrokeCap.Round)
                    drawLine(Color.White, Offset(size.width * .8f, size.height / 2), Offset(size.width * .25f, size.height), s, StrokeCap.Round)
                }
            }
        }
        Row(
            Modifier.fillMaxWidth(.72f).heightIn(min = 54.dp).onSizeChanged { haandtak = it.width }
                .graphicsLayer { translationX = flytt.value }
                .clip(CircleShape).background(Color.White)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Button, onClick = onFerdig)
                .semantics { contentDescription = "Logg inn med Skjold"; onClick(label = "Logg inn") { onFerdig(); true } }
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
        ) {
            Skjoldmerke(Modifier.size(30.dp, 22.dp))
            Spacer(Modifier.width(9.dp))
            Text("Logg inn med Skjold", Modifier.clearAndSetSemantics { }, color = StudioKalender.blekk, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 17.sp, letterSpacing = (-.04).em, maxLines = 2)
        }
    }
    // Bredden på sporet uten polstringen er det håndtaket kan flytte seg innenfor.
    LaunchedEffect(bredde) { if (flytt.value > maks()) flytt.snapTo(maks()) }
}

/** Kontomerket fra Studio: fem stolper, den midterste i gull. */
@Composable
private fun Skjoldmerke(modifier: Modifier) {
    Canvas(modifier.clearAndSetSemantics { }) {
        val hoyder = listOf(.5f, .82f, 1f, .82f, .5f)
        val w = size.width / 9f
        hoyder.forEachIndexed { i, h ->
            drawRoundRect(
                if (i == 2) StudioKalender.gull else StudioKalender.blekk,
                topLeft = Offset(i * 2f * w, 0f), size = Size(w, size.height * h), cornerRadius = CornerRadius(w / 2),
            )
        }
    }
}

/** Én melding per feil i innloggingslaget (kontraktens punkt 6). Tekstene hører til skjermen, ikke laget. */
private fun feiltekst(feil: InnloggingFeil): String = when (feil) {
    InnloggingFeil.Avslatt -> "Forespørselen ble avslått. Prøv igjen."
    InnloggingFeil.Utlopt -> "Koden er utløpt. Prøv igjen."
    InnloggingFeil.FeilKode -> "Koden var feil. Prøv igjen."
    InnloggingFeil.IngenKontakt -> "Fikk ikke kontakt med Skjold. Sjekk adressen og HTTPS-sertifikatet."
    InnloggingFeil.IngenTilgang -> "Kontoen har ikke tilgang til Kalender."
    InnloggingFeil.ForMangeForsok -> "For mange forsøk. Vent litt og prøv igjen."
    InnloggingFeil.UgyldigAdresse -> "Bruk et domenenavn eller en lokal IP-adresse med port."
    InnloggingFeil.UgyldigSvar -> "Serveren svarte ikke som Skjold. Sjekk domenet."
    InnloggingFeil.LagringFeilet -> "Kunne ikke lagre innloggingen på enheten. Prøv igjen."
    InnloggingFeil.UtstederStemmerIkke -> "Serverens kjennemerke stemmer ikke. Ingenting er sendt. Sjekk at du er på riktig nett, og prøv igjen."
}

/* ---------------- Arkene ---------------- */

@Composable
private fun Bunnark(synlig: Boolean, reduser: Boolean, lukk: () -> Unit, innhold: @Composable ColumnScope.() -> Unit) {
    val k = LocalK.current
    if (synlig) BackHandler(onBack = lukk)
    AnimatedVisibility(synlig, enter = fadeIn(), exit = fadeOut()) {
        Box(Modifier.fillMaxSize().background(k.dim).clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = "Lukk", onClick = lukk))
    }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        AnimatedVisibility(
            synlig,
            enter = if (reduser) fadeIn() else slideInVertically(tween(300)) { it } + fadeIn(),
            exit = if (reduser) fadeOut() else slideOutVertically(tween(220)) { it } + fadeOut(),
        ) {
            Column(
                Modifier.widthIn(max = 560.dp).fillMaxWidth().clip(RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp)).background(k.card)
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { }
                    .windowInsetsPadding(WindowInsets.safeDrawing).imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                content = innhold,
            )
        }
    }
}

@Composable
private fun Arktittel(tittel: String, tekst: String) {
    val k = LocalK.current
    Text(tittel, Modifier.semantics { heading() }, color = k.ink, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = 26.sp, lineHeight = 30.sp, letterSpacing = (-.05).em)
    if (tekst.isNotEmpty()) Text(tekst, color = k.mut, fontFamily = Manrope, fontWeight = FontWeight.Medium, fontSize = 16.sp, lineHeight = 23.sp)
}

@Composable
private fun Hovedknapp(tekst: String, aktiv: Boolean = true, onClick: () -> Unit) {
    val k = LocalK.current
    Text(
        tekst,
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(if (aktiv) k.ink else k.ink.copy(alpha = .4f))
            .clickable(enabled = aktiv, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 15.dp),
        color = k.bg, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp, textAlign = TextAlign.Center,
    )
}

@Composable
private fun Tekstknapp(tekst: String, onClick: () -> Unit) {
    val k = LocalK.current
    Text(
        tekst,
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(16.dp)).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 13.dp),
        color = k.mut, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 15.sp, textAlign = TextAlign.Center,
    )
}

@Composable
private fun Feilmelding(tekst: String) {
    val k = LocalK.current
    if (tekst.isNotEmpty()) {
        Text(tekst, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = k.acc, fontFamily = Manrope, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 21.sp)
    }
}

@Composable
private fun Valg(tekst: String, aktiv: Boolean, onClick: () -> Unit) {
    val k = LocalK.current
    Text(
        tekst,
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(k.chip).clickable(enabled = aktiv, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 15.dp),
        color = if (aktiv) k.ink else k.mut, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp,
    )
}

@Composable
private fun Felt(
    navn: String, verdi: String, endre: (String) -> Unit, tastatur: KeyboardType = KeyboardType.Text, skjult: Boolean = false,
    foran: String = "", hint: String = "", handling: ImeAction = ImeAction.Next, ferdig: () -> Unit = { },
) {
    val k = LocalK.current
    Text(navn, color = k.mut, fontFamily = Manrope, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    BasicTextField(
        verdi, endre,
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(16.dp)).background(k.chip).border(1.dp, k.line, RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 15.dp).semantics { contentDescription = navn },
        singleLine = true,
        textStyle = TextStyle(color = k.ink, fontFamily = Manrope, fontWeight = FontWeight.SemiBold, fontSize = 17.sp),
        cursorBrush = SolidColor(k.acc),
        visualTransformation = if (skjult) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = tastatur, imeAction = handling, autoCorrectEnabled = false),
        keyboardActions = KeyboardActions(onGo = { ferdig() }, onDone = { ferdig() }),
        decorationBox = { felt ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (foran.isNotEmpty()) Text(foran, Modifier.clearAndSetSemantics { }, color = k.mut, fontFamily = Manrope, fontWeight = FontWeight.Medium, fontSize = 17.sp)
                Box(contentAlignment = Alignment.CenterStart) {
                    if (verdi.isEmpty() && hint.isNotEmpty()) Text(hint, color = k.mut2, fontFamily = Manrope, fontWeight = FontWeight.Medium, fontSize = 17.sp)
                    felt()
                }
            }
        },
    )
}

/** «Finn eller bytt server» fra Studio (steget server). «Fortsett» starter paringen mot Skjold OS. */
@Composable
private fun ServerSteg(paring: SkjoldInnlogging, hint: String, start: (String) -> Boolean, lokal: () -> Unit) {
    val ctx = LocalContext.current
    var adresse by rememberSaveable { mutableStateOf(paring.domene(ctx).removePrefix("https://")) }
    val starter = paring.steg == SkjoldInnlogging.Steg.Starter
    fun fortsett() {
        start(adresse)
    }
    Arktittel("Finn eller bytt server", "Skriv inn adressen du fikk av servereieren. Innloggingen åpnes i nettleseren.")
    Felt("Skjold-domene", adresse, { adresse = it.take(160); paring.feil = null }, KeyboardType.Uri, foran = "https://", hint = "sky.eksempel.no", handling = ImeAction.Go) { fortsett() }
    Feilmelding(paring.feil?.let(::feiltekst) ?: hint)
    Hovedknapp(if (starter) "Venter på Skjold …" else "Fortsett", aktiv = !starter) { fortsett() }
    Valg("Bruk lokal server", !starter, lokal)
}

/**
 * «Bruk lokal server»: innlogging rett mot Kalender-serveren med brukernavn og passord (KalVm.login, med kode når kontoen
 * har tofaktor).
 */
@Composable
private fun LokalSteg(vm: KalVm, innlogging: SkjoldInnlogging, tilbake: () -> Unit) {
    Arktittel("Bruk lokal server", "Koble rett til Kalender-serveren din, uten Skjold-konto.")
    Felt("Serveradresse", vm.lServer, { vm.lServer = it.take(253); vm.lErr = null }, KeyboardType.Uri, hint = "kalender.eksempel.no")
    Felt("Brukernavn", vm.lUser, { vm.lUser = it.take(120); vm.lErr = null })
    Felt("Passord", vm.lPass, { vm.lPass = it; vm.lErr = null }, KeyboardType.Password, skjult = true, handling = if (vm.lTotp) ImeAction.Next else ImeAction.Go) { innlogging.loggInnLokalt() }
    if (vm.lTotp) Felt("Kode fra autentiseringsappen", vm.lCode, { vm.lCode = it.filter(Char::isDigit).take(8); vm.lErr = null }, KeyboardType.Number, handling = ImeAction.Go) { innlogging.loggInnLokalt() }
    Feilmelding(vm.lErr.orEmpty())
    Hovedknapp(if (vm.lBusy) "Kobler til …" else "Koble til", aktiv = !vm.lBusy) { innlogging.loggInnLokalt() }
    Tekstknapp("Tilbake til innloggingsvalg", tilbake)
}

@Composable
private fun KodeSteg(paring: SkjoldInnlogging, vedFeil: () -> Unit) {
    val k = LocalK.current
    val ctx = LocalContext.current
    val venter = paring.steg == SkjoldInnlogging.Steg.Venter
    Arktittel(
        if (venter) "Venter på godkjenning" else "Koden din",
        "Skriv inn koden på ${paring.vert} og gå tilbake til Kalender innen tre minutter.",
    )
    Text(
        skjoldKodeVist(paring.kode),
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(k.chip).padding(vertical = 18.dp)
            .semantics { contentDescription = "Kode " + paring.kode.toList().joinToString(" ") },
        color = k.ink, fontFamily = PlexMono, fontWeight = FontWeight.SemiBold, fontSize = 34.sp, letterSpacing = .08.em, textAlign = TextAlign.Center,
    )
    if (paring.kjennemerke.isNotEmpty()) Text(
        "Serverens kjennemerke: ${paring.kjennemerke}", Modifier.fillMaxWidth(),
        color = k.ink2, fontFamily = PlexMono, fontSize = 13.sp, textAlign = TextAlign.Center,
    )
    if (venter) Hovedknapp("Venter på Skjold …", aktiv = false) { }
    Hovedknapp(if (venter) "Åpne Skjold OS på nytt" else "Åpne Skjold OS") { if (!paring.aapneSkjoldOs(ctx)) vedFeil() }
    Tekstknapp("Avbryt") { paring.avbryt() }
}
