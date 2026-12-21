package no.kristo.skjold.nettleser.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.kristo.skjold.nettleser.BifrostApp
import no.kristo.skjold.nettleser.Tjenester
import no.kristo.skjold.nettleser.data.Sokemotor
import no.kristo.skjold.nettleser.motor.Motor
import no.kristo.skjold.nettleser.nyheter.HvaErNytt
import no.kristo.skjold.nettleser.oppdatering.Oppdaterer
import org.mozilla.geckoview.StorageController

@Composable
fun Innstillinger(app: BifrostApp, aapneNyFane: (String) -> Unit, lukk: () -> Unit) {
    Skjermramme("Innstillinger", lukk) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            OppdateringDel(app)
            SkyDel(app, aapneNyFane)
            UtseendeDel(app)
            TjenesteDel(app)
            PersonvernDel(app)
            OmDel(app)
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Del(tittel: String, innhold: @Composable ColumnScope.() -> Unit) {
    Surface(shape = RoundedCornerShape(20.dp), color = Farger.flate, border = BorderStroke(1.dp, Farger.kant), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(tittel, style = MaterialTheme.typography.titleMedium)
            innhold()
        }
    }
}

@Composable
private fun Forklaring(tekst: String) = Text(tekst, color = Farger.dempet, style = MaterialTheme.typography.bodyMedium)

@Composable
private fun Hovedknapp(tekst: String, enabled: Boolean = true, innlogging: Boolean = false, trykk: () -> Unit) = Button(
    onClick = trykk, enabled = enabled,
    colors = ButtonDefaults.buttonColors(containerColor = if (innlogging) Color.White else Farger.tekst, contentColor = if (innlogging) Color.Black else Farger.bakgrunn),
) { Text(tekst) }

@Composable
private fun Knapp(tekst: String, enabled: Boolean = true, trykk: () -> Unit) = OutlinedButton(
    onClick = trykk, enabled = enabled, border = BorderStroke(1.dp, Farger.kant),
) { Text(tekst, color = Farger.tekst) }

private val feltfarger @Composable get() = OutlinedTextFieldDefaults.colors(focusedBorderColor = Farger.aksent, unfocusedBorderColor = Farger.kant, focusedLabelColor = Farger.aksent)

// ---------- oppdatering ----------

@Composable
private fun OppdateringDel(app: BifrostApp) {
    val o = app.oppdaterer
    val t by o.tilstand.collectAsState()
    Del("Oppdatering") {
        Text("Skjold Bifrost ${o.installertNavn}", style = Mono.copy(color = Farger.dempet, fontSize = 12.sp))
        when (val s = t) {
            Oppdaterer.Tilstand.Ukjent -> Forklaring("Appen ser selv etter nye versjoner på GitHub.")
            Oppdaterer.Tilstand.Sjekker -> Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Farger.aksent)
                Spacer(Modifier.width(10.dp))
                Forklaring("Ser etter oppdatering …")
            }
            Oppdaterer.Tilstand.Nyeste -> Forklaring("Du har den nyeste versjonen.")
            is Oppdaterer.Tilstand.Klar -> Text("Ny versjon klar: ${s.info.versjon}", color = Farger.aksent, style = MaterialTheme.typography.bodyLarge)
            is Oppdaterer.Tilstand.TrengerTillatelse -> Forklaring("Slå på «Tillat fra denne kilden» for Skjold Bifrost, og gå tilbake. Da fortsetter oppdateringen.")
            is Oppdaterer.Tilstand.Laster -> {
                Forklaring("Laster ned ${s.info.versjon} …")
                LinearProgressIndicator(progress = { s.andel }, color = Farger.aksent, trackColor = Farger.flate2, modifier = Modifier.fillMaxWidth())
            }
            is Oppdaterer.Tilstand.Installerer -> Forklaring("Installerer. Android spør om du vil oppdatere.")
            is Oppdaterer.Tilstand.Feil -> Text(s.melding, color = Farger.feil, style = MaterialTheme.typography.bodyMedium)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val kanInstallere = t is Oppdaterer.Tilstand.Klar || t is Oppdaterer.Tilstand.TrengerTillatelse ||
                (t as? Oppdaterer.Tilstand.Feil)?.info != null
            if (kanInstallere) Hovedknapp("Last ned og installer") { o.installer() }
            Knapp("Se etter oppdatering", enabled = t !is Oppdaterer.Tilstand.Sjekker && t !is Oppdaterer.Tilstand.Laster) { o.sjekk() }
        }
    }
}

// ---------- Skjold Cloud ----------

