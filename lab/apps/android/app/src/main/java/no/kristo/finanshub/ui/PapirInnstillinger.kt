package no.kristo.finanshub.ui

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.ShowChart
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import kotlinx.coroutines.delay
import no.kristo.finanshub.*
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.selectable

/* ================= Innstillinger i Papir (design: Mobil Papir App → side «innst») ================= */

/** Undersidene i Innstillinger (vm.settingsPage) med tittel i fotovinduet. */
internal val PAPER_SET_TITLES = mapOf(
    "accounts" to "Konto", "security" to "Sikkerhet", "tokens" to "API-tokens", "ai" to "AI", // prompt 67: navnene fra web-menyen
    "cats" to "Kategorier og budsjett", "rules" to "Regler", "stocks" to "Aksjer · Trading 212", "fin" to "Fanelinje og Mer i Økonomi",
    "modules" to "Moduler", "look" to "Utseende", "tilpass" to "Utseende", "profil" to "Appprofil", "notify" to "Varsler", "haptics" to "Haptikk",
    "scan" to "Skanning", "server" to "Server og synk", "data" to "Data og lagring", "backup" to "Backup og data", "about" to "Om appen", "healthpos" to "Helse og posisjon", "integ" to "Integrasjoner", "kal" to "Kalendere",
    "update" to "Oppdatering", "sysbackup" to "Backup",
    "huske" to "Gjøremål", // prompt 44: synk med Home Assistant
    "nyheter" to "Nyheter", // prompt 46: innstillingene fra Nyheter-siden (kilder, kategorier, For deg, sammendrag)
    "media" to "Media", // prompt 45: innstillingene fra Media (status per tjeneste, Integrasjoner, Rydd uovervåkede)
    USERS68 to "Husstand", // prompt 68: HUSSTAND (ui/Brukere.kt)
    "prog50" to "System", // prompt 50: egen side i høyre kolonne på brett · prompt 67: «System» under SERVER (bare admin)
) + SET67_TITLES // prompt 67: Glimt og undersidene, App og Finans (ui/InnstillingerMeny.kt)

/**
 * Innstillinger: profilkort øverst, og gruppene KONTO, FINANS, <APPNAVN>, APP og Logg ut, med versjon nederst.
 * Hver rad har ikon i farget rute (fargetemaet), tittel, undertekst, verdi og ›. Undersidene bruker samme radstil,
 * med «‹ Alle innstillinger» i fotovinduet. Alt er Papir; ingen klassiske skjermer vises her.
 */
@Composable
internal fun PaperSettings17(vm: AppViewModel, navBottom: Dp, onPrivacyChanged: () -> Unit) {
    // Prompt 50: på Fold/brett (≥ 700 dp) i to kolonner – liste til venstre, valgt side til høyre (ui/Settings50.kt).
    if (LocalWide45.current) { SettingsSplit50(vm, navBottom) { PaperSettings17Body(vm, navBottom, onPrivacyChanged, wide50 = true) }; return }
    PaperSettings17Body(vm, navBottom, onPrivacyChanged, wide50 = false)
}

