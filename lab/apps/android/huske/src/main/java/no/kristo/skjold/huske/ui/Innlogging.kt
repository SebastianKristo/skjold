package no.kristo.skjold.huske.ui

import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.BoxWithConstraints
import no.kristo.skjold.login.PasskeyActivity
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.skjold.huske.HuskeApi
import no.kristo.skjold.huske.Konto
import no.kristo.skjold.huske.Okt
import no.kristo.skjold.huske.SkjoldInn
import no.kristo.skjold.huske.TofaktorTrengs
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens

/**
 * Innlogging med app-token: serveradresse, brukernavn og passord (og tofaktorkode når serveren ber om den) → POST
 * /finans/api/login. Standardadressen er Skjold Huske (egen tjeneste, huske.eksempel.no); Skjoldlab virker også.
 * «Logg inn med Skjold» vises når serveren sier skjoldInnlogging i /api/discovery (svaret kommer til huske://auth).
 * Er serveren ikke satt opp ennå (oppsett i /api/discovery), åpner «Sett opp med Skjold» oppsettet i nettleseren. Felles mal for Skjold-appene: mørk bakgrunn med pustende glød øverst, merket øverst til venstre, stor
 * tittel og skjemaet nederst, felt med ikon foran og rød feillinje.
 */
@Composable
fun Innlogging(ytreFeil: String? = null, onInne: (Okt) -> Unit) {
    val ctx = LocalContext.current
    val f = HuskeTokens.mork
    val scope = rememberCoroutineScope()
    var server by remember { mutableStateOf(Konto.sistServer(ctx)) }
    var bruker by remember { mutableStateOf("") }
    var passord by remember { mutableStateOf("") }
    var kode by remember { mutableStateOf("") }
    var trengerKode by remember { mutableStateOf(false) }
    var feil by remember { mutableStateOf<String?>(null) }
    var venter by remember { mutableStateOf(false) }
    var skjoldMulig by remember { mutableStateOf(false) }
    var ikkeSattOpp by remember { mutableStateOf(false) }
    LaunchedEffect(server) {
        delay(400)
        val d = HuskeApi.discovery(server)
        skjoldMulig = d?.optBoolean("skjoldInnlogging", false) == true
        ikkeSattOpp = d?.optBoolean("oppsett", false) == true
    }
    LaunchedEffect(ytreFeil) { if (ytreFeil != null) feil = ytreFeil }
    fun apne(u: android.net.Uri) {
        if (PasskeyActivity.start(ctx, u, "huske://auth")) return
        runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onFailure { feil = "Fant ingen nettleser å åpne." }
    }
    val pust = rememberInfiniteTransition(label = "glod")
    val glod by pust.animateFloat(0.35f, 0.7f, infiniteRepeatable(tween(3200), RepeatMode.Reverse), label = "glod")

    fun logg() {
        if (venter) return
        feil = null
        venter = true
        scope.launch {
            try {
                onInne(HuskeApi.loggInn(server, bruker, passord, kode.takeIf { trengerKode }))
            } catch (e: TofaktorTrengs) {
                trengerKode = true
                feil = e.message
            } catch (e: Exception) {
                feil = e.message ?: "Innloggingen feilet."
            } finally {
                venter = false
            }
        }
    }

    Box(Modifier.fillMaxSize().background(f.bg)) {
        androidx.compose.foundation.Image(
            painter = androidx.compose.ui.res.painterResource(no.kristo.skjold.huske.R.drawable.fjord),
            contentDescription = null,
            modifier = Modifier.matchParentSize(),
            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
            alpha = 0.22f,
        )
        Box(Modifier.fillMaxWidth().height(380.dp).background(Brush.radialGradient(listOf(HuskeTokens.Felles.ringIndigo.copy(alpha = glod * 0.5f), Color.Transparent), radius = 700f, center = androidx.compose.ui.geometry.Offset(80f, 0f))))
        Box(Modifier.fillMaxWidth().height(380.dp).background(Brush.radialGradient(listOf(f.gold.copy(alpha = glod * 0.55f), Color.Transparent), radius = 800f, center = androidx.compose.ui.geometry.Offset(1100f, 0f))))
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
            val delt = maxWidth >= 680.dp && androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.35f
            val kant = if (delt) 24.dp else 24.dp
            val luft = if (delt) 32.dp else 24.dp
            val flate = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(kant, luft)
            val intro: @Composable () -> Unit = {
                Column(horizontalAlignment = Alignment.Start, verticalArrangement = Arrangement.spacedBy(0.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Logo(f.ink)
                        Spacer(Modifier.size(10.dp))
                        Text("SKJOLD HUSKE", style = H.overskrift, color = f.muted)
                    }
                    if (!delt) Spacer(Modifier.height(120.dp))
                    Text("Logg inn", style = H.tittel.copy(fontSize = 40.sp, lineHeight = 44.sp), color = f.ink)
                    Text("Påminnelsene og listene dine. Skriv som du snakker.", style = H.brod, color = f.muted)
                    Spacer(Modifier.height(8.dp))
                }
            }
            val skjema: @Composable () -> Unit = {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(0.dp)) {
                    Column(Modifier.widthIn(max = 460.dp).align(Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        androidx.compose.material3.TextButton(onClick = {
                            no.kristo.felles.android.Installasjon.velg(ctx) {
                                server = it.replaceFirst("https://os.", "https://huske.")
                                bruker = ""
                                passord = ""
                                kode = ""
                            }
                        }) { Text("Velg Skjold-domene") }
                        Felt(server, { server = it }, "Serveradresse (f.eks. huske.eksempel.no)", Ik.sky, KeyboardType.Uri)
                        Felt(bruker, { bruker = it }, "Brukernavn", Ik.meg)
                        Felt(passord, { passord = it }, "Passord", Ik.klokke, KeyboardType.Password, skjult = true)
                        if (trengerKode) Felt(kode, { kode = it }, "Kode fra autentiseringsappen", Ik.bjelle, KeyboardType.Number)
                        if (feil != null) Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("ⓘ ", color = f.danger, style = H.liten)
                            Text(feil!!, color = f.danger, style = H.liten)
                        }
                        Box(
                            Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(50)).background(Color.White).clickable(enabled = !venter) { logg() },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (venter) CircularProgressIndicator(Modifier.size(22.dp), color = Color.Black, strokeWidth = 2.dp)
                            else Text("Logg inn", style = H.knapp.copy(fontSize = 15.sp), color = Color.Black)
                        }
                        if (skjoldMulig || ikkeSattOpp) Box(
                            Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(50)).background(if (ikkeSattOpp) Color.White else f.gold).clickable(enabled = !venter) {
                                feil = null
                                if (ikkeSattOpp) apne(android.net.Uri.parse((no.kristo.felles.nett.ServerAdresse.normaliser(server) ?: server).trimEnd('/') + "/login"))
                                else runCatching { apne(SkjoldInn.start(ctx, server)) }.onFailure { feil = it.message }
                            },
                            contentAlignment = Alignment.Center,
                        ) { Text(if (ikkeSattOpp) "Sett opp med Skjold" else "Logg inn med Skjold", style = H.knapp.copy(fontSize = 15.sp), color = Color.Black) }
                        if (skjoldMulig && !ikkeSattOpp) FjordValg { metode ->
                            runCatching { apne(SkjoldInn.start(ctx, server).buildUpon().appendQueryParameter("metode", metode).build()) }.onFailure { feil = it.message }
                        }
                        if (ikkeSattOpp) Text("Serveren er ikke satt opp ennå. «Sett opp med Skjold» åpner oppsettet i nettleseren: skriv koden fra din egen Skjold Cloud, og kom tilbake hit.", style = H.liten, color = f.muted)
                        Text("Glemt passordet? Spør administratoren av serveren.", style = H.liten, color = f.muted)
                    }
                }
            }
            if (delt) {
                val bredde = minOf(460.dp, (maxWidth - kant * 2 - 36.dp) / 2)
                val form = RoundedCornerShape(28.dp)
                Row(flate, horizontalArrangement = Arrangement.spacedBy(36.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(bredde), contentAlignment = Alignment.CenterStart) { intro() }
                    Box(Modifier.width(bredde).background(Color.White.copy(alpha = 0.08f), form)
                        .border(1.dp, Color.White.copy(alpha = 0.2f), form).padding(if (bredde < 360.dp) 12.dp else 22.dp),
                        contentAlignment = Alignment.Center) { skjema() }
                }
            } else {
                Column(flate, horizontalAlignment = Alignment.Start, verticalArrangement = Arrangement.spacedBy(0.dp)) {
                    intro()
                    skjema()
                }
            }
        }
    }
}

