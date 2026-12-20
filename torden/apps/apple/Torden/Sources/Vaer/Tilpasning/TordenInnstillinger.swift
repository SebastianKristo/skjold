import SwiftUI
import UserNotifications

#if !targetEnvironment(macCatalyst)
struct TordenInnstillingerArk: View {
    @Environment(Store.self) private var lab
    @Environment(TordenStore.self) private var torden
    @Environment(\.dismiss) private var lukk
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @State private var rute: Rute?
    @State private var visApper = false
    @State private var visUtlogging = false
    @State private var visServerbytte = false

    private enum Rute: Identifiable {
        case profil, stedsark, historikk, side(TordenSide)

        var id: String {
            switch self {
            case .profil: return "profil"
            case .stedsark: return "stedsark"
            case .historikk: return "historikk"
            case .side(let s): return s.id
            }
        }
    }

    private enum Side: String, Identifiable {
        case konto = "Profil", varsler = "Varslinger", steder = "Steder og posisjon"
        case enheter = "Måleenheter", stil = "Utseende", kart = "Værkart"
        case verktoy = "Værverktøy", server = "Server", om = "Om Torden"

        var id: String { rawValue }
        var merke: (String, Color) {
            switch self {
            case .konto: ("person", .purple)
            case .varsler: ("bell", .red)
            case .steder: ("location", .blue)
            case .enheter: ("thermometer.medium", .orange)
            case .stil: ("cloud.sun", .indigo)
            case .kart: ("map", .teal)
            case .verktoy: ("square.grid.2x2", .indigo)
            case .server: ("server.rack", .pink)
            case .om: ("bolt.shield", .orange)
            }
        }

        var sokeord: String {
            switch self {
            case .konto: "konto profil passord logg ut inn skjold cloud"
            case .steder: "stedsark historikk nylige gps"
            case .stil: "tema farge avstand bakgrunn animasjon føles som kompakt mørkt lyst"
            case .enheter: "temperatur vind celsius fahrenheit"
            case .kart: TVKartLag.allCases.map(\.navn).joined(separator: " ")
            case .verktoy: verktoySider.map(\.tittel).joined(separator: " ")
            case .om: "versjon kilder"
            default: ""
            }
        }
    }

