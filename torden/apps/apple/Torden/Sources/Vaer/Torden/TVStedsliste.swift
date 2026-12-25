import SwiftUI
import UIKit

/* ---------------- Skjold Torden: stedslista ----------------
   Stor tittel, ett kort per sted med himmelen for været der, lokal tid, temperatur, tekst og H/L. Glassknappen «…» har
   menyen: Rediger liste, Varsler, °C og °F med hake, Enheter, og det Torden har i tillegg (den forrige værsiden og
   Torden-menyen med profil, Tordens egne sider, Bytt server og Logg ut). Søkefeltet av glass står nederst.
   Kortet ekspanderer til siden for stedet (navigationTransition(.zoom)). */

struct TVStedsliste: View {
    @Environment(Store.self) private var store
    @Environment(TordenStore.self) private var torden
    let zoom: Namespace.ID
    let apne: (String) -> Void
    /// Stedet som vises ved siden av lista (bred skjerm). Kortet får en lys kant.
    var valgt: String? = nil
    /// Lista står i et smalt sidepanel (Mac og iPad på tvers): litt mindre tekst.
    var smal: Bool = false
    /// Bare oppgitt i bred visning. Selve sidepanelknappen ligger i TVRot.
    var sidepanelSynlig: Bool? = nil
    @Environment(\.accessibilityReduceMotion) private var reduserBevegelse
    @State private var sok: String = ""
    @State private var treff: [WxPlace] = []
    @State private var sokFeil: Bool = false
    @State private var soker: Bool = false
    @State private var redigerer: Bool = false
    @State private var visEnheter: Bool = false
    @State private var visMer: Bool = false
    @State private var visForrige: Bool = false
    @FocusState private var sokFokus: Bool
    /// Lista rulles: himlene i kortene står stille så lenge (de driver bare noen punkter i sekundet). Et objekt, ikke
    /// en @State-verdi, så lista selv ikke bygges på nytt når rullingen starter og stopper; bare himlene leser det.
    @State private var rulling: TVListeRulling = TVListeRulling()
    /// Kortet som er sveipet åpent (bare ett om gangen).
    @State private var sveipet: String?
    /// Når et kort sist ble dratt sidelengs. Et trykk rett etter er en del av sveipet, ikke et trykk på kortet.
    @State private var sveipTid: TVSveipTid = TVSveipTid()
    /// Søketreffet som vises uten å være lagt til (× lukker, + legger det til).
    @State private var forhand: WxPlace?
    @AppStorage(TVEnhet.tempNokkel) private var tempEnhet: String = "c"