@Composable
private fun Felt(verdi: String, endre: (String) -> Unit, hint: String, ikon: String, type: KeyboardType = KeyboardType.Text, skjult: Boolean = false) {
    val f = HuskeTokens.mork
    Row(
        Modifier.fillMaxWidth().height(54.dp).clip(RoundedCornerShape(16.dp)).background(f.surface).border(1.dp, f.line, RoundedCornerShape(16.dp)).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Ikon(ikon, f.muted, storrelse = 18.dp)
        Spacer(Modifier.size(12.dp))
        Box(Modifier.weight(1f)) {
            if (verdi.isEmpty()) Text(hint, style = H.brod, color = f.muted)
            BasicTextField(verdi, endre, singleLine = true, textStyle = H.brod.copy(color = f.ink), cursorBrush = SolidColor(f.gold),
                keyboardOptions = KeyboardOptions(keyboardType = type, autoCorrectEnabled = false),
                visualTransformation = if (skjult) PasswordVisualTransformation() else VisualTransformation.None, modifier = Modifier.fillMaxWidth())
        }
    }
}


@androidx.compose.runtime.Composable
private fun FjordValg(velg: (String) -> Unit) {
    val apen = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    androidx.compose.foundation.layout.Box {
        androidx.compose.material3.TextButton(onClick = { apen.value = true }) {
            androidx.compose.material3.Text("Flere valg for Skjold-konto")
        }
        androidx.compose.material3.DropdownMenu(expanded = apen.value, onDismissRequest = { apen.value = false }) {
            listOf("passkey" to "Passkey", "qr" to "QR-kode", "passord" to "Passord", "reset" to "Glemt Skjold-passordet?").forEach { (id, navn) ->
                androidx.compose.material3.DropdownMenuItem(
                    text = { androidx.compose.material3.Text(navn) },
                    onClick = { apen.value = false; velg(id) },
                )
            }
        }
    }
}