@Composable
private fun PaperSettings17Body(vm: AppViewModel, navBottom: Dp, onPrivacyChanged: () -> Unit, wide50: Boolean) {
    val sub = vm.settingsPage
    LaunchedEffect(sub) {
        when (sub) { "tokens", "enheter" -> vm.loadTokens(); "notify" -> vm.loadNotify(); null -> { vm.loadAppInfo(); if (vm.userIsAdmin) { vm.loadUpd28(); vm.loadBk29(); vm.loadUpd30(); vm.loadUpdSettings30() } } }
    }
    // Utseende: tema, ikonfarger, bakgrunn og fanelinje (egen liste fra prompt 16).
    // Prompt 39: «Tilpass» samler navn, ikon, fanelinje, tema og bakgrunn. Gamle lenker til «look» havner også her.
    if (sub == "look" || sub == "tilpass") {
        SetIcons36("look") { PaperSettings16(vm, navBottom) { if (wide50) settingsHead50(vm); tilpassHead39(vm) } }
        if (vm.appNameEdit) AppNameSheet24(vm)
        if (vm.appIconEdit) AppIconSheet24(vm)
        return
    }
    // Prompt 25: «Ta meg dit →» scroller først til gruppen (så raden komponeres), deretter fram til raden (hl25).
    val list = androidx.compose.foundation.lazy.rememberLazyListState()
    LaunchedEffect(vm.p25.hlSeq, sub) { vm.p25.hlIndex?.let { runCatching { list.animateScrollToItem(it) } } }
    // Prompt 36: ikon på hver rad i undersidene (hovedsiden har egne ikonruter).
    androidx.compose.runtime.CompositionLocalProvider(LocalSetIcons36 provides (if (sub == null) null else setTint36(sub))) {
    LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(16.dp, 0.dp, 16.dp, PAPER_BAR + 30.dp + navBottom), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (wide50) settingsHead50(vm) // prompt 50: tittel-pille (og «‹ Integrasjoner» på nivå 2) i høyre kolonne
        when (sub) {
            null -> if (wide50) settingsHome50(vm) else settingsMain(vm)
            "prog50" -> item { Programvare50(vm) } // prompt 50: Programvare som egen side i høyre kolonne
            "fin" -> item {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    // Prompt 26: samme editor som når man holder inne på Finans-linja.
                    PCard { PRow("Rediger fanelinjen", "Navn, ikon, rekkefølge og stil · eller hold inne på fanelinjen i Økonomi", "Rediger ›", PaperPal.current.lab, serif = false) { vm.b26.finEdit = true } }
                    PaperNavSettings(vm)
                }
            }
            "modules" -> item { ModulesSub(vm) }
            "notify" -> { item { NotifySub(vm) }; item { Live89Section(vm) }; item { Ntfy51Section(vm) } } // prompt 51: ntfy
            "profil" -> profilPage39(vm) // Prompt 39: Appprofil som egen underside
            // Q12: Konto og sikkerhet er én side (det som lå på Konto og Sikkerhet). De gamle sidene virker fortsatt fra søk og lenker.
            "konto" -> { item { AccountsPage(vm) }; item { SkjoldCloudSection(vm) } /* bare admin */; item { SecurityPage(vm, onPrivacyChanged) }; item { Sec51Section(vm) } }
            // O4: Enheter og widgets (widgets, logg inn på en annen enhet, API-tokens og appen på telefonen).
            "enheter" -> { item { Enheter67Page(vm) }; item { TokensPage(vm) }; item { App67Page(vm) } }
            "accounts" -> item { AccountsPage(vm) }
            "security" -> { item { SecurityPage(vm, onPrivacyChanged) }; item { Sec51Section(vm) } } // prompt 51: enheter som venter
            "tokens" -> item { TokensPage(vm) }
            // Prompt 67: «AI og modeller» øverst; «Send til Chat etter» og Glimt husker er flyttet til Glimt (glimt67, g67mem).
            "ai" -> { item { Ai67Head(vm) }; item { VoiceSettings56(vm) } /* prompt 56 */; item { AiPage(vm) }; item { PrivacyLogos27(vm) }; item { ChatSettings27(vm) }; item { AiTimeouts23(vm) } }
            // Prompt 67: Glimt-siden og undersidene (ui/Glimt67Ui.kt), App og Finans (ui/InnstillingerMeny.kt).
            "glimt67" -> item { Glimt67Page(vm) }
            "g67mem" -> item { G67MemPage(vm) }
            "g67ent" -> item { G67EntPage(vm) }
            "g67rec" -> item { G67RecPage(vm) }
            "g67sch" -> item { G67SchPage(vm) }
            "g67q" -> item { G67QPage(vm) }
            "app67" -> item { App67Page(vm) }
            "fin67" -> item { Fin67Page(vm) }
            // Prompt 26: gruppert liste som på web, egen side per integrasjon, og Kalendere.
            // Prompt 37: husstandens sporingsnøkler øverst (maskert, bare admin endrer).
            "integ" -> { item { TrkKeys37Section(vm) }; item { IntegList26(vm) } }
            // Prompt 67: «Kalender og gjøremål» som på web – Gjøremål-synken (prompt 44) står under Kalendere; gamle lenker til «huske» havner her.
            "kal" -> { item { KalSettings26(vm) }; item { PLabel("Gjøremål · synk med Home Assistant", modifier = Modifier.padding(start = 4.dp, top = 10.dp)) }; item { TasksSyncPage44(vm) } }
            "huske" -> item { LaunchedEffect(Unit) { vm.openKalSettings26(null) } }
            "media" -> item { MediaSettings45(vm) } // prompt 45: Innstillinger → Media (flyttet fra ⚙ i Media)
            "nyheter" -> item { NewsSettingsContent46(vm, PaperPal.current) } // prompt 46: Innstillinger → Nyheter (flyttet fra ⚙ i Nyheter)
            "cats" -> item { CategoriesPage(vm) }
            "rules" -> item { RulesPage(vm) }
            "stocks" -> item { StocksPrefsPage(vm) }
            "haptics" -> item { HapticsPage(vm) }
            "scan" -> item { ScanPage(vm) }
            "server" -> item { ServerPage47(vm) } // prompt 47: Innstillinger → Server (status, Test, Tilbakestill)
            "data" -> item { DataPage(vm) }
            "backup" -> item { BackupPage(vm) }
            "about" -> item { AboutPage(vm) }
            // Prompt 68: «Brukere og familie» samler brukerne og Logg inn som (fra Konto), Glimt-figur per bruker, Familie og Helse og posisjon.
            USERS68 -> item { Users68Page(vm) }
            "healthpos" -> item { LaunchedEffect(Unit) { vm.settingsPage = USERS68 } } // gamle lenker og søk
            // Prompt 32: den gamle Oppdatering-siden (og lenker hit) går til Nordlys-siden.
            "update" -> item { LaunchedEffect(Unit) { vm.settingsPage = null; vm.openNordlys31() } }
            "sysbackup" -> item { Backup29Page(vm) } // Prompt 29: backup av hele systemet (bare admin)
            else -> sub?.takeIf { it.startsWith("integ:") }?.let { ip -> item { IntegPage26(vm, ip.removePrefix("integ:")) } } ?: if (wide50) settingsHome50(vm) else settingsMain(vm)
        }
    }
    }
    if (vm.appNameEdit) AppNameSheet24(vm)
    if (vm.appIconEdit) AppIconSheet24(vm)
    // Prompt 30: passord-arket for oppdatering/gjenoppretting ligger utenfor listen (komponeres selv om banneret er scrollet bort).
    if (vm.p30.upd.pwFor != null) UpdPwSheet30(vm)
}

private fun androidx.compose.foundation.lazy.LazyListScope.settingsMain(vm: AppViewModel) {
    // Prompt 24: søk og ✦ AI øverst; med tekst i feltet vises bare treffene.
    if (settingsSearch24(vm)) return
    // Prompt 30: oppdateringsbanneret øverst (bare admin, kan ikke skjules her).
    if (upd30Show(vm, home = false)) item { UpdateBanner30(vm, home = false) }
    profileCard17(vm)
    // Prompt 39: PROFIL-gruppen er flyttet til «Appprofil» nederst i APP.
    settingsGroups17(vm)
}

