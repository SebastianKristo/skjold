import SwiftUI
import Charts

/* ---------------- Skjold Torden: feltene i rutenettet på værsiden ----------------
   Vind (kompass), Måne (tegnet fase), Solnedgang (solbue), UV (fargestolpe), Føles som, Gjennomsnitt, Nedbør (siste og
   neste 24 t), Sikt, Fuktighet (duggpunkt) og Trykk (måler og trend). Hvert felt åpner sitt detaljark. */

/// Størrelsen på et felt i rutenettet (to kolonner).
enum TVFeltStorrelse: String, Codable, Sendable {
    /// 1×1: halv bredde.
    case liten
    /// 1×2: hele bredden.
    case bred

    var navn: String { self == .liten ? "1×1" : "1×2" }
    var motsatt: TVFeltStorrelse { self == .liten ? .bred : .liten }
}

/// Ett felt i oppsettet: hvilket felt, hvor stort og om det er skjult.
struct TVFeltOppsett: Codable, Equatable, Sendable {
    var nokkel: String
    var storrelse: TVFeltStorrelse
    /// Skjult av brukeren. Valgfri, så oppsett som ble lagret før dette fantes, fortsatt kan leses.
    var skjult: Bool? = nil

    var erSkjult: Bool { skjult == true }
}

/// En rad i rutenettet: ett bredt felt, eller ett eller to små.
struct TVFeltRad: Identifiable {
    let felt: [TVFeltOppsett]
    var id: String { felt.map(\.nokkel).joined(separator: "+") }
    var bred: Bool { felt.first?.storrelse == .bred }
}

/// Rekkefølgen og størrelsene på feltene. Lagres på enheten (UserDefaults, som tekst i JSON).
enum TVFeltLager {
    static let nokkel: String = "torden.felter.oppsett"

    static let standard: [TVFeltOppsett] = [
        TVFeltOppsett(nokkel: "kart", storrelse: .bred),
        TVFeltOppsett(nokkel: "vind", storrelse: .bred), TVFeltOppsett(nokkel: "maane", storrelse: .bred),
        TVFeltOppsett(nokkel: "sol", storrelse: .liten), TVFeltOppsett(nokkel: "uv", storrelse: .liten),
        TVFeltOppsett(nokkel: "foles", storrelse: .liten), TVFeltOppsett(nokkel: "snitt", storrelse: .liten),
        TVFeltOppsett(nokkel: "nedbor", storrelse: .liten), TVFeltOppsett(nokkel: "sikt", storrelse: .liten),
        TVFeltOppsett(nokkel: "fukt", storrelse: .liten), TVFeltOppsett(nokkel: "trykk", storrelse: .liten),
        TVFeltOppsett(nokkel: "luft", storrelse: .bred),
        TVFeltOppsett(nokkel: "bad", storrelse: .liten),
        // MET og ECMWF sto under feltene før det ble et felt; nederst i gamle oppsett også.
        TVFeltOppsett(nokkel: "sammenlign", storrelse: .bred),
        // Står øverst på siden til de flyttes ned hit (se TVToppKort). Vises bare her når de er flyttet.
        TVFeltOppsett(nokkel: "farevarsel", storrelse: .bred), TVFeltOppsett(nokkel: "naanedbor", storrelse: .bred),
    ]

    /// Det lagrede oppsettet. Nye felt (som ikke fantes da det ble lagret) legges til nederst, ukjente tas bort.
    static func les(_ tekst: String) -> [TVFeltOppsett] {
        guard let d = tekst.data(using: .utf8),
              let lagret = try? JSONDecoder().decode([TVFeltOppsett].self, from: d) else { return standard }
        var ut: [TVFeltOppsett] = []
        for f in lagret where standard.contains(where: { $0.nokkel == f.nokkel }) && !ut.contains(where: { $0.nokkel == f.nokkel }) {
            ut.append(f)
        }
        for (i, f) in standard.enumerated() where !ut.contains(where: { $0.nokkel == f.nokkel }) {
            // Nedbørskartet sto over feltene før det ble et felt: det legges øverst i gamle oppsett. Andre nye felt nederst.
            if i == 0 { ut.insert(f, at: 0) } else { ut.append(f) }
        }
        // Kartet er alltid bredt.
        for i in ut.indices where !kanEndreStorrelse(ut[i].nokkel) { ut[i].storrelse = .bred }
        return ut
    }

    /// Nedbørskartet og kortene fra toppen trenger hele bredden.
    static func kanEndreStorrelse(_ nokkel: String) -> Bool { !["kart", "farevarsel", "naanedbor"].contains(nokkel) }

    static func skriv(_ oppsett: [TVFeltOppsett]) -> String {
        guard let d = try? JSONEncoder().encode(oppsett) else { return "" }
        return String(data: d, encoding: .utf8) ?? ""
    }

    /// Fordeler feltene i rader i rekkefølge: et bredt felt får en rad alene, små felt står to og to. Står et lite felt
    /// alene foran et bredt, hentes det neste lille feltet opp ved siden av, så raden ikke blir halvtom (som på
    /// Hjem-skjermen). Bare finnes det ikke flere små felt, står det alene.
    static func rader(_ oppsett: [TVFeltOppsett]) -> [TVFeltRad] {
        var igjen: [TVFeltOppsett] = oppsett
        var ut: [TVFeltRad] = []
        while !igjen.isEmpty {
            let f: TVFeltOppsett = igjen.removeFirst()
            if f.storrelse == .bred {
                ut.append(TVFeltRad(felt: [f]))
            } else if let i = igjen.firstIndex(where: { $0.storrelse == .liten }) {
                ut.append(TVFeltRad(felt: [f, igjen.remove(at: i)]))
            } else {
                ut.append(TVFeltRad(felt: [f]))
            }
        }
        return ut
    }

    static func navn(_ nokkel: String) -> String {
        switch nokkel {
        case "kart": return "Nedbørskart"
        case "vind": return "Vind"
        case "maane": return "Månen"
        case "sol": return "Sola"
        case "uv": return "UV-indeks"
        case "foles": return "Føles som"
        case "snitt": return "Gjennomsnitt"
        case "nedbor": return "Nedbør"
        case "sikt": return "Sikt"
        case "fukt": return "Fuktighet"
        case "trykk": return "Lufttrykk"
        case "luft": return "Luftkvalitet"
        case "bad": return "Badetemperatur"
        case "sammenlign": return "MET og ECMWF"
        case "farevarsel": return "Farevarsler"
        case "naanedbor": return "Nedbør den neste timen"
        default: return nokkel
        }
    }
}

/// Feltene på værsiden. Hold inne på et felt for å redigere: dra feltene dit du vil ha dem, og bytt mellom 1×1 (halv
/// bredde) og 1×2 (hele bredden) med knappen på hvert felt. Oppsettet huskes på enheten.
struct TVFelter<Timekort: View, Prognose: View>: View {
    let w: WeatherFull
    let apne: (String) -> Void
    let dashbord: Bool
    let timekort: Timekort
    let prognose: Prognose
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @AppStorage(TVFeltLager.nokkel) private var lagret: String = ""
    @AppStorage(TVToppKort.plassNokkel("farevarsel")) private var plassFare: String = "topp"
    @AppStorage(TVToppKort.plassNokkel("naanedbor")) private var plassNaa: String = "topp"
    @State private var redigerer: Bool = false
    /// Feltet som dras nå.
    @State private var drar: String? = nil

    private let fjaer: Animation = .spring(response: 0.35, dampingFraction: 0.86)

    /// Vind og måne får mindre kort som utgangspunkt i dashbordet. Et tilpasset oppsett
    /// leses som før, uten å endre brukerens rekkefølge, størrelser eller skjulte felt.
    private var standardOppsett: [TVFeltOppsett] {
        TVFeltLager.standard.map { f in
            var felt = f
            if dashbord && ["vind", "maane"].contains(f.nokkel) { felt.storrelse = .liten }
            return felt
        }
    }

