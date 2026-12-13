import Foundation
import SwiftUI
import UIKit
import LocalAuthentication
import Network

/// Fanene i Finans. Mer samler resten av sidene fra nettsiden.
enum Tab: String, CaseIterable, Identifiable {
    // Fase 6 (Q3, ordlisten): «Transaksjoner» (ikke «Liste») og «Glimt» (ikke «Søk»). Nøklene (key) er uendret.
    case home = "Oversikt", list = "Transaksjoner", finn = "Finn", budget = "Budsjett", search = "Glimt", more = "Mer"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .home: "house"
        case .list: "list.bullet"
        case .finn: "bag"
        case .budget: "chart.pie"
        case .search: "sparkle.magnifyingglass"
        case .more: "square.grid.2x2"
        }
    }
    /// ID-en som lagres i oppsettet (finTabs).
    var key: String {
        switch self {
        case .home: "home"
        case .list: "list"
        case .finn: "finn"
        case .budget: "bud"
        case .search: "ai"
        case .more: "mer"
        }
    }
    static func from(key: String) -> Tab? { allCases.first { $0.key == key } }
}

/// Skjermer som fyller hele vinduet: Homelab, sidene under Mer, modulene og innstillinger.
enum Module: String, CaseIterable, Identifiable {
    case homelab = "Skjoldlab", upload = "Kvitteringer", fast = "Faste utgifter", accounts = "Kontoer", stocks = "Aksjer", reports = "Rapporter", imports = "Import"
    case mat = "Mat", domains = "Domener", sub = "Abonnementer", folders = "Boliger", settings = "Innstillinger", tracking = "Sporing"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .homelab: "square.grid.3x3.fill"
        case .upload: "doc.text.viewfinder"
        case .fast: "repeat"
        case .accounts: "building.columns"
        case .stocks: "chart.line.uptrend.xyaxis"
        case .reports: "chart.bar"
        case .imports: "square.and.arrow.down"
        case .mat: "fork.knife"
        case .domains: "globe"
        case .sub: "arrow.triangle.2.circlepath"
        case .folders: "folder.badge.person.crop"
        case .settings: "gearshape"
        case .tracking: "shippingbox"
        }
    }
    /// Sider under Mer: fanelinja for Finans vises, med Mer markert.
    var isFinance: Bool { [.upload, .fast, .accounts, .stocks, .reports, .imports, .sub, .folders].contains(self) }
    static let others: [Module] = [.mat, .domains]
}

/// Hvor man er: en Finans-fane eller en hel side.
enum Place: Equatable { case tab(Tab), module(Module) }

enum DomTab: String, CaseIterable, Identifiable {
    case traffic = "Trafikk", visits = "Besøk", perf = "Ytelse", security = "Sikkerhet"
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .traffic: "chart.xyaxis.line"
        case .visits: "globe.europe.africa"
        case .perf: "speedometer"
        case .security: "shield.lefthalf.filled"
        }
    }
}

/// En innlogget konto. Flere kan være logget inn samtidig; hver har egne data, tokens og varsler.
struct LoginAccount: Codable, Identifiable, Hashable {
    var id: String
    var server: String
    var username: String
    var name: String
    var role: String
    var token: String
    var local: String
    var external: String
    var label: String { name.isEmpty ? (username.isEmpty ? "Konto" : username) : name }
}

struct PendingLogin { let server: String; let username: String; let password: String }

struct DomainToday { let name: String; let visitors: Double }

@MainActor
@Observable
final class Store {
    /* ---------- Domenemodellene (Struktur: iOS) ----------
     Domenene flyttes ut av Store én om gangen. Store eier modellene og videresender egenskapene, så skjermene virker som før.
     Modellene injiseres sammen med Store (homelabMiljo) og kan leses med @Environment i nye visninger. */

    /// Domener (DomenerModell.swift).
    let domener: DomenerModell = DomenerModell()
    /// Finn (FinnModell.swift).
    let finnModell: FinnModell = FinnModell()
    /// Matplan (MatplanModell.swift).
    let matplan: MatplanModell = MatplanModell()
    /// Boliger (BoligerModell.swift).
    let boliger: BoligerModell = BoligerModell()
    /// Sporing (SporingModell.swift).
    let sporing: SporingModell = SporingModell()
    /// Aksjer (AksjerModell.swift).
    let aksjer: AksjerModell = AksjerModell()
    var domains: [DomainRef]? { get { domener.domains } set { domener.domains = newValue } }
    var domain: String? { get { domener.domain } set { domener.domain = newValue } }
    var analytics: Analytics? { get { domener.analytics } set { domener.analytics = newValue } }
    var domTab: DomTab { get { domener.tab } set { domener.tab = newValue } }
    var domRange: String { get { domener.range } set { domener.range = newValue } }
    /// Domener i Papir: «Alle domener» (kort per domene) og tallene for hvert domene.
    var domAllMode: Bool { get { domener.allMode } set { domener.allMode = newValue } }
    var domAll: [String: Analytics] { get { domener.all } set { domener.all = newValue } }
    /// «Administrer domener» (arket bak tannhjulet i Domener).
    var domainManager: Bool { get { domener.manager } set { domener.manager = newValue } }

    /* ---------- Kontoer (nøkkelringen) ---------- */

    private(set) var accounts: [LoginAccount] = Store.loadAccounts()
    private(set) var activeId: String? = Keychain.get("active")
    var account: LoginAccount? { accounts.first { $0.id == activeId } ?? accounts.first }
    var loggedIn: Bool { account != nil }
    var server: String { account?.server ?? Keychain.get("server") ?? "" }
    var displayName: String {
        if let n = me?.label, !n.isEmpty { return n }
        if let n = mobileHome?.name, !n.isEmpty { return n }
        if let a = account, !a.name.isEmpty { return a.name }
        return boot?.settings.name ?? ""
    }
    private(set) var base = ""
    /// Skann fra widgeten eller en deep link: «camera» eller «files». RootView åpner riktig velger.
    var pendingScan: String?
    private(set) var route = "–"
    private(set) var lastSync: Date?
    var addingAccount = false
    private(set) var pending: PendingLogin?

    /* ---------- Tilstand ---------- */

    var tab: Tab = .home
    var module: Module?
    @ObservationIgnored private var backTo: Place?
    var boot: Boot?
    var summary: Summary?
    var me: Me?
    var txs: [Tx]?
    /// Prompt 57: siste lasting av Transaksjoner feilet (eller tok over 15 s).
    var txFeil: Bool = false
    var receipts: [Receipt]?
    var query = ""
    var filter = ""
    var selectedTx: Int?
    var selectedBudget: Int?
    var selectedReceipt: String?
    var busy = false
    var message: String?
    var jobs: [Job] = []
    var uploading = 0
    var menuOpen = false
    var settingsPage: String?
    /// Matplan (MatplanModell.swift): valgt dag (indeks 0–6), nil = i dag. «Se hele uka» viser hele uka og alle retter.
    var matDay: Int? { get { matplan.day } set { matplan.day = newValue } }
    var matFull: Bool { get { matplan.full } set { matplan.full = newValue } }

    /* ---------- Homelab ---------- */

    var mobileHome: MobileHome?
    var homeError: String?
    private(set) var layout: HomeLayout = .standard
    var history: [String] = []
    var suggestions: [String] = []
    var todayMeal: String?
    var domainToday: DomainToday?
    private(set) var avatar: UIImage?
    @ObservationIgnored private var suggestTask: Task<Void, Never>?

    /* ---------- Finans: søk, redigering, originaler og Mer ---------- */

    var ai: AiAnswer?
    var aiQuery = ""
    var aiBusy = false
    var aiHistory: [String] = []
    /// Melding når AI-søket falt tilbake til vanlig søk.
    var aiNote: String?
    /// Prompt 25: AI-søk som jobb (AiSearchJob.swift): fremdrift, tidsgrense fra /ai/limits og Avbryt.
    var aiJob25: AiJob25?
    var aiClientTimeout25: Double = 180
    @ObservationIgnored var aiLimitsLoaded25: Bool = false
    @ObservationIgnored var aiJobId25: String?
    @ObservationIgnored var aiTask25: Task<Data, Error>?
    @ObservationIgnored var aiCancelled25: Bool = false
    /// Forslag før søk: Butikker, Varer i kvitteringer, Beløp og perioder.
    var suggestGroups: [SuggestGroup] = []
    var editing: TxDraft?
    var original: Original?
    var originalTab = "receipt"
    var detail: DetailInfo?
    var detailTx: [Tx]?
    var recurring: [Recurring]?
    /// Aksjer (AksjerModell.swift): porteføljen og perioden.
    var stocks: Stocks? { get { aksjer.stocks } set { aksjer.stocks = newValue } }
    var stockPeriod: String { get { aksjer.period } set { aksjer.period = newValue } }
    var report: Report?
    var reportYear = false
    var importFiles: [(name: String, data: Data)] = []
    var importText = ""
    var importResult: ImportResult?

    var week: Week? { get { matplan.week } set { matplan.week = newValue } }
    var subs: SubList?
    /// Boliger (BoligerModell.swift): boligene og boligen som er åpen.
    var folders: [Folder]? { get { boliger.folders } set { boliger.folders = newValue } }
    var folder: Folder? { get { boliger.folder } set { boliger.folder = newValue } }
    /// Finn (FinnModell.swift): handlene, åpen handel (id), detaljen og opplasting/henting som pågår.
    var finn: FinnList? { get { finnModell.finn } set { finnModell.finn = newValue } }
    var finnSel: Int? { get { finnModell.sel } set { finnModell.sel = newValue } }
    var finnDetail: FinnDetail? { get { finnModell.detail } set { finnModell.detail = newValue } }
    /// receipts | photos | emails | ad mens det lastes opp eller hentes.
    var finnBusy: String? { get { finnModell.busy } set { finnModell.busy = newValue } }
    /// Boliger: kategoriene og «Legg i bolig» (målet for skann mens man står i en bolig; nil = boligen som er åpen).
    var boligCats: [BoligCategory] { get { boliger.cats } set { boliger.cats = newValue } }
    var uploadFolder: Int? { get { boliger.uploadFolder } set { boliger.uploadFolder = newValue } }
    var tokens: [TokenInfo]?
    var tokenError: String?
    var newToken: String?
    var moduleError: String?

    /* ---------- Sporing, vær, aksjer og abonnement (prompt 11) ---------- */