    var body: some View {
        let data: TVData = TVData.shared
        let steder: [WxPlace] = data.steder(store)
        ZStack(alignment: .bottom) {
            T.vaerPanelBakgrunn.ignoresSafeArea()
            VStack(spacing: 0) {
                if smal {
                    listeHode.padding(.horizontal, 16).padding(.top, 8)
                    if !redigerer {
                        sokefelt.padding(.horizontal, 16).padding(.vertical, 12)
                    }
                }
                if redigerer {
                    redigering.transition(.opacity)
                } else {
                    ZStack(alignment: .bottom) {
                        ScrollView {
                            VStack(alignment: .leading, spacing: 14) {
                                if !smal { listeHode.padding(.top, 8) }
                                if !sok.trimmingCharacters(in: .whitespaces).isEmpty {
                                    sokeTreff
                                } else {
                                    if TVPosisjonTilgang.shared.avslatt {
                                        TVPosisjonAvRad(harLagret: Vaer46.shared.place != nil)
                                    }
                                    ForEach(steder) { s in kort(s, data: data) }
                                    Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo. Kart fra Apple Kart.")
                                        .font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.55))
                                        .frame(maxWidth: .infinity).multilineTextAlignment(.center).padding(.top, 10)
                                }
                            }
                            .padding(.horizontal, 16).padding(.bottom, smal ? 24 : 110)
                            .frame(maxWidth: 700)
                            .frame(maxWidth: .infinity)
                        }
                        .scrollIndicators(.hidden)
                        .scrollDismissesKeyboard(.interactively)
                        .onScrollPhaseChange { _, fase in
                            let ny: Bool = fase.isScrolling
                            if ny != rulling.aktiv { rulling.aktiv = ny }
                            if ny, sveipet != nil { withAnimation(.snappy) { sveipet = nil } }
                        }
                        .environment(rulling)
                        .refreshable { await data.hentAlle(store, tving: true) }
                        if !smal {
                            sokefelt.padding(.horizontal, 16).padding(.bottom, 8)
                        }
                    }
                    .transition(.opacity)
                }
            }
        }
        .foregroundStyle(Color.white)
        .preferredColorScheme(.dark)
        .onChange(of: sidepanelSynlig) { _, synlig in
            if synlig == false { sokFokus = false }
        }
        .task(id: sok) { await sokEtter(sok) }
        // Tilgangen er gitt i Innstillinger: hent posisjonen, så «Min posisjon» kommer tilbake uten omstart.
        .onChange(of: TVPosisjonTilgang.shared.tillatt) { _, tillatt in
            if tillatt { Task { await Vaer46.shared.refresh(store, force: true) } }
        }
        .sheet(isPresented: $visEnheter) { TVEnheterArk() }
        .sheet(item: $forhand) { p in
            TVForhandsvisning(sted: p, lagt: lagret(p) != nil) {
                leggTil(p)
            }
            .presentationDetents([.large])
            .presentationBackground(Color(hex: "#1a1f27"))
            .environment(store)
            .environment(torden)
        }
        #if targetEnvironment(macCatalyst)
        .sheet(isPresented: $visMer) {
            TordenInnstillingerArk().presentationDetents([.large])
                .environment(store).environment(torden)
        }
        #else
        .fullScreenCover(isPresented: $visMer) {
            TordenInnstillingerArk().environment(store).environment(torden)
        }
        #endif
        .fullScreenCover(isPresented: $visForrige) {
            PaperWeatherView()
                .overlay(alignment: .topLeading) {
                    VaerCloseButton { visForrige = false }.padding(.leading, 12).padding(.top, 2)
                }
                .edgeSwipeClose30 { visForrige = false }
                .environment(store).environment(torden)
        }
    }

    private var listeHode: some View {
        HStack(spacing: 10) {
            Text("Torden").font(.system(size: smal ? 30 : 36, weight: .bold))
                .lineLimit(1).minimumScaleFactor(0.8).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 4)
            if !redigerer { meny }
            if sidepanelSynlig != nil {
                // Behold plassen i panelet mens den ene knappen i TVRot beveger seg.
                Color.clear.frame(width: 46, height: 46)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
        }
    }

    /* ---------- Kortene ---------- */

    private func kort(_ s: WxPlace, data: TVData) -> some View {
        let w: WeatherFull? = data.vaer(for: s.id, store)
        let gps: Bool = s.id == Vaer46.gpsId
        let under: String = gps ? (TVPosisjonTilgang.shared.avslatt ? "Siste kjente posisjon" : "Min posisjon") : (data.lokalTid(s.id) ?? (s.region.isEmpty ? TVTid.klokke(Date()) : s.region))
        return Button {
            // Er et kort sveipet åpent, lukker trykket det i stedet for å åpne stedet.
            if Date().timeIntervalSince(sveipTid.sist) < 0.4 { return }
            if sveipet != nil {
                withAnimation(.snappy) { sveipet = nil }
                return
            }
            Haptics.shared.tap()
            apne(s.id)
        } label: {
            ZStack {
                // Himmelen klippes selv også, så regn og snø aldri tegnes utenfor de runde hjørnene.
                TVKortHimmel(w: w)
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(w?.placeName ?? s.name).font(.system(size: smal ? 21 : 24, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        HStack(spacing: 4) {
                            if gps { Image(systemName: "location.fill").font(.system(size: 11, weight: .bold)) }
                            Text(under).font(.system(size: 15, weight: .semibold))
                                .tvHentEkstra(lat: w?.lat ?? s.lat, lon: w?.lon ?? s.lon, nedbor: false)
                            TVFarevarselMerke(lat: w?.lat ?? s.lat, lon: w?.lon ?? s.lon)
                        }
                        Spacer(minLength: 8)
                        Text(w.map { WxFmt22.desc($0.code) } ?? " ").font(.system(size: 15, weight: .semibold))
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(w.map { TVF.grad($0.temp) } ?? "–").font(.system(size: smal ? 42 : 52, weight: .light)).lineLimit(1)
                        Spacer(minLength: 4)
                        Text(w.map { "H:\(TVF.gradValgfri($0.hi))  L:\(TVF.gradValgfri($0.lo))" } ?? " ")
                            .font(.system(size: 15, weight: .semibold))
                    }
                }
                .padding(16)
                .shadow(color: Color.black.opacity(0.2), radius: 6, y: 1)
            }
            .frame(height: smal ? 112 : 124)
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay {
                if s.id == valgt {
                    RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Color.white.opacity(0.85), lineWidth: 2)
                }
            }
            .contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
        .matchedTransitionSource(id: s.id, in: zoom)
        .modifier(TVSveipSlett(id: s.id, kan: !gps && store.weatherPlaces.count > 1, apen: $sveipet, tid: sveipTid) {
            store.removeWeatherPlace(s)
        })
        .contextMenu {
            if !gps, store.weatherPlaces.count > 1 {
                Button(role: .destructive) { store.removeWeatherPlace(s) } label: { Label("Slett", systemImage: "trash") }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Åpner været for stedet")
        .accessibilityAddTraits(s.id == valgt ? .isSelected : [])
        .accessibilityActions {
            if !gps, store.weatherPlaces.count > 1 {
                Button("Slett") { store.removeWeatherPlace(s) }
            }
        }
    }

    /* ---------- Menyen «…» ---------- */

    private var meny: some View {
        Menu {
            Button { byttRedigering(true) } label: { Label("Rediger liste", systemImage: "pencil") }
            Button {
                store.openLink(UIApplication.openNotificationSettingsURLString)
            } label: { Label("Varsler", systemImage: "bell.badge") }
            Section {
                Picker("Temperatur", selection: $tempEnhet) {
                    Label("Celsius", systemImage: "degreesign.celsius").tag("c")
                    Label("Fahrenheit", systemImage: "degreesign.fahrenheit").tag("f")
                }
                .pickerStyle(.inline)
            }
            Section {
                Button { visEnheter = true } label: { Label("Enheter", systemImage: "chart.bar") }
            }
            Section {
                Button { visForrige = true } label: { Label("Forrige værside", systemImage: "rectangle.stack") }
                Button { visMer = true } label: { Label("Torden-innstillinger", systemImage: "gearshape") }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(Color.white)
                .frame(width: 46, height: 46)
                .tordenGlass(Circle(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Circle())
                        .overlay(Circle().stroke(Color.white.opacity(0.18), lineWidth: 1))
                }
                .contentShape(Circle())
        }
        .accessibilityLabel("Mer")
    }

    /* ---------- Rediger liste ---------- */

    @ViewBuilder
    private var redigering: some View {
        if smal {
            // Behold panelets egen flate. Et NavigationStack her lager en ny, svart
            // systemflate over værbakgrunnen og flytter kontrollene under overgangen.
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    Text("Rediger liste").font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 4)
                    Button { byttRedigering(false) } label: {
                        Text("Ferdig").font(.callout.weight(.semibold))
                            .padding(.horizontal, 14).frame(minHeight: 44)
                            .tordenGlass(Capsule(), interaktiv: true) { v in
                                v.background(.ultraThinMaterial, in: Capsule())
                            }
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 16).padding(.top, 10)
                redigerListe
            }
        } else {
            NavigationStack {
                redigerListe
                    .navigationTitle("Rediger liste")
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Ferdig") { byttRedigering(false) }
                        }
                    }
            }
        }
    }

    private var redigerListe: some View {
        List {
            ForEach(store.weatherPlaces) { s in
                VStack(alignment: .leading, spacing: 2) {
                    Text(s.name).font(.system(size: 17, weight: .semibold))
                    if !s.region.isEmpty { Text(s.region).font(.system(size: 13)).foregroundStyle(T.dempet) }
                }
                .padding(.vertical, 4)
                .listRowBackground(T.vaerPanelTopp.opacity(0.8))
            }
            .onMove { fra, til in store.moveWeatherPlaces(from: fra, to: til) }
            .onDelete { rader in
                for i in rader {
                    if i < store.weatherPlaces.count { store.removeWeatherPlace(store.weatherPlaces[i]) }
                }
            }
        }
        .listStyle(.insetGrouped)
        .environment(\.editMode, .constant(.active))
        .scrollContentBackground(.hidden)
        .background {
            if !smal { T.vaerPanelBakgrunn.ignoresSafeArea() }
        }
    }

    private func byttRedigering(_ verdi: Bool) {
        Haptics.shared.tap()
        sokFokus = false
        withAnimation(reduserBevegelse ? nil : .easeOut(duration: 0.16)) {
            redigerer = verdi
        }
    }

    /* ---------- Søk ---------- */

    private var sokefelt: some View {
        let visAvbryt = sokFokus || !sok.isEmpty
        return HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .semibold)).foregroundStyle(T.dempet)
            TextField("", text: $sok, prompt: Text("Søk etter et sted").foregroundStyle(Color.white.opacity(0.55)))
                .focused($sokFokus)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .font(.system(size: 17))
            if !sok.isEmpty {
                Button { sok = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Color.white.opacity(0.6))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Tøm søket")
            }
        }
        .padding(.horizontal, 16)
        .frame(height: 50)
        .tordenGlass(Capsule(), interaktiv: true) { v in
            v.background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(Color.white.opacity(0.16), lineWidth: 1))
        }
        .padding(.trailing, visAvbryt ? 60 : 0)
        // Avbryt står fast ved kanten. Ingen glassmorfing eller skalering som
        // henger igjen mens tastaturet og søkefeltet endrer størrelse.
        .overlay(alignment: .trailing) {
            if visAvbryt {
                TVGlassKnapp(ikon: "xmark", navn: "Avbryt søket", storrelse: 50) {
                    sok = ""
                    sokFokus = false
                }
                .transition(.opacity)
            }
        }
        .animation(reduserBevegelse ? nil : .easeOut(duration: 0.16), value: visAvbryt)
    }

    @ViewBuilder
    private var sokeTreff: some View {
        if soker && treff.isEmpty {
            ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 30)
        } else if sokFeil {
            Text("Får ikke søkt nå. Prøv igjen.").foregroundStyle(Color.white.opacity(0.7)).padding(.top, 20)
        } else if treff.isEmpty {
            Text("Fant ingen steder.").foregroundStyle(Color.white.opacity(0.7)).padding(.top, 20)
        } else {
            VStack(spacing: 0) {
                ForEach(treff) { p in
                    let finnes: WxPlace? = lagret(p)
                    HStack(spacing: 0) {
                        // Trykk på stedet: se været først. Steder du allerede har, åpnes som før.
                        Button {
                            Haptics.shared.tap()
                            sokFokus = false
                            if let f = finnes {
                                sok = ""
                                apne(f.id)
                            } else {
                                forhand = p
                            }
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(p.name).font(.system(size: 17, weight: .semibold))
                                    if !p.region.isEmpty { Text(p.region).font(.system(size: 14)).foregroundStyle(Color.white.opacity(0.6)) }
                                }
                                Spacer()
                            }
                            .padding(.leading, 16).padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint(finnes == nil ? "Viser været uten å legge til stedet" : "Åpner været for stedet")
                        // + legger til med en gang.
                        if finnes == nil {
                            Button {
                                leggTil(p)
                            } label: {
                                Image(systemName: "plus.circle.fill").font(.system(size: 22))
                                    .foregroundStyle(Color.white.opacity(0.8))
                                    .frame(width: 52, height: 52).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Legg til \(p.name)")
                        } else {
                            Image(systemName: "checkmark").font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Color.white.opacity(0.5))
                                .frame(width: 52, height: 52)
                                .accessibilityLabel("Lagt til")
                        }
                    }
                    Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1).padding(.leading, 16)
                }
            }
            .tvKort(18)
        }
    }

    /// Stedet i lista mi som er det samme som søketreffet (nil hvis det ikke er lagt til).
    private func lagret(_ p: WxPlace) -> WxPlace? {
        store.weatherPlaces.first { $0.id == p.id || ($0.name == p.name && $0.region == p.region) }
    }

    /// Legger søketreffet til i lista og åpner det.
    private func leggTil(_ p: WxPlace) {
        Haptics.shared.tap()
        store.addWeatherPlace(p)
        let fraArk: Bool = forhand != nil
        forhand = nil
        sok = ""
        sokFokus = false
        // Fra forhåndsvisningen: vent til arket har gått ned før stedet åpnes.
        Task {
            if fraArk { try? await Task.sleep(nanoseconds: 350_000_000) }
            apne(lagret(p)?.id ?? p.id)
        }
    }

    private func sokEtter(_ q: String) async {
        let t: String = q.trimmingCharacters(in: .whitespaces)
        guard t.count >= 2 else {
            treff = []
            sokFeil = false
            return
        }
        try? await Task.sleep(nanoseconds: 300_000_000)
        if Task.isCancelled { return }
        soker = true
        defer { soker = false }
        switch await store.searchWeatherPlaces28(t) {
        case .hits(let liste):
            treff = liste
            sokFeil = false
        case .failed:
            treff = []
            sokFeil = true
        }
    }
}