    var body: some View {
        let oppsett: [TVFeltOppsett] = lagret.isEmpty ? standardOppsett : TVFeltLager.les(lagret)
        // Luftkvaliteten finnes bare der MET har data (Norge). Uten data vises ikke feltet.
        let harLuft: Bool = TVLuft.data(w) != nil
        let synlige: [TVFeltOppsett] = oppsett.filter { f in
            guard !f.erSkjult else { return false }
            switch f.nokkel {
            case "luft": return harLuft
            // Kortene fra toppen: bare når de er flyttet hit, og bare når de har noe å vise (alltid mens du redigerer).
            case "farevarsel": return plassFare == "felt" && (redigerer || !TVEkstra.delt.aktive(w.lat, w.lon).isEmpty)
            case "naanedbor": return plassNaa == "felt" && (redigerer || TVNaaNedborKort.relevant(w))
            default: return true
            }
        }
        let skjulte: [TVFeltOppsett] = oppsett.filter { f in
            f.erSkjult && (f.nokkel != "farevarsel" || plassFare == "felt") && (f.nokkel != "naanedbor" || plassNaa == "felt")
        }
        VStack(spacing: 12) {
            if redigerer { verktoy }
            if dashbord {
                TVDashbordRutenett(storTekst: tekststorrelse.isAccessibilitySize) {
                    timekort
                        .layoutValue(key: TVDashbordType.self, value: .timer)
                        .layoutValue(key: TVDashbordNormalrad.self, value: true)
                    prognose
                        .layoutValue(key: TVDashbordType.self, value: .dager)
                        .layoutValue(key: TVDashbordSpenn.self, value: 2)
                        .layoutValue(key: TVDashbordRader.self, value: 2)
                    ForEach(synlige, id: \.nokkel) { f in
                        felt(f, oppsett)
                            .layoutValue(key: TVDashbordType.self, value: dashbordType(f))
                            .layoutValue(key: TVDashbordSpenn.self, value: f.storrelse == .bred ? 2 : 1)
                            .layoutValue(key: TVDashbordRader.self, value: f.nokkel == "kart" ? 2 : 1)
                            .layoutValue(key: TVDashbordNormalrad.self,
                                         value: !["kart", "farevarsel", "naanedbor"].contains(f.nokkel)
                                         && !(f.nokkel == "sammenlign" && f.storrelse == .bred))
                    }
                }
                .environment(\.tordenRutenett, true)
            } else {
                ForEach(TVFeltLager.rader(synlige)) { rad in
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(rad.felt, id: \.nokkel) { f in
                            felt(f, oppsett)
                        }
                        if rad.felt.count == 1 && !rad.bred {
                            Color.clear.frame(maxWidth: .infinity)
                        }
                    }
                    // Feltene i en rad blir like høye.
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
            if redigerer && !skjulte.isEmpty {
                skjulteFelt(skjulte, oppsett)
            }
        }
        .task(id: w.lat.map { TVEkstra.nokkel($0, w.lon ?? 0) }) {
            if let lat = w.lat, let lon = w.lon { await TVEkstra.delt.hentLuft(lat, lon) }
        }
    }

    private func dashbordType(_ f: TVFeltOppsett) -> TVDashbordKorttype {
        if f.nokkel == "kart" { return .kart }
        if f.nokkel == "sammenlign" && f.storrelse == .bred { return .sammenlign }
        return .felt
    }

    /// Feltene som er skjult, mens du redigerer: trykk for å vise dem igjen (nederst).
    private func skjulteFelt(_ skjulte: [TVFeltOppsett], _ oppsett: [TVFeltOppsett]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            TVKortTittel(ikon: "eye.slash", tekst: "Skjulte felt")
            TVFlytLayout(avstand: 8) {
                ForEach(skjulte, id: \.nokkel) { f in
                    Button {
                        Haptics.shared.select()
                        withAnimation(fjaer) { settSkjult(f.nokkel, false, oppsett) }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "plus.circle.fill").font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(T.gronn)
                            Text(TVFeltLager.navn(f.nokkel)).font(.system(size: 15, weight: .semibold))
                        }
                        .padding(.horizontal, 12)
                        .frame(height: 36)
                        .background(Color.white.opacity(0.1), in: Capsule())
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Vis \(TVFeltLager.navn(f.nokkel))")
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .tvKort()
        .transition(.opacity)
    }

    /// Linja over feltene mens du redigerer.
    private var verktoy: some View {
        HStack(spacing: 10) {
            Text("Dra feltene for å flytte dem. 1×1 og 1×2 endrer størrelsen, − skjuler feltet.")
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(Color.white.opacity(0.75))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("Tilbakestill") {
                Haptics.shared.tap()
                withAnimation(fjaer) { lagret = "" }
            }
            .font(.system(size: 14, weight: .semibold))
            .glassKnapp()
            Button("Ferdig") { avslutt() }
                .font(.system(size: 14, weight: .semibold))
                .gullKnapp()
        }
        .transition(.opacity.combined(with: .move(edge: .top)))
    }

    @ViewBuilder
    private func innhold(_ f: TVFeltOppsett) -> some View {
        let bred: Bool = f.storrelse == .bred
        switch f.nokkel {
        case "kart": TVRadarKort(w: w)
        case "vind": TVVindFelt(w: w, bred: bred)
        case "maane": TVMaaneFelt(w: w, bred: bred)
        case "sol": TVSolFelt(w: w)
        case "uv": TVUvFelt(w: w)
        case "foles": TVFolesFelt(w: w)
        case "snitt": TVSnittFelt(w: w)
        case "nedbor": TVNedborFelt(w: w)
        case "sikt": TVSiktFelt(w: w)
        case "fukt": TVFuktFelt(w: w)
        case "trykk": TVTrykkFelt(w: w)
        case "luft": TVLuftFelt(w: w)
        case "bad": TVBadFelt(w: w)
        case "sammenlign":
            if bred && dashbord {
                TVSammenlignDashbordFelt(w: w) { apne("sammenlign") }
            } else if bred {
                WxCompareCard22(w: w) { apne("sammenlign") }
            } else {
                TVSammenlignFelt(w: w)
            }
        case "farevarsel":
            if TVEkstra.delt.aktive(w.lat, w.lon).isEmpty {
                TVToppKortTom(ikon: "exclamationmark.triangle.fill", tittel: "Farevarsler", tekst: "Vises når MET har farevarsler for stedet.")
            } else {
                TVFarevarselKort(w: w) { id in apne("farevarsel:" + id) }
            }
        case "naanedbor":
            if TVNaaNedborKort.relevant(w) {
                TVNaaNedborKort(w: w)
            } else {
                TVToppKortTom(ikon: "cloud.rain.fill", tittel: "Nedbør den neste timen", tekst: "Vises når det regner, snør eller nedbør er på vei.")
            }
        default: EmptyView()
        }
    }

    private func felt(_ f: TVFeltOppsett, _ oppsett: [TVFeltOppsett]) -> some View {
        // Ikke en Button: knappens eget trykk vant over «hold inne», så redigeringen startet aldri. Trykk og hold inne
        // ligger på samme flate, og VoiceOver får den som knapp (med handlingene under).
        innhold(f)
            .frame(maxHeight: .infinity)
            .overlay(alignment: .topTrailing) {
                if redigerer && TVFeltLager.kanEndreStorrelse(f.nokkel) { storrelseKnapp(f, oppsett) }
            }
            .overlay(alignment: .topLeading) {
                if redigerer { skjulKnapp(f, oppsett) }
            }
            .overlay(alignment: .topTrailing) {
                if redigerer && TVToppKort.nokler.contains(f.nokkel) { tilToppenKnapp(f.nokkel) }
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
            .onTapGesture { if !redigerer { apne(f.nokkel) } }
            .onLongPressGesture(minimumDuration: 0.45) { start() }
            .scaleEffect(redigerer ? 0.97 : 1)
            .opacity(drar == f.nokkel ? 0.45 : 1)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { if !redigerer { apne(f.nokkel) } }
        .modifier(TVFeltDra(aktiv: redigerer, nokkel: f.nokkel, drar: $drar) { fra, til in
            withAnimation(fjaer) { flytt(fra, til, oppsett) }
        })
        .accessibilityHint(redigerer ? "" : "Hold inne for å endre rekkefølgen og størrelsen på feltene.")
        .accessibilityActions {
            Button("Flytt opp") { withAnimation(fjaer) { flyttSteg(f.nokkel, -1, oppsett) } }
            Button("Flytt ned") { withAnimation(fjaer) { flyttSteg(f.nokkel, 1, oppsett) } }
            if TVFeltLager.kanEndreStorrelse(f.nokkel) {
                Button(f.storrelse == .liten ? "Gjør bred (1×2)" : "Gjør liten (1×1)") {
                    withAnimation(fjaer) { byttStorrelse(f.nokkel, oppsett) }
                }
            }
            Button("Skjul") { withAnimation(fjaer) { settSkjult(f.nokkel, true, oppsett) } }
        }
    }

    private func storrelseKnapp(_ f: TVFeltOppsett, _ oppsett: [TVFeltOppsett]) -> some View {
        Button {
            Haptics.shared.select()
            withAnimation(fjaer) { byttStorrelse(f.nokkel, oppsett) }
        } label: {
            Text(f.storrelse.navn)
                .font(.system(size: 13, weight: .bold, design: .rounded))
                .foregroundStyle(Color.white)
                .padding(.horizontal, 11)
                .frame(height: 28)
                .tordenGlass(Capsule(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Capsule())
                        .overlay { Capsule().stroke(Color.white.opacity(0.18), lineWidth: 0.7) }
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        // Ute i hjørnet, som et merke, så den ikke dekker tittelen på feltet.
        .offset(x: 8, y: -14)
        .accessibilityLabel("\(TVFeltLager.navn(f.nokkel)): \(f.storrelse.navn). Bytt til \(f.storrelse.motsatt.navn).")
        .transition(.scale.combined(with: .opacity))
    }

    /// «Øverst»: flytter kortet tilbake til toppen av siden (farevarsler og nedbør den neste timen).
    private func tilToppenKnapp(_ nokkel: String) -> some View {
        Button {
            Haptics.shared.select()
            withAnimation(fjaer) { TVToppKort.tilToppen(nokkel) }
        } label: {
            Label("Øverst", systemImage: "arrow.up.to.line")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Color.white)
                .padding(.horizontal, 12).frame(height: 30)
                .tordenGlass(Capsule(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Capsule())
                        .overlay { Capsule().stroke(Color.white.opacity(0.18), lineWidth: 0.7) }
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .offset(x: 6, y: -14)
        .accessibilityLabel("Flytt \(TVFeltLager.navn(nokkel).lowercased()) til toppen av siden")
        .transition(.scale.combined(with: .opacity))
    }

    /// «−» i hjørnet: skjuler feltet. Det står under «Skjulte felt» til du viser det igjen.
    private func skjulKnapp(_ f: TVFeltOppsett, _ oppsett: [TVFeltOppsett]) -> some View {
        Button {
            Haptics.shared.select()
            withAnimation(fjaer) { settSkjult(f.nokkel, true, oppsett) }
        } label: {
            Image(systemName: "minus")
                .font(.system(size: 13, weight: .heavy))
                .foregroundStyle(Color.white)
                .frame(width: 28, height: 28)
                .tordenGlass(Circle(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Circle())
                        .overlay { Circle().stroke(Color.white.opacity(0.18), lineWidth: 0.7) }
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .offset(x: -8, y: -14)
        .accessibilityLabel("Skjul \(TVFeltLager.navn(f.nokkel))")
        .transition(.scale.combined(with: .opacity))
    }

    // ── endringene ──────────────────────────────────────────────────────────

    private func start() {
        guard !redigerer else { return }
        Haptics.shared.success()
        withAnimation(fjaer) { redigerer = true }
    }

    private func avslutt() {
        Haptics.shared.tap()
        drar = nil
        withAnimation(fjaer) { redigerer = false }
    }

    private func lagre(_ oppsett: [TVFeltOppsett]) {
        lagret = oppsett == standardOppsett ? "" : TVFeltLager.skriv(oppsett)
    }

    /// Flytter feltet `fra` til plassen der `til` står.
    private func flytt(_ fra: String, _ til: String, _ oppsett: [TVFeltOppsett]) {
        guard fra != til, let i = oppsett.firstIndex(where: { $0.nokkel == fra }),
              let j = oppsett.firstIndex(where: { $0.nokkel == til }) else { return }
        var ny: [TVFeltOppsett] = oppsett
        let f: TVFeltOppsett = ny.remove(at: i)
        ny.insert(f, at: j)
        Haptics.shared.select()
        lagre(ny)
    }

    private func flyttSteg(_ nokkel: String, _ steg: Int, _ oppsett: [TVFeltOppsett]) {
        guard let i = oppsett.firstIndex(where: { $0.nokkel == nokkel }) else { return }
        let j: Int = i + steg
        guard j >= 0, j < oppsett.count else { return }
        var ny: [TVFeltOppsett] = oppsett
        ny.swapAt(i, j)
        lagre(ny)
    }

    private func settSkjult(_ nokkel: String, _ skjul: Bool, _ oppsett: [TVFeltOppsett]) {
        var ny: [TVFeltOppsett] = oppsett
        guard let i = ny.firstIndex(where: { $0.nokkel == nokkel }) else { return }
        ny[i].skjult = skjul ? true : nil
        lagre(ny)
    }

    private func byttStorrelse(_ nokkel: String, _ oppsett: [TVFeltOppsett]) {
        var ny: [TVFeltOppsett] = oppsett
        guard let i = ny.firstIndex(where: { $0.nokkel == nokkel }) else { return }
        ny[i].storrelse = ny[i].storrelse.motsatt
        lagre(ny)
    }
}

/// Dra og slipp mens feltene redigeres. Feltet flytter seg til plassen du drar det over.
private struct TVFeltDra: ViewModifier {
    let aktiv: Bool
    let nokkel: String
    @Binding var drar: String?
    let flytt: (String, String) -> Void

    func body(content: Content) -> some View {
        if aktiv {
            content
                .onDrag {
                    drar = nokkel
                    return NSItemProvider(object: nokkel as NSString)
                }
                .onDrop(of: [.text], delegate: TVFeltSlipp(mal: nokkel, drar: $drar, flytt: flytt))
        } else {
            content
        }
    }
}

private struct TVFeltSlipp: DropDelegate {
    let mal: String
    @Binding var drar: String?
    let flytt: (String, String) -> Void

    func dropEntered(info: DropInfo) {
        guard let d = drar, d != mal else { return }
        flytt(d, mal)
    }

    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .move) }

    func performDrop(info: DropInfo) -> Bool {
        drar = nil
        return true
    }
}

/// Et halvt felt (kvadratisk): tittel øverst, innhold under.
struct TVFelt<Innhold: View>: View {
    let ikon: String
    let tittel: String
    @ViewBuilder let innhold: () -> Innhold
    @Environment(\.tordenRutenett) private var rutenett

    var body: some View {
        VStack(alignment: .leading, spacing: rutenett ? 6 : 8) {
            TVKortTittel(ikon: ikon, tekst: tittel)
            innhold()
        }
        .padding(rutenett ? 12 : 16)
        .frame(maxWidth: .infinity, minHeight: 168, maxHeight: .infinity, alignment: .topLeading)
        .tvKort()
        .contentShape(Rectangle())
    }
}

/// Stor verdi i et felt.
struct TVStorVerdi: View {
    let tekst: String
    var enhet: String? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(tekst).font(.system(size: 34, weight: .medium))
            if let enhet { Text(enhet).font(.system(size: 22, weight: .medium)) }
        }
        .lineLimit(1).minimumScaleFactor(0.6)
    }
}

/// Teksten nederst i et felt.
struct TVFeltTekst: View {
    let tekst: String

    var body: some View {
        Text(tekst).font(.system(size: 15, weight: .medium)).fixedSize(horizontal: false, vertical: true)
    }
}

/* ---------- Vind ---------- */

struct TVVindFelt: View {
    let w: WeatherFull
    /// 1×2 (hele bredden): tallene og kompasset ved siden av hverandre. 1×1: kompasset og farten.
    var bred: Bool = true

    var body: some View {
        if bred { stor } else { liten }
    }

    private var liten: some View {
        TVFelt(ikon: "wind", tittel: "Vind") {
            TVKompass(retning: w.windDir, fart: w.wind)
                .frame(width: 104, height: 104)
                .frame(maxWidth: .infinity)
            TVFeltTekst(tekst: "Kast " + TVF.vind(w.gust) + " " + TVF.vindEnhet
                        + (w.windDir.map { ", fra " + TVF.retningOrd($0) } ?? ""))
        }
    }

    private var stor: some View {
        VStack(alignment: .leading, spacing: 6) {
            TVKortTittel(ikon: "wind", tekst: "Vind")
            HStack(spacing: 16) {
                VStack(spacing: 0) {
                    rad("Vind", TVF.vind(w.wind) + " " + TVF.vindEnhet)
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Vindkast", TVF.vind(w.gust) + " " + TVF.vindEnhet)
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Retning", w.windDir.map { "\(Int($0.rounded()))° " + TVF.retning($0) } ?? "–")
                }
                TVKompass(retning: w.windDir, fart: w.wind)
                    .frame(width: 128, height: 128)
            }
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }

    private func rad(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).font(.system(size: 17, weight: .semibold))
            Spacer(minLength: 6)
            Text(b).font(.system(size: 17)).foregroundStyle(Color.white.opacity(0.6)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(minHeight: 40)
    }
}

/// Kompasset: streker rundt, N Ø S V, pil der vinden blåser (fra retningen) og farten i midten.
struct TVKompass: View {
    let retning: Double?
    let fart: Double

    var body: some View {
        ZStack {
            Canvas { ctx, size in
                let c: CGPoint = CGPoint(x: size.width / 2, y: size.height / 2)
                let r: CGFloat = Swift.min(size.width, size.height) / 2
                for i in 0..<180 {
                    let v: Double = Double(i) * 2 * Double.pi / 180
                    let lang: Bool = i % 15 == 0
                    let r0: CGFloat = r - (lang ? 9 : 6)
                    var p: Path = Path()
                    p.move(to: CGPoint(x: c.x + CGFloat(sin(v)) * r0, y: c.y - CGFloat(cos(v)) * r0))
                    p.addLine(to: CGPoint(x: c.x + CGFloat(sin(v)) * r, y: c.y - CGFloat(cos(v)) * r))
                    ctx.stroke(p, with: .color(Color.white.opacity(lang ? 0.6 : 0.25)), lineWidth: lang ? 1.4 : 0.8)
                }
            }
            ForEach(Array(["N", "Ø", "S", "V"].enumerated()), id: \.offset) { par in
                Text(par.element).font(.system(size: 12, weight: .bold)).foregroundStyle(Color.white.opacity(0.75))
                    .offset(x: CGFloat(sin(Double(par.offset) * Double.pi / 2)) * 45,
                            y: -CGFloat(cos(Double(par.offset) * Double.pi / 2)) * 45)
            }
            if let retning {
                TVKompassPil()
                    .stroke(Color.white, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                    .frame(width: 18, height: 112)
                    .rotationEffect(.degrees(retning + 180))
            }
            VStack(spacing: -2) {
                Text(TVF.vind(fart)).font(.system(size: 22, weight: .semibold))
                Text(TVF.vindEnhet).font(.system(size: 12, weight: .semibold))
            }
            .padding(10)
            .background(Circle().fill(Color.black.opacity(0.35)))
        }
        .accessibilityElement()
        .accessibilityLabel("Vind \(TVF.vind(fart)) \(TVF.vindEnhet)" + (retning.map { " fra " + TVF.retningOrd($0) } ?? ""))
    }
}

/// Pila i kompasset (peker opp): hale med prikk nederst, spiss øverst.
struct TVKompassPil: Shape {
    func path(in r: CGRect) -> Path {
        var p: Path = Path()
        p.move(to: CGPoint(x: r.midX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY - r.height * 0.32))
        p.move(to: CGPoint(x: r.midX, y: r.minY + r.height * 0.32))
        p.addLine(to: CGPoint(x: r.midX, y: r.minY))
        p.move(to: CGPoint(x: r.minX, y: r.minY + 9))
        p.addLine(to: CGPoint(x: r.midX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY + 9))
        p.addEllipse(in: CGRect(x: r.midX - 3, y: r.maxY - 6, width: 6, height: 6))
        return p
    }
}

/* ---------- Måne ---------- */

struct TVMaaneFelt: View {
    let w: WeatherFull
    /// 1×2 (hele bredden): tallene og månen ved siden av hverandre. 1×1: månen og belysningen.
    var bred: Bool = true

    var body: some View {
        if bred { stor } else { liten }
    }

    private var liten: some View {
        let fase = TVAstro.maaneFase(Date())
        return TVFelt(ikon: "moon.fill", tittel: TVAstro.faseNavn(fase.fase)) {
            TVMaane(fase: fase.fase, dempet: true)
                .frame(width: 84, height: 84)
                .frame(maxWidth: .infinity)
            TVFeltTekst(tekst: "Belysning \(Int((fase.belyst * 100).rounded())) %. Fullmåne om \(TVAstro.dagerTilFullmaane(fra: Date())) dager.")
        }
    }

    @ViewBuilder
    private var stor: some View {
        let naa: Date = Date()
        let fase = TVAstro.maaneFase(naa)
        let lat: Double = w.lat ?? 59.91
        let lon: Double = w.lon ?? 10.75
        let dag: Date = TVTid.kalender.startOfDay(for: naa)
        let mo = TVAstro.maane(dag: dag, lat: lat, lon: lon)
        let visOpp: Bool = mo.opp.map { $0 > naa } ?? false
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                TVMaaneIkon(fase: fase.fase).frame(width: 14, height: 14).opacity(0.7)
                Text(TVAstro.faseNavn(fase.fase).uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.4)
                    .foregroundStyle(Color.white.opacity(0.6))
            }
            HStack(spacing: 16) {
                VStack(spacing: 0) {
                    rad("Belysning", "\(Int((fase.belyst * 100).rounded())) %")
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad(visOpp ? "Måneoppgang" : "Månenedgang", TVTid.klokke(visOpp ? mo.opp : (mo.ned ?? mo.opp)))
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Neste fullmåne", "\(TVAstro.dagerTilFullmaane(fra: naa)) dager")
                }
                TVMaane(fase: fase.fase, dempet: true)
                    .frame(width: 120, height: 120)
            }
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }

    private func rad(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).font(.system(size: 17, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 6)
            Text(b).font(.system(size: 17)).foregroundStyle(Color.white.opacity(0.6)).lineLimit(1)
        }
        .frame(minHeight: 40)
    }
}

/* ---------- Sol ---------- */

struct TVSolFelt: View {
    let w: WeatherFull
    @Environment(\.tordenRutenett) private var rutenett

    var body: some View {
        let naa: Date = Date()
        let opp: Date? = w.oppgang
        let ned: Date? = w.nedgang
        let visNed: Bool = opp.map { naa >= $0 } ?? true
        TVFelt(ikon: visNed ? "sunset.fill" : "sunrise.fill", tittel: visNed ? "Solnedgang" : "Soloppgang") {
            Text(TVTid.klokke(visNed ? ned : opp)).font(.system(size: 34, weight: .medium))
            TVSolBue(lat: w.lat ?? 59.91, lon: w.lon ?? 10.75, dag: TVTid.kalender.startOfDay(for: naa), naa: naa, liten: true)
                .frame(height: 52)
                .padding(.horizontal, rutenett ? -12 : -16)
            TVFeltTekst(tekst: (visNed ? "Soloppgang: " : "Solnedgang: ") + TVTid.klokke(visNed ? opp : ned))
        }
    }
}

/// Solbuen gjennom døgnet: lys del over horisonten, mørk under, og sola der den er nå.
struct TVSolBue: View {
    let lat: Double
    let lon: Double
    let dag: Date
    let naa: Date
    var liten: Bool = false

    var body: some View {
        Canvas { ctx, size in
            var hoyder: [Double] = []
            for i in 0...96 { hoyder.append(TVAstro.solHoyde(dag.addingTimeInterval(Double(i) * 900), lat: lat, lon: lon)) }
            let maks: Double = Swift.max(10, hoyder.max() ?? 10)
            let mini: Double = Swift.min(-10, hoyder.min() ?? -10)
            let spenn: Double = maks - mini
            func y(_ h: Double) -> CGFloat { CGFloat((maks - h) / spenn) * (size.height - 8) + 4 }
            let horisont: CGFloat = y(0)
            if !liten {
                ctx.fill(Path(CGRect(x: 0, y: 0, width: size.width, height: horisont)), with: .color(Color(red: 0.45, green: 0.52, blue: 0.62).opacity(0.5)))
            }
            var linje: Path = Path()
            linje.move(to: CGPoint(x: 0, y: horisont))
            linje.addLine(to: CGPoint(x: size.width, y: horisont))
            ctx.stroke(linje, with: .color(Color.white.opacity(0.45)), lineWidth: 1)
            var bue: Path = Path()
            for (i, h) in hoyder.enumerated() {
                let p: CGPoint = CGPoint(x: size.width * CGFloat(i) / 96, y: y(h))
                if i == 0 { bue.move(to: p) } else { bue.addLine(to: p) }
            }
            var over = ctx
            over.clip(to: Path(CGRect(x: 0, y: 0, width: size.width, height: horisont)))
            over.stroke(bue, with: .color(Color.white.opacity(0.85)), lineWidth: liten ? 2.5 : 3)
            var under = ctx
            under.clip(to: Path(CGRect(x: 0, y: horisont, width: size.width, height: size.height - horisont)))
            under.stroke(bue, with: .color(Color.white.opacity(0.25)), lineWidth: liten ? 2.5 : 3)
            let andel: Double = Swift.min(1, Swift.max(0, naa.timeIntervalSince(dag) / 86400))
            let hn: Double = TVAstro.solHoyde(naa, lat: lat, lon: lon)
            let pn: CGPoint = CGPoint(x: size.width * CGFloat(andel), y: y(hn))
            let r: CGFloat = liten ? 6 : 11
            // Gløden: en radial gradient i stedet for et blur-filter (samme myke kant, men uten et ekstra lag som må
            // regnes ut hver gang kortet tegnes).
            let glodRekt: CGRect = CGRect(x: pn.x - r * 2.6, y: pn.y - r * 2.6, width: r * 5.2, height: r * 5.2)
            ctx.fill(Path(ellipseIn: glodRekt), with: TVMyk.fyll(glodRekt, Color.white.opacity(hn > 0 ? 0.7 : 0.2)))
            ctx.fill(Path(ellipseIn: CGRect(x: pn.x - r, y: pn.y - r, width: r * 2, height: r * 2)), with: .color(hn > 0 ? Color.white : Color.white.opacity(0.5)))
        }
        .accessibilityHidden(true)
    }
}

/* ---------- UV ---------- */

struct TVUvFelt: View {
    let w: WeatherFull

    var body: some View {
        let maks: Double = w.days.first?.uvMax ?? w.uv
        TVFelt(ikon: "sun.max.fill", tittel: "UV-indeks") {
            VStack(alignment: .leading, spacing: 0) {
                Text("\(Int(w.uv.rounded()))").font(.system(size: 34, weight: .medium))
                Text(TVF.uvNiva(w.uv)).font(.system(size: 22, weight: .semibold))
            }
            TVUvStolpe(verdi: w.uv).padding(.vertical, 6)
            TVFeltTekst(tekst: maks < 3 ? "Lavt hele dagen." : "Høyest \(Int(maks.rounded())) i dag.")
        }
    }
}

/// UV-stolpen fra grønn til lilla med en prikk for verdien.
struct TVUvStolpe: View {
    let verdi: Double

    static let farger: [Color] = [Color(hex: "#3dc173"), Color(hex: "#e0d23a"), Color(hex: "#efa23a"), Color(hex: "#e85a44"), Color(hex: "#b04bd0")]

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(LinearGradient(colors: TVUvStolpe.farger, startPoint: .leading, endPoint: .trailing))
                Circle().fill(Color.white).overlay(Circle().stroke(Color.black.opacity(0.4), lineWidth: 1.5))
                    .frame(width: 9, height: 9)
                    .offset(x: Swift.max(0, Swift.min(g.size.width - 9, g.size.width * CGFloat(verdi / 11) - 4.5)))
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

/* ---------- Føles som og Gjennomsnitt ---------- */

struct TVFolesFelt: View {
    let w: WeatherFull

    var body: some View {
        let d: Double = w.feels - w.temp
        TVFelt(ikon: "thermometer.medium", tittel: "Føles som") {
            TVStorVerdi(tekst: TVF.grad(w.feels))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: abs(d) < 1 ? "Omtrent som den faktiske temperaturen." : d < 0 ? "Vinden gjør at det føles kaldere." : "Det føles varmere enn det er.")
        }
    }
}

struct TVSnittFelt: View {
    let w: WeatherFull

    var body: some View {
        let hoy: Double = w.hi ?? w.temp
        let snitt: Double = w.snittHoy ?? hoy
        let d: Double = hoy - snitt
        TVFelt(ikon: "chart.line.uptrend.xyaxis", tittel: "Gjennomsnitt") {
            TVStorVerdi(tekst: TVF.gradForskjell(d))
            Text(abs(d) < 0.5 ? "som snittet" : d > 0 ? "over snittet for høyeste" : "under snittet for høyeste")
                .font(.system(size: 15, weight: .semibold))
            Spacer(minLength: 0)
            VStack(spacing: 2) {
                linje("I dag", "H:" + TVF.grad(hoy))
                linje("Snitt", "H:" + TVF.grad(snitt))
            }
        }
    }

    private func linje(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).foregroundStyle(Color.white.opacity(0.6))
            Spacer()
            Text(b).fontWeight(.semibold)
        }
        .font(.system(size: 14))
    }
}

/* ---------- Nedbør, sikt, fuktighet ---------- */

struct TVNedborFelt: View {
    let w: WeatherFull

    var body: some View {
        let s = w.sisteDogn
        let n = w.nesteDogn
        let sno: Bool = s.sno > s.regn
        TVFelt(ikon: sno ? "snowflake" : "drop.fill", tittel: "Nedbør") {
            TVStorVerdi(tekst: sno ? TVF.cm(s.sno) : TVF.mm(s.regn + s.sno))
            Text("siste 24 t").font(.system(size: 17, weight: .semibold))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: (n.regn + n.sno) < 0.1 ? "Ingen nedbør ventet neste 24 t." : (n.sno > n.regn ? TVF.cm(n.sno) : TVF.mm(n.regn + n.sno)) + " ventet neste 24 t.")
        }
    }
}

struct TVSiktFelt: View {
    let w: WeatherFull