    /// Sporing (SporingModell.swift): sendingene, de 2 viktigste på Homelab-hjem, åpen sending, filteret og «Sjekk nå».
    var tracking: TrackingData? { get { sporing.tracking } set { sporing.tracking = newValue } }
    var homePackages: [Shipment]? { get { sporing.homePackages } set { sporing.homePackages = newValue } }
    var homeWeather: WeatherX?
    var trkSel: String? { get { sporing.sel } set { sporing.sel = newValue } }
    var trkFilter: String { get { sporing.filter } set { sporing.filter = newValue } }
    var trkChecking: Bool { get { sporing.checking } set { sporing.checking = newValue } }
    /// Aksjer (AksjerModell.swift): porteføljen fra Trading 212, skjermen (ov | det | tx), valgt aksje og om detaljen ble åpnet fra Transaksjoner.
    var stocksX: StocksX? { get { aksjer.x } set { aksjer.x = newValue } }
    var stockScreen: String { get { aksjer.screen } set { aksjer.screen = newValue } }
    var stockSel: String? { get { aksjer.sel } set { aksjer.sel = newValue } }
    var stockFrom: String? { get { aksjer.from } set { aksjer.from = newValue } }
    var subsX: SubsX?
    /// home | ins | hist
    var subTab = "home"
    /// «Fra transaksjoner» i +-panelet (nil = laster).
    var subCandidates: [SubCandidate]?

    /* ---------- Papir, nyhetsleser, fotovindu og Mat (prompt 13) ---------- */

    /// auto | lys | mork
    var paperMode = UserDefaults.standard.string(forKey: "fh_paper_mode") ?? "auto" {
        didSet { UserDefaults.standard.set(paperMode, forKey: "fh_paper_mode") }
    }
    /// cur | oslo | weather | planets | custom
    var photo = UserDefaults.standard.string(forKey: "fh_photo") ?? "oslo" {
        didSet { UserDefaults.standard.set(photo, forKey: "fh_photo") }
    }
    /// Papir-fanen: hjem | finans | mat | sporing | mer
    var paperTab = "hjem"
    /// En Finans-fane fra den klassiske appen, åpnet fra Papir (Liste, Budsjett, Søk, Finn, Oversikt).
    var paperFin: Tab?
    /// «Alt om sporing»: den klassiske Sporing-siden med kilder, varsler og transportører (SporingModell.swift).
    var paperTrackFull: Bool { get { sporing.full } set { sporing.full = newValue } }
    var photoWindow: PhotoWindow?
    var photoImage: UIImage?
    /// Bakgrunnen fra /api/background (prompt 19): kreditering, theme_hint, partikler. nil = eldre server.
    var bgInfo: BgInfo?
    /// Uskarphet, mørklegging, planet, bytte, Kun på Wi-Fi og animasjon. Lagres lokalt og i layout på serveren.
    var bgPrefs = BgPrefs.load() { didSet { bgPrefs.save() } }
    /// Forhåndsvisning per type i Innstillinger → Bakgrunn.
    var bgPreviews: [String: UIImage] = [:]
    /// Prompt 21: fotoet i Ruter-visningen (/api/background?type=ruter). nil = rød gradient.
    var ruterImage: UIImage? = Store.cachedBg("ruter")
    @ObservationIgnored var ruterBgTried: Bool = false

    /* ---------- Papir, prompt 14 ---------- */

    /// Bakgrunnsvelgeren på Hjem (egen nedtrekksmeny).
    var paperBgOpen = false
    /// Bildet til bakgrunnen kunne ikke lastes (vises i menyen: «trykk for å prøve igjen»).
    var photoFailed = false
    /// Kort hint over +-knappen («Velg filer å laste opp»).
    var paperHint: String?
    /// Skann-arket i Papir (åpnes av +-knappen).
    var paperScanOpen = false
    /// Onboarding etter første innlogging (0–2), nil = vises ikke.
    var onboarding: Int?
    /// Fase 6 (Q35): når siste dyplenke kom (Dyplenker.swift). Velkomststegene vises ikke rett etter en dyplenke.
    @ObservationIgnored var deepLinkAt: Date = .distantPast
    /// Sporing i Papir (SporingModell.swift): fanen, «Varsler og kilder» og rekkefølgen på kortene.
    var trkTab: String { get { sporing.tab } set { sporing.tab = newValue } }
    var trkSettings: Bool { get { sporing.settings } set { sporing.settings = newValue } }
    var trkOrder: [String] { get { sporing.order } set { sporing.order = newValue } }
    /// Finn i Papir: Alle | På vei | Kjøpt | Solgt | Fullført
    var finnSeg = "Alle"
    /// Abonnementet som redigeres (arket), og om arket er åpent for et nytt abonnement.
    var subEdit: SubItem?
    var subNew = false

    /* ---------- Papir, prompt 15 ---------- */

    /// Tilpassede sider: rekkefølge og skjulte kort per side (layout.pages). Lokal kopi til serveren har svart.
    var paperPages: [String: PaperPageLayout] = PaperPageLayout.loadLocal() {
        didSet { PaperPageLayout.saveLocal(paperPages) }
    }
    /// Siden som er i redigeringsmodus (hold inne et kort), nil = ingen.
    var paperEditPage: String?
    /// Prompt 21: når redigeringsmodus ble slått på (et langt trykk). Navigasjon like etter blokkeres.
    @ObservationIgnored var paperEditAt: Date = .distantPast
    /// Finans-fanelinjen i Papir (opptil 4 av oversikt, liste, finn, sok, budsjett …). Mer er alltid sist.
    /// Fase 6: lagrede eldre nøkler (liste, abonnementer) leses med de nye navnene (transaksjoner, faste).
    var finNav: [String] = UserDefaults.standard.stringArray(forKey: "fh_fin_nav").map(Store.finNavKeys) ?? Store.finNavStandard {
        didSet { UserDefaults.standard.set(finNav, forKey: "fh_fin_nav") }
    }
    /// Fjerde fane: auto (Domener, eller Sporing når pakker er på vei) | domener | sporing
    var fourthTab = UserDefaults.standard.string(forKey: "fh_fourth_tab") ?? "auto" {
        didSet { UserDefaults.standard.set(fourthTab, forKey: "fh_fourth_tab") }
    }
    /// Skanneknappen: float (flyter over linjen, søk i linjen) | inline (+ i linjen)
    var fabMode = UserDefaults.standard.string(forKey: "fh_fab") ?? "float" {
        didSet { UserDefaults.standard.set(fabMode, forKey: "fh_fab") }
    }
    /// Værappen (trykk på temperaturen på Hjem).
    var weatherOpen = false
    var weatherFull: WeatherFull?
    // Prompt 46: standard er Min posisjon («__gps», WeatherLocation.swift), ikke Oslo.
    var weatherPlace = UserDefaults.standard.string(forKey: "fh_wx_place") ?? "__gps" {
        didSet { UserDefaults.standard.set(weatherPlace, forKey: "fh_wx_place") }
    }
    var weatherBusy = false
    /// Detaljvisning for en transaksjon i Papir (Finans → Liste → trykk på en rad).
    var paperTxId: Int?
    var txDetail: PaperTxData?
    /// Kvitteringer til gjennomgang (banneret på Finans → Oversikt).
    var reviewCount: Int?
    /// De 15 siste transaksjonene (Finans → Oversikt).
    var recent15: [Tx]?
    /// «Ny sending»-arket (den flytende knappen på Sporing, SporingModell.swift).
    var trackAddOpen: Bool { get { sporing.addOpen } set { sporing.addOpen = newValue } }

    /* ---------- Papir, prompt 16 ---------- */

    /// Hovedfanelinjen i Papir (layout.tabBar): fanene, navnene og ikonene brukeren har valgt. Tom = standard.
    var tabBarItems: [PaperTabItem] = PaperTabItem.loadLocal() {
        didSet { PaperTabItem.saveLocal(tabBarItems) }
    }
    /// Arket for å redigere fanelinjen (hold inne på linjen, eller Innstillinger → Fanelinje).
    var tabBarEditing = false
    /// Fargetema for ikonene i Innstillinger: standard | varm | kjolig | mono | fargerik
    var iconTheme = UserDefaults.standard.string(forKey: "fh_icon_theme") ?? "standard" {
        didSet { UserDefaults.standard.set(iconTheme, forKey: "fh_icon_theme") }
    }
    /// Prompt 25: fanelinje-stil (layout.navStyle): text | icons | icons_active_label.
    var navStyle25: String = UserDefaults.standard.string(forKey: "fh_nav_style25") ?? "text" {
        didSet { UserDefaults.standard.set(navStyle25, forKey: "fh_nav_style25") }
    }
    /// Legg til abonnement (den røde +-sirkelen i fanelinja på Subscription OS).
    var subAdding = false
    /// Værstedene til brukeren (/api/weather/places). Standard: Oslo, Bergen, Trondheim og Tromsø.
    var weatherPlaces: [WxPlace] = WxPlace.loadLocal() {
        didSet { WxPlace.saveLocal(weatherPlaces) }
    }

    /// Ingen kontoer og ikke noe eldre token: appen er nyinstallert.
    nonisolated static var freshInstall: Bool {
        if UserDefaults.standard.object(forKey: "fh_installed_before") != nil { return false }
        return Keychain.get("accounts") == nil && Keychain.get("token") == nil
    }
    var news: NewsData?
    var homeNews: [NewsItem] = []
    var newsOpen = false
    var newsCat = "siste"
    var newsBusy = false
    /// Koordinatene til været på forsiden (for Yr-lenken).
    var weatherLat: Double?
    var weatherLon: Double?
    /// Skann fra Papir: «receipt» eller «recipe». Kamera, Bilder og Filer sender bildet hit.
    var scanTarget = "receipt"
    var matFolders: [MatFolder] = []
    /// Valgt mappe i Mat (nil = alle).
    var matFolder: String?
    var recipeJobs: [RecipeJob] = []
    var recipePreview: RecipePreview?
    var recipeBusy = false
    /// Åpen rett i Mat (id).
    var dishSel: String?
    var matImport = false
    /// Fil fra en rett som skal åpnes i delingsarket.
    var sharedFile: URL?

    /* ---------- Valg (UserDefaults) ---------- */

