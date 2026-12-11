package no.kristo.finanshub.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.Error
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.felles.kontrakt.SkjoldCloudStatus
import no.kristo.felles.kontrakt.SkjoldCloudTjeneste
import no.kristo.finanshub.ApiException
import no.kristo.finanshub.AppViewModel
import no.kristo.finanshub.openCustomTab24
import no.kristo.finanshub.ui.designsystem.DsColors
import no.kristo.finanshub.ui.designsystem.DsSpace
import no.kristo.finanshub.ui.designsystem.LocalDsColors
import no.kristo.finanshub.uiErr73
import org.json.JSONObject

/*
 * Innstillinger → Konto og sikkerhet → Skjold Cloud (bare admin). Leser GET /api/admin/cloud/status (app-token) og viser status per
 * tjeneste (Skjoldlab, Skjold Kalender) med ikon, adressene som sendes, «Sist sendt» og siste feil. Tekstene og ikonvalget kommer
 * ferdige fra serveren (Oslo-tid); modellen ligger i :felles (SkjoldCloudStatus). «Send adressene nå» er det eneste appen kan endre.
 * Koble til, koble fra og nøkkelen krever økt, så «Åpne i nettleseren» åpner siden på web (webSti fra serveren).
 */

/** Tilstanden til seksjonen. */
internal class SkjoldCloudUi {
    var status by mutableStateOf<SkjoldCloudStatus?>(null)
    var feil by mutableStateOf("")
    var laster by mutableStateOf(false)
    var sender by mutableStateOf(false)
    /** Serveren har ikke endepunktet ennå (eldre Skjoldlab). */
    var mangler by mutableStateOf(false)
}

private fun AppViewModel.lastSkjoldCloud(s: SkjoldCloudUi) {
    if (s.laster) return
    s.laster = true
    launch51 {
        try {
            val d = SkjoldCloudStatus.fra(api51 { hlGet("/admin/cloud/status", timeout = 15_000) })
            if (d != null) { s.status = d; s.feil = ""; s.mangler = false } else s.feil = "Fikk ikke lest svaret fra serveren"
        } catch (e: ApiException) {
            if (e.status == 404 || e.status == 405) s.mangler = true else s.feil = e.message ?: "Feil"
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) {
            s.feil = uiErr73(e, "Feil")
        } finally {
            s.laster = false
        }
    }
}

private fun AppViewModel.sendSkjoldCloud(s: SkjoldCloudUi) {
    if (s.sender) return
    s.sender = true
    launch51 {
        try {
            SkjoldCloudStatus.fra(api51 { hlPost("/admin/cloud/status/report", JSONObject()) })?.let { s.status = it }
            message = "Adressene er sendt"
        } catch (e: ApiException) {
            message = e.message
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) {
            message = uiErr73(e, "Feil")
        } finally {
            s.sender = false
        }
    }
}

/** Ikon og farge (designtokens) for serverens ikonvalg: ok, feil, av eller venter. */
private fun skjoldCloudIkon(ikon: String): ImageVector = when (ikon) {
    "ok" -> Icons.Filled.CloudDone
    "feil" -> Icons.Filled.Error
    "av" -> Icons.Filled.CloudOff
    else -> Icons.Filled.Cloud
}

private fun skjoldCloudFarge(ikon: String, ds: DsColors): Color = when (ikon) {
    "ok" -> ds.success
    "feil" -> ds.danger
    "av" -> ds.textTertiary
    else -> ds.warning
}