/** Profilkortet øverst (prompt 50: også i høyre kolonne på brett når ingen underside er valgt). */
internal fun androidx.compose.foundation.lazy.LazyListScope.profileCard17(vm: AppViewModel) {
    item {
        val p = PaperPal.current
        PCard(shadow = true) {
            // Prompt 30: hele profilkortet åpner Konto; brukernavnet vises ikke her (bare i Konto → Profil).
            Row(Modifier.fillMaxWidth().clickable(onClickLabel = "Se konto") { vm.settingsPage = "accounts" }.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                GlimtAvatar46(vm, 56.dp, p.surf2, p.ink, label = "Se konto") { vm.settingsPage = "accounts" } // prompt 46: Glimt-ring
                Column(Modifier.weight(1f)) {
                    PSerif(vm.displayName.ifBlank { "Profil" }, 22.sp, maxLines = 1)
                    Text(listOf(roleName(vm.me?.role ?: vm.account?.role), "Se konto ›").filter { it.isNotBlank() }.joinToString(" · "), color = p.mut, fontSize = 13.sp, maxLines = 1)
                    Text(vm.base.substringAfter("://").ifBlank { vm.account?.server?.substringAfter("://") ?: "" }, color = p.mut, fontSize = 12.sp, maxLines = 1, fontFamily = PaperFonts.mono)
                }
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = p.mut, modifier = Modifier.size(22.dp))
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.settingsGroups17(vm: AppViewModel) {
    // Prompt 67 (prompt 50b/66): gruppene som på web – GENERELT, HUSSTAND, GLIMT OG AI, TILKOBLINGER, MODULER og SERVER (ui/InnstillingerMeny.kt).
    // De gamle radene (Finans, Appprofil, Skanning, Server og synk, App-oppdatering …) ligger på undersidene Finans og App.
    menu67(vm).forEach { g ->
        group(g.title) { i ->
            g.rows.forEachIndexed { n, r ->
                SetRow(vm, i(), r.icon, r.title, r.sub, r.value ?: "›", top = n > 0) { r.go() }
            }
        }
    }
    item { Spacer(Modifier.height(4.dp)) }
    // Prompt 38: «Logg ut» (og Lås skjermen) ligger nå under Konto → ØKT (ui/Ui38.kt → Session38).
    item {
        val ctx = LocalContext.current
        val version = remember { runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName }.getOrNull() ?: "–" }
        Text("${vm.appName} · versjon $version", color = PaperPal.current.mut, fontSize = 11.5.sp, fontFamily = PaperFonts.mono,
            modifier = Modifier.fillMaxWidth().padding(top = 10.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

private fun roleName(r: String?) = when (r) { "admin" -> "Admin"; "bruker", "user" -> "Bruker"; null, "" -> ""; else -> r.replaceFirstChar { it.uppercase() } }

/** Gruppe med Plex Mono-etikett og hvitt kort. i() gir neste fargeindeks, så ikonfargene varierer. */
private fun androidx.compose.foundation.lazy.LazyListScope.group(title: String, rows: @Composable ColumnScope.(() -> Int) -> Unit) {
    // Fase 6: sidene som står alene (Konto og sikkerhet … Husstand, Enheter og widgets) har ingen overskrift, som på web.
    item { if (title.isNotBlank()) PLabel(title, modifier = Modifier.padding(start = 4.dp, top = 10.dp)) else Spacer(Modifier.height(10.dp)) }
    item {
        var n = 0
        PCard { rows { n++ } }
    }
}

/** Moduler: hva som finnes i appen og hvor de åpnes. */
@Composable
private fun ModulesSub(vm: AppViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Moduler", modifier = Modifier.padding(start = 4.dp, top = 6.dp))
        PCard {
            SetRow(vm, 0, Icons.Filled.MyLocation, "Familie", "Folk, kart, soner og helse") { vm.openFamily() }
            SetRow(vm, 1, Icons.Filled.Checklist, "Gjøremål", "To-do for hele familien", top = true) { vm.openTasks() }
            SetRow(vm, 2, Icons.Filled.DirectionsBus, "Reise", "Avganger, holdeplasser og sanntid fra Ruter", top = true) { vm.openRuter() }
            SetRow(vm, 3, Icons.Filled.WbSunny, "Vær", "Steder, varsel og Yr mot Storm", top = true) { vm.openWeather() }
            SetRow(vm, 4, Icons.Filled.Newspaper, "Nyheter", "RSS med ✦ AI-sammendrag", top = true) { vm.openNews() }
            SetRow(vm, 5, Icons.Filled.LocalShipping, "Sporing", "Pakker fra e-post og Finn", top = true) { vm.openFromMer(Screen.Tracking) }
            SetRow(vm, 0, Icons.Filled.Language, "Domener", "Cloudflare-statistikk", top = true) { vm.openFromMer(Screen.Domains) }
            SetRow(vm, 1, Icons.Filled.Restaurant, "Mat", "Ukeplan og oppskrifter", top = true) { vm.paperTab("mat") }
        }
    }
}

/* ---------------- Varsler (Innstillinger → Varsler) ---------------- */

/** Hovedbryter, stille timer, tillatelse og «Test varsel», varsellyd (fem innebygde, egen lyd, stille) med volum, og gruppene. */
@Composable
private fun NotifySub(vm: AppViewModel) {
    val p = PaperPal.current
    val ctx = LocalContext.current
    val n = vm.notifyPrefs
    val perm = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) vm.testNotify() }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> uri?.let(vm::uploadSound) }
    val allowed = Notify.allowed(ctx)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PLabel("Varsler", modifier = Modifier.padding(start = 4.dp, top = 6.dp))
        PCard {
            Box(Modifier.hl34(vm, "push", 0.dp)) { PToggle("Varsler", "Hovedbryter for alle varsler fra appen", n.on) { vm.saveNotify(n.copy(on = it)) } } // prompt 34: mål «push»
            Box(Modifier.hl34(vm, "quiet", 0.dp)) { PToggle("Stille timer", "${n.quietFrom}–${n.quietTo}: varsler kommer uten lyd", n.quiet, top = true) { vm.saveNotify(n.copy(quiet = it)) } }
            // Prompt 31: svar fra Glimt som varsel når appen er i bakgrunnen (ai_bg_notify).
            AiBgToggle31(vm)
            ZoneAlertsToggle45(vm) // prompt 45: Sonevarsler (samme valg som Familie → Soner)
            UpdNotifyToggle39(vm) // prompt 39: «Varsle om nye versjoner» flyttet hit fra PROGRAMVARE
            if (n.quiet) Row(Modifier.fillMaxWidth().padding(14.dp, 4.dp, 14.dp, 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TimeChips("Fra", n.quietFrom, listOf("21:00", "22:00", "23:00")) { vm.saveNotify(n.copy(quietFrom = it)) }
                TimeChips("Til", n.quietTo, listOf("06:00", "07:00", "08:00")) { vm.saveNotify(n.copy(quietTo = it)) }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(p.line))
            Row(Modifier.fillMaxWidth().padding(14.dp, 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("Tillatelse på telefonen", color = p.ink, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                    Text(if (allowed) "Tillatt" else "Ikke tillatt ennå", color = if (allowed) p.pos else p.lab, fontSize = 12.5.sp)
                }
                PButton("Test varsel", height = 38.dp) {
                    if (!allowed && android.os.Build.VERSION.SDK_INT >= 33) perm.launch(android.Manifest.permission.POST_NOTIFICATIONS) else vm.testNotify()
                }
            }
        }
        PLabel("Varsellyd", modifier = Modifier.padding(start = 4.dp, top = 10.dp))
        PCard {
            NOTIFY_SOUNDS.forEachIndexed { i, (k, name) ->
                val on = n.sound == k
                Column {
                    if (i > 0) Box(Modifier.fillMaxWidth().padding(start = 14.dp).height(1.dp).background(p.line))
                    Row(
                        Modifier.fillMaxWidth().selectable(selected = on, role = Role.RadioButton) {
                            if (k == "egen" && !n.customSound) pick.launch(arrayOf("audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/*"))
                            else { vm.saveNotify(n.copy(sound = k)); Notify.preview(ctx, k, n.volume) }
                        }.padding(14.dp, 11.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(if (k == "stille") "∅" else "♪", color = if (on) p.lab else p.mut, fontSize = 16.sp)
                        Column(Modifier.weight(1f)) {
                            Text(name, color = p.ink, fontWeight = FontWeight.SemiBold, fontSize = 14.5.sp)
                            if (k == "egen") Text(if (n.customSound) "Lastet opp · trykk «Bytt» for ny" else "Last opp MP3, WAV eller M4A under 1 MB", color = p.mut, fontSize = 12.sp)
                        }
                        if (k == "egen" && n.customSound) Text("Bytt", color = p.lab, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) { pick.launch(arrayOf("audio/*")) }.padding(8.dp, 4.dp))
                        if (on) Icon(Icons.Filled.Check, contentDescription = "Valgt", tint = p.ink, modifier = Modifier.size(19.dp))
                    }
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(p.line))
            VolumeChips39(vm, n) // prompt 39: 20 / 35 / 50 / 70 / 100 %, trykk spiller lyden, «dempet på Android»
            if (n.customSound) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(p.line))
                PRow("Fjern egen lyd", null, "Fjern", p.lab, serif = false) { vm.deleteSound() }
            }
        }
        PLabel("Grupper", modifier = Modifier.padding(start = 4.dp, top = 10.dp))
        PCard {
            NOTIFY_GROUPS.forEachIndexed { i, (k, name) ->
                val sub = when (k) {
                    "pakker" -> "Ny pakke, klar for henting, ute for levering, forsinket og levert"
                    "finans" -> "Kvitteringer til gjennomgang, budsjett og faste trekk"
                    "familie" -> "Når noen kommer til eller forlater en sone"
                    "reise" -> "Avganger, vær og nyheter"
                    else -> "Vibrasjon ved trykk, skann og varsler"
                }
                PToggle(name, sub, n.groups[k] ?: true, top = i > 0) { v ->
                    vm.saveNotify(n.copy(groups = n.groups + (k to v)))
                    if (k == "haptikk") vm.setPref(Haptics.ON, v)
                }
            }
        }
        PLabel("Pakkevarsler", modifier = Modifier.padding(start = 4.dp, top = 10.dp))
        vm.tracking?.let { t ->
            PCard {
                listOf(
                    Triple("found", "Ny pakke funnet", "Når et sporingsnummer dukker opp i e-post eller Finn"),
                    Triple("pickup", "Klar for henting", "Med hentested og frist"),
                    Triple("out", "Ute for levering", "Når budet er på vei til deg"),
                    Triple("delayed", "Forsinket", "Når leveringen er forsinket"),
                    Triple("delivered", "Levert", "Når pakken er levert"),
                ).forEachIndexed { i, (k, name, sub) -> PToggle(name, sub, t.prefs[k] ?: true, top = i > 0) { vm.setTrackingPref(k, it) } }
            }
        } ?: Text("Pakkevarslene vises når Sporing er lastet.", color = p.mut, fontSize = 12.5.sp, modifier = Modifier.padding(4.dp))
        PCard(Modifier.hl34(vm, "haptic")) { SetRow(vm, 2, Icons.Filled.Vibration, "Haptikk", "Styrke og typer", "›") { vm.settingsPage = "haptics" } } // prompt 34: mål «haptic»
    }
}

@Composable
private fun TimeChips(label: String, cur: String, opts: List<String>, onPick: (String) -> Unit) {
    val p = PaperPal.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = p.mut, fontSize = 12.sp)
        opts.forEach { o -> PChip(o, o == cur) { onPick(o) } }
    }
}