    var body: some View {
        let km: Double = w.visibility ?? w.timeNaa?.visibility ?? 30
        TVFelt(ikon: "eye.fill", tittel: "Sikt") {
            TVStorVerdi(tekst: TVF.sikt(km))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: TVF.siktTekst(km))
        }
    }
}

struct TVFuktFelt: View {
    let w: WeatherFull

    var body: some View {
        let fukt: Double = w.humidity ?? w.timeNaa?.humidity ?? 80
        let dugg: Double = w.dew ?? TVF.duggpunkt(temp: w.temp, fukt: fukt)
        TVFelt(ikon: "humidity.fill", tittel: "Fuktighet") {
            TVStorVerdi(tekst: "\(Int(fukt.rounded())) %")
            Spacer(minLength: 0)
            TVFeltTekst(tekst: "Duggpunktet er \(TVF.grad(dugg)) nå.")
        }
    }
}

/* ---------- Trykk ---------- */

struct TVTrykkFelt: View {
    let w: WeatherFull

    var body: some View {
        TVFelt(ikon: "gauge.with.dots.needle.33percent", tittel: "Trykk") {
            // Fast høyde som får plass i flisa (168 pt minus marg og tittel). Med «uendelig» høyde fikk måleren
            // mer plass enn flisa viser, og bunnen ble kuttet.
            TVTrykkMaaler(trykk: w.pressure ?? 1013, trend: w.pressureTrend)
                .frame(maxWidth: .infinity)
                .frame(height: 104)
        }
    }
}