    @State private var valgt: Side?
    @State private var sok = ""
    @State private var varsling = ""
    @Environment(\.scenePhase) private var fase
    @AppStorage("torden.tema") private var tema = "Lyst"
    @AppStorage("torden.farge") private var farge = "#6745ed"
    @AppStorage("torden.kompakt") private var kompakt = false
    @AppStorage("torden.animer") private var animer = true
    @AppStorage("torden.visFoles") private var visFoles = true
    @AppStorage("torden.kart.lag") private var lag: TVKartLag = .nedbor
    // TVRot får ny identitet ved enhetsbytte. Vent til arket lukkes.
    @State private var fahrenheit = TVEnhet.fahrenheit
    @State private var kmt = TVEnhet.kmt
    private var aksent: Color { Color(hex: farge) }
    private var papir: Color { Color(uiColor: .systemBackground) }
    private var bakgrunn: Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? .black : UIColor(red: 0.974, green: 0.965, blue: 0.953, alpha: 1) })
    }
    private var konto: String {
        torden.erLokal ? "Lokal bruk" : (torden.bruker?.via == "skjold" ? "Skjold Cloud" : "Torden")
    }

    var body: some View {
        GeometryReader { geo in
            if geo.size.width >= 710 && !tekststorrelse.isAccessibilitySize {
                HStack(spacing: 0) {
                    meny(true).frame(width: min(310, max(250, geo.size.width * 0.29)))
                    detaljer(valgt ?? .stil, bred: true)
                }
            } else {
                NavigationStack {
                    meny(false)
                        .toolbar(.hidden, for: .navigationBar)
                        .navigationDestination(item: $valgt) { side in
                            detaljer(side, bred: false)
                                .navigationBarTitleDisplayMode(.inline)
                        }
                }
            }
        }
        .background(bakgrunn.ignoresSafeArea())
        .tint(aksent)
        .preferredColorScheme(tema == "System" ? nil : (tema == "Mørkt" ? .dark : .light))
        .task(id: fase) {
            guard fase == .active else { return }
            let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
            varsling = status == .notDetermined ? "Ikke valgt" : (status == .denied ? "Av" : "På")
        }
        .onDisappear {
            UserDefaults.standard.set(fahrenheit ? "f" : "c", forKey: TVEnhet.tempNokkel)
            UserDefaults.standard.set(kmt ? "kmt" : "ms", forKey: TVEnhet.vindNokkel)
        }
        .sheet(item: $rute) { ny in
            ruteVisning(ny).preferredColorScheme(.dark).environment(torden).environment(lab)
        }
        .confirmationDialog("Logg ut av Torden?", isPresented: $visUtlogging, titleVisibility: .visible) {
            Button("Logg ut", role: .destructive) {
                lukk()
                Task { await torden.loggUt() }
            }
        } message: {
            Text("Du kan fortsatt bruke været uten innlogging.")
        }
        .confirmationDialog("Bytt Torden-server?", isPresented: $visServerbytte, titleVisibility: .visible) {
            Button("Bytt server") {
                lukk()
                Task { await torden.byttServer() }
            }
        } message: {
            Text("Du logges ut av den nåværende serveren.")
        }
    }


    private func meny(_ bred: Bool) -> some View {
        let grupper: [[Side]] = [[.varsler, .steder], [.enheter, .stil, .kart, .verktoy], [.server, .om]]
        return VStack(spacing: 0) {
            HStack(spacing: 6) {
                if bred {
                    Image(systemName: "bolt.shield").foregroundStyle(.white)
                        .padding(7).background(aksent, in: RoundedRectangle(cornerRadius: 10))
                }
                Text(bred ? "Torden" : "Innstillinger")
                    .font(.system(bred ? .title2 : .largeTitle, weight: .bold))
                    .minimumScaleFactor(0.65).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if !torden.erLokal {
                    Button { visApper = true } label: {
                        Image(systemName: "square.grid.3x3.fill").frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Skjold-tjenestene")
                    .popover(isPresented: $visApper) {
                        AppvelgerView().environment(torden).task { await torden.hentApps() }
                            .frame(idealWidth: 390, idealHeight: 540).preferredColorScheme(.dark)
                    }
                }
                if !bred { lukkKnapp }
            }.padding(.vertical, 10)
            ScrollView {
                VStack(spacing: 16) {
                    if treff(.konto) {
                        Button { valgt = .konto } label: { profil(bred) }
                            .buttonStyle(.plain)
                    }
                    ForEach(grupper.indices, id: \.self) { i in
                        let sider = grupper[i].filter { treff($0) }
                        if !sider.isEmpty {
                            VStack(spacing: 0) {
                                ForEach(sider) { side in
                                    rad(side, bred: bred)
                                    if !bred && side != sider.last { Divider() }
                                }
                            }
                        }
                    }
                    if !treff(.konto) && !grupper.joined().contains(where: treff) {
                        ContentUnavailableView.search(text: sok)
                    }
                }.padding(.vertical, 2)
            }.scrollDismissesKeyboard(.immediately)
            HStack {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("Søk", text: $sok).autocorrectionDisabled()
                if !sok.isEmpty {
                    Button { sok = "" } label: { Image(systemName: "xmark.circle.fill") }
                        .accessibilityLabel("Tøm søk")
                }
            }
            .padding(.horizontal, 16).frame(minHeight: 48)
            .background(Color.secondary.opacity(0.08), in: Capsule())
            .overlay(Capsule().strokeBorder(.quaternary)).padding(.vertical, 10)
        }
        .padding(.horizontal, bred ? 14 : 20)
        .background(papir.ignoresSafeArea())
    }

    private func treff(_ side: Side) -> Bool {
        sok.isEmpty || (side.rawValue + " " + side.sokeord).localizedCaseInsensitiveContains(sok)
    }

    private var lukkKnapp: some View {
        Button { lukk() } label: {
            Image(systemName: "xmark").font(.body.bold()).frame(width: 34, height: 34)
                .background(.quaternary, in: Circle()).frame(width: 44, height: 44)
        }.buttonStyle(.plain).accessibilityLabel("Lukk innstillinger")
    }

    private func profil(_ liten: Bool) -> some View {
        VStack(spacing: 0) {
            if !liten { Landskap().frame(height: 48) }
            HStack(spacing: 14) {
                Avatar(bruker: torden.bruker, storrelse: liten ? 38 : 52)
                    .background(papir, in: Circle().inset(by: -7))
                    .offset(y: liten ? 0 : -20)
                VStack(alignment: .leading, spacing: 5) {
                    Text(torden.erLokal ? "Lokal bruk" : (torden.bruker?.visningsnavn ?? "Profil"))
                        .font(liten ? .subheadline.bold() : .headline)
                    HStack(spacing: 4) {
                        if torden.bruker?.via == "skjold" { Image(systemName: "cloud") }
                        Text(torden.erLokal ? "Været uten konto" : konto)
                    }.font(.caption.weight(.semibold)).foregroundStyle(aksent)
                }
                Spacer(minLength: 0)
                if !liten { Image(systemName: "chevron.right").foregroundStyle(.tertiary) }
            }.padding(.horizontal, 16).padding(.vertical, 14)
        }
        .clipShape(RoundedRectangle(cornerRadius: 21))
        .overlay(RoundedRectangle(cornerRadius: 21).strokeBorder(.quaternary))
        .contentShape(Rectangle())
    }

    private func verdi(_ side: Side) -> String {
        switch side {
        case .varsler: varsling
        case .enheter: (fahrenheit ? "°F" : "°C") + (kmt ? " · km/t" : " · m/s")
        case .kart: lag.navn
        case .server: konto
        default: ""
        }
    }

    private func rad(_ side: Side, bred: Bool) -> some View {
        let aktiv = bred && (valgt ?? .stil) == side
        let (ikon, farge) = side.merke
        return Button { valgt = side } label: {
            HStack(spacing: 12) {
                Image(systemName: ikon).foregroundStyle(aktiv ? .white : farge)
                    .frame(width: 30, height: 30)
                    .background((aktiv ? Color.white : farge).opacity(0.13), in: RoundedRectangle(cornerRadius: 9))
                Text(side.rawValue).font(.subheadline.weight(.semibold))
                Spacer(minLength: 0)
                if !bred {
                    Text(verdi(side)).font(.subheadline).foregroundStyle(.secondary)
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
                }
            }
            .padding(.horizontal, bred ? 10 : 2).padding(.vertical, 6)
            .frame(minHeight: kompakt ? 44 : 52)
            .foregroundStyle(aktiv ? Color.white : Color.primary)
            .background(aktiv ? aksent : Color.clear, in: RoundedRectangle(cornerRadius: 14))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(aktiv ? .isSelected : [])
    }

    private func detaljer(_ side: Side, bred: Bool) -> some View {
        GeometryReader { geo in
            let delt = geo.size.width >= 540 && tekststorrelse <= .large
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Text(side.rawValue).font(.title.bold()).accessibilityAddTraits(.isHeader)
                        Spacer()
                        if bred { lukkKnapp }
                    }
                    if side == .stil {
                        if delt {
                            HStack(alignment: .top, spacing: 14) {
                                stilvalg
                                vaervalg
                            }
                        } else {
                            stilvalg
                            vaervalg
                        }
                    } else {
                        innhold(side)
                    }
                }
                .padding(20).frame(maxWidth: 880).frame(maxWidth: .infinity)
            }.id(side)
        }.background(bakgrunn.ignoresSafeArea())
    }

    private func kort<Innhold: View>(_ navn: String, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        VStack(alignment: .leading, spacing: kompakt ? 10 : 16) {
            Text(navn).font(.headline).accessibilityAddTraits(.isHeader)
            innhold()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16).background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
    }


    private var stilvalg: some View {
        VStack(spacing: 14) {
            kort("Tema") {
                HStack(spacing: 5) {
                    ForEach(["Lyst", "Mørkt", "System"], id: \.self) { navn in
                        Button { tema = navn } label: {
                            VStack(spacing: 7) {
                                HStack(spacing: 0) {
                                    Rectangle().fill(navn == "Mørkt" ? Color.black : .white)
                                    Rectangle().fill(navn == "Lyst" ? Color.white : Color(white: 0.19))
                                }
                                .frame(height: 52)
                                .overlay(alignment: .topLeading) {
                                    VStack(alignment: .leading, spacing: 5) {
                                        Capsule().fill(.gray).frame(width: 26, height: 3)
                                        RoundedRectangle(cornerRadius: 3).fill(aksent).frame(width: 12, height: 12)
                                    }.padding(6)
                                }
                                .clipShape(RoundedRectangle(cornerRadius: 9))
                                .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(.quaternary))
                                Text(navn).font(.caption.weight(.medium))
                            }
                            .padding(5).background(bakgrunn, in: RoundedRectangle(cornerRadius: 13))
                            .overlay(RoundedRectangle(cornerRadius: 13).strokeBorder(tema == navn ? aksent : .clear, lineWidth: 2))
                        }.buttonStyle(.plain).accessibilityAddTraits(tema == navn ? .isSelected : [])
                    }
                }
            }
            kort("Fremhevingsfarge") {
                let palett = ["#6745ed", "#cb473a", "#10855e", "#a86a0a", "#1c70ce", "#ad428e"]
                let navn = ["Fiolett", "Korall", "Grønn", "Oker", "Blå", "Plomme"]
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 32), spacing: 1)], spacing: 5) {
                    ForEach(palett.indices, id: \.self) { i in
                        Button { farge = palett[i] } label: {
                            Circle().fill(Color(hex: palett[i])).frame(width: 25, height: 25)
                                .overlay {
                                    if farge == palett[i] {
                                        Circle().stroke(aksent, lineWidth: 2).padding(-3)
                                        Image(systemName: "checkmark").font(.caption.bold()).foregroundStyle(.white)
                                    }
                                }.frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                        }.accessibilityLabel(navn[i]).accessibilityAddTraits(farge == palett[i] ? .isSelected : [])
                    }
                }
            }
            kort("Avstand") {
                Picker("Avstand", selection: $kompakt) {
                    Text("Luftig").tag(false)
                    Text("Kompakt").tag(true)
                }.pickerStyle(.segmented)
            }
        }.frame(maxWidth: .infinity)
    }

    private func grad(_ c: Int) -> String {
        String(fahrenheit ? Int((Double(c) * 1.8 + 32).rounded()) : c) + "°"
    }

    private var vaervalg: some View {
        VStack(spacing: 14) {
            kort("Forhåndsvisning") {
                VStack(alignment: .leading, spacing: kompakt ? 5 : 10) {
                    Text("Oslo").font(.headline)
                    Text(grad(5)).font(.system(size: 42, weight: .semibold))
                    if visFoles { Text("Føles som " + grad(3)).font(.subheadline) }
                    HStack(spacing: 2) {
                        ForEach(0..<4) { i in
                            VStack(spacing: 7) {
                                Text(i == 0 ? "Nå" : String(11 + i))
                                Image(systemName: i == 2 ? "sun.max" : "cloud.sun")
                                Text(grad([5,6,7,6][i]))
                            }.frame(maxWidth: .infinity)
                        }
                    }.font(.caption.bold()).padding(10)
                        .background(Color.black.opacity(0.36), in: RoundedRectangle(cornerRadius: 14))
                }
                .foregroundStyle(.white).padding(14)
                .background { Landskap(vaer: true).allowsHitTesting(false) }
                .clipShape(RoundedRectangle(cornerRadius: 16))
            }
            kort("Værvisning") {
                Toggle("Animerte bakgrunner", isOn: $animer)
                Divider()
                Toggle("Vis føles som", isOn: $visFoles)
            }.font(.subheadline)
        }.frame(maxWidth: .infinity)
    }

    @ViewBuilder private func innhold(_ side: Side) -> some View {
        switch side {
        case .konto, .server:
            if side == .konto { profil(false) }
            kort(konto) {
                if side == .server { Text(Konto.adresse).textSelection(.enabled) }
                if side == .konto { Button("Åpne profil") { rute = .profil } }
                if torden.erLokal {
                    Button("Logg inn med Skjold") { lukk(); torden.tilInnlogging() }
                } else if side == .server {
                    Button("Bytt server") { visServerbytte = true }
                } else {
                    Button("Logg ut", role: .destructive) { visUtlogging = true }
                }
            }
        case .varsler:
            kort("Varslinger på denne enheten") {
                LabeledContent("Tillat varslinger", value: varsling)
                Button("Åpne varslingsinnstillinger") { lab.openLink(UIApplication.openNotificationSettingsURLString) }
            }
        case .steder:
            kort("Steder") {
                Button("Nylige steder og oversikt") { rute = .historikk }
                Divider()
                Button("Stedsark") { rute = .stedsark }
                Divider()
                Button("Posisjon i Innstillinger") { lab.openLink(UIApplication.openSettingsURLString) }
            }
        case .enheter:
            kort("Temperatur") {
                Picker("Temperatur", selection: $fahrenheit) {
                    Text("°C").tag(false)
                    Text("°F").tag(true)
                }.pickerStyle(.segmented)
            }
            kort("Vind") {
                Picker("Vind", selection: $kmt) {
                    Text("m/s").tag(false)
                    Text("km/t").tag(true)
                }.pickerStyle(.segmented)
            }
        case .kart:
            kort("Kartlag i fullskjerm") {
                ForEach(TVKartLag.allCases) { valg in
                    Button { lag = valg } label: {
                        HStack {
                            Label(valg.navn, systemImage: valg.ikon)
                            Spacer()
                            if lag == valg { Image(systemName: "checkmark") }
                        }.frame(minHeight: 44).contentShape(Rectangle())
                    }.accessibilityAddTraits(lag == valg ? .isSelected : [])
                }
            }
        case .verktoy:
            kort("Utforsk været") {
                ForEach(verktoySider) { s in
                    Button { rute = .side(s) } label: {
                        Label(s.tittel, systemImage: s.symbol).frame(minHeight: 44)
                    }
                }
            }
        case .om:
            kort("Skjold Torden") {
                LabeledContent("Versjon", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "–")
                Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo. Stedssøk via Kartverket og Open-Meteo. Kart fra Apple Kart.")
                    .foregroundStyle(.secondary)
            }
        case .stil: EmptyView()
        }
    }

    @ViewBuilder private func ruteVisning(_ rute: Rute) -> some View {
        switch rute {
        case .profil: ProfilView()
        case .stedsark: StedsarkView().task { await lab.synkTilTorden() }
        case .historikk: TordenStederArk()
        case .side(let s): TordenSideArk(side: s)
        }
    }
}