/* ---------------- Navn på appen og App-ikon ---------------- */

/** Forhåndsvisning av app-ikonene (samme former som de adaptive ikonene i res/drawable). */
@Composable
internal fun AppIconPreview(key: String, appName: String, modifier: Modifier) {
    // Prompt 39: standardikonet er nå «H·» fra app-icon-maskable-512.png (res/drawable-nodpi/app39_maskable.png).
    if (key != "monogram" && key != "rom") {
        androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(no.kristo.finanshub.R.drawable.app39_maskable), null,
            modifier.clip(RoundedCornerShape(16.dp)), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
        return
    }
    Canvas(modifier.clip(RoundedCornerShape(16.dp))) {
        val u = size.minDimension / 1024f
        fun rr(x: Float, y: Float, w: Float, h: Float, r: Float, c: Color) =
            drawRoundRect(c, Offset(x * u, y * u), androidx.compose.ui.geometry.Size(w * u, h * u), androidx.compose.ui.geometry.CornerRadius(r * u, r * u))
        val paper = Color(0xFFF3EFE6); val ink = Color(0xFF1B1A17); val red = Color(0xFFB23A2A)
        when (key) {
            "monogram" -> {
                drawRect(red)
                val fold = Path().apply { moveTo(1024 * u, 760 * u); lineTo(760 * u, 1024 * u); lineTo(1024 * u, 1024 * u); close() }
                drawPath(fold, Color(0xFF8E2B1E))
                // Forbokstaven i appnavnet som enkel serif-blokk (H, T …): stolper og tverrligger.
                val ch = appName.firstOrNull()?.uppercaseChar() ?: 'H'
                if (ch == 'T') { rr(300f, 270f, 424f, 70f, 6f, paper); rr(472f, 270f, 80f, 420f, 6f, paper) }
                else { rr(318f, 270f, 90f, 420f, 6f, paper); rr(616f, 270f, 90f, 420f, 6f, paper); rr(318f, 450f, 388f, 60f, 6f, paper) }
                drawCircle(paper, 34 * u, Offset(742 * u, 350 * u))
            }
            "rom" -> {
                drawRect(ink)
                val house = Path().apply { moveTo(512 * u, 196 * u); lineTo(820 * u, 452 * u); lineTo(820 * u, 828 * u); lineTo(204 * u, 828 * u); lineTo(204 * u, 452 * u); close() }
                drawPath(house, paper)
                rr(276f, 500f, 216f, 140f, 18f, red); rr(532f, 500f, 216f, 140f, 18f, ink); rr(276f, 672f, 216f, 104f, 18f, ink); rr(532f, 672f, 216f, 104f, 18f, ink)
            }
            else -> {
                drawRect(paper)
                val roof = Path().apply { moveTo(232 * u, 470 * u); lineTo(512 * u, 236 * u); lineTo(792 * u, 470 * u) }
                drawPath(roof, ink, style = Stroke(56 * u, cap = StrokeCap.Round))
                rr(312f, 480f, 400f, 300f, 28f, ink)
                listOf(526f, 604f, 682f).forEachIndexed { i, y ->
                    rr(352f, y, 320f, 56f, 12f, paper)
                    drawCircle(if (i == 0) red else ink, 14 * u, Offset(628 * u, (y + 28) * u))
                }
            }
        }
    }
}