/// Måleren: streker i en bue fra lavt til høyt, en markør for trykket nå, trendtegnet og tallet i midten.
/// Buen tilpasses plassen flisa gir (den var fast 118 pt høy og ble kuttet nederst i flisa).
struct TVTrykkMaaler: View {
    let trykk: Double
    let trend: String

    /// Radien og midten for en bue på 270° som får plass i `size`: toppen er r over midten, endene r·sin 45° under,
    /// og under endene trengs 18 pt til «Lav» og «Høy».
    private static func bue(_ size: CGSize) -> (r: CGFloat, c: CGPoint) {
        let r: CGFloat = Swift.max(20, Swift.min(size.width / 2 - 4, (size.height - 22) / 1.71))
        return (r, CGPoint(x: size.width / 2, y: r + 3))
    }

    var body: some View {
        GeometryReader { g in
            let (r, c) = Self.bue(g.size)
            ZStack(alignment: .topLeading) {
                Canvas { ctx, _ in
                    let start: Double = 135
                    let spenn: Double = 270
                    let andel: Double = Swift.min(1, Swift.max(0, (trykk - 970) / (1050 - 970)))
                    for i in 0...50 {
                        let v: Double = (start + spenn * Double(i) / 50) * Double.pi / 180
                        var p: Path = Path()
                        p.move(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r - 8), y: c.y + CGFloat(sin(v)) * (r - 8)))
                        p.addLine(to: CGPoint(x: c.x + CGFloat(cos(v)) * r, y: c.y + CGFloat(sin(v)) * r))
                        let fylt: Bool = Double(i) / 50 <= andel
                        ctx.stroke(p, with: .color(Color.white.opacity(fylt ? 0.75 : 0.3)), lineWidth: 1.4)
                    }
                    let v: Double = (start + spenn * andel) * Double.pi / 180
                    var m: Path = Path()
                    m.move(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r - 12), y: c.y + CGFloat(sin(v)) * (r - 12)))
                    m.addLine(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r + 1), y: c.y + CGFloat(sin(v)) * (r + 1)))
                    ctx.stroke(m, with: .color(.white), style: StrokeStyle(lineWidth: 4, lineCap: .round))
                    // «Lav» og «Høy» rett under endene av buen.
                    let y: CGFloat = c.y + r * 0.71 + 9
                    ctx.draw(Text("Lav").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.white.opacity(0.8)),
                             at: CGPoint(x: c.x - r * 0.66, y: y))
                    ctx.draw(Text("Høy").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.white.opacity(0.8)),
                             at: CGPoint(x: c.x + r * 0.66, y: y))
                }
                VStack(spacing: 0) {
                    Image(systemName: trend == "rising" ? "arrow.up" : trend == "falling" ? "arrow.down" : "arrow.right")
                        .font(.system(size: 12, weight: .bold))
                    Text("\(Int(trykk.rounded()))").font(.system(size: r > 50 ? 21 : 18, weight: .semibold))
                    Text("hPa").font(.system(size: 11, weight: .semibold))
                }
                .fixedSize()
                .position(x: c.x, y: c.y + 2)
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Trykk \(Int(trykk.rounded())) hektopascal, " + (trend == "rising" ? "stigende" : trend == "falling" ? "synkende" : "stabilt"))
    }
}