@Composable
private fun SkyDel(app: BifrostApp, aapneNyFane: (String) -> Unit) {
    val synk = app.synk
    val s by synk.status.collectAsState()
    var bekreftFra by remember { mutableStateOf(false) }
    Del("Synk med Skjold Cloud") {
        when {
            s.kode != null -> {
                Forklaring("Logg inn på Skjold og trykk Koble til. Koden er:")
                SelectionContainer {
                    Text(s.kode!!, style = Mono.copy(fontSize = 30.sp, letterSpacing = 3.sp, color = Farger.aksent))
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = Farger.aksent)
                    Spacer(Modifier.width(10.dp))
                    Forklaring("Venter på godkjenning …")
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Hovedknapp("Åpne koblingssiden", innlogging = true) { s.koblingsside?.let(aapneNyFane) }
                    Knapp("Avbryt") { synk.avbrytKobling() }
                }
                s.koblingsside?.let { Text(it, style = Mono.copy(color = Farger.dempet, fontSize = 11.sp)) }
            }
            !s.koblet -> {
                Forklaring(
                    "Bokmerker, åpne faner og historikk synkes med de andre enhetene dine, kryptert fra ende til ende. " +
                        "Skjold Cloud lagrer bare krypterte blokker og kan ikke lese dem.",
                )
                s.koblingFeil?.let { Text(it, color = Farger.feil) }
                Hovedknapp("Koble til Skjold Cloud", innlogging = true) { synk.startKobling(aapneNyFane) }
            }
            !s.harNokkel -> FraseSkjema(app, s.forsteEnhet, s.epost)
            else -> {
                Text("Koblet som ${s.epost ?: "?"}", style = MaterialTheme.typography.bodyLarge)
                Forklaring(
                    when {
                        s.holder -> "Synker …"
                        s.sist > 0 -> "Sist synket ${siden(s.sist)}."
                        else -> "Ikke synket ennå."
                    },
                )
                s.feil?.let { Text(it, color = Farger.feil) }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Hovedknapp("Synk nå", enabled = !s.holder) { synk.synk() }
                    Knapp("Koble fra") { bekreftFra = true }
                }
            }
        }
        if (s.koblet && !s.harNokkel) {
            TextButton(onClick = { bekreftFra = true }) { Text("Koble fra", color = Farger.dempet) }
        }
        if (!s.koblet && s.kode == null) Skyadresse(app)
    }
    if (bekreftFra) {
        AlertDialog(
            onDismissRequest = { bekreftFra = false },
            title = { Text("Koble fra Skjold Cloud?") },
            text = { Text("Denne telefonen slutter å synke. Bokmerkene og historikken blir liggende her, og dataene i Skjold Cloud blir liggende der.") },
            confirmButton = { TextButton(onClick = { synk.kobleFra(); bekreftFra = false }) { Text("Koble fra") } },
            dismissButton = { TextButton(onClick = { bekreftFra = false }) { Text("Avbryt") } },
            containerColor = Farger.flate2,
        )
    }
}

@Composable
private fun FraseSkjema(app: BifrostApp, forsteEnhet: Boolean, epost: String?) {
    var frase by remember { mutableStateOf("") }
    var igjen by remember { mutableStateOf("") }
    var vis by remember { mutableStateOf(false) }
    var holder by remember { mutableStateOf(false) }
    var feil by remember { mutableStateOf<String?>(null) }
    val omraade = rememberCoroutineScope()
    Text(if (forsteEnhet) "Velg synkfrase" else "Skriv synkfrasen", style = MaterialTheme.typography.bodyLarge)
    Forklaring(
        if (forsteEnhet) "Synkfrasen krypterer alt du synker. Du trenger den på hver ny enhet. Den lagres aldri, og glemmer du den, kan ingen hente dataene tilbake."
        else "Bruk den samme synkfrasen som på de andre enhetene dine${epost?.let { " ($it)" } ?: ""}.",
    )
    val transformasjon = if (vis) VisualTransformation.None else PasswordVisualTransformation()
    OutlinedTextField(
        frase, { frase = it; feil = null }, label = { Text("Synkfrase") }, singleLine = true,
        visualTransformation = transformasjon,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
        trailingIcon = { IconButton(onClick = { vis = !vis }) { Icon(if (vis) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, if (vis) "Skjul" else "Vis") } },
        colors = feltfarger, modifier = Modifier.fillMaxWidth(),
    )
    if (forsteEnhet) {
        OutlinedTextField(
            igjen, { igjen = it; feil = null }, label = { Text("Skriv den en gang til") }, singleLine = true,
            visualTransformation = transformasjon,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
            colors = feltfarger, modifier = Modifier.fillMaxWidth(),
        )
    }
    feil?.let { Text(it, color = Farger.feil) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Hovedknapp(if (holder) "Lager nøkkelen …" else "Bruk synkfrasen", enabled = !holder && frase.length >= 8) {
            if (forsteEnhet && frase != igjen) { feil = "Synkfrasene er ikke like."; return@Hovedknapp }
            holder = true
            omraade.launch {
                feil = app.synk.settFrase(frase)
                holder = false
                if (feil == null) { frase = ""; igjen = "" }
            }
        }
        if (holder) {
            Spacer(Modifier.width(12.dp))
            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Farger.aksent)
        }
    }
}