/* ================= Huskeliste (ny fane) ================= */

private fun dueText(due: String?, today: String): String? {
    if (due == null) return null
    val d = runCatching { LocalDate.parse(due) }.getOrNull() ?: return due
    val t = LocalDate.parse(today)
    return when {
        d.isBefore(t) -> "Forfalt ${d.dayOfMonth}.${d.monthValue}."
        d == t -> "I dag"
        d == t.plusDays(1) -> "I morgen"
        d.isBefore(t.plusDays(7)) -> d.dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL, NB16).replaceFirstChar { it.uppercase() }
        else -> "${d.dayOfMonth}.${d.monthValue}."
    }
}

/** Toppbilde for egne sider (Huskeliste, Yr mot Storm): mørk gradient med kicker, tittel og tilbake-pille. */
@Composable
internal fun ModuleHero(kicker: String, title: String, back: String, onBack: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(0xFF4A5A6A), Color(0xFF2A3440), Color(0xFF1D242C))))
            .statusBarsPadding().padding(18.dp, 10.dp, 18.dp, 22.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.height(34.dp).clip(CircleShape).background(Color(0x8C1B1A17)).clickable(onClick = onBack).padding(start = 10.dp, end = 14.dp), contentAlignment = Alignment.Center) {
                Text(back, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            }
            Column {
                PSerif(kicker, 15.sp, Color.White.copy(alpha = .9f), italic = true, weight = FontWeight.Normal, maxLines = 1)
                PSerif(title, 34.sp, Color.White, maxLines = 1)
            }
        }
    }
}

/* ================= Vær: Yr mot Storm ================= */

