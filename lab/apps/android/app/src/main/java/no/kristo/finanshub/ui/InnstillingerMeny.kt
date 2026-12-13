package no.kristo.finanshub.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ShowChart
import androidx.compose.material.icons.filled.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import no.kristo.finanshub.*

/*
 * Innstillinger gruppert som på web (settings-meny.js), og med sidene i samme rekkefølge og med samme navn som innstillinger[]
 * i modullisten (Fase 6, shared/schemas/moduler.json):
 *   Konto og sikkerhet · Utseende · Varsler · Husstand          (uten overskrift)
 *   GLIMT OG AI   Glimt · AI
 *   TILKOBLINGER  Integrasjoner (gruppert etter category fra serveren) · Kalender og gjøremål
 *   MODULER       én rad per modul
 *   Enheter og widgets                                           (uten overskrift)
 *   SERVER        System · Backup · Logger (bare admin)
 * Navnene på sidene kommer fra modullisten (Moduler.innstilling). Samme liste brukes på telefon (PapirInnstillinger.kt, med undertekst) og i
 * venstre kolonne på brett (Innstillinger.kt). Ingen funksjon er fjernet: Konto og sikkerhet er én side (Q12) med det som lå
 * på Konto og Sikkerhet, og Enheter og widgets har det som lå på App og API-tokens. De gamle sidene virker fortsatt (søk og lenker).
 */

internal class Menu67Row(val key: String?, val title: String, val sub: String, val icon: ImageVector, val value: String? = null, val go: () -> Unit)
internal class Menu67Group(val title: String, val rows: List<Menu67Row>)

/** Navnet på en side i Innstillinger fra modullisten (innstillinger[]), ellers [reserve]. */
internal fun setNavn(id: String, reserve: String): String = Moduler.liste.innstilling(id)?.navn ?: Moduler.innebygd.innstilling(id)?.navn ?: reserve

/** Forelderen til en underside (tilbake-knappen og markeringen i venstre kolonne på brett). null = rett under Innstillinger. */
internal fun parent67(page: String?): String? = when (page) {
    "g67mem", "g67ent", "g67rec", "g67sch", "g67q" -> "glimt67"
    "profil", "scan", "server", "backup", "data", "about" -> "enheter"
    "cats", "rules", "stocks", "fin" -> "fin67"
    else -> null
}

/** Titlene på de nye sidene (legges inn i PAPER_SET_TITLES). */
internal val SET67_TITLES: Map<String, String>
    get() = mapOf(
        "glimt67" to "Glimt", "g67mem" to "Glimt husker", "g67ent" to "Entitetsregister", "g67rec" to "Glimt lærer",
        "g67sch" to "Faste oppgaver", "g67q" to "Kvalitet", "app67" to setNavn("enheter", "Enheter og widgets"), "fin67" to "Økonomi",
        "konto" to setNavn("konto", "Konto og sikkerhet"), "enheter" to setNavn("enheter", "Enheter og widgets"),
    )

internal fun menu67(vm: AppViewModel): List<Menu67Group> {
    val admin = vm.userIsAdmin
    val u = vm.p30.upd
    val sysAvail = admin && (u.phase == "avail" || (u.available && u.phase == "none"))
    val appAvail = AppUpd32.s.phase == "avail"
    fun page(k: String): () -> Unit = { vm.settingsPage = k }
    return listOf(
        Menu67Group("", listOf(
            Menu67Row("konto", setNavn("konto", "Konto og sikkerhet"), if (vm.me?.totp == true) "Profil, passord og økter · 2FA på" else "Profil, passord og økter · 2FA av", Icons.Filled.Person, go = page("konto")),
            Menu67Row("tilpass", setNavn("utseende", "Utseende"), "Navn, ikon, tema, farger, bakgrunn og fanelinje", Icons.Filled.Palette, go = page("tilpass")),
            Menu67Row("notify", setNavn("varsler", "Varsler"), "Lyd, stille timer, haptikk og test", Icons.Filled.Notifications, go = page("notify")),
            // Prompt 68: brukerne og Logg inn som (admin), Glimt-figur per bruker, Familie, helse og posisjon (ui/Brukere.kt).
            Menu67Row(USERS68, setNavn("husstand", "Husstand"), users68Sub(admin), Icons.Filled.Groups, go = page(USERS68)),
        )),
        Menu67Group(setNavn("glimt", "Glimt og AI"), listOf(
            Menu67Row("glimt67", "Glimt", "Figur, brief, stemme · Glimt husker, Glimt lærer, faste oppgaver og kvalitet", Icons.Filled.AutoAwesome, go = page("glimt67")),
            Menu67Row("ai", "AI", "Modeller, kvitteringer, chat, tale og tidsgrenser", Icons.Filled.Memory, go = page("ai")),
        )),
        Menu67Group(setNavn("tilkoblinger", "Tilkoblinger"), listOf(
            Menu67Row("integ", "Integrasjoner", if (admin) "Smarthjem, Media, Reise og pakker, Økonomi og flere" else "Kalender og e-post, Økonomi, Reise og pakker og flere", Icons.Filled.Home, go = page("integ")),
            Menu67Row("kal", "Kalender og gjøremål", "Google Kalender · Home Assistant · Skole-iCal · synk av gjøremål", Icons.Filled.CalendarMonth) { vm.openKalSettings26(null) },
        )),
        Menu67Group(setNavn("moduler", "Moduler"), listOf(
            Menu67Row("modules", "Familie, Gjøremål, Reise og Vær", "Innstillingene for modulene på telefonen", Icons.Filled.Dashboard, go = page("modules")),
            Menu67Row("fin67", Moduler.navn("finans", "Økonomi"), "Kategorier, regler, bankimport, aksjer, fanelinje og abonnementer", Icons.Filled.AccountBalance, go = page("fin67")),
            Menu67Row("media", Moduler.navn("media", "Media"), "Sonarr, Radarr, qBittorrent, Prowlarr · status", Icons.Filled.Movie, go = page("media")),
            Menu67Row("skjold", Moduler.navn("skjold", "Verksted"), "Glimt-forslag, bilder på nett og auto-forslag", Icons.Filled.Inventory2) { vm.openSkjoldSettings77() }, // prompt 77
            Menu67Row("nyheter", Moduler.navn("nyheter", "Nyheter"), "Kilder, kategorier, For deg og Glimt-sammendrag", Icons.Filled.Newspaper) { vm.settingsPage = "nyheter"; if (vm.news == null) vm.loadNews() },
        )),
        Menu67Group("", listOf(
            Menu67Row("enheter", setNavn("enheter", "Enheter og widgets"), vm.tokens?.let { "Widgets, logg inn på en annen enhet · ${it.size} API-tokens" } ?: "Widgets, logg inn på en annen enhet og API-tokens", Icons.Filled.PhoneAndroid, if (appAvail) "Oppdater" else null, page("enheter")),
        )),
        Menu67Group(setNavn("server", "Server"), if (!admin) emptyList() else listOf(
            Menu67Row("prog50", "System", "Nordlys OS, versjon og automatiske oppdateringer", Icons.Filled.SystemUpdate, if (sysAvail) "Oppdater" else null, page("prog50")),
            Menu67Row("sysbackup", "Backup", bkSummary29(vm.bk29), Icons.Filled.Backup, go = page("sysbackup")),
            Menu67Row(null, "Logger", "Docker-logger, feil og feilsøking", Icons.Filled.Dns) { vm.openLogs44() },
        )),
    ).filter { it.rows.isNotEmpty() }
}