/* ---------- Nedbørskartet ---------- */

struct TVRadarKort: View {
    let w: WeatherFull
    @Environment(\.tordenRutenett) private var rutenett

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TVKortTittel(ikon: "umbrella.fill", tekst: "Nedbørskart")
            TordenVaerkart(lat: w.lat ?? 59.91, lon: w.lon ?? 10.75, lag: "rain", liten: true)
                .frame(minHeight: rutenett ? 260 : 300, maxHeight: rutenett ? .infinity : 300)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .allowsHitTesting(false)
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }
}

/// Timekortet kan dele øverste rad med målefelter, uten at dagsvarsel eller kart tar plassen.
private enum TVDashbordKorttype: Equatable, Sendable { case felt, timer, dager, kart, sammenlign }
private struct TVDashbordType: LayoutValueKey {
    static let defaultValue: TVDashbordKorttype = .felt
}

/// Antall kolonner et kort trenger i den brede værvisningen. Størrelsesvalgene i det lagrede oppsettet er uendret.
private struct TVDashbordSpenn: LayoutValueKey {
    static let defaultValue: Int = 1
}

/// Minste antall rader. Lange tekster og utfoldede dagsvarsler kan kreve mer plass.
private struct TVDashbordRader: LayoutValueKey {
    static let defaultValue: Int = 1
}

/// Vanlige målekort bestemmer en felles grunnmodul. Store kart og variable varsler får egne radspenn.
private struct TVDashbordNormalrad: LayoutValueKey {
    static let defaultValue: Bool = false
}

/// Ett modulrutenett med 2, 4 eller 6 kolonner. Alle kanter ligger på samme celle- og radlinjer.
/// Første ledige rektangel i rutenettet brukes i lagret rekkefølge. Senere kort kan fylle hull,
/// men ingen kort kan overlappe. Dagslista vokser i hele rader når en dag foldes ut.
private struct TVDashbordRutenett: Layout {
    let storTekst: Bool
    private let avstand: CGFloat = 10

    // Mål hvert kort én gang for måling og plassering ved samme bredde. Behold ikke
    // gamle mål mellom plasseringspass: dagsvarsel, tekststørrelse og data kan endres.
    struct Cache {
        var bredde: CGFloat? = nil
        var rammer: [CGRect] = []
    }