@Composable
internal fun SkjoldCloudSection(vm: AppViewModel) {
    if (!vm.userIsAdmin) return
    val p = PaperPal.current
    val ds = LocalDsColors.current
    val ctx = LocalContext.current
    val s = remember { SkjoldCloudUi() }
    LaunchedEffect(vm.activeId) { vm.lastSkjoldCloud(s) }
    Column(Modifier.fillMaxWidth().padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Skjold Cloud", modifier = Modifier.padding(start = 4.dp))
        val d = s.status
        when {
            s.mangler -> PCard { PRow("Skjold Cloud", "Serveren har ikke denne funksjonen ennå. Oppdater Skjoldlab-serveren.", "Ikke tilgjengelig", serif = false) }
            d == null -> PCard {
                PRow("Skjold Cloud", s.feil.ifBlank { "Henter fra serveren" }, if (s.laster) "Laster …" else "Prøv igjen ›", p.lab, serif = false) { vm.lastSkjoldCloud(s) }
            }
            else -> {
                PCard {
                    StatusLinje(d.label, listOf(d.kontoTekst, d.sistSendtTekst.takeIf { it.isNotBlank() }?.let { "Sist sendt: $it" } ?: "").filter { it.isNotBlank() }
                        .joinToString(" · ").ifBlank { d.beskrivelse }, d.ikon, ds)
                    d.tjenester.forEach { t -> Box(Modifier.fillMaxWidth().height(1.dp).background(p.line)); TjenesteLinje(t, ds) }
                }
                d.tjenester.filter { it.adresser.isNotEmpty() && it.tilstand != "av" }.forEach { t ->
                    PLabel("Adresser · ${t.navn}", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
                    PCard { t.adresser.forEachIndexed { i, a -> PRow(a.label, a.url, "", serif = false, top = i > 0) } }
                }
                if (d.melding.isNotBlank()) Text(d.melding, color = p.mut, fontSize = 12.5.sp, modifier = Modifier.padding(horizontal = 4.dp))
                PCard {
                    if (d.kanSende) PRow("Send adressene nå", "Skjold Cloud får adressene med en gang", if (s.sender) "Sender …" else "Send ›", p.lab, serif = false) { vm.sendSkjoldCloud(s) }
                    PRow("Åpne i nettleseren", "Koble til, koble fra og koblingsnøkkel", "Åpne ›", serif = false, top = d.kanSende) {
                        openCustomTab24(ctx, d.webUrl(vm.base.ifBlank { vm.account?.server ?: "" }))
                    }
                }
                Text("Koble til, koble fra og koblingsnøkkelen endres på web, der du er logget inn med passord.", color = p.mut, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
    }
}

/** Øverste linje: serverens overskrift og ikon. */
@Composable
private fun StatusLinje(tittel: String, under: String, ikon: String, ds: DsColors) {
    val p = PaperPal.current
    Row(Modifier.fillMaxWidth().padding(14.dp, 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(DsSpace.md)) {
        Icon(skjoldCloudIkon(ikon), contentDescription = null, tint = skjoldCloudFarge(ikon, ds), modifier = Modifier.size(22.dp))
        Column(Modifier.weight(1f)) {
            Text(tittel, color = p.ink, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
            if (under.isNotBlank()) Text(under, color = p.mut, fontSize = 12.5.sp)
        }
    }
}

/** Én tjeneste: navn, serverens tekst for tilstanden, «Koblet …», «Sist sendt» og feilen. */
@Composable
private fun TjenesteLinje(t: SkjoldCloudTjeneste, ds: DsColors) {
    val p = PaperPal.current
    val farge = skjoldCloudFarge(t.ikon, ds)
    Row(Modifier.fillMaxWidth().padding(14.dp, 12.dp), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(DsSpace.md)) {
        Icon(skjoldCloudIkon(t.ikon), contentDescription = t.label, tint = farge, modifier = Modifier.size(20.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(t.navn, color = p.ink, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
            if (t.kobletTekst.isNotBlank()) Text(t.kobletTekst, color = p.mut, fontSize = 12.5.sp)
            if (t.sistSendtTekst.isNotBlank()) Text("Sist sendt: ${t.sistSendtTekst}", color = p.mut, fontSize = 12.5.sp)
            if (t.feil.isNotBlank()) Text(t.feil, color = ds.danger, fontSize = 12.5.sp)
        }
        Text(t.label, color = farge, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}