/// Enhetene: temperatur og vind (nedbør, trykk og sikt står fast).
struct TVEnheterArk: View {
    @Environment(\.dismiss) private var lukk
    @AppStorage(TVEnhet.tempNokkel) private var temp: String = "c"
    @AppStorage(TVEnhet.vindNokkel) private var vind: String = "ms"

    var body: some View {
        NavigationStack {
            Form {
                Section("Temperatur") {
                    Picker("Temperatur", selection: $temp) {
                        Text("Celsius (°C)").tag("c")
                        Text("Fahrenheit (°F)").tag("f")
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                .listRowBackground(T.vaerPanelTopp.opacity(0.8))
                Section("Vind") {
                    Picker("Vind", selection: $vind) {
                        Text("Meter per sekund (m/s)").tag("ms")
                        Text("Kilometer i timen (km/t)").tag("kmt")
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                .listRowBackground(T.vaerPanelTopp.opacity(0.8))
                Section {
                    LabeledContent("Nedbør", value: "mm (snø i cm)")
                    LabeledContent("Trykk", value: "hPa")
                    LabeledContent("Sikt", value: "km")
                } footer: {
                    Text("Enhetene gjelder den nye værsiden.")
                }
                .listRowBackground(T.vaerPanelTopp.opacity(0.8))
            }
            .scrollContentBackground(.hidden)
            .background { T.vaerPanelBakgrunn.ignoresSafeArea() }
            .navigationTitle("Enheter")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Ferdig") { lukk() }
                }
            }
        }
        .preferredColorScheme(.dark)
        .presentationDetents([.medium, .large])
        .tordenArkBakgrunn(T.vaerPanelBunn)
    }
}

/// Om stedslista rulles akkurat nå. Leses bare av himlene i kortene (TVKortHimmel).
@Observable final class TVListeRulling {
    var aktiv: Bool = false
}


/// Sveip et stedskort mot venstre: «Slett» kommer fram bak kortet. Et langt sveip sletter med en gang.
/// Lista er en ScrollView (ikke List), så sveipet er laget her.
private struct TVSveipSlett: ViewModifier {
    let id: String
    let kan: Bool
    @Binding var apen: String?
    let tid: TVSveipTid
    let slett: () -> Void
    @State private var dx: CGFloat = 0
    @State private var drar: Bool = false
    @State private var forbiGrense: Bool = false
    @State private var borte: Bool = false
    @State private var bredde: CGFloat = 400

    private let knapp: CGFloat = 88
    private let grense: CGFloat = 200

    func body(content: Content) -> some View {
        if !kan {
            // Sidelengs drag åpner ikke stedet, selv om sveipet er av her.
            content.simultaneousGesture(
                DragGesture(minimumDistance: 18).onEnded { g in
                    if abs(g.translation.width) > abs(g.translation.height) { tid.sist = Date() }
                }
            )
        } else {
            let hvile: CGFloat = apen == id ? -knapp : 0
            let x: CGFloat = drar ? dx : hvile
            content
                .offset(x: x)
                .opacity(borte ? 0 : 1)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { bredde = $0 }
                .background(alignment: .trailing) {
                    // Den røde flaten vokser med sveipet, og knappen følger kanten av kortet.
                    Button {
                        Haptics.shared.tap()
                        fjern()
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: "trash.fill").font(.system(size: 20, weight: .semibold))
                            Text("Slett").font(.system(size: 13, weight: .semibold))
                        }
                        .foregroundStyle(Color.white)
                        .frame(width: Swift.min(bredde, Swift.max(knapp, -x - 8)))
                        .frame(maxHeight: .infinity)
                        .background(Color(hex: "#E5484D"), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .opacity(x < -4 && !borte ? 1 : 0)
                    .accessibilityHidden(true)
                }
                .simultaneousGesture(dra(hvile))
                .onChange(of: apen) { _, ny in
                    if ny != id, !drar { dx = 0 }
                }
        }
    }

    private func dra(_ hvile: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 18, coordinateSpace: .local)
            .onChanged { g in
                // Bare vannrette sveip; loddrette er rulling.
                if !drar {
                    guard abs(g.translation.width) > abs(g.translation.height) * 1.4 else { return }
                    drar = true
                    tid.sist = Date()
                    if apen != id { apen = nil }
                }
                let ny: CGFloat = Swift.min(0, hvile + g.translation.width)
                dx = ny
                let forbi: Bool = -ny > grense
                if forbi != forbiGrense {
                    forbiGrense = forbi
                    Haptics.shared.select()
                }
            }
            .onEnded { g in
                guard drar else { return }
                tid.sist = Date()
                let slutt: CGFloat = Swift.min(0, hvile + g.predictedEndTranslation.width)
                if forbiGrense {
                    fjern()
                    return
                }
                withAnimation(.snappy(duration: 0.25)) {
                    drar = false
                    apen = slutt < -knapp / 2 ? id : (apen == id ? nil : apen)
                    dx = 0
                }
                forbiGrense = false
            }
    }

    private func fjern() {
        // Kortet glir litt videre og toner ut; den røde flaten blir aldri bredere enn kortet.
        withAnimation(.easeIn(duration: 0.2)) {
            drar = true
            dx = Swift.min(dx, -knapp) - 60
            borte = true
        }
        Task {
            try? await Task.sleep(nanoseconds: 200_000_000)
            withAnimation(.snappy) {
                apen = nil
                drar = false
                forbiGrense = false
                dx = 0
                borte = false
                slett()
            }
        }
    }
}

/// Når et stedskort sist ble dratt sidelengs. Ikke observert: leses bare i trykket.
final class TVSveipTid {
    var sist: Date = .distantPast
}

/// Været for et søketreff som ikke er lagt til: samme side som for stedene dine, med × for å lukke og + for å
/// legge det til. Arkene (detaljer, månen, sola, flere dager og varseltabell), kartet og MET mot ECMWF virker også her.
struct TVForhandsvisning: View {
    @Environment(Store.self) private var store
    @Environment(TordenStore.self) private var torden
    @Environment(\.dismiss) private var lukk
    let sted: WxPlace
    let lagt: Bool
    let leggTil: () -> Void
    @State private var ark: TVArk?
    @State private var kart: Bool = false
    @State private var sammenlign: Bool = false
    @State private var varseltabell: TVVarseltabellValg?

