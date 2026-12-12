# Skjold design language

Shared by every client (web, Apple, Android). Inspired by Apple's Human Interface Guidelines and
the browsing patterns of modern media servers – original artwork and layout, nothing copied.

## Principles
1. **Content first** – artwork fills the screen; chrome is translucent and recedes.
2. **Depth through material** – blurred "glass" surfaces (Apple: system materials / Liquid Glass on
   iPhone, iPad and Apple TV 26+, web: `backdrop-filter`, Android: translucent surfaces + blur on API 31+).
   The Mac app has no Liquid Glass – it follows the web client (owner's decision 9.12.2026, see «Mac-appen»).
3. **One accent colour** – Skjold amber `#FFB340` (dark) / `#E08A00` (light). Used for primary
   buttons, progress bars, focus rings, selected states. Never for large areas.
   Each user can swap it for another colour theme (Havblå, Nordlys, Solnedgang, Fiolett, Rosé, Grafitt – `accentTheme`,
   docs/API.md «Fargetema»); brand elements (logo, Skjold Cloud ring, sign-in) stay gold.
4. **Dark by default**, light mode supported on phone/web.
5. **Focus is the UI on TV** – focused card scales to 1.08 with soft shadow and lifted parallax;
   everything is reachable with D-pad / Siri Remote.

## Tokens
| token | dark | light |
|---|---|---|
| background | `#0B0B0F` | `#F5F5F7` |
| surface (elevated) | `rgba(28,28,32,0.72)` + blur 30 | `rgba(255,255,255,0.72)` + blur 30 |
| separator | `rgba(255,255,255,0.10)` | `rgba(0,0,0,0.10)` |
| label | `#FFFFFF` | `#1D1D1F` |
| secondary label | `rgba(235,235,245,0.62)` | `rgba(60,60,67,0.62)` |
| accent | `#FFB340` | `#E08A00` |
| played badge / success | `#32D74B` | `#28A745` |

Typography: system font (SF Pro / Roboto Flex / system-ui). Large title 34/700, title 22/700,
headline 17/600, body 17/400, footnote 13/400, caption 12/500 uppercase tracking +0.04em for
metadata pills. Corner radius: cards 12, buttons 12 (capsule for pill buttons), sheets 20.
Spacing scale: 4, 8, 12, 16, 20, 24, 32, 48. Screen side gutter: 16 phone, 24 tablet, 48 desktop, 80 TV.

## Screens (all clients)
* **Home** – full-bleed hero carousel (backdrop + title logo + rating/year/genre pills + "Spill av"
  and "Mer info"), then horizontal shelves: *Fortsett å se* (16:9 thumbs with progress bar),
  *Neste episode*, *Nylig lagt til – Filmer*, *Nylig lagt til – Serier*, recommendation rows
  (*Fordi du så …*, genre rows, *Høyest rangert*).
* **Library** – poster grid (2:3), filter chips (genre, unwatched, favourites), sort menu, A–Z.
* **Detail** – backdrop with gradient fade into background, logo/title, metadata line
  (year · rating · runtime · age rating · 4K/HDR/Dolby badges), Play/Resume (with progress),
  Trailer, Watched toggle, Favourite, Download, "…" menu (Fix match, Edit metadata, Refresh,
  Edit intro/credits, Subtitles). Overview, cast & crew row (circle portraits) → person page,
  seasons segmented picker + episode list (thumb, number, title, runtime, overview, progress), "More like this".
* **Player** – native player where possible (AVPlayerViewController / Media3). Overlays: **"Hopp over intro"**
  pill bottom-right while inside an intro segment (auto-skip optional), **"Neste episode"** card with
  countdown during credits, audio/subtitle picker (language list + "Søk etter undertekster…"), subtitle
  offset ±0.1 s/±1 s, quality picker (Auto/Original/1080p/720p/480p/360p) – defaults from preferences
  depending on Wi-Fi vs. cellular.
* **Search** – instant search with sections Filmer / Serier / Episoder / Personer.
* **Downloads** – list grouped by show, storage used, quality chooser when downloading.
* **Settings** – server, account, playback (quality Wi-Fi / mobile data, subtitle language & mode,
  audio language, auto-skip intro, autoplay next), admin (libraries, users, metadata keys, remote access).

UI language: Norwegian (bokmål) first.

## Designsystemet på web (Skjold Media web, `web/`)

Gjennomgått 30.11.2026 for å gjøre hele webklienten enhetlig: alle sider skal se ut som de er laget fra ett tydelig
system. Oppsettet følger Plex Web, uttrykket Silo, i Skjold-merkevaren (CLAUDE.md regel 5 og 6). To valg eieren har
tatt står fast: systemskriften for tekst (Sora bare i logoen) og den lyse koksgrå flaten (`#1f1f1f`).

### Kartlegging (før)

Stilfilene i `web/src/styles/`: `tokens` (grunnverdier), `base` (nullstilling, typografi), `components` (felles
kontroller), `layout` (toppfelt, sidepanel, søkeliste), `browse` (sidehode, hyller, kort, detaljside), `pages`,
`library` (biblioteksider, samlinger), `arr` (kalender, «Søk og last ned», serverkø), `livetv`, `party` («Se sammen»),
`player`, `miniplayer`, `extras`, `metaeditor`, `linkdevice`, `profiles` («Hvem ser på?»), `settings` (administrasjonen,
`a-`-klassene), `onboarding` og `cloud` (oppsett og innlogging, regel 3), `splash`, `motion` og `free` (Gratis filmer).

Funn:
- **To tokensystemer.** Bla-delen brukte `--label`, `--separator`, `--fill` …, administrasjonen sine egne `--a-*` med
  andre verdier (tekst `#f3f1ec` mot `#fff`, rødt `#f2685e` mot `#ff453a`, grønt `#5bd38a` mot `#32d74b`).
- **Mange knappevarianter:** `.btn` (12 px hjørner, 44 høy, gull primær), `.abtn` (10 px, 36 høy, hvit primær),
  `.btn--white` + `.btn--pill` (hvite kapsler i samlinger og «Søk og last ned»), `.party-btn` (kapsler, 46 høy),
  `.pp-btn` (glasskapsler), `.crash__btn`, `.btn--play` (4 px hjørner), `.cal-today-btn`, `.lib-shuffle`,
  `.selbar__btn`. Ikonknappene `.icon-btn`, `.dbtn`, `.phead__icon` og `.shelf__arrow` hadde ulike størrelser og farger.
- **Hjørner:** 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24 og 26 px om hverandre. Plakater 4 px,
  samlinger 8 px, kort i «Søk og last ned» 14 px.
- **Skriftstørrelser:** 31 ulike verdier (10–62 px, også 12,5 / 13,5 / 14,5 / 15,5), vektene 650 og 750 i tillegg
  til 400–800.
- **Sidehoder:** Hjem og Direkte-TV brukte Plex-raden (`PageHeader`), bibliotekene en egen sti i mono
  («BIBLIOTEK / FILMER») med faner i en kapsel til høyre, Nedlastinger, Kalender, Søk, Favoritter, For deg og
  «Søk og last ned» en stor tittel på 34 px, «Se sammen» et øyenbryn og en kjempetittel, samlingene en sti og en
  tittel på 30 px.
- **Flater:** kort i kalenderen, køen og forespørslene var mørkere enn lerretet (`#18181a`), gruppene i innstillingene
  lysere (`#272727`), radene i Nedlastinger gjennomsiktige. Menyer fantes i tre utgaver (`#242426` med 8 px hjørner,
  glass med 14 px, `.alist` med ramme), søkelisten hadde egen gradient, skuffer og ark i administrasjonen var nesten
  svarte (`#121214`).
- **Valgt tilstand:** segmentet i bla-delen var en mørk flate med skygge, i administrasjonen hvitt; filtre hvite;
  bryteren grønn (51 × 31) i bla-delen og gull (44 × 26) i administrasjonen.
- **Seksjonstitler:** 26 px (hyller), 22 px (aktivitet), 20 px («Søk og last ned»), 13 px (innstillinger).
- **Fokusring:** 3 px / 3 px i bla-delen, 2 px / 2 px i administrasjonen.
- **Små etiketter:** dels systemskrift i versaler, dels IBM Plex Mono, med 0,04–0,22 em sperring.

### Systemet (nå)

Alt står i `web/src/styles/tokens.css`. Stilfilene bruker rollene, ikke egne fargekoder. De gamle navnene
(`--label`, `--separator`, `--bg-elevated`, `--a-*`) finnes fortsatt, men peker på rollene.

| Rolle | Token | Verdi |
|---|---|---|
| Lerret | `--bg` | `#1f1f1f` |
| Panel (sidepanelet) | `--surface-1` | `#252525` |
| Kort, grupper, felt | `--surface-2` | `#2a2a2a` |
| Hevet (hover, valgt) | `--surface-3` | `#333333` |
| Menyer, lister, dialoger | `--surface-pop` | `#2c2c2c` + `--line-strong` + `--shadow-pop` |
| Linjer | `--line` / `--line-strong` | hvit 8 % / 14 % |
| Tekst | `--text` / `--text-2` / `--text-3` | `#f2f2ee` / 64 % / 40 % |
| Aksent (fargetemaet) | `--accent`, `--accent-base`, `--accent-light`, `--accent-soft` | standard Skjold-gull |
| Status | `--success` / `--danger` / `--warning` / `--info` | `#5bd38a` / `#f2685e` / `#e8a33a` / `#7aa7ff` |

- **Skrift:** systemskriften (`--font`), IBM Plex Mono (`--font-mono`) for tall, koder og små etiketter, Sora
  (`--font-brand`) bare i ordmerket. Skala: `--fs-micro` 10, `--fs-label` 11, `--fs-caption` 12, `--fs-small` 13,
  `--fs-control` 14, `--fs-body` 15, `--fs-headline` 17, `--fs-subtitle` 20, `--fs-heading` 22 (seksjoner og hyller),
  `--fs-title` 28 (sidetitler i administrasjonen og enkeltsider), `--fs-hero` 26–36 (detaljsider: film, serie, person,
  samling), `--fs-display` 32–48 (hero og landingssider). Vekter: 400, 500, 600, 700 og 800 (bare display).
  Klassene `.t-display`, `.t-title`, `.t-heading`, `.t-headline` og `.t-label` (mono, versaler, 0,14 em).
- **Hjørner:** `--r-xs` 4, `--r-sm` 8 (plakater, miniatyrer, menyvalg), `--r-md` 12 (knapper, felt, segmenter),
  `--r-lg` 16 (kort, grupper, menyer, sidepanelet), `--r-xl` 24 (dialoger og ark), `--r-pill` (filtre, merker, søk).
- **Avstand:** `--s1`–`--s8` = 4, 8, 12, 16, 20, 24, 32, 48. Sidemarg `--gutter` 16–64 etter bredde.
- **Kontrollhøyder:** `--ctl-sm` 32, `--ctl-md` 38, `--ctl-lg` 46.
- **Skygger:** `--shadow-1` (små hevinger), `--shadow-card` (kort som løftes), `--shadow-pop` (alt som flyter).
- **Fokus:** `--focus-ring` (2 px aksent) med `--focus-offset` 2 px overalt.
- **Bevegelse:** `--dur-1`–`--dur-4` og `--ease-*` (se `motion.css`).

### Komponentene

Klassene ligger i `components.css`; React-komponentene i `components/` (og `pages/settings/ui.tsx` for administrasjonen,
som nå lager de samme klassene).

- **Knapp** `.btn` (+ `--play`, `--primary`, `--ghost`, `--danger`, `--glass`, `--sm`, `--lg`, `--icon`, `--block`,
  `.is-on`): avrundet rektangel. Standard er grå flate med tynn ramme. **Fargeregelen (eierens valg 30.11.2026):**
  - `.btn--play` = aksentfargen (gull): bare avspilling – «Spill av», «Fortsett», «Fortsett å se», «Se igjen»,
    «Spill alle», «Se nå», «Se med», «Start» i «Se sammen» og «Spill av nå» på neste episode.
  - `.btn--primary` = hvit med svart tekst: alle andre hovedhandlinger – «Lagre», «Lag rom», «Opprett», «Be om»,
    «Legg til», lagrelinjen i innstillingene, dialoger. Samme uttrykk som den hvite kapselen på innlogging og oppsett.
    I administrasjonen gir både `variant="primary"` og `variant="gold"` hvit primærknapp.
  - Én hovedhandling per flate. Resten er standard (grå) eller ghost.
- **Ikonknapp** `.icon-btn` (runde 40 / 32 / 52), og samme utseende på `.phead__icon`, `.shelf__arrow` og `.dbtn`.
- **Merke** `.pill` (mono, versaler, kapsel – 4K, HDR, PERSONLIG) og kvalitetsmerkene `.qbadge` på kortene.
- **Statusmerke** `.tag` / `.apill` (vanlig tekst i kapsel, med tone).
- **Filter** `.chip` / `.a-fpill`; **segment** `.segmented` / `.a-seg`: valgt = lys flate med mørk tekst.
- **Felt** `.input` / `.afield` / `.aselect` (38 høye, `--surface-3`, aksentring ved fokus), **søkefelt** `.searchfield`
  (kapsel, som søket i toppfeltet), **bryter** `.switch` / `.aswitch` (44 × 26, aksent når den er på).
- **Kort og grupper** `.surface` / `.glass-card` / `.agroup`: `--surface-2`, `--line`, `--r-lg`.
- **Sidehode** `PageHeader` (`.phead`): navn og server til venstre, faner i midten, verktøy til høyre. Brukes på
  sidene i bla-delen: Hjem, detaljsidene, samlingene, Nedlastinger, Kalender, Søk, «Søk og last ned», For deg,
  Favoritter, Direkte-TV og «Se sammen».
- **Bibliotekhodet** (`.lib-head`, eierens valg 30.11.2026): biblioteksidene (Filmer, Serier og de andre
  bibliotekene) beholder Silo-hodet – stien «BIBLIOTEK / FILMER» i IBM Plex Mono til venstre, «Bland» og fanene
  «Anbefalt / Bibliotek / Samlinger» i en glasskapsel til høyre. Det bygger på de felles tokens og `.btn`. Administrasjonen bruker `Page` (ikon, tittel `--fs-title`,
  beskrivelse, handlinger) med valgt side markert som i sidepanelet (aksenttekst og strek i kanten).
- **Seksjonshode** `.sect-head` og hyllene `.shelf__title` (`--fs-heading`).
- **Tom tilstand / feil / lasting** `EmptyState`, `ErrorState`, `PageLoader`, `Spinner` (`components/Feedback.tsx`);
  i grupper i administrasjonen `.a-empty` med samme tekststil.
- **Plugin-ikoner** `PluginIcon` (`components/pluginIcons.tsx`, data i `pluginCatalog.ts`): Skjolds egne glyfer for vanlige
  Jellyfin-plugins (TMDb, OMDb, TVDB, AniDB, MusicBrainz …) og én per kategori, på dempede flater i merkevarens toner.
  Aldri tredjepartslogoer. Innstillingene til pluginene vises i Skjolds eget ark (`pages/settings/PluginSettings.tsx`).
- **Dialog / ark / meny / varsel** `Modal`, `Menu`, `.popover`, `.sdrop`, `.alist`, `.a-sheet`, `.a-drawer`, `.toast`:
  alle på `--surface-pop` med `--line-strong` og `--shadow-pop`.

### Hover på iPad (musepeker, styreflate og Apple Pencil)

Eierens ønske 12.12.2026: hover virker i hele iPad-appen, også med Apple Pencil som svever over skjermen.
`skjoldHover(_:)` i `apps/apple/Shared/Design/Motion.swift` ligger i de felles knappestilene, så nye knapper og kort får
det av seg selv: kort (`CardPressStyle`) løftes til 1,03 med skygge, knapper, rader og lenker (`PressScaleStyle`,
`TrykkPlainStyle`, `KunHaptikkStyle`) lyser litt opp, og pekeren får knappens form (`hoverEffect(.highlight)`). Store
flater (over 220 pt) lyser ikke. I spilleren viser hover over tidslinjen forhåndsbildet (trickplay) og tiden med en
strek på sporet, uten å spole; hover over bildet viser kontrollene. Mac og Apple TV har sin egen hover og fokus.

### Android-appen (telefon og nettbrett)

Android-appen er en kopi av iOS-appen (eierens beslutning 11.12.2026, regel 10 i `CLAUDE.md`): telefonen følger iPhone og
nettbrettet følger iPad – samme skjermer, samme oppsett, samme spiller, samme kort, rader, detaljside og tekster. Forskjellen
er materialet: der iOS har Liquid Glass, har Android **Material 3 Expressive** i Skjold-fargene (`MaterialExpressiveTheme`
med `MotionScheme.expressive()` i `apps/android/app/src/main/java/no/skjold/app/ui/theme/Theme.kt`). Det gjelder
navigasjonslinjen (flytende `ShortNavigationBar` på telefon, rail/fanelinje på nettbrett), menyene, arkene, dialogene,
knappene og lasteindikatorene. Oppsett og innlogging følger også iOS-malen (regel 3), tilpasset Android-mål. Android TV er uendret.

### Mac-appen

Mac-appen er en kopi av webklienten i SwiftUI (eierens ønske 01.12.2026), ikke en nettvisning. Tokens, knapper,
merker, kort, hyller, sidehodet og bibliotekhodet har samme verdier i `apps/apple/Shared/Mac/MacTheme.swift` og
`MacCards.swift`. Endrer du en verdi i `tokens.css` eller en komponent i `components.css`, gjør det samme der.
**Ingen Liquid Glass på Mac** (eierens beslutning 9.12.2026, unntak fra regel 2 i `CLAUDE.md`): Mac-appen har samme
design, samme menyer og samme oppsett som webklienten. Flytende kontroller (fanekapselen, «Bland», sorteringsvalgene,
knappene på detaljsiden, søkelisten, kortverktøyene, varslene) har webens flater: fyll (`--fill`, `--surface-pop`) med
1 px kant (`--line`, `--line-strong`) og lysere fyll ved hover – ikke materiale eller uskarphet. Spilleren og
minispilleren har de mørke flatene fra `player.css` og `miniplayer.css`. Glasshjelperne i `Shared/Design/Theme.swift`
(`skjoldGlass`, `GlassGroup`, `skjoldGlassID`, `skjoldBackgroundExtension`, `skjoldSoftScrollEdge`,
`skjoldPrimaryButton`) gir webflaten på macOS, så delt kode som vises på Mac også blir uten glass; iPhone, iPad og
Apple TV er uendret.

**Menyene er webmenyene** (12.12.2026), aldri systemets `Menu`/`.contextMenu` (NSMenu). Bruk `MacWebMenu { … } label: { … }`
for knapper og `.macWebContextMenu { … }` for høyreklikk (`Shared/Mac/MacWebMenu.swift`). Innholdet bygges med
`MacMenuItem` (ikon, hake, rødt, avslått), `MacMenuDivider`, `MacMenuSection` («ADMINISTRER») og `MacSubmenu`. Flaten er
`.menu__popover`: `--surface-pop`, 1 px `--line-strong`, `--r-lg`, rader på 38 med `--fill-hover`. Den vises i et eget
vindu uten pil under knappen (ved pekeren ved høyreklikk), og lukkes ved klikk utenfor, rulling og Esc.

Dialogene på detaljsiden er webdialogene (`.modal`: tittel med ikon og ✕, felt med etikett over, knappene nederst til
høyre), ikke iOS-skjemaene: «Rediger …» med seksjoner til venstre (Generelt, Sjangre, bildene, Info, Avansert) og lås per
felt (`MacEditDialogs.swift`, som `EditMetadataDialog.tsx`), «Fiks treff» (`IdentifyDialog.tsx`), «Rediger intro og
rulletekst» (`SegmentsDialog.tsx`) og «Medieinfo» (`MacMediaInfoDialog.swift`, som `MediaInfoDialog.tsx`). Byggeklossene
(`MacDialogShell`, `MacDialogField`, `MacDialogChips`, `MacDialogLock` …) ligger i `MacDialogKit.swift`.

Bibliotekradene i sidepanelet har «⋮» som på web (`.sidebar__row-btn`: rund 30 × 30, `--text-2`, `--surface-3` ved hover
og mens menyen er åpen, 16 fra høyre kant, vises bare ved hover og aldri i ikonskinnen). Menyen er den samme som ved
biblioteknavnet (`MacLibraryMenu` i `MacCards.swift`, som `LibraryMenu.tsx`). Festing og rekkefølge lagres i de samme
brukerinnstillingene som på web (`sidebarHidden` / `sidebarOrder`), og «Endre rekkefølge» og slettedialogen ligger i
`MacSidebarLibraries.swift`.

### Regler for nye sider

1. Start med `PageHeader` (biblioteksidene: `.lib-head`, administrasjonen: `Page`). Ingen egne store titler.
2. Bruk tokens for farge, hjørner, skrift og avstand. Ingen nye fargekoder utenom merkevaren og bilder.
3. Bruk `.btn`, `.icon-btn`, `.pill`, `.tag`, `.chip`, `.segmented`, `.input`, `.searchfield` og `.surface` før du
   lager noe eget. Trenger du en ny variant, legg den i `components.css` og her.
4. Sjekk at siden fungerer på 390 px uten vannrett rulling, og at tastaturfokus synes.

### Det som fortsatt skiller seg ut

- Spilleren (`player.css`, `miniplayer.css`) har sitt eget mørke glass over videoen; bare menyene er felles.
- Oppsett og innlogging (`onboarding.css`, `cloud.css`) og «Hvem ser på?» følger sin egen mal (regel 3).
- «Gratis filmer» (`free.css`) er ikke gått gjennom ennå; den får de nye verdiene gjennom tokens.
- Spill av/pause-knappen i spilleren (`.pbtn--play`) er fortsatt mørkt glass, ikke gull.
- Profilvelgeren, metadata-redigeringen og administrasjonens grafer har fortsatt noen egne farger.

### Innstillinger og menyer (ryddet 1.12.2026)

**Sidepanelet i Innstillinger** (`web/src/pages/settings/nav.ts` – ny side legges inn der, med nøkkelord for søket):

| Gruppe | Sider |
|---|---|
| «‹brukernavn›» (kontoen) | Konto · Innlogging og sikkerhet · Enheter · Profiler |
| Denne nettleseren | Utseende · Avspilling · Undertekster |
| «● ‹servernavn› ▾» | Generelt (med systeminformasjon) |
| – Bibliotek og innhold | Biblioteker (mapper, helse, skanning) · Forside og visning (forsiden, «Fortsett å se», sett, samlinger, temamusikk) · Metadata og plugins |
| – Avspilling og omkoding | Transkoding · Intro og forhåndsbilder (når markørene lages + oversikten) |
| – Tilgang og deling | Fjerntilgang · Brukere og deling |
| – Tillegg | Direkte-TV · Gratis filmer · Sonarr og Radarr |
| – Vedlikehold | Planlagte oppgaver · Avansert (databasebuffer, OIDC manuelt) |
| Status | Dashbord · Aktivitet · Forespørsler · Historikk · Statistikk · Logger og varsler |

Hver side: `Page` (tittel = navnet i menyen + én setning), `Section` med overskrift, `Row` (etikett, hjelpetekst,
kontroll), én `SaveBar` for skjemaet, `Empty`/`Loading`/`ErrorBox` for tomt, lasting og feil. Flyttede innstillinger
sendes videre fra gamle adresser (`MOVED_ANCHORS`, `LEGACY_*` i `nav.ts`).

**Menyer** (`components/Menu.tsx`, alltid `.menu__popover` i en portal): samme rekkefølge overalt –
1. avspilling (Spill av, Spill av fra start, Spill av på TV, kø, Se sammen …),
2. biblioteket (sett/usett, favoritter, samling, last ned, del, gå til serie/sesong, undertekster),
3. «Administrer» med overskrift (`{ section: 'Administrer' }`) for administratorer: Oppdater metadata, Analyser intro og
   rulletekst, Fiks treff …, Rediger metadata …, Rediger intro og rulletekst …, Vis avspillingshistorikk, Slett fra disk … (rød, sist).

«…» betyr at valget åpner en dialog eller spør først. Undermenyer (`submenu`) åpnes med pekeren, klikk eller pil høyre
og lukkes med pil venstre. Kontomenyen: Bytt profil, Konto og innstillinger, Koble til en enhet, «Server» (Administrer
server, Dashbord), Logg ut. Bibliotekene i sidepanelet har «⋮» (Fjern fra / Fest til sidepanelet, Endre rekkefølge,
«Administrer»: Skann bibliotekfiler, Gi tilgang …, Administrer bibliotek ▸) – festing og rekkefølge lagres per bruker.

**Aktivitet** i toppfeltet: en ring i aksentfargen rundt ikonet mens serveren jobber (fylles etter snittet av kjent
fremdrift, går rundt når den ikke er kjent, ingen ring når ingenting kjører; med redusert bevegelse puster den i stedet for
å snurre). Lista: servernavnet og «Dashbord», så én rad per oppgave – «Skanner Serier:» dempet, det som behandles under
(«Suits – Sesong 6», «Fant: The Blacklist · S11 E3») og prosent + en liten ring til høyre – så ferdige skanninger de
siste ti minuttene («Skanning ferdig:» / «Serier: 3 nye (…)» med en hake) og «Spilles nå». Tekstene kommer fra serveren
(`GET /api/tasks`). «Skann bibliotekfiler» gir en melding med en gang («Skanner Serier …»), og ringen begynner å gå;
resultatet kommer som egen melding når skanningen er ferdig, også når den startet av seg selv.