    var lockEnabled = UserDefaults.standard.bool(forKey: "fh_lock") { didSet { UserDefaults.standard.set(lockEnabled, forKey: "fh_lock") } }
    var lockAfter = UserDefaults.standard.integer(forKey: "fh_lock_after") { didSet { UserDefaults.standard.set(lockAfter, forKey: "fh_lock_after") } }
    var hideSwitcher = UserDefaults.standard.bool(forKey: "fh_hide_switcher") { didSet { UserDefaults.standard.set(hideSwitcher, forKey: "fh_hide_switcher") } }
    var hideAmounts = UserDefaults.standard.bool(forKey: "fh_hide_amounts") { didSet { UserDefaults.standard.set(hideAmounts, forKey: "fh_hide_amounts"); Privacy.shared.hidden = hideAmounts; syncWidgets() } }
    /// homelab | home | list | budget. Lagres også i oppsettet på serveren (layout.mobile.start).
    var startPage = UserDefaults.standard.string(forKey: "fh_start") ?? "homelab" {
        didSet {
            UserDefaults.standard.set(startPage, forKey: "fh_start")
            var l = layout; l.start = Store.startKey(startPage)
            if l != layout { saveLayout(l) }
        }
    }
    /// ai | plain
    var searchMode = UserDefaults.standard.string(forKey: "fh_search_mode") ?? "ai" { didSet { UserDefaults.standard.set(searchMode, forKey: "fh_search_mode") } }
    /// «camera»: trykk åpner kameraet, hold inne viser valg. «choices»: omvendt.
    var scanTap = UserDefaults.standard.string(forKey: "fh_scan_tap") ?? "camera" { didSet { UserDefaults.standard.set(scanTap, forKey: "fh_scan_tap") } }
    var autoCrop = UserDefaults.standard.object(forKey: "fh_auto_crop") as? Bool ?? true { didSet { UserDefaults.standard.set(autoCrop, forKey: "fh_auto_crop") } }
    var keepOriginal = UserDefaults.standard.object(forKey: "fh_keep_original") as? Bool ?? true { didSet { UserDefaults.standard.set(keepOriginal, forKey: "fh_keep_original") } }
    var wifiOnly = UserDefaults.standard.bool(forKey: "fh_wifi_only") { didSet { UserDefaults.standard.set(wifiOnly, forKey: "fh_wifi_only") } }
    var useLocal = UserDefaults.standard.object(forKey: "fh_use_local") as? Bool ?? true { didSet { UserDefaults.standard.set(useLocal, forKey: "fh_use_local") } }
    var nSub = UserDefaults.standard.object(forKey: "fh_n_sub") as? Bool ?? true { didSet { UserDefaults.standard.set(nSub, forKey: "fh_n_sub") } }
    var nDomain = UserDefaults.standard.object(forKey: "fh_n_domain") as? Bool ?? true { didSet { UserDefaults.standard.set(nDomain, forKey: "fh_n_domain") } }
    var nWeekly = UserDefaults.standard.bool(forKey: "fh_n_weekly") { didSet { UserDefaults.standard.set(nWeekly, forKey: "fh_n_weekly") } }

    /* ---------- Lås ---------- */

    var locked = false
    @ObservationIgnored private var backgroundAt: Date?

    @ObservationIgnored private var logos: [String: UIImage] = [:]
    /// Domener serveren har sagt mangler logo (204 uten kropp). Spørres ikke igjen før hurtigbufferen tømmes.
    @ObservationIgnored private var noLogo: Set<String> = []
    @ObservationIgnored private var polling = false
    @ObservationIgnored private let monitor = NWPathMonitor()
    private(set) var onWifi = true
    /// «Venter på opplasting»: kvitteringer som ikke kom fram. Lagres på disk (UploadQueue.swift) og lastes opp når nettet er tilbake.
    var pendingUploads: [PendingUpload] = PendingQueue.load()
    @ObservationIgnored var pendingBusy = false

    var api: API { API(base: base.isEmpty ? (account?.server ?? "") : base, token: account?.token) }
    /// Fase 4 (Q19): resultatet av versjonssjekken mot /api/version (AppShell viser meldingen).
    var serverCompat: ServerCompat = .unknown
    @ObservationIgnored private var expiryObserver: NSObjectProtocol? = nil

    init() {
        base = account?.server ?? ""
        // Prompt 21: personlige valg på telefonen har nøkkel per konto.
        AcctScope.current = account?.scopeKey ?? ""
        AcctScope.migrate(accountCount: accounts.count)
        applyStart()
        locked = loggedIn && lockEnabled
        // «Hva er nytt» (HvaErNytt.swift): ikke innlogget første gang = ny installasjon, så alt regnes som sett.
        HvaErNytt.start(innlogget: loggedIn)
        Privacy.shared.hidden = hideAmounts
        layout = localLayout()
        monitor.pathUpdateHandler = { [weak self] path in
            let wifi = path.usesInterfaceType(.wifi) || path.usesInterfaceType(.wiredEthernet)
            let up = path.status == .satisfied
            Task { @MainActor in
                // Prompt 47: ny vei (lokal/ekstern) når nettverket endres (Wi-Fi ⇄ mobilnett).
                let changed: Bool = self?.onWifi != wifi
                self?.onWifi = wifi
                if changed, up { await self?.reroute47() }
                // Nettet er tilbake: last opp det som venter.
                if up { await self?.flushPending() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "finanshub.net"))
        expiryObserver = NotificationCenter.default.addObserver(forName: APIClient.tokenExpiredNotification, object: nil, queue: .main) { [weak self] (n: Notification) in
            let t: String = (n.userInfo?["token"] as? String) ?? ""
            Task { @MainActor in self?.tokenExpired(t) }
        }
    }

    /// Startsiden: Homelab (standard) eller en av Finans-fanene.
    private func applyStart() {
        switch startPage {
        case "list": module = nil; tab = .list
        case "budget": module = nil; tab = .budget
        case "home": module = nil; tab = .home
        default: module = .homelab; tab = .home
        }
    }

    nonisolated private static func loadAccounts() -> [LoginAccount] {
        // Prompt 89: den gamle feilstavede standardadressen skrives om til os.smarthjemeksperten.no (LoginServerGear.swift).
        Server89.migrate()
        if let raw = Keychain.get("accounts"), let d = raw.data(using: .utf8), let list = try? JSONDecoder().decode([LoginAccount].self, from: d) {
            let fixed: [LoginAccount] = Server89.migrateAccounts(list)
            if fixed != list, let e = try? JSONEncoder().encode(fixed) { Keychain.set("accounts", String(data: e, encoding: .utf8)) }
            return fixed
        }
        // Eldre versjon: én server og ett token.
        guard let server = Keychain.get("server"), let token = Keychain.get("token") else { return [] }
        let a = LoginAccount(id: UUID().uuidString, server: server, username: "", name: "", role: "admin", token: token, local: "", external: "")
        if let d = try? JSONEncoder().encode([a]) { Keychain.set("accounts", String(data: d, encoding: .utf8)); Keychain.set("active", a.id) }
        Keychain.set("token", nil)
        return [a]
    }

    private func saveAccounts() {
        if let d = try? JSONEncoder().encode(accounts) { Keychain.set("accounts", String(data: d, encoding: .utf8)) }
        Keychain.set("active", activeId)
    }

    func run(_ work: @escaping () async throws -> Void) {
        Task {
            // Fase 4: TOKEN_EXPIRED logges ut av APIClient.tokenExpiredNotification (tokenExpired), ikke to ganger her.
            do { try await work() } catch let e as APIError where e.status == 401 && loggedIn && !e.needsTotp && !e.isTokenExpired {
                expired()
            } catch { message = error.localizedDescription; Haptics.shared.error() }
        }
    }

    func flash(_ text: String) {
        let bad = ["Kunne ikke", "Fikk ikke", "Feil", "Skriv inn", "Ugyldig"].contains { text.hasPrefix($0) }
        if bad { Haptics.shared.error() } else { Haptics.shared.success() }
        message = text
        Task { try? await Task.sleep(for: .seconds(2)); if message == text { message = nil } }
    }

    /* ---------- Lås ---------- */

    func didEnterBackground() { backgroundAt = Date() }
    /// Bare etter at appen har vært i bakgrunnen (Face ID-dialogen gjør den bare inaktiv, så avbryt gir ingen løkke).
    func didBecomeActive() {
        takePendingScan()
        // Prompt 57: en oppdatering som har stått i over 15 s (appen var i bakgrunnen), startes på nytt.
        Oppfrisking.shared.blittAktiv()
        guard let at = backgroundAt else { return }
        backgroundAt = nil
        if hideAmounts { Privacy.shared.hidden = true }
        if loggedIn, lockEnabled, Date().timeIntervalSince(at) >= Double(lockAfter * 60) { locked = true; unlock() }
    }

    /// Face ID / Touch ID med kode som reserve.
    func unlock() {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else { locked = false; return }
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Lås opp Skjoldlab") { ok, _ in
            Task { @MainActor in if ok { self.locked = false } }
        }
    }

    /* ---------- Innlogging og kontoer ---------- */

    func login(server raw: String, username: String, password: String, code: String? = nil, trust: Bool = false) {
        run {
            self.busy = true
            defer { self.busy = false }
            let srv = API.normalize(raw)
            guard !srv.isEmpty else { self.message = "Skriv inn serveradressen"; return }
            let r: LoginResult
            do {
                r = try await API.login(base: srv, username: username, password: password, code: code, device: UIDevice.current.name, trust: trust)
            } catch let e as APIError where e.needsTotp {
                if self.pending != nil, let code, !code.isEmpty { self.message = e.message }
                self.pending = PendingLogin(server: srv, username: username, password: password)
                return
            } catch let e as APIError where e.approval51 != nil {
                // Prompt 51 (SEC51): ny enhet fra internett – «Venter på godkjenning» (DeviceApproval.swift), ingen token ennå.
                self.pending = nil
                if let ap = e.approval51 { Sec51Model.shared.beginWait(ap, server: srv, self) }
                return
            }
            self.pending = nil
            // Første innlogging på en ny installasjon: onboarding i tre steg (design, bakgrunn, tilgang).
            let firstEver = Store.freshInstall
            UserDefaults.standard.set(true, forKey: "fh_installed_before")
            if firstEver && !UserDefaults.standard.bool(forKey: "fh_onboarded") && !self.deepLinkRecent { self.onboarding = 0 }
            Keychain.set("server", srv)
            let same = self.accounts.first { $0.server == srv && $0.username.lowercased() == r.username.lowercased() }
            // Prompt 89: ny konto på adressen fra tannhjulet → adressene derfra (samme lagring som Innstillinger → Server).
            let seed: (local: String, external: String) = Store.seed89(srv)
            let acc = LoginAccount(id: same?.id ?? UUID().uuidString, server: srv, username: r.username, name: r.name, role: r.role, token: r.token, local: same?.local ?? seed.local, external: same?.external ?? seed.external)
            self.accounts = self.accounts.filter { $0.id != acc.id } + [acc]
            self.addingAccount = false
            self.switchTo(acc.id)
            self.flash("Logget inn som \(r.name)")
            // Prompt 41: lær lokal og ekstern adresse fra serveren (/api/discovery, /api/me/server).
            Server41.shared.unreachable = false
            Task { await Server41.shared.learn(self) }
        }
    }

    func cancelTotp() { pending = nil }

    /// Prompt 89: lokal/ekstern adresse fra arket «Server» når kontoen logger inn på en av dem, ellers tomt (lært fra serveren).
    nonisolated static func seed89(_ srv: String) -> (local: String, external: String) {
        let e: String = Server89.external
        let l: String = Server89.savedLocal
        if Server47.same(srv, e) || (!l.isEmpty && Server47.same(srv, l)) {
            return (l.isEmpty ? "" : API.normalize(l), API.normalize(e))
        }
        return ("", "")
    }