@Composable
private fun Skyadresse(app: BifrostApp) {
    var apen by remember { mutableStateOf(false) }
    val ctx = LocalContext.current
    var adresse by remember { mutableStateOf(app.lager.skyBase) }
    val delt = remember { no.kristo.skjold.login.Domene.hent(ctx) }
    TextButton(onClick = {
        no.kristo.skjold.login.Domene.velg(ctx as? android.app.Activity, adresse.removePrefix("https://hjem.").ifBlank { delt }) { d ->
            if (!d.isNullOrBlank()) {
                adresse = "https://hjem.$d"
                app.lager.skyBase = adresse
            }
        }
    }) { Text("Velg Skjold-domene") }
    Text(
        if (apen) "Skjul avanserte valg" else "Avanserte valg", color = Farger.dempet, style = MaterialTheme.typography.bodySmall,
        modifier = Modifier.clickable { apen = !apen }.padding(vertical = 4.dp),
    )
    if (apen) {
        OutlinedTextField(
            adresse, { adresse = it; app.lager.skyBase = it }, label = { Text("Adressen til Skjold Cloud") }, singleLine = true,
            supportingText = { Text("Eksempel: https://hjem.eksempel.no") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
            colors = feltfarger, modifier = Modifier.fillMaxWidth(),
        )
    }
}

// ---------- utseende ----------

@Composable
private fun UtseendeDel(app: BifrostApp) {
    val endret by app.lager.endret.collectAsState()
    val overst = remember(endret) { app.lager.adressefeltOverst }
    val motor = remember(endret) { app.lager.sokemotor }
    Del("Utseende og søk") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Adressefeltet øverst")
                Forklaring("Som standard ligger det nederst, nær tommelen. På nettbrett og brettbare ligger det alltid øverst.")
            }
            Switch(
                overst, { app.lager.adressefeltOverst = it },
                colors = SwitchDefaults.colors(checkedTrackColor = Farger.aksent, checkedThumbColor = Farger.natt),
            )
        }
        Text("Søkemotor", modifier = Modifier.padding(top = 6.dp))
        Sokemotor.entries.forEach { m ->
            Row(Modifier.fillMaxWidth().clickable { app.lager.sokemotor = m }, verticalAlignment = Alignment.CenterVertically) {
                RadioButton(motor == m, { app.lager.sokemotor = m }, colors = RadioButtonDefaults.colors(selectedColor = Farger.aksent))
                Text(m.navn)
            }
        }
    }
}

// ---------- Skjold-tjenestene ----------

@Composable
private fun TjenesteDel(app: BifrostApp) {
    Del("Skjold-tjenestene") {
        Forklaring(
            "Adressene rutenettknappen på startsiden åpner. Bruk den offentlige adressen eller den på hjemmenettet. " +
                "Cloud og Konto går til Skjold Cloud, og Kontor åpnes gjennom Drive.",
        )
        Tjenester.medAdresse.forEach { t ->
            var verdi by remember { mutableStateOf(app.lager.tjenesteadresse(t.id) ?: "") }
            OutlinedTextField(
                verdi, { verdi = it; app.lager.settTjenesteadresse(t.id, it) },
                label = { Text("Skjold ${t.navn}") },
                placeholder = { Text("https://${t.id}.eksempel.no") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
                colors = feltfarger, modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

// ---------- personvern ----------

@Composable
private fun PersonvernDel(app: BifrostApp) {
    val ctx = LocalContext.current
    var slettet by remember { mutableStateOf(false) }
    Del("Personvern") {
        Forklaring("Det samme vernet som Skjold Bifrost på Mac og PC. Slått på i motoren:")
        if (Motor.aktivt.isEmpty()) Forklaring("Motoren er ikke startet ennå.")
        Motor.aktivt.forEach { (navn, pa) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(if (pa) Icons.Rounded.Check else Icons.Rounded.Remove, null, tint = if (pa) Farger.aksent else Farger.dempet, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Text(navn + if (pa) "" else " (ikke i denne GeckoView-versjonen)", color = if (pa) Farger.tekst else Farger.dempet, style = MaterialTheme.typography.bodyMedium)
            }
        }
        Forklaring("Ingen telemetri fra appen. Private faner synkes aldri og glemmes når de lukkes.")
        Knapp(if (slettet) "Slettet" else "Slett informasjonskapsler og hurtigbuffer", enabled = !slettet) {
            Motor.hent(ctx).storageController.clearData(StorageController.ClearFlags.ALL)
            slettet = true
        }
    }
}

// ---------- om ----------

@Composable
private fun OmDel(app: BifrostApp) {
    Del("Om Skjold Bifrost") {
        Forklaring(
            "Skjold Bifrost er en privat nettleser fra Skjold Lab. Den bygger på GeckoView, Firefox-motoren fra Mozilla. " +
                "Skjold Bifrost er ikke laget eller støttet av Mozilla. GeckoView er fri programvare under Mozilla Public License 2.0, " +
                "og kildekoden finnes hos Mozilla. Firefox er et varemerke for Mozilla Foundation.",
        )
        Forklaring("Skriftene Sora og IBM Plex Mono er under SIL Open Font License.")
        // «Hva er nytt»: hele lista, også det som er sett (HvaErNyttArk.kt).
        Knapp("Hva er nytt") { HvaErNytt.vises.value = HvaErNytt.NYHETER }
        Text("Pakke: no.kristo.skjold.nettleser · ${app.oppdaterer.installertNavn}", style = Mono.copy(color = Farger.dempet, fontSize = 11.sp))
    }
}