    func makeCache(subviews: Subviews) -> Cache { Cache() }

    func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        let bredde = endeligBredde(proposal.width)
        let rammer = rammer(bredde: bredde, subviews: subviews)
        cache = Cache(bredde: bredde, rammer: rammer)
        return CGSize(width: bredde, height: rammer.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        let bredde = endeligBredde(bounds.width)
        let plasser = cache.bredde == bredde && cache.rammer.count == subviews.count
            ? cache.rammer : rammer(bredde: bredde, subviews: subviews)
        cache = Cache()
        for (s, r) in zip(subviews, plasser) {
            s.place(at: CGPoint(x: bounds.minX + r.minX, y: bounds.minY + r.minY),
                    anchor: .topLeading, proposal: ProposedViewSize(width: r.width, height: r.height))
        }
    }

    private func endeligBredde(_ forslag: CGFloat?) -> CGFloat {
        guard let forslag, forslag.isFinite else { return 800 }
        return Swift.max(0, forslag)
    }

    private func rammer(bredde: CGFloat, subviews: Subviews) -> [CGRect] {
        // Bredden her er etter sidemargene. En vanlig iPad i liggende format skal
        // få seks moduler uten sidepanel, og fire når det er plass ved siden av lista.
        let kolonner = bredde >= 960 && !storTekst ? 6 : bredde >= 720 && !storTekst ? 4 : 2
        let celle = Swift.max(0, (bredde - CGFloat(kolonner - 1) * avstand) / CGFloat(kolonner))
        let maal = subviews.map { s in
            let onsketSpenn = s[TVDashbordType.self] == .timer
                ? (kolonner == 6 ? 4 : kolonner) : s[TVDashbordSpenn.self]
            let spenn = Swift.min(kolonner, Swift.max(1, onsketSpenn))
            let w = CGFloat(spenn) * celle + CGFloat(spenn - 1) * avstand
            let h = s.sizeThatFits(ProposedViewSize(width: w, height: nil)).height
            return (spenn: spenn, bredde: w, hoyde: h.isFinite ? Swift.max(0, h) : 0)
        }

        // Små felter skal normalt være én rad, også når teksten trenger et par ekstra linjer.
        // Avgrens grunnmodulen så et uvanlig høyt kort i stedet kan ta flere rader.
        let maksModul: CGFloat = kolonner >= 4 ? 216 : 264
        var radHoyde = Swift.max(178, Swift.min(maksModul, celle))
        for (s, m) in zip(subviews, maal) where s[TVDashbordNormalrad.self] && m.hoyde <= maksModul {
            radHoyde = Swift.max(radHoyde, m.hoyde)
        }
        radHoyde = ceil(radHoyde)
        let radSteg = radHoyde + avstand
        var opptatt: [[Bool]] = []
        var ut: [CGRect] = []
        var timerSlutt = 0
        for (s, m) in zip(subviews, maal) {
            let type = s[TVDashbordType.self]
            // Den brede sammenligningen kan bruke flere kolonner i én rad i stedet
            // for å lage et høyt kort med tomme moduler ved siden av. Bare den
            // brede størrelsen tilpasses; brukerens lagrede oppsett endres ikke.
            if type == .sammenlign && kolonner >= 4,
               let plass = bredSammenligning(s, opptatt: opptatt, kolonner: kolonner,
                                             celle: celle, radHoyde: radHoyde) {
                if plass.rad == opptatt.count {
                    opptatt.append(Array(repeating: false, count: kolonner))
                }
                for x in plass.kolonne..<(plass.kolonne + plass.spenn) {
                    opptatt[plass.rad][x] = true
                }
                ut.append(CGRect(x: CGFloat(plass.kolonne) * (celle + avstand),
                                 y: CGFloat(plass.rad) * radSteg,
                                 width: CGFloat(plass.spenn) * (celle + avstand) - avstand,
                                 height: radHoyde))
                continue
            }
            let rader = Swift.max(s[TVDashbordRader.self], Int(ceil((m.hoyde + avstand) / radSteg)))
            // Store varselkort og kart begynner under timekortet. Målefelter kan
            // fylle de ledige modulene i første rad og resten av dashbordet.
            var rad = (type == .dager || type == .kart) ? timerSlutt : 0
            var kolonne: Int? = nil
            while kolonne == nil {
                while opptatt.count < rad + rader {
                    opptatt.append(Array(repeating: false, count: kolonner))
                }
                for start in 0...(kolonner - m.spenn) {
                    let ledig = (rad..<(rad + rader)).allSatisfy { y in
                        (start..<(start + m.spenn)).allSatisfy { x in !opptatt[y][x] }
                    }
                    if ledig { kolonne = start; break }
                }
                if kolonne == nil { rad += 1 }
            }
            guard let x = kolonne else { continue }
            if type == .timer { timerSlutt = rad + rader }
            for y in rad..<(rad + rader) {
                for i in x..<(x + m.spenn) { opptatt[y][i] = true }
            }
            ut.append(CGRect(x: CGFloat(x) * (celle + avstand), y: CGFloat(rad) * radSteg,
                             width: m.bredde, height: CGFloat(rader) * radSteg - avstand))
        }
        return ut
    }

    /// Finn en sammenhengende ledig stripe på minst tre moduler. Mål bare én gang
    /// per bredde i dette layoutpasset. Hvis teksten ikke får plass i én rad, bruker
    /// vi det vanlige rutenettet med flere rader, uten å klippe innholdet.
    private func bredSammenligning(_ kort: LayoutSubview, opptatt: [[Bool]],
                                   kolonner: Int, celle: CGFloat, radHoyde: CGFloat)
        -> (rad: Int, kolonne: Int, spenn: Int)? {
        var passer: [Int: Bool] = [:]
        for rad in 0...opptatt.count {
            let celler = rad < opptatt.count ? opptatt[rad] : Array(repeating: false, count: kolonner)
            var start = 0
            while start < kolonner {
                if celler[start] { start += 1; continue }
                var slutt = start
                while slutt < kolonner && !celler[slutt] { slutt += 1 }
                let spenn = slutt - start
                if spenn >= 3 {
                    let bredde = CGFloat(spenn) * (celle + avstand) - avstand
                    let kanBrukes: Bool
                    if let kjent = passer[spenn] {
                        kanBrukes = kjent
                    } else {
                        let h = kort.sizeThatFits(ProposedViewSize(width: bredde, height: nil)).height
                        kanBrukes = h.isFinite && h <= radHoyde
                        passer[spenn] = kanBrukes
                    }
                    if kanBrukes { return (rad, start, spenn) }
                }
                start = slutt
            }
        }
        return nil
    }
}

/// Legger knapper etter hverandre og bryter til ny linje når raden er full (skjulte felt).
struct TVFlytLayout: Layout {
    var avstand: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let bredde: CGFloat = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var radHoyde: CGFloat = 0
        var maksX: CGFloat = 0
        for s in subviews {
            let str: CGSize = s.sizeThatFits(.unspecified)
            if x > 0 && x + str.width > bredde {
                x = 0
                y += radHoyde + avstand
                radHoyde = 0
            }
            x += str.width + avstand
            maksX = Swift.max(maksX, x - avstand)
            radHoyde = Swift.max(radHoyde, str.height)
        }
        return CGSize(width: proposal.width ?? maksX, height: y + radHoyde)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x: CGFloat = bounds.minX
        var y: CGFloat = bounds.minY
        var radHoyde: CGFloat = 0
        for s in subviews {
            let str: CGSize = s.sizeThatFits(.unspecified)
            if x > bounds.minX && x + str.width > bounds.maxX {
                x = bounds.minX
                y += radHoyde + avstand
                radHoyde = 0
            }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(str))
            x += str.width + avstand
            radHoyde = Swift.max(radHoyde, str.height)
        }
    }
}

/* ---------- Luftkvalitet (MET, bare Norge) ---------- */

/// Nivåene, fargene og tekstene for luftkvaliteten. MET sin indeks (AQI): under 2 lav, 2–3 moderat, 3–4 høy, over 4
/// svært høy.
enum TVLuft {
    static let farger: [Color] = [Color(hex: "#3dc173"), Color(hex: "#e0d23a"), Color(hex: "#efa23a"), Color(hex: "#e85a44"), Color(hex: "#9b3fc0")]

    @MainActor static func data(_ w: WeatherFull) -> Luft? {
        guard let lat = w.lat, let lon = w.lon else { return nil }
        return TVEkstra.delt.luft[TVEkstra.nokkel(lat, lon)]
    }

    static func niva(_ aqi: Double) -> String {
        aqi < 2 ? "Lav" : aqi < 3 ? "Moderat" : aqi < 4 ? "Høy" : "Svært høy"
    }

    static func farge(_ aqi: Double) -> Color {
        aqi < 2 ? farger[0] : aqi < 3 ? farger[1] : aqi < 4 ? farger[2] : aqi < 5 ? farger[3] : farger[4]
    }

    /// Plassen på stripa (indeks 1–5).
    static func andel(_ aqi: Double) -> Double { Swift.max(0, Swift.min(1, (aqi - 1) / 4)) }

    static func tall(_ aqi: Double) -> String { WxFmt22.f1(aqi) }