    /// Prompt 46: QR-innlogging (QrLoginSignIn.swift) – serveren har gitt denne enheten et eget token etter godkjenning på en annen
    /// mobil. Samme konto-oppsett som login(server:…), men uten passord.
    func adoptToken46(server raw: String, token: String, username: String, name: String, role: String) {
        let srv: String = API.normalize(raw)
        guard !srv.isEmpty, !token.isEmpty else { return }
        pending = nil
        let firstEver = Store.freshInstall
        UserDefaults.standard.set(true, forKey: "fh_installed_before")
        if firstEver && !UserDefaults.standard.bool(forKey: "fh_onboarded") && !deepLinkRecent { onboarding = 0 }
        Keychain.set("server", srv)
        let same = accounts.first { $0.server == srv && $0.username.lowercased() == username.lowercased() }
        let acc = LoginAccount(id: same?.id ?? UUID().uuidString, server: srv, username: username, name: name.isEmpty ? username : name,
                               role: role.isEmpty ? "bruker" : role, token: token, local: same?.local ?? "", external: same?.external ?? "")
        accounts = accounts.filter { $0.id != acc.id } + [acc]
        addingAccount = false
        switchTo(acc.id)
        flash("Logget inn som \(acc.name)")
        Server41.shared.unreachable = false
        Task { await Server41.shared.learn(self) }
    }

    func switchTo(_ id: String) {
        activeId = id
        saveAccounts()
        clearData()
        base = account?.server ?? ""
        applyAccountScope21()
        menuOpen = false
        backTo = nil
        applyStart()
        layout = localLayout()
        refresh()
    }

    /// Prompt 44: «Logg inn som X» – en midlertidig konto med X sitt kortlevde token. Admin-kontoen (og tokenet) blir liggende
    /// urørt i nøkkelringen, så «Gå ut» bare forkaster X-tokenet og bytter tilbake (Konto44.swift).
    func beginImpersonation44(_ acc: LoginAccount) {
        accounts = accounts.filter { $0.id != acc.id } + [acc]
        switchTo(acc.id)
    }

    /// Prompt 44: «Gå ut» – fjerner den midlertidige kontoen og bytter tilbake til admin.
    func endImpersonation44(_ tempId: String, back adminId: String) {
        accounts.removeAll { $0.id == tempId }
        if accounts.contains(where: { $0.id == adminId }) { switchTo(adminId) } else if let f = accounts.first { switchTo(f.id) } else { saveAccounts() }
    }

    func logout(_ id: String? = nil) {
        guard let a = accounts.first(where: { $0.id == (id ?? activeId) }) else { return }
        run {
            _ = try? await API(base: a.server, token: a.token).call("POST", "/auth/logout")
            self.remove(a.id)
        }
    }

    func logoutOthers() {
        let others = accounts.filter { $0.id != activeId }
        run {
            for a in others { _ = try? await API(base: a.server, token: a.token).call("POST", "/auth/logout") }
            self.accounts = self.accounts.filter { $0.id == self.activeId }
            self.saveAccounts()
            self.flash("Andre kontoer er logget ut")
        }
    }

    private func remove(_ id: String) {
        // Prompt 21: utlogging tømmer kontoens personlige valg på telefonen (familie og helse).
        if let gone = accounts.first(where: { $0.id == id }) { AcctScope.forget(gone.scopeKey) }
        accounts.removeAll { $0.id == id }
        defer { syncWidgets() }
        if activeId == id {
            activeId = accounts.first?.id
            clearData()
            base = account?.server ?? ""
            applyAccountScope21()
            layout = localLayout()
            if loggedIn { refresh() }
        }
        saveAccounts()
    }

    /// Innloggingen er utløpt (401 som ikke er TOKEN_EXPIRED). Brukes også av domenemodellene.
    func expired() {
        let name = account?.label ?? ""
        if let a = account { remove(a.id) }
        message = "Innloggingen for \(name) er utløpt. Logg inn igjen."
    }

    private func clearData() {
        boot = nil; summary = nil; me = nil; txs = nil; receipts = nil; jobs = []; selectedTx = nil; selectedReceipt = nil
        week = nil; subs = nil; folders = nil; folder = nil; finn = nil; finnSel = nil; finnDetail = nil; boligCats = []; uploadFolder = nil; tokens = nil; domains = nil; analytics = nil; domain = nil
        mobileHome = nil; homeError = nil; history = []; suggestions = []; todayMeal = nil; domainToday = nil; avatar = nil
        ai = nil; aiHistory = []; aiNote = nil; suggestGroups = []; editing = nil; original = nil; detail = nil; detailTx = nil; matDay = nil
        recurring = nil; stocks = nil; report = nil; importResult = nil; importFiles = []; importText = ""
        logos = [:]
    }

    func updateAddresses(local: String, external: String) {
        guard var a = account else { return }
        a.local = local.trimmingCharacters(in: .whitespaces).isEmpty ? "" : API.normalize(local)
        a.external = external.trimmingCharacters(in: .whitespaces).isEmpty ? "" : API.normalize(external)
        accounts = accounts.map { $0.id == a.id ? a : $0 }
        saveAccounts()
        // Prompt 89: én felles lagring med tannhjulet på innloggingen (LoginServerGear.swift).
        Server89.remember(local: a.local, external: a.external.isEmpty ? a.server : a.external)
        refresh()
    }

    /// Lokal adresse når den svarer (og «Bruk lokal adresse hjemme» er på), ellers ekstern.
    /// Fase 4: valget ligger i APIClient.pickBase (samme regel for alle klientene).
    private func resolveBase() async {
        guard let a = account else { return }
        let ext: String = a.external.isEmpty ? a.server : a.external
        let pick: (base: String, isLocal: Bool) = await APIClient.shared.pickBase(local: a.local, external: ext, preferLocal: useLocal, token: a.token)
        base = pick.base
        route = pick.isLocal ? "Lokal" : "Ekstern"
    }

    /// Fase 4: 401 TOKEN_EXPIRED fra APIClient (app-tokenet er utløpt, Q23) → utlogget tilstand for kontoen med det tokenet.
    func tokenExpired(_ token: String) {
        guard loggedIn, let a = account, a.token == token else { return }
        expired()
    }

    /// Fase 4 (Q19): sjekker /api/version og viser «Oppdater serveren» / «Oppdater appen» når de ikke passer sammen.
    func checkServerCompat() async {
        let b: String = base.isEmpty ? (account?.server ?? "") : base
        if b.isEmpty { serverCompat = .unknown; return }
        serverCompat = await APIClient.shared.compatibility(base: b)
    }

    /// Prompt 47: velger lokal/ekstern adresse på nytt uten å laste alt på nytt (nettverksendring).
    func reroute47() async {
        guard loggedIn else { return }
        let before: String = base
        await resolveBase()
        if base != before { syncWidgets(); Server41.shared.shareWithKalender(self) }
    }

