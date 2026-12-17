import SwiftUI

/* ---------------- Skjold Torden: Torden-delen av ☰-menyen ---------------- */
// Værsiden er den samme som i Skjoldlab. ☰ (Steder) nederst til høyre er der Skjoldlab har stedene; her står også det
// Torden har i tillegg: profilen, Skjold-tjenestene, Tordens egne sider (10 og 21 dager, Forhold, Detaljer, MET mot
// modeller, Kart med Mine steder, Steder med nylige og oversikt, Stedsark), Bytt server og Logg ut.
// Tordens sider viser stedet som er valgt på værsiden (Store.synkTilTorden).

enum TordenSide: String, Identifiable {
    case tiDager, tjueEn, forhold, detaljer, sammenlign, kart
    var id: String { rawValue }
    var tittel: String {
        switch self {
        case .tiDager: return "10 dager"
        case .tjueEn: return "21 dager"
        case .forhold: return "Forhold"
        case .detaljer: return "Detaljer"
        case .sammenlign: return "MET mot modeller"
        case .kart: return "Kart"
        }
    }
    var symbol: String {
        switch self {
        case .tiDager: return "calendar"
        case .tjueEn: return "calendar.badge.clock"
        case .forhold: return "square.grid.2x2"
        case .detaljer: return "gauge.with.dots.needle.33percent"
        case .sammenlign: return "chart.bar.xaxis"
        case .kart: return "map"
        }
    }
}

/// Seksjonen i Steder-arket (WxPlacesSheet22).
struct TordenMenySeksjon: View {
    @Environment(Store.self) private var lab
    @Environment(TordenStore.self) private var torden
    @State private var side: TordenSide?
    @State private var visProfil = false
    @State private var visApper = false
    @State private var visStedsark = false
    @State private var visSteder = false

    var body: some View {
        Section {
            Text("TORDEN").font(.dyn51(size: 11, weight: .semibold)).tracking(1.32).foregroundStyle(Color(hex: "#9aa3ae"))
                .plainRow22().padding(.top, 10)
                // Arkene henger på overskriften (en rad), ikke på seksjonen.
                .sheet(item: $side) { s in TordenSideArk(side: s).environment(torden).environment(lab) }
                .sheet(isPresented: $visProfil) { ProfilView().environment(torden) }
                .sheet(isPresented: $visApper) { AppvelgerView().environment(torden).task { await torden.hentApps() } }
                .sheet(isPresented: $visStedsark) { StedsarkView().environment(torden).task { await lab.synkTilTorden() } }
                .sheet(isPresented: $visSteder) { TordenStederArk().environment(torden).environment(lab) }
            Button { Haptics.shared.tap(); visProfil = true } label: {
                HStack(spacing: 12) {
                    Avatar(bruker: torden.bruker, storrelse: 34)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(torden.bruker?.visningsnavn ?? "Profil").font(.dyn51(size: 15, weight: .semibold)).foregroundStyle(.white)
                        Text("Profil og innstillinger").font(.dyn51(size: 12)).foregroundStyle(Color(hex: "#9aa3ae"))
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color(hex: "#9aa3ae"))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .menyRad()
            // Uten innlogging (appen på egen hånd) finnes ingen Skjold-tjenester, server eller utlogging.
            if !torden.erLokal { rad("Skjold-tjenestene", "square.grid.3x3.fill") { visApper = true } }
            ForEach([TordenSide.tiDager, .tjueEn, .forhold, .detaljer, .sammenlign, .kart]) { s in
                rad(s.tittel, s.symbol) { side = s }
            }
            rad("Steder: nylige og oversikt", "star") { visSteder = true }
            rad("Stedsark", "info.circle") { visStedsark = true }
            if torden.erLokal {
                rad("Logg inn", "person.crop.circle.badge.checkmark") { torden.tilInnlogging() }
            } else {
                rad("Bytt server", "server.rack") { Task { await torden.byttServer() } }
                rad("Logg ut", "rectangle.portrait.and.arrow.right", farge: Color(hex: "#ff8a80")) { Task { await torden.loggUt() } }
            }
        }
    }

    private func rad(_ tittel: String, _ symbol: String, farge: Color = .white, _ handling: @escaping () -> Void) -> some View {
        Button { Haptics.shared.tap(); handling() } label: {
            HStack(spacing: 12) {
                Image(systemName: symbol).font(.system(size: 15, weight: .semibold)).frame(width: 26)
                Text(tittel).font(.dyn51(size: 15, weight: .medium))
                Spacer(minLength: 0)
            }
            .foregroundStyle(farge)
            .frame(minHeight: 40)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .menyRad()
    }
}

private extension View {
    func menyRad() -> some View {
        self
            .listRowInsets(EdgeInsets(top: 2, leading: 18, bottom: 2, trailing: 18))
            .listRowSeparator(.hidden)
            .listRowBackground(Color.clear)
    }
}

/// En av Tordens egne sider som ark, med himmelen bak og systemets navigasjon (Dagsforløp, MET mot modeller).
struct TordenSideArk: View {
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab
    @Environment(\.dismiss) private var lukk
    let side: TordenSide
    /// Stedet etter synkingen fra værsiden. Velger du et annet sted i Kart, vises det på værsiden.
    @State private var start: String?

    var body: some View {
        NavigationStack(path: sti) {
            innhold
                .navigationTitle(side.tittel)
                .tittelInnebygd()
                .toolbar { lukkeknapp }
                .background { if side != .kart { Himmel(valg: HimmelValg.fra(store.vaer)).bakgrunnForlenget() } }
                .navigationDestination(for: Underside.self) { u in
                    underside(u).background { Himmel(valg: HimmelValg.fra(store.vaer)).bakgrunnForlenget() }
                }
        }
        .task {
            await lab.synkTilTorden()
            start = store.sted.id
        }
        .onChange(of: store.sted.id) { _, ny in
            guard let start, ny != start else { return }
            self.start = ny
            lab.velgFraTorden(store.sted)
        }
        .onDisappear { store.underside = nil }
        .preferredColorScheme(.dark)
        .tint(T.gullLys)
        .overlay(alignment: .top) {
            if let t = store.toast { Toast(tekst: t).padding(.top, 8) }
        }
    }

    private var sti: Binding<[Underside]> {
        Binding(get: { store.underside.map { [$0] } ?? [] }, set: { store.underside = $0.last })
    }

    @ToolbarContentBuilder
    private var lukkeknapp: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button { lukk() } label: { Image(systemName: "xmark") }
                .keyboardShortcut(.cancelAction)
                .accessibilityLabel("Lukk")
        }
    }