    static func helse(_ aqi: Double) -> String {
        if aqi < 2 { return "Lufta er god. Du kan være ute som vanlig." }
        if aqi < 3 { return "De fleste merker ingenting. Noen med astma, hjerte- eller lungesykdom kan merke det, særlig nær trafikk." }
        if aqi < 4 { return "Har du astma, hjerte- eller lungesykdom, bør du unngå hard trening ute og lange turer langs trafikkerte veier. Andre kan kjenne det i halsen." }
        return "Alle bør begrense tid ute nær trafikk. Har du astma, hjerte- eller lungesykdom, bør du helst holde deg inne."
    }

    /// Hva som skjer det neste døgnet, i én setning.
    static func utsikt(_ l: Luft) -> String {
        guard let na = l.na?.aqi else { return "" }
        let naa: String = niva(na)
        let senere: [LuftTid] = (l.neste ?? []).filter { ($0.tid ?? 0) / 1000 > Date().timeIntervalSince1970 }
        if let opp = senere.first(where: { niva($0.aqi ?? na) != naa && ($0.aqi ?? na) > na }), let t = opp.tid {
            return "Blir \(niva(opp.aqi ?? na).lowercased()) rundt kl. \(TVTid.tekst(Date(timeIntervalSince1970: t / 1000), "HH"))."
        }
        if let ned = senere.first(where: { niva($0.aqi ?? na) != naa }), let t = ned.tid {
            return "Blir \(niva(ned.aqi ?? na).lowercased()) rundt kl. \(TVTid.tekst(Date(timeIntervalSince1970: t / 1000), "HH"))."
        }
        return "Holder seg \(naa.lowercased()) det neste døgnet."
    }
}

/// Stripa fra grønn til lilla med en prikk for verdien.
struct TVLuftStolpe: View {
    let aqi: Double

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(LinearGradient(colors: TVLuft.farger, startPoint: .leading, endPoint: .trailing))
                Circle().fill(Color.white).overlay(Circle().stroke(Color.black.opacity(0.4), lineWidth: 1.5))
                    .frame(width: 9, height: 9)
                    .offset(x: Swift.max(0, Swift.min(g.size.width - 9, g.size.width * CGFloat(TVLuft.andel(aqi)) - 4.5)))
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

/// Feltet: indeksen, nivået, stripa og hva som skjer det neste døgnet.
struct TVLuftFelt: View {
    let w: WeatherFull

    var body: some View {
        let l: Luft? = TVLuft.data(w)
        let aqi: Double = l?.na?.aqi ?? 1
        TVFelt(ikon: "aqi.medium", tittel: "Luftkvalitet") {
            VStack(alignment: .leading, spacing: 0) {
                Text(TVLuft.tall(aqi)).font(.system(size: 34, weight: .medium))
                Text(TVLuft.niva(aqi)).font(.system(size: 22, weight: .semibold))
            }
            TVLuftStolpe(aqi: aqi).padding(.vertical, 6)
            if let l { TVFeltTekst(tekst: TVLuft.utsikt(l)) }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Siden for luftkvaliteten: nivået, en graf for de neste timene, hva det betyr for helsa og stoffene.
struct TVLuftArk: View {
    let w: WeatherFull
    @Environment(\.dismiss) private var lukk

    var body: some View {
        let l: Luft? = TVLuft.data(w)
        let aqi: Double = l?.na?.aqi ?? 1
        VStack(spacing: 0) {
            ZStack {
                HStack(spacing: 8) {
                    Image(systemName: "aqi.medium")
                    Text("Luftkvalitet")
                }
                .font(.system(size: 19, weight: .bold))
                .accessibilityAddTraits(.isHeader)
                HStack {
                    TVLukkKnapp { lukk() }
                    Spacer()
                }
            }
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text(TVLuft.tall(aqi)).font(.system(size: 46, weight: .medium))
                            Text(TVLuft.niva(aqi)).font(.system(size: 24, weight: .semibold))
                        }
                        Text("Skala: MET sin luftkvalitetsindeks (AQI)")
                            .font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55))
                    }
                    VStack(alignment: .leading, spacing: 14) {
                        Text(l.map { TVLuft.utsikt($0) } ?? "").font(.system(size: 17))
                            .fixedSize(horizontal: false, vertical: true)
                        TVLuftStolpe(aqi: aqi)
                        HStack {
                            ForEach(["Lav", "Moderat", "Høy", "Svært høy"], id: \.self) { t in
                                Text(t).font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.white.opacity(0.5))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                    .padding(18)
                    .tvArkFlate()
                    if let neste = l?.neste, neste.count > 2 {
                        TVSeksjon(tittel: "De neste timene") {
                            graf(neste)
                                .padding(16)
                                .tvArkFlate()
                        }
                    }
                    TVSeksjon(tittel: "Helse") {
                        TVTekstBoks(tekst: TVLuft.helse(aqi))
                    }
                    if let n = l?.na {
                        TVSeksjon(tittel: "Stoffene", undertittel: l?.stasjon.flatMap { $0.isEmpty ? nil : "Beregnet for " + $0 }) {
                            VStack(spacing: 0) {
                                stoff("PM2,5", "Svevestøv under 2,5 µm", n.pm25)
                                stoff("PM10", "Svevestøv under 10 µm", n.pm10)
                                stoff("NO₂", "Nitrogendioksid", n.no2)
                                stoff("O₃", "Ozon", n.o3, siste: true)
                            }
                            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
                        }
                        TVTekstBoks(tekst: "Svevestøv kommer mest fra veistøv, vedfyring og eksos. Nitrogendioksid kommer fra eksos, særlig fra diesel. Ozon dannes i sollys og er høyest om våren og sommeren.")
                    }
                    Text("Luftkvalitet fra MET Norway (CC BY 4.0). Varselet er beregnet, ikke målt.")
                        .font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.5))
                }
                .padding(.horizontal, 18).padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .foregroundStyle(Color.white)
        .background(Color(red: 0.11, green: 0.11, blue: 0.12).ignoresSafeArea())
        .environment(\.colorScheme, .dark)
    }

    private func stoff(_ kort: String, _ navn: String, _ verdi: Double?, siste: Bool = false) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(kort).font(.system(size: 17, weight: .medium)).foregroundStyle(Color.white.opacity(0.55))
                    .frame(width: 58, alignment: .leading)
                Text(navn).font(.system(size: 17, weight: .semibold))
                Spacer(minLength: 8)
                Text(verdi.map { "\(Int($0.rounded())) µg/m³" } ?? "–").font(.system(size: 17))
                    .foregroundStyle(Color.white.opacity(0.6))
            }
            .padding(.horizontal, 18).padding(.vertical, 14)
            if !siste { Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1) }
        }
        .accessibilityElement(children: .combine)
    }

    private func graf(_ neste: [LuftTid]) -> some View {
        let punkter: [(Date, Double)] = neste.compactMap { p in
            guard let t = p.tid, let a = p.aqi else { return nil }
            return (Date(timeIntervalSince1970: t / 1000), a)
        }
        let topp: Double = Swift.max(3, (punkter.map(\.1).max() ?? 1) + 0.5)
        return Chart {
            ForEach(punkter, id: \.0) { p in
                BarMark(x: .value("Tid", p.0, unit: .hour), y: .value("AQI", p.1))
                    .foregroundStyle(TVLuft.farge(p.1))
                    .clipShape(RoundedRectangle(cornerRadius: 2))
            }
        }
        .chartYScale(domain: 0...topp)
        .chartXAxis {
            AxisMarks(values: .stride(by: .hour, count: 6)) { v in
                AxisGridLine().foregroundStyle(Color.white.opacity(0.08))
                AxisValueLabel { if let d = v.as(Date.self) { Text(TVTid.tekst(d, "HH")) } }
                    .foregroundStyle(Color.white.opacity(0.6))
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: [1, 2, 3, 4].filter { $0 <= topp }) { v in
                AxisGridLine().foregroundStyle(Color.white.opacity(0.12))
                AxisValueLabel { if let d = v.as(Double.self) { Text("\(Int(d))") } }
                    .foregroundStyle(Color.white.opacity(0.6))
            }
        }
        .frame(height: 170)
        .accessibilityLabel("Luftkvaliteten de neste timene")
    }
}

/* ---------- Kortene øverst på siden ----------
   Farevarsler og nedbør den neste timen står øverst (under temperaturen). Hold inne på kortet for å flytte det ned
   blant feltene eller skjule det. Blant feltene kan det dras som de andre feltene, og «Øverst» flytter det tilbake.
   Et skjult kort står under «Skjulte felt» når du redigerer feltene. */

enum TVToppKort {
    static let nokler: [String] = ["farevarsel", "naanedbor"]

    /// Hvor kortet står: «topp» (standard) eller «felt».
    static func plassNokkel(_ nokkel: String) -> String { "torden.plass." + nokkel }

    /// Flytter kortet ned blant feltene, først i rekken.
    static func flyttNed(_ nokkel: String) { flytt(nokkel, skjult: false) }

    /// Skjuler kortet. Det kan vises igjen fra «Skjulte felt».
    static func skjul(_ nokkel: String) { flytt(nokkel, skjult: true) }