    func testConnection(_ raw: String) {
        run {
            let u = API.normalize(raw.isEmpty ? self.base : raw)
            let t0 = Date()
            let ok = await API(base: u, token: self.account?.token).reachable(timeout: 5)
            let ms = Int(Date().timeIntervalSince(t0) * 1000)
            self.flash(ok ? "Svar fra \(u.replacingOccurrences(of: "http://", with: "").replacingOccurrences(of: "https://", with: "")) på \(ms) ms" : "Fikk ikke kontakt med \(u)")
        }
    }

    /* ---------- Data ---------- */

    func reload() async throws {
        await resolveBase()
        syncWidgets()
        Task { await self.checkServerCompat() }
        boot = try await api.get("/bootstrap")
        summary = try? await api.get("/summary", as: Summary.self)
        await loadMe()
        lastSync = Date()
        if !pendingUploads.isEmpty { Task { await self.flushPending() } }
        if let m = module { try await load(m) } else { try await loadTab(tab) }
        if module != .homelab { Task { await self.loadHome() } }
    }

    func refresh() { run { try await self.reload() } }

    private func loadMe() async {
        var m = try? await api.get("/me", as: Me.self)
        // Profilbilde og servernavn kommer fra Homelab hvis FinansHub ikke sender dem.
        if m?.avatarUrl == nil, let hl = try? await api.module("/api", "/me", as: Me.self) {
            if var cur = m {
                cur.avatarUrl = hl.avatarUrl
                if cur.serverName == nil { cur.serverName = hl.serverName }
                if cur.displayName == nil { cur.displayName = hl.displayName }
                m = cur
            } else { m = hl }
        }
        me = m
        if let m, let a = account, let u = m.username, !u.isEmpty, a.username != u || a.name != (m.label ?? a.name) {
            var n = a; n.username = u; n.name = m.label ?? a.name; n.role = m.role ?? a.role
            accounts = accounts.map { $0.id == n.id ? n : $0 }
            saveAccounts()
        }
        await loadAvatar(m?.avatarUrl ?? mobileHome?.avatarUrl)
    }

    private func loadAvatar(_ url: String?) async {
        guard let url, !url.isEmpty else { avatar = nil; return }
        avatar = await image(url)
    }

    private func load(_ m: Module) async throws {
        moduleError = nil
        do {
            switch m {
            case .homelab: await loadHome()
            case .upload: try await loadReceipts(); await loadJobs()
            case .fast: let list: [Recurring] = try await decodeList(api.call("GET", "/recurring")); recurring = list
            case .accounts: boot = try await api.get("/bootstrap")
            case .stocks: try await aksjer.load(self)
            case .reports: try await loadReport()
            case .imports: break
            case .mat: try await loadWeek(); await loadMatExtras()
            case .sub: try await loadSubs()
            case .folders: let list: [Folder] = try await decodeList(api.call("GET", "/folders")); folders = list
            case .domains: try await loadDomains()
            case .settings: break
            case .tracking: try await loadTracking()
            }
        } catch let e as APIError where e.status == 401 || e.status == 403 || e.status == 404 {
            moduleError = e.status == 404 ? "\(m.rawValue) finnes ikke på serveren ennå. Oppdater Skjoldlab." : "\(m.rawValue) er ikke tilgjengelig for denne kontoen (\(e.message))."
        } catch is DecodingError {
            moduleError = "Uventet svar fra serveren for \(m.rawValue)."
        }
    }

    private func loadTab(_ t: Tab) async throws {
        switch t {
        case .home: summary = try await api.get("/summary")
        case .list, .budget: if txs == nil || t == .list { try await loadTx() }
        case .finn: try await loadFinn()
        case .search: await loadAiHistory(); if suggestGroups.isEmpty { await loadSuggestGroups() }
        case .more: await loadMore()
        }
    }

    /// Lister kan komme som [..] eller {items: [..]}.
    func decodeList<T: Decodable>(_ d: Data) throws -> [T] {
        if let list = try? JSONDecoder().decode([T].self, from: d) { return list }
        return try JSONDecoder().decode(ItemsWrap<T>.self, from: d).items
    }

    /// Fanebytte i Finans (fanelinja, menyen). Ingen egen tilbakevei.
    func go(_ t: Tab) {
        if t != tab || module != nil { selectedTx = nil }
        if t == .finn || t != tab { finnSel = nil; finnDetail = nil }
        backTo = nil
        tab = t
        module = nil
        menuOpen = false
        detail = nil
        // Prompt 57: Transaksjoner går via den ene lastefunksjonen (reloadTx), ikke i parallell med listen.
        if t == .list { Task { await self.reloadTx() }; return }
        run { try await self.loadTab(t) }
    }

    /// Hel side (Homelab, modul, innstillinger). nil = Finans-fanene.
    func open(_ m: Module?) {
        backTo = nil
        menuOpen = false
        if m != module { selectedTx = nil; detail = nil; editing = nil; original = nil }
        module = m
        if m != .folders { folder = nil }
        if m != .tracking { trkSel = nil }
        if m != .stocks { stockScreen = "ov"; stockSel = nil }
        if m != nil { finnSel = nil; finnDetail = nil }
        guard let m else { return }
        if m == .settings { settingsPage = nil }
        run { try await self.load(m) }
    }

    /// Underside (f.eks. fra Mer): tilbakeknappen fører hit igjen.
    func openSub(_ m: Module) {
        let from = place
        open(m)
        backTo = from
    }

    /// Dra ned for å oppdatere på en hel side.
    func reloadModule() async { if let m = module { try? await load(m) } }

    var place: Place { module.map { .module($0) } ?? .tab(tab) }

    /// Tilbake: lukker det som er åpent, ellers til forrige side (undersider av Mer → Mer, resten → Homelab).
    func back() {
        if original != nil { original = nil; return }
        if editing != nil { editing = nil; return }
        if detail != nil { detail = nil; detailTx = nil; return }
        if module == .settings, settingsPage != nil { settingsPage = nil; return }
        if module == .folders, folder != nil { folder = nil; return }
        if module == .tracking, trkSel != nil { trkSel = nil; return }
        if module == .stocks, stockScreen != "ov" { stockScreen = stockScreen == "det" && stockFrom == "tx" ? "tx" : "ov"; stockFrom = nil; return }
        if finnSel != nil { finnSel = nil; finnDetail = nil; return }
        if module == .upload, selectedReceipt != nil { selectedReceipt = nil; return }
        if selectedTx != nil { selectedTx = nil; return }
        // Budsjett og Finn uten egen fane ligger under Mer.
        let underMore = module?.isFinance == true || (module == nil && !finTabs.contains(tab))
        guard let target = backTo ?? (underMore ? .tab(.more) : nil) else { goStart(); return }
        switch target {
        case .tab(let t): go(t)
        case .module(let m): open(m)
        }
    }

    /* ---------- Startside, toppraden og fanelinjene ---------- */

    static func startKey(_ p: String) -> String { ["home": "fin-hjem", "list": "fin-liste", "budget": "fin-budsjett"][p] ?? "homelab" }
    static func startPage(fromKey k: String) -> String { ["fin-hjem": "home", "fin-liste": "list", "fin-budsjett": "budget"][k] ?? "homelab" }

    /// Finans som startside: appen åpner der, og Homelab ligger bak profilbildet.
    var financeStart: Bool { startPage != "homelab" }
    var startTab: Tab { startPage == "list" ? .list : startPage == "budget" ? .budget : .home }
    func goStart() { if financeStart { go(startTab) } else { open(.homelab) } }

    func tabName(_ t: Tab) -> String { layout.names["fin." + t.key] ?? t.rawValue }
    /// Navnet på en Homelab-side: brukerens eget navn (layout.names «hl.<nøkkel>») eller navnet i modullisten.
    /// Fase 6: Homelab-fanene inne i Økonomi (HlTab) er borte; modulene nås fra skallet.
    func hlName(_ key: String, modul: String, _ reserve: String) -> String { layout.names["hl." + key] ?? ModulListe.shared.navn(modul, reserve) }
    func setBackStyle(_ b: String) { var l = layout; l.backStyle = b; saveLayout(l) }
    func setMatTheme(_ t: String) { var l = layout; l.matTheme = t; saveLayout(l) }

    func loadTx() async throws {
        var q: [String] = []
        if !query.isEmpty, let e = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) { q.append("q=\(e)") }
        if !filter.isEmpty { q.append("type=\(filter)") }
        // Prompt 57: 15 s tidsavbrudd, så en lasting aldri henger (claude-code-refresh-fiks.md).
        txs = (try await api.get("/transactions?" + q.joined(separator: "&"), as: TxPage.self, timeout: Oppfrisking.tidsavbrudd)).items
    }
    /// Prompt 57: Transaksjoner lastes bare ett sted om gangen (fanebytte, søk, listen og pull-to-refresh). En ny lasting
    /// avbryter den forrige. Ved feil står de gamle radene; uten rader viser listen «Kunne ikke laste» (txFeil).
    func reloadTx() async {
        _ = await Oppfrisking.shared.kjor("fliste") {
            do {
                try await self.loadTx()
                self.txFeil = false
            } catch let e where Oppfrisking.erAvbrutt(e) {
                // Ny lasting tar over.
            } catch {
                self.txFeil = true
                if self.txs != nil { self.message = "Kunne ikke oppdatere" }
            }
        }
        if txs == nil { txFeil = true }
    }
    func search() { Task { await self.reloadTx() } }

    func loadReceipts() async throws {
        let list: [Receipt] = try await api.get("/receipts?status=queue")
        receipts = list
        if selectedReceipt == nil || !list.contains(where: { $0.id == selectedReceipt }) {
            if UIDevice.current.userInterfaceIdiom == .pad { selectedReceipt = list.first(where: { $0.status == "needs_review" })?.id }
            else if selectedReceipt != nil { selectedReceipt = nil }
        }
        // Følg med mens AI-en leser.
        if list.contains(where: { $0.status == "pending" || $0.status == "processing" }) {
            Task { try? await Task.sleep(for: .seconds(2)); try? await self.loadReceipts() }
        }
    }

    func update(_ id: String, _ field: String, _ value: Any?) {
        run {
            let d = try await self.api.call("PATCH", "/receipts/\(id)", json: [field: value ?? NSNull()])
            let r = try JSONDecoder().decode(Receipt.self, from: d)
            self.receipts = self.receipts?.map { $0.id == id ? r : $0 }
        }
    }

    func book(_ id: String) { receiptAction(id, "book", "Bokført ✓") }
    func reject(_ id: String) { receiptAction(id, "reject", "Kvittering avvist") }
    private func receiptAction(_ id: String, _ action: String, _ done: String) {
        run {
            try await self.api.call("POST", "/receipts/\(id)/\(action)")
            self.selectedReceipt = self.receipts?.first(where: { $0.id != id && $0.status == "needs_review" })?.id
            try await self.loadReceipts()
            self.boot = try await self.api.get("/bootstrap")
            self.summary = try await self.api.get("/summary")
            self.flash(done)
        }
    }

    func setCategory(tx: Int, category: Int) {
        run {
            try await self.api.call("PATCH", "/transactions/\(tx)", json: ["categoryId": category])
            try await self.loadTx()
            self.summary = try await self.api.get("/summary")
            self.flash("Kategori endret")
        }
    }

    func save(_ key: String, _ value: Any) {
        if ServerLock26.isServerKey(key) && !canEditServer { flash(ServerLock26.note); return }
        run {
            try await self.api.call("PUT", "/settings", json: [key: value])
            self.boot = try await self.api.get("/bootstrap")
        }
    }

    /* ---------- Homelab: forside, søk og oppsett ---------- */

    func loadHome() async {
        homeError = nil
        // Feil her logger aldri ut: finans-tokenet kan være gyldig selv om en eldre server ikke kjenner forsiden.
        do {
            let d = try await api.callAt("/api", "GET", "/mobile/home")
            mobileHome = try JSONDecoder().decode(MobileHome.self, from: d)
            let raw = JS.obj(d)
            homeWeather = JS.dict(raw, "weather").map(WeatherX.init)
            // Prompt 46: Min posisjon – temperaturen på Hjem fra været der telefonen er (WeatherLocation.swift).
            if weatherPlace == Vaer46.gpsId, let w = weatherFull, w.placeId == Vaer46.gpsId, var h = homeWeather {
                h.place = w.placeName; h.temp = w.temp; h.text = w.text; h.hi = w.hi; h.lo = w.lo; homeWeather = h
            }
            if raw["packages"] != nil { homePackages = JS.list(raw, "packages").map(Shipment.init) }
            applyPaperHome(raw)
            if UserDefaults.standard.string(forKey: layoutKey) == nil, let l = HomeLayout.from(json: ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["layout"]) { layout = l }
        } catch let e as APIError {
            homeError = e.status == 404 ? "Skjoldlab-forsiden finnes ikke på serveren ennå. Oppdater Skjoldlab." : (e.status == 401 || e.status == 403) ? "Skjoldlab godtar ikke app-tokenet ennå. Oppdater Skjoldlab-serveren." : e.message
        } catch { homeError = "Uventet svar fra Skjoldlab." }
        if summary == nil { summary = try? await api.get("/summary", as: Summary.self) }
        // Fase 6: modullisten (navn, ikon og rekkefølge) før oppsettet, så fanelinja kan flyttes til de nye navnene.
        await ModulListe.shared.hent(self)
        if let d = try? await api.callAt("/api", "GET", "/me/layout") { applyPaperLayout(JS.obj(d)) }
        if UserDefaults.standard.string(forKey: layoutKey) == nil, let d = try? await api.callAt("/api", "GET", "/me/layout"), let l = HomeLayout.from(json: try? JSONSerialization.jsonObject(with: d)) {
            layout = l
            if let st = l.start, Store.startPage(fromKey: st) != startPage { startPage = Store.startPage(fromKey: st) }
        }
        if let d = try? await api.callAt("/api", "GET", "/search/history") { history = parseStrings(d) }
        if let w = try? await api.mat("/week", as: Week.self) { todayMeal = w.days.first { $0.date == isoDay(Date()) }?.name }
        if let d = try? await api.raw("/domains/api", "/domains"), let list: [DomainRef] = try? decodeList(d), let first = list.first {
            let enc = first.name.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? first.name
            if let a = try? await api.module("/domains/api", "/\(enc)/analytics?range=today", as: Analytics.self) { domainToday = DomainToday(name: first.name, visitors: a.visitors ?? 0) }
        }
        if avatar == nil { await loadAvatar(me?.avatarUrl ?? mobileHome?.avatarUrl) }
        await pollTracking()
    }