/** Enheter og widgets (O4): widgets på telefonen og logg inn på en annen enhet. API-tokens og appen ligger under. */
@Composable
internal fun Enheter67Page(vm: AppViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Enheter", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        PCard {
            SetRow(vm, 0, Icons.Filled.Widgets, "Widgets", "Media, Avganger, Kalender og flere") { vm.p43.galleryOpen = true }
            SetRow(vm, 1, Icons.Filled.QrCodeScanner, "Logg inn på annen enhet", "Skann QR-koden på den andre skjermen", top = true) { vm.openQr38() }
        }
    }
}

/** Innstillinger → App: det som gjelder selve appen på telefonen (flyttet fra APP- og PROGRAMVARE-gruppene). */
@Composable
internal fun App67Page(vm: AppViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Appen", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        PCard {
            SetRow(vm, 0, Icons.Filled.People, "Appprofil", profileName39(vm)) { vm.settingsPage = "profil" }
            SetRow(vm, 1, Icons.Filled.DocumentScanner, "Skanning", "Kamera, beskjæring og opplasting", top = true) { vm.settingsPage = "scan" }
            SetRow(vm, 3, Icons.Filled.Dns, "Server og synk", "Lokal og ekstern adresse", top = true) { vm.settingsPage = "server" }
            SetRow(vm, 4, Icons.Filled.Backup, "Backup og data", "Nedlasting og lagring", top = true) { vm.settingsPage = "backup" }
            SetRow(vm, 5, Icons.Filled.Info, "Om appen", "Versjon, personvern og lisenser", top = true) { vm.settingsPage = "about" }
            // «Hva er nytt»: hele lista, også det som er sett (HvaErNyttArk.kt).
            SetRow(vm, 6, Icons.Filled.NewReleases, "Hva er nytt", "Det nye i Skjoldlab, også det du har sett", top = true) { vm.visHvaErNytt() }
        }
        PLabel("Oppdatering", modifier = Modifier.padding(start = 4.dp, top = 10.dp))
        PCard { AppUpdateRow32(vm) }
    }
}

/** Innstillinger → Moduler → Finans: radene som lå i FINANS-gruppen. */
@Composable
internal fun Fin67Page(vm: AppViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Økonomi", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        PCard {
            SetRow(vm, 0, Icons.Filled.Category, "Kategorier og budsjett", "Farger og typer") { vm.settingsPage = "cats" }
            SetRow(vm, 1, Icons.Filled.Tune, "Regler", "Automatisk kategorisering", top = true) { vm.settingsPage = "rules" }
            SetRow(vm, 2, Icons.Filled.AccountBalance, "Bankimport", "DNB · CSV · ✦ AI", top = true) { vm.openFromMer(Screen.Import) }
            SetRow(vm, 3, Icons.AutoMirrored.Filled.ShowChart, "Aksjer · Trading 212", "Nøkkel, miljø og synk", top = true) { vm.settingsPage = "stocks" }
            SetRow(vm, 4, Icons.Filled.ViewWeek, "Fanelinje og Mer i Økonomi", "${vm.paperFinTabs.size} faner", top = true) { vm.settingsPage = "fin" }
            SetRow(vm, 5, Icons.Filled.Autorenew, "Abonnementer", "Faste betalinger og AI-sparing", top = true) { vm.openFromMer(Screen.Sub) }
        }
    }
}

/** Innstillinger → AI: «AI og modeller» (AI-kontroll i fullskjerm) øverst, så kvitteringer, chat, tale og tidsgrenser. */
@Composable
internal fun Ai67Head(vm: AppViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Modeller", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
        PCard { AiSettingsRow34(vm, 0) }
        PCard { SetRow(vm, 1, Icons.Filled.AutoAwesome, "Glimt", "Glimt husker, «Send til Chat etter» og resten av Glimt ligger under Glimt") { vm.settingsPage = "glimt67" } }
    }
}
