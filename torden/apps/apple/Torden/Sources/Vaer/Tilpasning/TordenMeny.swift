import SwiftUI
import UIKit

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

/// Tordens egen innstillingsside. Steder velges i hovedlista; alle de øvrige
/// handlingene fra den gamle, kopierte Steder-menyen er tilgjengelige her.
#if targetEnvironment(macCatalyst)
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
        case profil, enheter, stedsark, historikk, side(TordenSide)

        var id: String {
            switch self {
            case .profil: return "profil"
            case .enheter: return "enheter"
            case .stedsark: return "stedsark"
            case .historikk: return "historikk"
            case .side(let s): return s.id
            }
        }
    }

    private var kolonner: [GridItem] {
        tekststorrelse.isAccessibilitySize
            ? [GridItem(.flexible())]
            : [GridItem(.adaptive(minimum: 146), spacing: 10)]
    }

    var body: some View {
        VStack(spacing: 0) {
            hode
                .padding(.horizontal, 20)
                .padding(.top, 16).padding(.bottom, 14)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    profilkort
                    seksjon("Visning") {
                        rad("Enheter", ikon: "chart.bar", farge: T.regn) { rute = .enheter }
                        skille
                        rad("Varsler", ikon: "bell.badge", farge: T.kald) {
                            lab.openLink(UIApplication.openNotificationSettingsURLString)
                        }
                    }
                    VStack(alignment: .leading, spacing: 10) {
                        seksjonstittel("Værverktøy")
                        LazyVGrid(columns: kolonner, spacing: 10) {
                            ForEach([TordenSide.tiDager, .tjueEn, .forhold, .detaljer, .sammenlign, .kart]) { s in
                                vaerkort(s)
                            }
                        }
                    }
                    seksjon("Stedsinformasjon") {
                        rad("Nylige steder og oversikt", ikon: "star", farge: T.kald) { rute = .historikk }
                        skille
                        rad("Stedsark", ikon: "info.circle", farge: T.regn) { rute = .stedsark }
                    }
                    seksjon("Konto") {
                        if torden.erLokal {
                            rad("Logg inn med Skjold", ikon: "person.crop.circle.badge.checkmark", farge: T.gullLys) {
                                lukk()
                                torden.tilInnlogging()
                            }
                        } else {
                            rad("Bytt server", ikon: "server.rack", farge: T.kald) { visServerbytte = true }
                            skille
                            rad("Logg ut", ikon: "rectangle.portrait.and.arrow.right", farge: T.rod) { visUtlogging = true }
                        }
                    }
                    Text("Værdata fra MET Norway (CC BY 4.0) og Open-Meteo. Stedssøk via Kartverket og Open-Meteo. Kart fra Apple Kart.")
                        .font(S.sora(12)).foregroundStyle(T.dempet)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 20).padding(.bottom, 28)
                .frame(maxWidth: 680)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .background { T.vaerPanelBakgrunn.ignoresSafeArea() }
        .foregroundStyle(T.tekst)
        .preferredColorScheme(.dark)
        .tordenArkBakgrunn(T.vaerPanelBunn)
        .sheet(item: $rute) { ny in
            ruteVisning(ny).environment(torden).environment(lab)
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

    private var hode: some View {
        HStack(spacing: 12) {
            Text("Innstillinger")
                .font(S.sora(28, .semibold, .largeTitle))
                .accessibilityAddTraits(.isHeader)
                .lineLimit(1).minimumScaleFactor(0.65)
            Spacer(minLength: 4)
            if !torden.erLokal {
                TVGlassKnapp(ikon: "square.grid.3x3.fill", navn: "Skjold-tjenestene", storrelse: 44) {
                    visApper = true
                }
                .popover(isPresented: $visApper, attachmentAnchor: .rect(.bounds), arrowEdge: .top) {
                    AppvelgerView()
                        .environment(torden)
                        .task { await torden.hentApps() }
                        .frame(idealWidth: 390, idealHeight: 540)
                }
            }
            TVLukkKnapp { lukk() }
        }
        .frame(maxWidth: 680)
        .frame(maxWidth: .infinity)
    }

    private var profilkort: some View {
        Button {
            Haptics.shared.tap()
            rute = .profil
        } label: {
            HStack(spacing: 14) {
                Avatar(bruker: torden.bruker, storrelse: 54)
                VStack(alignment: .leading, spacing: 5) {
                    Text(torden.erLokal ? "Lokal bruk" : (torden.bruker?.visningsnavn ?? "Profil"))
                        .font(S.sora(18, .semibold))
                        .fixedSize(horizontal: false, vertical: true)
                    Text(torden.erLokal ? "Været uten konto" : "Profil og innstillinger")
                        .font(S.sora(13)).foregroundStyle(T.dempet)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold)).foregroundStyle(T.dempet)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(T.vaerPanelTopp, in: RoundedRectangle(cornerRadius: 22))
            .overlay {
                RoundedRectangle(cornerRadius: 22).strokeBorder(T.gull.opacity(0.25), lineWidth: 1)
            }
            .contentShape(RoundedRectangle(cornerRadius: 22))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }

    private func seksjonstittel(_ tekst: String) -> some View {
        Text(tekst).font(S.sora(15, .semibold)).foregroundStyle(T.dempet)
            .accessibilityAddTraits(.isHeader)
    }

    private func seksjon<Innhold: View>(_ tittel: String, @ViewBuilder innhold: () -> Innhold) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            seksjonstittel(tittel)
            VStack(spacing: 0, content: innhold)
                .background(T.vaerPanelTopp.opacity(0.8), in: RoundedRectangle(cornerRadius: 22))
        }
    }

    private var skille: some View {
        Rectangle().fill(T.linje).frame(height: 1).padding(.leading, 60).padding(.trailing, 16)
    }

    private func rad(_ navn: String, ikon: String, farge: Color, handling: @escaping () -> Void) -> some View {
        Button {
            Haptics.shared.tap()
            handling()
        } label: {
            HStack(spacing: 12) {
                Image(systemName: ikon)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(farge)
                    .frame(width: 32, height: 32)
                    .background(farge.opacity(0.13), in: RoundedRectangle(cornerRadius: 10))
                    .accessibilityHidden(true)
                Text(navn).font(S.sora(15, .medium))
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold)).foregroundStyle(T.svak)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16).padding(.vertical, 11)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func vaerkort(_ s: TordenSide) -> some View {
        Button {
            Haptics.shared.tap()
            rute = .side(s)
        } label: {
            VStack(alignment: .leading, spacing: 11) {
                Image(systemName: s.symbol)
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(T.regn)
                    .accessibilityHidden(true)
                Text(s.tittel).font(S.sora(15, .semibold))
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 87, alignment: .topLeading)
            .background(T.vaerPanelTopp.opacity(0.8), in: RoundedRectangle(cornerRadius: 19))
            .contentShape(RoundedRectangle(cornerRadius: 19))
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func ruteVisning(_ rute: Rute) -> some View {
        switch rute {
        case .profil: ProfilView()
        case .enheter: TVEnheterArk()
        case .stedsark: StedsarkView().task { await lab.synkTilTorden() }
        case .historikk: TordenStederArk()
        case .side(let s): TordenSideArk(side: s)
        }
    }
}

#endif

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