    private var layoutKey: String { "fh_layout_" + (account?.id ?? "") }

    private func localLayout() -> HomeLayout {
        guard let raw = UserDefaults.standard.string(forKey: layoutKey), let d = raw.data(using: .utf8), let obj = try? JSONSerialization.jsonObject(with: d) else { return .standard }
        return HomeLayout.from(json: obj) ?? .standard
    }

    /// Lagres lokalt (per bruker og enhet) og på serveren.
    func saveLayout(_ l: HomeLayout) {
        layout = l
        if let d = try? JSONSerialization.data(withJSONObject: l.json) { UserDefaults.standard.set(String(data: d, encoding: .utf8), forKey: layoutKey) }
        let body: [String: Any] = ["mobile": l.json]
        Task { _ = try? await self.api.callAt("/api", "PUT", "/me/layout", json: body) }
    }

    /// Synlige faner (faste kan ikke skjules).
    var finTabs: [Tab] { layout.finTabs.filter { HomeLayout.fixedFin.contains($0) || layout.visible($0) }.compactMap(Tab.from(key:)) }

    /// Google-forslag mens man skriver (150 ms debounce, via serveren).
    func suggest(_ q: String) {
        suggestTask?.cancel()
        let t = q.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty else { suggestions = []; return }
        suggestTask = Task {
            try? await Task.sleep(for: .milliseconds(150))
            if Task.isCancelled { return }
            let enc = t.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? t
            if let d = try? await api.callAt("/api", "GET", "/search/suggest?q=\(enc)", timeout: 3), !Task.isCancelled { suggestions = Array(parseStrings(d).prefix(8)) }
        }
    }

    /// Adressen som skal åpnes: adresser (f.eks. vg.no) åpnes direkte, resten søkes på Google. Lagres i historikken.
    func googleURL(_ q: String) -> URL? {
        let t = q.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return nil }
        history = [t] + history.filter { $0 != t }
        suggestions = []
        Task { _ = try? await self.api.callAt("/api", "POST", "/search/history", json: ["q": t]) }
        if t.hasPrefix("http://") || t.hasPrefix("https://") { return URL(string: t) }
        if !t.contains(" "), t.range(of: #"^[\w-]+(\.[\w-]+)+(:\d+)?(/\S*)?$"#, options: .regularExpression) != nil { return URL(string: "https://" + t) }
        let enc = t.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? t
        return URL(string: "https://www.google.com/search?q=" + enc)
    }

    func clearHistory() {
        history = []
        Task { _ = try? await self.api.callAt("/api", "DELETE", "/search/history") }
        flash("Søkehistorikken er tømt")
    }

    /* ---------- Profilbilde ---------- */

    /// Beskjæres til kvadrat, skaleres til 256 × 256 og lagres som JPEG (kvalitet 0,85).
    func uploadAvatar(_ img: UIImage) {
        run {
            self.busy = true
            defer { self.busy = false }
            // Prompt 36: 512 × 512 (profilbildet vises i 96 pt i Konto).
            guard let jpeg = img.squared(512).jpegData(compressionQuality: 0.85) else { return }
            _ = try await self.api.upload("/me/avatar", parts: [API.Part(name: "file", filename: "avatar.jpg", mime: "image/jpeg", data: jpeg)], prefix: "/api")
            self.avatar = UIImage(data: jpeg)
            await self.loadMe()
            self.flash("Profilbildet er oppdatert")
        }
    }

    func removeAvatar() {
        run {
            try await self.api.callAt("/api", "DELETE", "/me/avatar")
            self.avatar = nil
            await self.loadMe()
            self.flash("Profilbildet er fjernet")
        }
    }

    /* ---------- ✦ AI-søk ---------- */

    /// ✦ AI-søk, eller vanlig søk (GET /search) når det er valgt eller AI-motoren er av eller ikke svarer.
    /// force: «✦ Spør AI likevel» (serveren svarer ellers med vanlig søk for 1–2 ord som gir treff).
    func ask(_ q: String, force: Bool = false) {
        let t = q.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        aiQuery = t
        aiBusy = true
        aiNote = nil
        run {
            defer { self.aiBusy = false }
            if self.searchMode == "plain" && !force {
                try await self.plainSearch(t)
            } else {
                do {
                    // ✦ AI er på: kjør AI-søket med en gang (force), også for korte søk.
                    let body: [String: Any] = ["q": t, "force": true]
                    // Prompt 25: ingen fast 25/30 s-grense. Jobbmodus med fremdrift og Avbryt (AiSearchJob.swift).
                    self.aiCancelled25 = false
                    let job: Task<Data, Error> = Task { @MainActor in try await self.aiSearch25(body) }
                    self.aiTask25 = job
                    defer { self.aiTask25 = nil }
                    let d: Data = try await job.value
                    let raw = JS.obj(d)
                    let r = try JSONDecoder().decode(AiAnswer.self, from: d)
                    if let kind = JS.str(raw, "aiErrorKind"), !kind.isEmpty {
                        // Tydelig årsak: nøkkel mangler, ingen tilgang, tidsavbrudd, modellfeil, kvote eller nett.
                        self.aiNote = "✦ AI: " + (JS.str(raw, "aiErrorText") ?? "AI-motoren feilet (\(kind)).")
                        if (r.hits ?? []).isEmpty { try await self.plainSearch(t) } else { self.ai = r }
                    } else if r.aiUnavailable == true {
                        self.aiNote = (JS.str(raw, "aiErrorText") ?? "AI-motoren er av eller nede.") + " Viser vanlig søk."
                        try await self.plainSearch(t)
                    } else { self.ai = r }
                } catch let e as APIError where e.status == 401 && !e.needsTotp {
                    throw e
                } catch let e as APIError {
                    if self.aiCancelled25 { self.aiNote = "✦ AI-søket ble avbrutt."; self.ai = nil } else {
                        self.aiNote = "✦ AI svarte ikke: \(e.message). Viser vanlig søk."
                        try await self.plainSearch(t)
                    }
                } catch {
                    if self.aiCancelled25 { self.aiNote = "✦ AI-søket ble avbrutt."; self.ai = nil } else {
                        self.aiNote = "✦ AI svarte ikke: \(error.localizedDescription). Viser vanlig søk."
                        try await self.plainSearch(t)
                    }
                }
            }
            self.aiHistory = Array(([t] + self.aiHistory.filter { $0 != t }).prefix(20))
            await self.loadAiHistory()
        }
    }

    /// Vanlig søk i butikknavn, kategorier, notater og varelinjene i kvitteringene.
    func plainSearch(_ q: String) async throws {
        let enc = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q
        do {
            ai = try JSONDecoder().decode(AiAnswer.self, from: try await api.call("GET", "/search?q=\(enc)"))
        } catch let e as APIError where e.status == 404 {
            // Eldre server uten vanlig søk: søk i transaksjonslisten.
            let page = try await api.get("/transactions?limit=30&q=\(enc)", as: TxPage.self)
            ai = AiAnswer(q: q, answer: page.items.isEmpty ? "Fant ingen treff." : "\(page.items.count) treff i transaksjonene.",
                          hits: page.items.map { AiHit(type: "tx", txId: $0.id, description: $0.description, date: $0.date, amount: $0.amount, source: nil, reason: "Butikk · \($0.description)") },
                          mode: "plain")
        }
    }

    func loadSuggestGroups() async {
        if let d = try? await api.call("GET", "/search/suggestions"), let g = try? JSONDecoder().decode(SuggestGroups.self, from: d) { suggestGroups = g.groups.filter { !$0.items.isEmpty } }
    }

    private func loadAiHistory() async {
        if let d = try? await api.call("GET", "/search/history") { let list = parseStrings(d); if !list.isEmpty || aiHistory.isEmpty { aiHistory = Array(list.prefix(20)) } }
    }

    func clearAiHistory() { aiHistory = []; Task { _ = try? await self.api.call("DELETE", "/search/history") } }

    /// Alle transaksjoner som er lastet (liste, siste, detaljlister).
    var txPool: [Tx] { (txs ?? []) + (summary?.recent ?? []) + (detailTx ?? []) }

    /// Åpner transaksjonen fra et treff (søk, Mer-detaljer). hint = beskrivelsen, brukes til å finne den.
    func showTx(_ id: Int, hint: String? = nil) {
        detail = nil
        run {
            if !self.txPool.contains(where: { $0.id == id }), let hint, let e = hint.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
               let page = try? await self.api.get("/transactions?limit=50&q=\(e)", as: TxPage.self), let t = page.items.first(where: { $0.id == id }) {
                self.txs = (self.txs ?? []).filter { $0.id != id } + [t]
            }
            self.selectedTx = id
        }
    }

    /* ---------- Transaksjoner: legg til, rediger, slett ---------- */

    func newTx() {
        if folders == nil { run { let list: [Folder] = try await self.decodeList(self.api.call("GET", "/folders")); self.folders = list } }
        editing = TxDraft(id: nil, income: false, description: "", amount: "", date: Date(), categoryId: nil, accountId: boot?.accounts.first?.id, folderId: nil, note: "", receipt: nil)
    }

    func editTx(_ t: Tx) {
        if folders == nil { run { let list: [Folder] = try await self.decodeList(self.api.call("GET", "/folders")); self.folders = list } }
        let amount = String(format: "%.2f", abs(t.amount)).replacingOccurrences(of: ".", with: ",")
        editing = TxDraft(id: t.id, income: t.amount > 0, description: t.description, amount: amount, date: parseDay(t.date) ?? Date(), categoryId: t.categoryId,
                          accountId: t.accountId, folderId: t.folderId ?? folders?.first(where: { $0.name == t.folder })?.id, note: t.note, receipt: t.receipt)
    }

    func saveTx(_ d: TxDraft) {
        let a = Double(d.amount.replacingOccurrences(of: " ", with: "").replacingOccurrences(of: "\u{00a0}", with: "").replacingOccurrences(of: ",", with: "."))
        guard !d.description.trimmingCharacters(in: .whitespaces).isEmpty, let a, a != 0 else { flash("Skriv beskrivelse og beløp"); return }
        run {
            self.busy = true
            defer { self.busy = false }
            let body: [String: Any] = ["type": d.income ? "income" : "expense", "description": d.description.trimmingCharacters(in: .whitespaces), "amount": abs(a),
                                       "date": isoDay(d.date), "note": d.note, "categoryId": orNull(d.categoryId), "accountId": orNull(d.accountId), "folderId": orNull(d.folderId)]
            let res: Data
            if let id = d.id { res = try await self.api.call("PATCH", "/transactions/\(id)", json: body) } else { res = try await self.api.call("POST", "/transactions", json: body) }
            let id = ((try? JSONSerialization.jsonObject(with: res)) as? [String: Any]).flatMap { ($0["id"] as? Int) ?? (($0["tx"] as? [String: Any])?["id"] as? Int) } ?? d.id
            self.editing = nil
            try await self.loadTx()
            self.summary = try? await self.api.get("/summary", as: Summary.self)
            if let id { self.selectedTx = id }
            self.flash(d.id == nil ? "Transaksjon lagt til" : "Endringer lagret")
        }
    }