    static func tilToppen(_ nokkel: String) {
        UserDefaults.standard.set("topp", forKey: plassNokkel(nokkel))
    }

    private static func flytt(_ nokkel: String, skjult: Bool) {
        let d: UserDefaults = UserDefaults.standard
        var oppsett: [TVFeltOppsett] = TVFeltLager.les(d.string(forKey: TVFeltLager.nokkel) ?? "")
        if let i = oppsett.firstIndex(where: { $0.nokkel == nokkel }) {
            var f: TVFeltOppsett = oppsett.remove(at: i)
            f.skjult = skjult ? true : nil
            oppsett.insert(f, at: 0)
        }
        d.set(TVFeltLager.skriv(oppsett), forKey: TVFeltLager.nokkel)
        d.set("felt", forKey: plassNokkel(nokkel))
    }
}

/// Et kort fra toppen som står øverst på siden. Holdes inne for å flyttes ned eller skjules.
struct TVToppPlass<Innhold: View>: View {
    let nokkel: String
    @ViewBuilder let innhold: () -> Innhold
    @AppStorage private var plass: String

    init(nokkel: String, @ViewBuilder innhold: @escaping () -> Innhold) {
        self.nokkel = nokkel
        self.innhold = innhold
        _plass = AppStorage(wrappedValue: "topp", TVToppKort.plassNokkel(nokkel))
    }

    var body: some View {
        if plass != "felt" {
            innhold()
                .contextMenu {
                    Button("Flytt ned til feltene", systemImage: "arrow.down.to.line") {
                        withAnimation(.snappy) { TVToppKort.flyttNed(nokkel) }
                    }
                    Button("Skjul", systemImage: "eye.slash", role: .destructive) {
                        withAnimation(.snappy) { TVToppKort.skjul(nokkel) }
                    }
                }
        }
    }
}

/// Plassholderen mens du redigerer feltene og kortet ikke har noe å vise nå.
struct TVToppKortTom: View {
    let ikon: String
    let tittel: String
    let tekst: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            TVKortTittel(ikon: ikon, tekst: tittel)
            Text(tekst).font(.system(size: 15, weight: .medium)).foregroundStyle(Color.white.opacity(0.75))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .tvKort()
    }
}

/* ---------- MET og ECMWF som lite felt (1×1) ----------
   Som 1×2-kortet, men bare i dag: enigheten, høyeste temperatur fra hver modell og avviket. Trykk for hele siden. */

/// Sammenligningen skifter fra tabell til en lav, horisontal oversikt når
/// rutenettet har plass. Hver dag beholder begge modellene, nedbør og avvik.
private struct TVSammenlignDashbordFelt: View {
    let w: WeatherFull
    let apne: () -> Void
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @ScaledMetric(relativeTo: .body) private var minsteBredde: CGFloat = 420

    var body: some View {
        Group {
            if tekststorrelse.isAccessibilitySize {
                vertikal
            } else {
                ViewThatFits(in: .horizontal) {
                    horisontal.frame(minWidth: minsteBredde)
                    vertikal
                }
            }
        }
        .tvKort()
    }

    private var overskrift: some View {
        HStack(spacing: 8) {
            HStack(spacing: -8) {
                WxLogo30(asset: "MetMerke", size: 28)
                WxLogo30(asset: "EcmwfMerke", size: 28)
            }
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text("MET og ECMWF").font(.dyn51(size: 16, weight: .bold))
                HStack(spacing: 6) {
                    Circle().fill(w.compare?.color ?? Color.white.opacity(0.55)).frame(width: 8, height: 8)
                        .accessibilityHidden(true)
                    Text(w.compare?.title ?? (w.compareState == 2 ? "ECMWF svarte ikke" : "Henter …"))
                        .font(.dyn51(size: 12.5)).opacity(0.85)
                }
            }
        }
    }

    private var horisontal: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                overskrift
                Spacer(minLength: 4)
                Button(action: apne) {
                    HStack(spacing: 6) {
                        Text("Hele uka").font(.dyn51(size: 13, weight: .semibold))
                        Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Time for time og hele uka")
            }
            if let c = w.compare, !c.days.isEmpty {
                dager(Array(c.days.prefix(4)))
            } else if w.compareState == 0 {
                Text("Henter ECMWF …").font(.dyn51(size: 13)).opacity(0.75)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
    }

    private func dager(_ dager: [WxCompare22.Day]) -> some View {
        Grid(alignment: .leading, horizontalSpacing: 8, verticalSpacing: 4) {
            GridRow {
                Color.clear.frame(height: 1).gridCellUnsizedAxes(.horizontal)
                ForEach(dager, id: \.id) { dag in
                    Text(TVTid.kortDag(dag.date, iDag: w.iDag))
                        .font(.dyn51(size: 12, weight: .bold))
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            Divider().overlay(Color.white.opacity(0.1)).gridCellUnsizedAxes(.horizontal)
            GridRow {
                Text("MET").foregroundStyle(WxCmp39.yrC)
                    .font(.dyn51(size: 11, weight: .heavy))
                ForEach(dager, id: \.id) { dag in modell(dag.yr) }
            }
            GridRow {
                Text("ECMWF").foregroundStyle(WxCmp39.stC)
                    .font(.dyn51(size: 11, weight: .heavy))
                ForEach(dager, id: \.id) { dag in modell(dag.pent) }
            }
            GridRow {
                Text("Avvik").font(.dyn51(size: 11, weight: .semibold)).opacity(0.7)
                ForEach(dager, id: \.id) { dag in avvik(dag) }
            }
        }
    }

    private func modell(_ s: WxCompare22.Side) -> some View {
        let ikon = WxFmt22.icon(s.code ?? 3, night: false)
        return HStack(spacing: 5) {
            if s.code != nil {
                Glyph22Icon(name: ikon, size: 18, color: WxFmt22.iconColor(ikon), stroke: 1.8)
            }
            VStack(alignment: .leading, spacing: 0) {
                Text(WxFmt22.degOpt(s.max) + " / " + WxFmt22.degOpt(s.min))
                    .font(.dyn51(size: 13, weight: .bold))
                Text(s.precip.map { WxFmt22.f1($0) + " mm" } ?? "–")
                    .font(.dyn51(size: 11)).foregroundStyle(WxCmp39.yrT)
            }
            .fixedSize(horizontal: true, vertical: false)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func avvik(_ dag: WxCompare22.Day) -> some View {
        let forskjell: Double? = dag.yr.max.flatMap { y in dag.pent.max.map { y - $0 } } ?? dag.diff
        let tall = forskjell.map { Int($0.rounded()) }
        let tekst = tall.map { ($0 > 0 ? "+" : "") + "\($0)°" } ?? "–"
        let farge: Color = tall.map { abs($0) >= 4 ? .red : abs($0) >= 2 ? .orange : .white } ?? .white
        return Text(tekst).font(.dyn51(size: 11, weight: .semibold))
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(farge.opacity(0.15), in: Capsule())
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var vertikal: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                overskrift
                Spacer(minLength: 0)
            }
            if let c = w.compare, !c.days.isEmpty {
                WxCompareTable22(c: c, rows: 4, line: Color.white.opacity(0.18), header: 0.8)
            } else if w.compareState == 0 {
                Text("Henter ECMWF …").font(.dyn51(size: 13)).opacity(0.75)
            }
            Spacer(minLength: 0)
            Rectangle().fill(Color.white.opacity(0.18)).frame(height: 1)
            Button(action: apne) {
                HStack {
                    Text("Time for time og hele uka").font(.dyn51(size: 14, weight: .semibold))
                    Spacer()
                    Image(systemName: "chevron.right").accessibilityHidden(true)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(16)
    }
}

struct TVSammenlignFelt: View {
    let w: WeatherFull

    var body: some View {
        let dag: WxCompare22.Day? = w.compare?.days.first
        TVFelt(ikon: "chart.bar.xaxis", tittel: "MET og ECMWF") {
            HStack(spacing: 6) {
                Circle().fill(w.compare?.color ?? Color(hex: "#9aa3ae")).frame(width: 8, height: 8)
                Text(w.compare?.title ?? (w.compareState == 2 ? "ECMWF svarte ikke" : "Henter …"))
                    .font(.system(size: 14, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.85)
            }
            Spacer(minLength: 0)
            if let dag {
                VStack(alignment: .leading, spacing: 4) {
                    linje("MetMerke", "MET", "#7fd6f5", dag.yr)
                    linje("EcmwfMerke", "ECMWF", "#ffb27a", dag.pent)
                }
                if let y = dag.yr.max, let p = dag.pent.max {
                    let d: Int = Int((y - p).rounded())
                    Text(d == 0 ? "Helt enige i dag" : "Avvik i dag \(d > 0 ? "+" : "")\(d)°")
                        .font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.white.opacity(0.7))
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func linje(_ merke: String, _ navn: String, _ farge: String, _ s: WxCompare22.Side) -> some View {
        HStack(spacing: 6) {
            WxLogo30(asset: merke, size: 18)
            Text(navn).font(.system(size: 12, weight: .heavy)).foregroundStyle(Color(hex: farge))
            Spacer(minLength: 4)
            Text(WxFmt22.degOpt(s.max) + " / " + WxFmt22.degOpt(s.min))
                .font(.system(size: 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
        }
    }
}