    var body: some View {
        let w: WeatherFull? = TVData.shared.vaer(for: sted.id, store)
        ZStack(alignment: .top) {
            TVHimmel(w: w)
                .environment(\.tordenAnimasjonPause, kart || sammenlign || varseltabell != nil)
            TVSide(sted: sted, apne: { a in ark = a }, apneKart: { kart = true }, apneSammenligning: { sammenlign = true },
                   apneTabell: { varseltabell = TVVarseltabellValg(w: $0) })
                .environment(\.tordenAnimasjonPause, kart || sammenlign || varseltabell != nil)
            HStack {
                TVLukkKnapp { lukk() }
                Spacer()
                if !lagt {
                    TVGlassKnapp(ikon: "plus", navn: "Legg til \(sted.name)", storrelse: 44, handling: leggTil)
                }
            }
            .padding(.horizontal, 16).padding(.top, 14)
            .tordenGlassGruppe(avstand: 16)
        }
        .preferredColorScheme(.dark)
        .sheet(item: $ark) { a in
            Group {
                if let w = TVData.shared.vaer(for: sted.id, store) {
                    switch a {
                    case .detalj(let m, let d, let f): TVDetaljArk(w: w, maal: m, dag: d, foles: f)
                    case .maane: TVMaaneArk(w: w)
                    case .sol: TVSolArk(w: w)
                    case .dagVarsel(let i): TVDagVarselArk(w: w, fraDag: i)
                    case .luft: TVLuftArk(w: w)
                    case .bad: TVBadArk(w: w)
                    case .farevarsel(let id): TVFarevarselArk(w: w, forst: id)
                    }
                }
            }
            .presentationDetents([.large])
            .presentationBackground(Color(red: 0.11, green: 0.11, blue: 0.12))
            .environment(store)
            .environment(torden)
        }
        .fullScreenCover(isPresented: $kart) {
            TVKart(navn: w?.placeName ?? sted.name, lat: w?.lat ?? sted.lat ?? 59.91, lon: w?.lon ?? sted.lon ?? 10.75, w: w)
                .edgeSwipeClose30 { kart = false }
                .environment(store)
                .environment(torden)
        }
        .fullScreenCover(item: $varseltabell) { valg in
            TVVarseltabellArk(w: valg.w)
                .environment(store)
                .environment(torden)
        }
        .fullScreenCover(isPresented: $sammenlign) {
            if let w {
                TVSammenlignArk(w: w)
                    .edgeSwipeClose30 { sammenlign = false }
                    .environment(store)
                    .environment(torden)
            }
        }
    }
}

/// Lite varselmerke i stedskortet når stedet har farevarsler (fargen til det farligste).
struct TVFarevarselMerke: View {
    let lat: Double?
    let lon: Double?

    var body: some View {
        let liste: [Farevarsel] = TVEkstra.delt.aktive(lat, lon)
        Group {
            if let v = liste.first {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(TVFare.farge(v.nivaa))
                    .accessibilityLabel(liste.count == 1 ? "Ett farevarsel" : "\(liste.count) farevarsler")
            }
        }
    }
}