    func deleteTx(_ id: Int) {
        run {
            try await self.api.call("DELETE", "/transactions/\(id)")
            self.editing = nil
            self.selectedTx = nil
            self.txs = self.txs?.filter { $0.id != id }
            self.summary = try? await self.api.get("/summary", as: Summary.self)
            self.flash("Transaksjonen er slettet")
        }
    }

    /* ---------- Original kvittering og banktransaksjon ---------- */

    func openOriginal(_ txId: Int, _ tab: String) {
        originalTab = tab
        run { self.original = Original.parse(try await self.api.call("GET", "/transactions/\(txId)/original")) }
    }

    func bytes(_ path: String) async -> Data? { try? await api.bytes(path) }

    /// «Last ned»: lagres i appens mappe, som vises i Filer → På min iPhone → FinansHub.
    func saveToFiles(_ data: Data, name: String) {
        guard let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        do { try data.write(to: dir.appendingPathComponent(name)); flash("Lagret i Filer → Skjoldlab") } catch { message = error.localizedDescription }
    }

    /* ---------- Mer ---------- */

    private func loadMore() async {
        if let b = try? await api.get("/bootstrap", as: Boot.self) { boot = b }
        if let d = try? await api.call("GET", "/recurring"), let list: [Recurring] = try? decodeList(d) { recurring = list }
        if let s = try? await api.get("/subscriptions", as: SubList.self) { subs = s }
        if let d = try? await api.call("GET", "/folders"), let list: [Folder] = try? decodeList(d) { folders = list }
        if let f = try? await api.get("/finn", as: FinnList.self) { finn = f }
        if let s = try? await api.get("/stocks", as: Stocks.self) { stocks = s }
    }

    func openDetail(_ info: DetailInfo) {
        detail = info
        detailTx = nil
        guard let q = info.txQuery, let e = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) else { return }
        run { self.detailTx = (try await self.api.get("/transactions?limit=30&q=\(e)", as: TxPage.self)).items }
    }

    func setRecurring(_ r: Recurring, active: Bool) {
        run {
            try await self.api.call("PATCH", "/recurring/\(r.id)", json: ["active": active])
            let list: [Recurring] = try await self.decodeList(self.api.call("GET", "/recurring"))
            self.recurring = list
        }
    }

    func syncStocks() { aksjer.sync(self) }

    private func loadReport() async throws { report = try await api.get("/reports?mode=" + (reportYear ? "year" : "month"), as: Report.self) }
    func pickReportYear(_ y: Bool) { reportYear = y; report = nil; run { try await self.loadReport() } }

    /// Kontoutskrift: filer (CSV, XLSX, tekst) og/eller innlimt tekst → forhåndsvisning → importer.
    func runImport(commit: Bool) {
        guard !importFiles.isEmpty || !importText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { flash("Velg filer eller lim inn tekst"); return }
        run {
            self.busy = true
            defer { self.busy = false }
            var parts = self.importFiles.map { API.Part(name: "files", filename: $0.name, mime: "application/octet-stream", data: $0.data) }
            if !self.importText.isEmpty { parts.append(.text("text", self.importText)) }
            let r = try JSONDecoder().decode(ImportResult.self, from: try await self.api.upload("/import" + (commit ? "?commit=1" : ""), parts: parts))
            self.importResult = r
            if commit {
                self.flash("\(r.imported ?? 0) poster importert")
                self.importFiles = []; self.importText = ""; self.importResult = nil; self.txs = nil
                self.summary = try? await self.api.get("/summary", as: Summary.self)
            }
        }
    }

    /* ---------- Opplasting ---------- */

    enum Upload { case image(UIImage), pdf(Data) }
    private var canUpload: Bool { !wifiOnly || onWifi }
    var canUploadNow: Bool { canUpload }
    /// Samme deler som en vanlig opplasting (original, JPEG til AI-en og miniatyr). Brukes av køen.
    func uploadParts(_ image: UIImage) -> [API.Part] { imageParts(image) }

    /// Flere filer legges i kø og lastes opp én og én; AI-en leser dem i bakgrunnen på serveren.
    /// Prompt 47: onDevice47 = false hopper over tolking på iPhonen (reserven til Glimt, Receipt47Views.swift).
    func upload(_ files: [Upload], onDevice47: Bool = true) {
        guard !files.isEmpty else { return }
        // Skann/opplasting inne i en bolig: kvitteringen havner i valgt bolig, og AI velger kategori og underkategori.
        if module == .folders || paperTab == "boliger", editing == nil, let bolig = uploadFolder ?? folder?.id { uploadToFolder(bolig, files); return }
        // Fra «Legg ved kvittering» i skjemaet: bli stående, kvitteringen kobles når den bokføres.
        // Prompt 23: i Papir havner kvitteringen i KØ på Kvitteringer-siden (Receipts23.swift).
        if editing != nil { flash("Kvitteringen er lagt i opplastingskøen") } else if paperTab != "kvitt" { paperGo("kvitt") }
        // Prompt 48: bildene går til POST /receipts/scan (Receipt48Flow.swift) – med device_ocr/device_parse når bryterne
        // «Les teksten på iPhone»/«Tolk kvitteringer på iPhone» er på (av som standard). PDF-er går til Glimt som før.
        // onDevice47 = false (reserven) laster opp som før til /receipts.
        if onDevice47, editing == nil {
            var imgs: [UIImage] = []
            var rest: [Upload] = []
            for f in files {
                if case .image(let i) = f { imgs.append(i) } else { rest.append(f) }
            }
            if !imgs.isEmpty {
                Receipt48Flow.shared.handle(imgs.map { (i: UIImage) -> [UIImage] in [i] }, self, scanned: false)
                if !rest.isEmpty { upload(rest, onDevice47: false) }
                return
            }
        }
        guard canUpload else {
            for f in files { enqueuePending(f, folder: nil, error: "Venter på Wi-Fi") }
            flash("\(files.count) kvittering(er) venter på Wi-Fi")
            return
        }
        uploading += files.count
        Task {
            for f in files {
                do {
                    switch f {
                    case .image(let img): try await self.sendImage(img)
                    case .pdf(let d): try await self.finishUpload([API.Part(name: "file", filename: "kvittering.pdf", mime: "application/pdf", data: d)])
                    }
                } catch let e as APIError where e.status == 0 || e.status >= 500 {
                    // Uten nett, tapt forbindelse eller serverfeil: legg i «Venter på opplasting».
                    self.enqueuePending(f, folder: nil, error: e.message)
                    self.flash("Ingen forbindelse – kvitteringen venter på opplasting")
                } catch let e as URLError {
                    self.enqueuePending(f, folder: nil, error: e.localizedDescription)
                    self.flash("Ingen forbindelse – kvitteringen venter på opplasting")
                } catch { self.message = error.localizedDescription }
                self.uploading = max(0, self.uploading - 1)
            }
            try? await self.loadReceipts()
            await self.loadJobs()
        }
    }
    func upload(image: UIImage) { upload([.image(image)]) }
    func upload(pdf: Data) { upload([.pdf(pdf)]) }

    func loadJobs() async {
        if let j = try? await api.get("/receipts/jobs", as: [Job].self) { jobs = j }
        let active = jobs.contains { $0.status == "pending" || $0.status == "processing" }
        if (active || uploading > 0) && !polling {
            polling = true
            Task {
                try? await Task.sleep(for: .seconds(2))
                self.polling = false
                await self.loadJobs()
                if !self.jobs.contains(where: { $0.status == "pending" || $0.status == "processing" }) {
                    try? await self.loadReceipts()
                    self.summary = try? await self.api.get("/summary", as: Summary.self)
                }
            }
        }
    }

    /// Logoen fra minnet uten å vente (første tegning av en rad, så den ikke blinker fra forbokstav til logo).
    func cachedLogo(_ domain: String?) -> UIImage? {
        guard let domain, !domain.isEmpty else { return nil }
        return logos[domain]
    }

    func logo(_ domain: String?) async -> UIImage? {
        guard let domain, !domain.isEmpty else { return nil }
        if let l = logos[domain] { return l }
        if noLogo.contains(domain) { return nil }
        // Prompt 20: ferdig nedlastet logo fra logobiblioteket (disk-cache) før favicon via serveren.
        if let reg = await LogoRegistry20.shared.image(domain: domain, api: api) {
            logos[domain] = reg
            return reg
        }
        let enc = domain.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? domain
        // /finans/api/logo/:domain svarer 204 uten kropp når logoen mangler: «ingen logo» (forbokstaven vises).
        guard let d = try? await api.bytes("/finans/api/logo/\(enc)") else { return nil }
        if d.isEmpty { noLogo.insert(domain); return nil }
        // Dekodes i bakgrunnen (ikke på hovedtråden når listen tegnes), og logoer trenger aldri mer enn 256 px.
        let img: UIImage? = await Img50Cache.decodeAsync(d, maxPixel: 256)
        if let img { logos[domain] = img }
        return img
    }

    /// Originalen lastes opp (med mindre «Lagre originalbildet» er av), sammen med en 1600 px JPEG til AI-en og et miniatyrbilde.
    private func sendImage(_ image: UIImage) async throws {
        let parts = imageParts(image)
        if !parts.isEmpty { try await finishUpload(parts) }
    }

    private func imageParts(_ image: UIImage) -> [API.Part] {
        let scan = image.scaled(max: 1600).jpegData(compressionQuality: 0.85)
        guard let file = keepOriginal ? image.jpegData(compressionQuality: 0.92) : (scan ?? image.jpegData(compressionQuality: 0.92)) else { return [] }
        var parts = [API.Part(name: "file", filename: "kvittering.jpg", mime: "image/jpeg", data: file)]
        if let scan { parts.append(.init(name: "scan", filename: "scan.jpg", mime: "image/jpeg", data: scan)) }
        if let t = image.scaled(max: 240).jpegData(compressionQuality: 0.75) { parts.append(.init(name: "thumb", filename: "thumb.jpg", mime: "image/jpeg", data: t)) }
        return parts
    }

    /// POST /folders/:id/receipts: samme felt som /receipts.
    func uploadToFolder(_ id: Int, _ files: [Upload]) {
        let name = folders?.first(where: { $0.id == id })?.name ?? folder?.name ?? "boligen"
        flash(files.count == 1 ? "Kvitteringen lastes opp til \(name)" : "\(files.count) kvitteringer lastes opp til \(name)")
        uploading += files.count
        Task {
            for f in files {
                let parts: [API.Part]
                switch f {
                case .image(let img): parts = self.imageParts(img)
                case .pdf(let d): parts = [API.Part(name: "file", filename: "kvittering.pdf", mime: "application/pdf", data: d)]
                }
                do { if !parts.isEmpty { _ = try await self.api.upload("/folders/\(id)/receipts", parts: parts) } }
                catch let e as APIError where e.status == 0 || e.status >= 500 { self.enqueuePending(f, folder: id, error: e.message) }
                catch let e as URLError { self.enqueuePending(f, folder: id, error: e.localizedDescription) }
                catch { self.message = error.localizedDescription }
                self.uploading = max(0, self.uploading - 1)
            }
            if let open = self.folder?.id, let f = try? await self.api.get("/folders/\(open)", as: Folder.self) { self.folder = f }
        }
    }

    private func finishUpload(_ parts: [API.Part]) async throws {
        let d = try await api.upload("/receipts", parts: parts)
        if selectedReceipt == nil, let r = try? JSONDecoder().decode(Receipt.self, from: d), UIDevice.current.userInterfaceIdiom == .pad { selectedReceipt = r.id }
        await loadJobs()
    }

    /// Bilde fra serveren (logoer, kvitteringer, miniatyrer). Dekodes og skaleres ned i bakgrunnen, og huskes i minnet
    /// en stund, så en rad som scrolles inn igjen ikke laster og pakker ut det samme bildet på nytt.
    func image(_ path: String, maxPixel: Int = Img50Cache.fullPixel) async -> UIImage? {
        if path.isEmpty { return nil }
        let key: String = path + "#\(maxPixel)"
        if let c = StoreImageMem.shared.get(key) { return c }
        guard let d = try? await api.bytes(path) else { return nil }
        guard let img = await Img50Cache.decodeAsync(d, maxPixel: maxPixel) else { return nil }
        StoreImageMem.shared.put(key, img)
        return img
    }

    /// Bildet fra minnet uten å vente (til første tegning, så det ikke blinker fra plassholder til bilde).
    nonisolated static func cachedImage(_ path: String, maxPixel: Int = Img50Cache.fullPixel) -> UIImage? {
        if path.isEmpty { return nil }
        return StoreImageMem.shared.get(path + "#\(maxPixel)")
    }

    /* ---------- Matplan (MatplanModell.swift) ---------- */

    func loadWeek() async throws { try await matplan.load(self) }
    func planWeek() { matplan.planWeek(self) }
    func planDay(_ date: String) { matplan.planDay(date, self) }
    func setCook(_ date: String, _ cook: String) { matplan.setCook(date, cook, self) }
    func toggleFixed(_ d: MealDay) { matplan.toggleFixed(d, self) }
    func toggleShop(_ id: String) { matplan.toggleShop(id, self) }
    /// Legger ingrediensene som mangler i handlelisten (ukas retter ligger der fra før).
    func addToShop(_ items: [String]) { matplan.addToShop(items, self) }

    /* ---------- Subscription OS ---------- */

    func addSub(name: String, plan: String, price: String, cycle: String, next: String) {
        run {
            let p = price.replacingOccurrences(of: " ", with: "").replacingOccurrences(of: ",", with: ".")
            try await self.api.call("POST", "/subscriptions", json: ["name": name, "plan": plan, "price": p, "cycle": cycle, "nextDate": next])
            try await self.loadSubs()
            self.flash("\(name) lagt til")
        }
    }
    func setSubActive(_ s: Sub, _ active: Bool) {
        run {
            try await self.api.call("PATCH", "/subscriptions/\(s.id)", json: ["active": active])
            try await self.loadSubs()
        }
    }

    /* ---------- Boliger (BoligerModell.swift) ---------- */

    func openFolder(_ id: Int?) { boliger.open(id, self) }
    /// Boligkategorier med underkategorier (Innstillinger → Boliger på PC). Tom liste på eldre servere.
    func loadBoligCategories() async { await boliger.loadCategories(self) }
    /// targetId: «Legg i bolig» (nil = boligen som er åpen). categoryId: nil = AI velger kategori og underkategori.
    func addFolderEntry(_ desc: String, _ amount: String, paidBy: String?, targetId: Int? = nil, categoryId: Int? = nil) { boliger.addEntry(desc, amount, paidBy: paidBy, targetId: targetId, categoryId: categoryId, self) }

    /* ---------- Finn (FinnModell.swift) ---------- */

    func loadFinn() async throws { try await finnModell.load(self) }
    func openFinn(_ id: Int) { finnModell.open(id, self) }
    func loadFinnDetail() async { await finnModell.loadDetail(self) }
    func finnUpload(_ kind: String, _ files: [(name: String, mime: String, data: Data)]) { finnModell.upload(kind, files, self) }
    func finnRemove(_ kind: String, _ fileId: String) { finnModell.remove(kind, fileId, self) }
    func finnFetchAd(_ url: String? = nil) { finnModell.fetchAd(url, self) }

    /* ---------- Domener (DomenerModell.swift) ---------- */

    func loadDomains() async throws { try await domener.load(self) }
    func pickDomain(_ name: String) { domener.pick(name, self) }
    func addDomain(_ name: String, source: String) { domener.add(name, source: source, self) }
    func removeDomain(_ d: DomainRef) { domener.remove(d, self) }
    func worldMap() async -> [MapCountry] { await domener.worldMap(self) }
    func setRange(_ r: String) { domener.setRange(r, self) }
    func reloadDomain() { domener.reload(self) }

    /* ---------- API-tokens ---------- */

    func loadTokens() {
        tokenError = nil
        run {
            do { let list: [TokenInfo] = try await self.decodeList(self.api.call("GET", "/tokens")); self.tokens = list } catch let e as APIError {
                self.tokens = []
                self.tokenError = (e.status == 401 || e.status == 403) ? "Tokens kan bare administreres fra Skjoldlab i nettleseren for denne kontoen." : e.message
            }
        }
    }

    func createToken(name: String, scopes: [String], days: Int?) {
        run {
            var body: [String: Any] = ["name": name, "scopes": scopes]
            if let days { body["expiresDays"] = days; body["expires"] = days }
            let d = try await self.api.call("POST", "/tokens", json: body)
            self.newToken = (try JSONSerialization.jsonObject(with: d) as? [String: Any])?["token"] as? String
            self.loadTokens()
        }
    }

    func revokeToken(_ id: String) { run { try await self.api.call("DELETE", "/tokens/\(id)"); self.flash("Token trukket tilbake"); self.loadTokens() } }

    /* ---------- Data og lagring ---------- */

    func clearCache() { logos = [:]; noLogo = []; LogoRegistry20.shared.clear(); URLCache.shared.removeAllCachedResponses(); flash("Hurtigbuffer tømt") }

    /// Alle transaksjoner som CSV (semikolon, UTF-8 med BOM) i en midlertidig fil for delingsarket.
    func exportCsv() async -> URL? {
        busy = true
        defer { busy = false }
        do {
            let all = try await api.get("/transactions?limit=100000", as: TxPage.self).items
            func esc(_ s: String) -> String { s.contains(";") || s.contains("\"") || s.contains("\n") ? "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\"" : s }
            var csv = "\u{FEFF}Dato;Beskrivelse;Beløp;Kategori;Konto;Notat\r\n"
            for t in all { csv += [t.date, esc(t.description), String(t.amount).replacingOccurrences(of: ".", with: ","), esc(t.category), esc(t.account), esc(t.note)].joined(separator: ";") + "\r\n" }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("finanshub-transaksjoner.csv")
            try csv.write(to: url, atomically: true, encoding: .utf8)
            return url
        } catch { message = error.localizedDescription; return nil }
    }
}