    @ViewBuilder
    private var innhold: some View {
        if side == .kart {
            KartView()
        } else if store.vaer == nil, let f = store.feil {
            rull { FeilVisning(tekst: f) { Task { await store.lastVaer() } } }
        } else if store.vaer == nil {
            rull { LasterVisning() }
        } else {
            switch side {
            case .tiDager: rull { TiDagerView() }
            case .tjueEn: rull { TjueEnView() }
            case .forhold: rull { ForholdView() }
            case .detaljer: rull { DetaljerView() }
            case .sammenlign: rull { SammenlignView() }
            case .kart: EmptyView()
            }
        }
    }

    @ViewBuilder
    private func underside(_ u: Underside) -> some View {
        switch u {
        case .dagsforlop(let d): rull(oppdater: false) { DagsforlopView(dato: d) }.navigationTitle("Dagsforløp").tittelInnebygd()
        case .detaljer: rull(oppdater: false) { DetaljerView() }.navigationTitle("Detaljer").tittelInnebygd()
        case .sammenlign: rull(oppdater: false) { SammenlignView() }.navigationTitle("MET mot modeller").tittelInnebygd()
        }
    }

    /// Rullbar side med innholdet midt på (smalere på iPad og Mac), som Tordens sider før.
    private func rull<Innhold: View>(oppdater: Bool = true, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        let sideInnhold = VStack(alignment: .leading, spacing: 18) { innhold() }
        return ScrollView {
            GlassGruppe(avstand: 8) { sideInnhold }
                .padding(.horizontal, 20)
                .padding(.top, 4)
                .padding(.bottom, 24)
                .frame(maxWidth: innholdBredde)
                .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .mykKant()
        .refreshable { if oppdater { await store.lastVaer() } }
    }
}

/// Tordens Steder (søk, Min posisjon, stjerner, nylige og oversikten med de tre neste dagene). Et sted du velger her
/// vises på værsiden.
struct TordenStederArk: View {
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab
    @Environment(\.dismiss) private var lukk
    @State private var start: String?

    var body: some View {
        NavigationStack {
            StederView()
                .navigationTitle("Steder")
                .tittelInnebygd()
                .background { Himmel(valg: HimmelValg.fra(store.vaer)).bakgrunnForlenget() }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button { lukk() } label: { Image(systemName: "xmark") }
                            .keyboardShortcut(.cancelAction)
                            .accessibilityLabel("Lukk")
                    }
                }
        }
        .preferredColorScheme(.dark)
        .tint(T.gullLys)
        .onAppear { start = store.sted.id }
        .onChange(of: store.sted.id) { _, ny in
            guard let start, ny != start else { return }
            lab.velgFraTorden(store.sted)
            lukk()
        }
    }
}
