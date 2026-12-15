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
    @AppStorage(TVEnhet.tempNokkel) private var tempEnhet: String = "c"

    var body: some View {
        let data: TVData = TVData.shared
        let steder: [WxPlace] = data.steder(store)
        ZStack(alignment: .bottom) {
            LinearGradient(colors: [Color(hex: "#232a35"), Color(hex: "#1a1f27")], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            if redigerer {
                redigering
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        HStack {
                            Text("Torden").font(.system(size: 36, weight: .bold)).accessibilityAddTraits(.isHeader)
                            Spacer()
                            meny
                        }
                        .padding(.top, 8)
                        if !sok.trimmingCharacters(in: .whitespaces).isEmpty {
                            sokeTreff
                        } else {
                            ForEach(steder) { s in kort(s, data: data) }
                            Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo. Kart fra Apple Kart.")
                                .font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.55))
                                .frame(maxWidth: .infinity).multilineTextAlignment(.center).padding(.top, 10)
                        }
                    }
                    .padding(.horizontal, 16).padding(.bottom, 110)
                    .frame(maxWidth: 700)
                    .frame(maxWidth: .infinity)
                }
                .scrollIndicators(.hidden)
                .scrollDismissesKeyboard(.interactively)
                .onScrollPhaseChange { _, fase in
                    let ny: Bool = fase.isScrolling
                    if ny != rulling.aktiv { rulling.aktiv = ny }
                }
                .environment(rulling)
                .refreshable { await data.hentAlle(store, tving: true) }
                sokefelt.padding(.horizontal, 16).padding(.bottom, 8)
            }
        }
        .foregroundStyle(Color.white)
        .preferredColorScheme(.dark)
        .task(id: sok) { await sokEtter(sok) }
        .sheet(isPresented: $visEnheter) { TVEnheterArk() }
        .sheet(isPresented: $visMer) {
            WxPlacesSheet22().presentationDetents([.large]).tordenArkBakgrunn(Color(hex: "#17191e"))
                .environment(store).environment(torden)
        }
        .fullScreenCover(isPresented: $visForrige) {
            PaperWeatherView()
                .overlay(alignment: .topLeading) {
                    VaerCloseButton { visForrige = false }.padding(.leading, 12).padding(.top, 2)
                }
                .edgeSwipeClose30 { visForrige = false }
                .environment(store).environment(torden)
        }
    }

    /* ---------- Kortene ---------- */

    private func kort(_ s: WxPlace, data: TVData) -> some View {
        let w: WeatherFull? = data.vaer(for: s.id, store)
        let gps: Bool = s.id == Vaer46.gpsId
        let under: String = gps ? "Min posisjon" : (data.lokalTid(s.id) ?? (s.region.isEmpty ? TVTid.klokke(Date()) : s.region))
        return Button {
            Haptics.shared.tap()
            apne(s.id)
        } label: {
            ZStack {
                TVKortHimmel(w: w)
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(w?.placeName ?? s.name).font(.system(size: 24, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        HStack(spacing: 4) {
                            if gps { Image(systemName: "location.fill").font(.system(size: 11, weight: .bold)) }
                            Text(under).font(.system(size: 15, weight: .semibold))
                        }
                        Spacer(minLength: 8)
                        Text(w.map { WxFmt22.desc($0.code) } ?? " ").font(.system(size: 15, weight: .semibold))
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(w.map { TVF.grad($0.temp) } ?? "–").font(.system(size: 52, weight: .light)).lineLimit(1)
                        Spacer(minLength: 4)
                        Text(w.map { "H:\(TVF.gradValgfri($0.hi))  L:\(TVF.gradValgfri($0.lo))" } ?? " ")
                            .font(.system(size: 15, weight: .semibold))
                    }
                }
                .padding(16)
                .shadow(color: Color.black.opacity(0.2), radius: 6, y: 1)
            }
            .frame(height: 124)
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
        .matchedTransitionSource(id: s.id, in: zoom)
        .contextMenu {
            if !gps, store.weatherPlaces.count > 1 {
                Button(role: .destructive) { store.removeWeatherPlace(s) } label: { Label("Slett", systemImage: "trash") }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Åpner været for stedet")
    }

    /* ---------- Menyen «…» ---------- */

    private var meny: some View {
        Menu {
            Button { Haptics.shared.tap(); redigerer = true } label: { Label("Rediger liste", systemImage: "pencil") }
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
                Button { visMer = true } label: { Label("Torden-menyen", systemImage: "line.3.horizontal") }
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

    private var redigering: some View {
        NavigationStack {
            List {
                ForEach(store.weatherPlaces) { s in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.name).font(.system(size: 17, weight: .semibold))
                        if !s.region.isEmpty { Text(s.region).font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.6)) }
                    }
                    .padding(.vertical, 4)
                }
                .onMove { fra, til in store.moveWeatherPlaces(from: fra, to: til) }
                .onDelete { rader in
                    for i in rader {
                        if i < store.weatherPlaces.count { store.removeWeatherPlace(store.weatherPlaces[i]) }
                    }
                }
            }
            .environment(\.editMode, .constant(.active))
            .scrollContentBackground(.hidden)
            .navigationTitle("Rediger liste")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Ferdig") { Haptics.shared.tap(); redigerer = false }
                }
            }
        }
    }

    /* ---------- Søk ---------- */

    private var sokefelt: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.white.opacity(0.7))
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
            if sokFokus || !sok.isEmpty {
                TVGlassKnapp(ikon: "xmark", navn: "Avbryt søket", storrelse: 50) {
                    sok = ""
                    sokFokus = false
                }
                .transition(.scale.combined(with: .opacity))
            }
        }
        .tordenGlassGruppe(avstand: 10)
        .animation(.spring(response: 0.3, dampingFraction: 0.85), value: sokFokus)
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
                    Button {
                        Haptics.shared.tap()
                        store.addWeatherPlace(p)
                        sok = ""
                        sokFokus = false
                        let id: String = store.weatherPlaces.first { $0.name == p.name && $0.region == p.region }?.id ?? p.id
                        apne(id)
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.name).font(.system(size: 17, weight: .semibold))
                                if !p.region.isEmpty { Text(p.region).font(.system(size: 14)).foregroundStyle(Color.white.opacity(0.6)) }
                            }
                            Spacer()
                            Image(systemName: "plus.circle").foregroundStyle(Color.white.opacity(0.7))
                        }
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1).padding(.leading, 16)
                }
            }
            .tvKort(18)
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
                Section("Vind") {
                    Picker("Vind", selection: $vind) {
                        Text("Meter per sekund (m/s)").tag("ms")
                        Text("Kilometer i timen (km/t)").tag("kmt")
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                Section {
                    LabeledContent("Nedbør", value: "mm (snø i cm)")
                    LabeledContent("Trykk", value: "hPa")
                    LabeledContent("Sikt", value: "km")
                } footer: {
                    Text("Enhetene gjelder den nye værsiden.")
                }
            }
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
    }
}

/// Om stedslista rulles akkurat nå. Leses bare av himlene i kortene (TVKortHimmel).
@Observable final class TVListeRulling {
    var aktiv: Bool = false
}