/// Liste pakket som {items: [..]}.
struct ItemsWrap<T: Decodable>: Decodable { let items: [T] }

/// nil blir JSON null.
func orNull(_ v: Any?) -> Any { v ?? NSNull() }

/// Fase 4: én bufret formatterer i stedet for en ny DateFormatter per kall (brukes i lister og kropper), og datoen er
/// alltid Oslo-datoen (Q20, OsloDate i SharedNet) – også når telefonen står i en annen tidssone.
let isoDayFormatter: DateFormatter = {
    let f: DateFormatter = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.calendar = Calendar(identifier: .gregorian)
    f.timeZone = OsloDate.timeZone
    f.dateFormat = "yyyy-MM-dd"
    return f
}()

func isoDay(_ d: Date) -> String { isoDayFormatter.string(from: d) }
func parseDay(_ s: String) -> Date? { isoDayFormatter.date(from: String(s.prefix(10))) }

extension UIImage {
    /// Tegner bildet på nytt, noe som også retter orienteringen fra kameraet.
    func scaled(max: CGFloat) -> UIImage {
        let s = min(1, max / Swift.max(size.width, size.height))
        let target = CGSize(width: (size.width * s).rounded(), height: (size.height * s).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in draw(in: CGRect(origin: .zero, size: target)) }
    }

    /// Midtstilt kvadrat i side × side punkter (profilbilde).
    func squared(_ side: CGFloat) -> UIImage {
        let s = Swift.max(side / size.width, side / size.height)
        let w = size.width * s, h = size.height * s
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { _ in
            draw(in: CGRect(x: (side - w) / 2, y: (side - h) / 2, width: w, height: h))
        }
    }
}

/// Kortvarig minnebuffer for Store.image: bildene er ferske i 3 minutter, så et nytt bilde på samme adresse
/// (f.eks. en ny logo) vises etter kort tid. NSCache er trådsikker og tømmes av systemet ved lite minne.
final class StoreImageMem: @unchecked Sendable {
    static let shared = StoreImageMem()
    private final class Entry {
        let img: UIImage
        let at: Date
        init(_ img: UIImage) {
            self.img = img
            self.at = Date()
        }
    }
    private let cache: NSCache<NSString, Entry> = {
        let c = NSCache<NSString, Entry>()
        c.countLimit = 300
        c.totalCostLimit = 64 * 1024 * 1024
        return c
    }()
    private let maxAge: TimeInterval = 180

    func get(_ key: String) -> UIImage? {
        guard let e = cache.object(forKey: key as NSString) else { return nil }
        if Date().timeIntervalSince(e.at) > maxAge {
            cache.removeObject(forKey: key as NSString)
            return nil
        }
        return e.img
    }

    func put(_ key: String, _ img: UIImage) {
        let cost: Int = Int(img.size.width * img.size.height * img.scale * img.scale * 4)
        cache.setObject(Entry(img), forKey: key as NSString, cost: cost)
    }
}