private let verktoySider: [TordenSide] = [.tiDager, .tjueEn, .forhold, .detaljer, .sammenlign, .kart]

private struct Landskap: View {
    var vaer = false

    var body: some View {
        Canvas { kontekst, str in
            let w = str.width, h = str.height
            func oval(_ x: CGFloat, _ y: CGFloat, _ bredde: CGFloat, _ hoyde: CGFloat, _ farge: String) {
                let ramme = CGRect(x: x*w, y: y*h, width: bredde*w, height: hoyde*h)
                kontekst.fill(Path(ellipseIn: ramme), with: .color(Color(hex: farge)))
            }
            if !vaer { oval(-0.2, -2, 0.68, 3, "#f17860") }
            let r = min(w * 0.14, h * 0.42)
            kontekst.fill(Path(ellipseIn: CGRect(x: w*0.75-r, y: h*(vaer ? 0.3 : 0.53)-r, width: 2*r, height: 2*r)), with: .color(Color(hex: "#ffda84")))
            if vaer {
                oval(0.64, 0.31, 0.28, 0.06, "#fff5db")
                oval(0.7, 0.26, 0.13, 0.1, "#fff5db")
            }
            oval(-0.08, 0.48, 0.8, 1.4, vaer ? "#67679d" : "#b44e87")
            oval(0.33, 0.42, 1.1, 1.6, vaer ? "#464d80" : "#584da6")
            oval(-0.13, 0.69, 1.45, 1.4, vaer ? "#263550" : "#60b5a5")
        }
        .background(LinearGradient(colors: [Color(hex: vaer ? "#5155a0" : "#8186ef"), Color(hex: "#b2bcf4")], startPoint: .topLeading, endPoint: .bottomTrailing))
    }
}
#endif