/** Neste 24 timer (temperatur som to linjer, nedbør som søyler) og 7 dager med avvik i makstemperatur og hvor enige de er. */
@Composable
internal fun CompareScreen(vm: AppViewModel) {
    val p = PaperPal.current
    BackHandler { vm.compareOpen = false }
    val c = vm.wxCompare
    val yr = Color(0xFF0F7BC4)
    val st = Color(0xFFB23A2A)
    Box(Modifier.fillMaxSize().background(p.bg)) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(0.dp, 0.dp, 0.dp, 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { ModuleHero(c?.place ?: "Vær", "Yr mot Storm", "‹ Vær") { vm.compareOpen = false } }
            vm.wxCompareError?.let { e -> item { Text(e, color = p.lab, fontSize = 13.sp, modifier = Modifier.padding(horizontal = 18.dp)) } }
            if (c == null && vm.wxCompareError == null) item { Box(Modifier.fillMaxWidth().padding(30.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = p.ink) } }
            if (c != null) {
                item {
                    PCard(Modifier.padding(horizontal = 16.dp)) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                PLabel("Neste 24 timer", modifier = Modifier.weight(1f))
                                Legend("Yr", yr); Legend("Storm (ECMWF)", st)
                            }
                            CompareChart(c.hours, yr, st, Modifier.fillMaxWidth().height(170.dp))
                            c.agreement?.let { a -> Text("Enighet neste døgn: $a %", color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }
                }
                item {
                    PCard(Modifier.padding(horizontal = 16.dp)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            PLabel("7 dager")
                            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                                Text("Dag", color = p.mut, fontSize = 11.5.sp, modifier = Modifier.weight(1.1f))
                                Text("Yr", color = yr, fontSize = 11.5.sp, modifier = Modifier.weight(1f))
                                Text("Storm", color = st, fontSize = 11.5.sp, modifier = Modifier.weight(1f))
                                Text("Avvik", color = p.mut, fontSize = 11.5.sp, modifier = Modifier.weight(.8f))
                                Text("Enige", color = p.mut, fontSize = 11.5.sp, modifier = Modifier.weight(.8f))
                            }
                            c.days.forEachIndexed { i, d ->
                                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.line))
                                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(dayName(d.date), color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1.1f), maxLines = 1)
                                    Text("${deg(d.yrHi)}/${deg(d.yrLo)}", color = p.ink, fontSize = 13.sp, fontFamily = PaperFonts.mono, modifier = Modifier.weight(1f))
                                    Text("${deg(d.ecHi)}/${deg(d.ecLo)}", color = p.ink, fontSize = 13.sp, fontFamily = PaperFonts.mono, modifier = Modifier.weight(1f))
                                    Text(d.diffHi?.let { (if (it > 0) "+" else "") + String.format(java.util.Locale.US, "%.1f°", it) } ?: "–",
                                        color = if ((d.diffHi ?: 0.0).let { Math.abs(it) } >= 3) p.lab else p.mut, fontSize = 12.5.sp, modifier = Modifier.weight(.8f))
                                    Text(d.agree?.let { "$it %" } ?: "–", color = if ((d.agree ?: 100) < 60) p.lab else p.pos, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(.8f))
                                }
                            }
                        }
                    }
                }
                item {
                    Text("Yr: MET Norge (api.met.no). Storm har ikke et åpent API, så ECMWF fra Open-Meteo brukes som nærmeste kilde.",
                        color = p.mut, fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = 18.dp))
                }
            }
        }
    }
}

private fun deg(v: Double?) = v?.let { "${Math.round(it)}°" } ?: "–"

private fun dayName(d: String) = runCatching {
    val x = LocalDate.parse(d.take(10))
    if (x == LocalDate.now()) "I dag" else x.dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, NB16).replaceFirstChar { it.uppercase() } + " ${x.dayOfMonth}."
}.getOrDefault(d)

@Composable
private fun Legend(name: String, c: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(10.dp, 3.dp).background(c))
        Text(name, color = PaperPal.current.mut, fontSize = 11.sp)
    }
}

/** Temperatur som to linjer og nedbør som søyler (Yr venstre halvdel av søylen, Storm høyre). */
@Composable
private fun CompareChart(h: List<CmpHour>, yr: Color, st: Color, modifier: Modifier) {
    val p = PaperPal.current
    val temps = h.flatMap { listOfNotNull(it.yrTemp, it.ecTemp) }
    val lo = (temps.minOrNull() ?: 0.0) - 1
    val hi = (temps.maxOrNull() ?: 10.0) + 1
    val mm = (h.flatMap { listOfNotNull(it.yrMm, it.ecMm) }.maxOrNull() ?: 0.0).coerceAtLeast(2.0)
    Column(modifier) {
        Canvas(Modifier.fillMaxWidth().weight(1f)) {
            if (h.size < 2) return@Canvas
            val w = size.width; val ht = size.height
            val step = w / (h.size - 1)
            fun y(t: Double) = (ht * 0.78f) - ((t - lo) / (hi - lo)).toFloat() * (ht * 0.74f)
            h.forEachIndexed { i, x ->
                val bw = step * 0.38f
                x.yrMm?.let { m -> val bh = (m / mm).toFloat() * ht * 0.2f; drawRect(yr.copy(alpha = .35f), Offset(i * step - bw, ht - bh), androidx.compose.ui.geometry.Size(bw, bh)) }
                x.ecMm?.let { m -> val bh = (m / mm).toFloat() * ht * 0.2f; drawRect(st.copy(alpha = .35f), Offset(i * step, ht - bh), androidx.compose.ui.geometry.Size(bw, bh)) }
            }
            fun line(sel: (CmpHour) -> Double?, c: Color) {
                val path = Path()
                var started = false
                h.forEachIndexed { i, x -> sel(x)?.let { t -> if (!started) { path.moveTo(i * step, y(t)); started = true } else path.lineTo(i * step, y(t)) } }
                drawPath(path, c, style = Stroke(5f, cap = StrokeCap.Round))
            }
            line({ it.yrTemp }, yr)
            line({ it.ecTemp }, st)
        }
        Row(Modifier.fillMaxWidth()) {
            listOf(0, h.size / 4, h.size / 2, 3 * h.size / 4, h.size - 1).distinct().forEach { i ->
                Text(h.getOrNull(i)?.t?.let { t -> t.substringAfter('T').take(2) } ?: "", color = p.mut, fontSize = 10.sp, modifier = Modifier.weight(1f))
            }
        }
    }
}

/* ================= Hjem: Posisjon, Bolig og Huskeliste ================= */

/**
 * Posisjon · Familie (prompt 20, kort h6): to kolonner, avatar 34×34 i personens farge med to bokstaver og statusprikk,
 * navn og linje 2 (sone, «Går · Bislett», strøk, «Sist sett 14:32» eller «Deler ikke posisjon»). «Du» først, maks 4 (siste blir +N).
 */
@Composable
internal fun HomePositionCard(vm: AppViewModel) {
    val p = PaperPal.current
    GjentaMensSynlig { while (true) { vm.loadPositions(); delay(60_000) } }
    val list = vm.famPositions
    PCard(onClick = { vm.openFamily() }) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("POSISJON · FAMILIE", color = p.lab, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, fontFamily = PaperFonts.mono,
                    letterSpacing = 1.26.sp, modifier = Modifier.weight(1f))
                Text("kart ›", color = p.mut, fontSize = 12.sp)
            }
            if (list == null) Text("Se hvor familien er, soner og helse.", color = p.mut, fontSize = 13.sp)
            else if (list.isEmpty()) Text("Ingen i familien ennå.", color = p.mut, fontSize = 13.sp)
            else {
                val shown = if (list.size > 4) list.take(3) else list
                val cells: List<PosCard?> = shown + (if (list.size > 4) listOf(null) else emptyList())
                cells.chunked(2).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        row.forEach { c ->
                            Box(Modifier.weight(1f)) { if (c != null) PosCell(vm, c) else PosMore(list.size - 3) }
                        }
                        if (row.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun PosCell(vm: AppViewModel, c: PosCard) {
    val p = PaperPal.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(36.dp)) {
            ServerImage(vm, c.photo, Modifier.size(34.dp).clip(CircleShape).background(Color(c.color))) {
                Text(c.initials, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, fontFamily = PaperFonts.sans, modifier = Modifier.align(Alignment.Center))
            }
            val dot = when (c.status) { "fresh" -> Color(0xFF2F7A4F); "stale" -> Color(0xFFD9A400); else -> Color(0xFF8A8578) }
            Box(Modifier.align(Alignment.BottomEnd).size(10.dp).clip(CircleShape).background(p.card).padding(2.dp).clip(CircleShape).background(dot))
        }
        Column(Modifier.weight(1f)) {
            Text(c.name, color = p.ink, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(c.line2, color = p.mut, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun PosMore(n: Int) {
    val p = PaperPal.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(34.dp).clip(CircleShape).background(p.surf2), contentAlignment = Alignment.Center) {
            Text("+$n", color = p.ink, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
        }
        Text("Se alle", color = p.mut, fontSize = 12.sp)
    }
}

@Composable
internal fun HomeBoligCard(vm: AppViewModel) {
    val p = PaperPal.current
    val b = vm.homeBolig
    PCard(onClick = { vm.paperTab("fin"); vm.openFromMer(Screen.Folders); b?.id?.toIntOrNull()?.let { vm.openFolder(it) } }) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row { PLabel("Bolig", modifier = Modifier.weight(1f)); Text((b?.name ?: "Boliger") + " ›", color = p.mut, fontSize = 12.sp, maxLines = 1) }
            if (b == null) Text("Utgifter, regninger og kvitteringer for boligen.", color = p.mut, fontSize = 13.sp)
            else {
                Row(verticalAlignment = Alignment.Bottom) {
                    PSerif("${n0(b.spent)} kr", 26.sp, maxLines = 1, modifier = Modifier.weight(1f))
                    Text(b.budget?.let { "av ${n0(it)} kr" } ?: "brukt denne måneden", color = p.mut, fontSize = 12.sp)
                }
                b.budget?.takeIf { it > 0 }?.let { bud ->
                    Box(Modifier.fillMaxWidth().height(5.dp).clip(CircleShape).background(p.line)) {
                        Box(Modifier.fillMaxHeight().fillMaxWidth((b.spent / bud).toFloat().coerceIn(0.02f, 1f)).clip(CircleShape).background(if (b.spent > bud) p.lab else p.ink))
                    }
                }
                if (b.review > 0) Text("${b.review} til gjennomgang", color = p.lab, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                b.nextTitle?.let { t -> Text("Neste: $t${b.nextAmount?.let { " · ${n0(it)} kr" } ?: ""}${b.nextDate?.let { " · " + dueText(it.take(10), LocalDate.now().toString()) } ?: ""}", color = p.mut, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        }
    }
}

@Composable
internal fun HomeTasksCard(vm: AppViewModel) {
    val p = PaperPal.current
    val next = vm.taskNext
    PCard(onClick = { vm.openTasks() }) {
        Column(Modifier.padding(14.dp, 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PLabel("Gjøremål", modifier = Modifier.weight(1f))
                Text("+ Ny", color = p.lab, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) { vm.openTasks(newTask = true) }.padding(8.dp, 4.dp))
            }
            if (next.isEmpty()) Text("Ingen oppgaver. Trykk + Ny for å legge til.", color = p.mut, fontSize = 13.sp, modifier = Modifier.padding(vertical = 6.dp))
            next.forEach { t ->
                Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.size(20.dp).clip(CircleShape).border(2.dp, p.mut, CircleShape).clickable(role = Role.Button, onClickLabel = "Merk som gjort") { vm.toggleTask(t.id) })
                    Text(t.title, color = p.ink, fontSize = 14.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    dueText(t.due, LocalDate.now().toString())?.let { Text(it, color = if (t.due!! < LocalDate.now().toString()) p.lab else p.mut, fontSize = 11.5.sp) }
                }
            }
        }
    }
}

/* ================= Sporing: velg flere ================= */

/** Linja når pakker er valgt: Velg alle, Arkiver (Gjenopprett i Arkiv) og Slett (må bekreftes med et ekstra trykk). */
@Composable
internal fun TrkPickBar(vm: AppViewModel, ids: List<String>, archive: Boolean) {
    val p = PaperPal.current
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(p.ink).padding(12.dp, 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("${vm.trkPicked.size} valgt", color = p.bg, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.weight(1f))
            Text("Ferdig", color = p.bg, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.clip(CircleShape).clickable(role = Role.Button) { vm.trkPickDone() }.padding(10.dp, 4.dp))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BarBtn(if (vm.trkPicked.containsAll(ids) && ids.isNotEmpty()) "Velg ingen" else "Velg alle", Modifier.weight(1f)) { vm.trkPickAll(ids) }
            BarBtn(if (archive) "Gjenopprett" else "Arkiver", Modifier.weight(1f)) { vm.trkBulk(if (archive) "unarchive" else "archive") }
            BarBtn(if (vm.trkConfirmDelete) "Bekreft sletting" else "Slett", Modifier.weight(1f), danger = true) {
                if (vm.trkConfirmDelete) vm.trkBulk("delete") else vm.trkConfirmDelete = true
            }
        }
    }
}

@Composable
private fun BarBtn(text: String, modifier: Modifier, danger: Boolean = false, onClick: () -> Unit) {
    val p = PaperPal.current
    Box(modifier.height(38.dp).clip(CircleShape).background(if (danger) p.lab else p.bg.copy(alpha = .14f)).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Text(text, color = if (danger) p.onLab else p.bg, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp, maxLines = 1)
    }
}

/* ================= Ikoner i fanelinja ================= */

/** Ikonene i fanelinja tegnes som vektorikoner (tegnene finnes ikke i alle fonter, f.eks. «◉» for Familie). */
internal fun glyphVector(g: String): ImageVector? = when (g) {
    "kr" -> Icons.Filled.AccountBalanceWallet
    "◐" -> Icons.Filled.Restaurant
    "◎" -> Icons.Filled.Language
    "▣" -> Icons.Filled.LocalShipping
    "◉" -> Icons.Filled.Map
    "⇄" -> Icons.Filled.DirectionsBus
    "☀" -> Icons.Filled.WbSunny
    "▤" -> Icons.Filled.Newspaper
    "↗" -> Icons.AutoMirrored.Filled.ShowChart
    "⌂" -> Icons.Filled.Home
    "↻" -> Icons.Filled.Autorenew
    "♪" -> Icons.Filled.MusicNote
    "⌕" -> Icons.Filled.Search
    "⋯" -> Icons.Filled.MoreHoriz
    "★" -> Icons.Filled.Star
    "♥" -> Icons.Filled.Favorite
    "✉" -> Icons.Filled.Mail
    "⚑" -> Icons.Filled.Flag
    "◆" -> Icons.Filled.Diamond
    "✓" -> Icons.Filled.Checklist
    // Prompt 25: tegnene i Finans-, Domener- og Abonnement-linjene og de nye ikonene fra iOS (bolt, leaf, bag, calendar).
    "≡" -> Icons.AutoMirrored.Filled.List
    "◔" -> Icons.Filled.PieChart
    "▥" -> Icons.Filled.AccountBalance
    "◍" -> Icons.Filled.People
    "⚡" -> Icons.Filled.Bolt
    "☘" -> Icons.Filled.Eco
    "◘" -> Icons.Filled.ShoppingBag
    "▦" -> Icons.Filled.CalendarMonth
    "✦" -> Icons.Filled.AutoAwesome
    "•" -> Icons.Filled.Circle
    // Prompt 32: Familie-linja (Soner, Helse) i «Rediger fanelinjen».
    // Prompt 46 (claude-code-familie-ikoner-soner-helse.md): egne strekikoner (24×24, strek 1,8) for Soner og Helse.
    "◌" -> FamIcons46.zones
    "♡" -> FamIcons46.health
    // Prompt 40: sidene fra Mer i fanelinja.
    "☑" -> Icons.Filled.Checklist
    "✿" -> Icons.Filled.Cake
    "✧" -> Icons.Filled.Summarize
    "≣" -> Icons.Filled.RssFeed
    "✝" -> Icons.Filled.MenuBook
    "≈" -> Icons.Filled.Waves
    "⚙" -> Icons.Filled.Settings
    // Fase 6: tegnene i modullisten (shared/schemas/moduler.json) som appen ikke hadde fra før (Moduler.MODUL_TEGN).
    "▶" -> Icons.Filled.PlayCircle
    "☼" -> Icons.Filled.WbSunny
    "¶" -> Icons.Filled.Newspaper
    "✎" -> Icons.Filled.School
    "⚒" -> Icons.Filled.Handyman
    "⌁" -> Icons.Filled.Lan
    "✶" -> Icons.Filled.NightsStay
    else -> null
}

@Composable
internal fun GlyphIcon(g: String, color: Color, size: Dp = 17.dp) {
    // Prompt 25: aldri tekst. Et ikonnavn fra iOS/web («creditcard») oversettes; ukjent gir et standardikon.
    val v = glyphVector(g) ?: iconNameGlyph25(g)?.let { glyphVector(it) } ?: Icons.Filled.Apps
    Icon(v, null, tint = color, modifier = Modifier.size(size))
}
