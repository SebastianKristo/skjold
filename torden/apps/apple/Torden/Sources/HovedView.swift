import SwiftUI

/* ---------------- Skjold Torden: skallet ---------------- */
// Systemets komponenter, slik Apple beskriver Liquid Glass:
// - Fanelinja er systemets TabView med Tab-elementer: Varsel, Forhold, Kart og Søk (Tab med rollen .search, den runde
//   knappen til høyre). På iOS 26 krymper den når du blar nedover, og Nå / 10 dager / 21 dager ligger over den som
//   tilbehør (tabViewBottomAccessory). På iPad og Mac kan fanene bli et sidepanel.
// - Hver fane har sin egen NavigationStack. Toppknappene (stjerne, stedsvelger, Skjold-tjenestene og profilmenyen) er
//   ToolbarItem-er, så systemet gir dem glass. Undersidene (Dagsforløp, Detaljer, MET mot modeller) legges på stakken
//   med systemets tilbakeknapp.
// - Himmelen ligger bak alt. Egne glassflater bare på kortene over himmelen (Tema.swift).

struct HovedView: View {
    @Environment(TordenStore.self) private var store
    @State private var visAppvelger = false
    @State private var visProfil = false
    @State private var visStedsark = false
    @State private var visForhandsvis = false
    @State private var visSteder = false
    /// «Forhåndsvis vær»: viser himmelen for en valgt værtype i stedet for været nå.
    @State private var forhandsvis: VaerForhandsvisning?

    /// Kp nå (fra Forhold), så himmelen kan vise nordlys.
    private var kpNa: Double? {
        let naa = Date().timeIntervalSince1970 * 1000
        let p = store.forhold?.nordlys?.perioder ?? []
        return p.last(where: { $0.tid <= naa })?.kp ?? p.first?.kp
    }

    private var himmelValg: HimmelValg { forhandsvis?.valg ?? HimmelValg.fra(store.vaer, kp: kpNa) }

    var body: some View {
        faner
            .overlay(alignment: .top) {
                if let t = store.toast { Toast(tekst: t).padding(.top, 8).zIndex(2) }
            }
            .animation(.easeInOut(duration: 0.25), value: store.toast)
            .animation(.spring(response: 0.4, dampingFraction: 0.85), value: forhandsvis)
            .sheet(isPresented: $visAppvelger) { AppvelgerView() }
            .sheet(isPresented: $visProfil) { ProfilView() }
            .sheet(isPresented: $visStedsark) { StedsarkView() }
            .sheet(isPresented: $visForhandsvis) { ForhandsvisVaerView(valg: $forhandsvis) }
            .sheet(isPresented: $visSteder) { MineStederArk() }
            .onChange(of: store.sted.id) { _, _ in visSteder = false }
            .onChange(of: store.fane) { _, _ in store.underside = nil }
            .preferredColorScheme(.dark)
            .tint(T.gullLys)
    }

    // ── fanene ──────────────────────────────────────────────────────────────

    private var faner: some View {
        @Bindable var store = store
        return TabView(selection: $store.fane) {
            Tab(Fane.varsel.tittel, systemImage: Fane.varsel.symbol, value: Fane.varsel) {
                stabel(.varsel) {
                    varsel
                        // Værsiden: runde glassknapper nederst for kartet og Steder (som i Skjoldlab-appen).
                        .overlay(alignment: .bottom) {
                            if store.visning == .na, store.vaerside != nil { VaersideKnapper() }
                        }
                }
            }
            Tab(Fane.forhold.tittel, systemImage: Fane.forhold.symbol, value: Fane.forhold) {
                stabel(.forhold) { forholdSide }
            }
            Tab(Fane.kart.tittel, systemImage: Fane.kart.symbol, value: Fane.kart) {
                stabel(.kart, himmel: false) { KartView() }
            }
            // Søk som egen fane med rollen .search: den runde knappen til høyre i fanelinja (iOS 26).
            Tab(value: Fane.steder, role: .search) {
                NavigationStack {
                    StederView()
                        .navigationTitle("Søk")
                        .tittelInnebygd()
                        .background { Himmel(valg: himmelValg).bakgrunnForlenget() }
                }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        .fanelinjeMedTilbehor { tilbehor }
    }

    /// NavigationStack for én fane: toppknappene som ToolbarItem-er, undersidene som navigationDestination.
    private func stabel<Innhold: View>(_ fane: Fane, himmel: Bool = true, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        NavigationStack(path: sti(fane)) {
            innhold()
                .navigationTitle(fane.tittel)
                .tittelInnebygd()
                .toolbar { topplinje }
                .safeAreaInset(edge: .bottom, spacing: 0) { bunnInnfelt(fane) }
                .background { if himmel { Himmel(valg: himmelValg).bakgrunnForlenget() } }
                .navigationDestination(for: Underside.self) { u in
                    underside(u)
                        .background { Himmel(valg: himmelValg).bakgrunnForlenget() }
                }
        }
    }

    /// Stien til fanen er undersiden i `store`, men bare for fanen du står i.
    private func sti(_ fane: Fane) -> Binding<[Underside]> {
        Binding(
            get: { store.fane == fane ? (store.underside.map { [$0] } ?? []) : [] },
            set: { ny in if store.fane == fane { store.underside = ny.last } }
        )
    }

    // ── innholdet ───────────────────────────────────────────────────────────

    private var varsel: some View {
        side {
            if store.vaer == nil, store.laster {
                LasterVisning()
            } else if store.vaer == nil, let f = store.feil {
                FeilVisning(tekst: f) { Task { await store.lastVaer() } }
            } else {
                switch store.visning {
                case .na: VaersideView()
                case .tiDager: TiDagerView()
                case .tjueEn: TjueEnView()
                }
            }
        }
    }

    private var forholdSide: some View {
        side {
            if store.vaer == nil, store.laster {
                LasterVisning()
            } else if store.vaer == nil, let f = store.feil {
                FeilVisning(tekst: f) { Task { await store.lastVaer() } }
            } else {
                ForholdView()
            }
        }
    }

    @ViewBuilder
    private func underside(_ u: Underside) -> some View {
        switch u {
        case .dagsforlop(let d):
            side(oppdater: false) { DagsforlopView(dato: d) }.navigationTitle("Dagsforløp").tittelInnebygd()
        case .detaljer:
            side(oppdater: false) { DetaljerView() }.navigationTitle("Detaljer").tittelInnebygd()
        case .sammenlign:
            side(oppdater: false) { SammenlignView() }.navigationTitle("MET mot modeller").tittelInnebygd()
        }
    }

    /// Rullbar side med innholdet midt på (smalere på iPad og Mac). Kortene står i én GlassEffectContainer.
    private func side<Innhold: View>(oppdater: Bool = true, @ViewBuilder _ innhold: () -> Innhold) -> some View {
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

    // ── toppknappene ────────────────────────────────────────────────────────

    @ToolbarContentBuilder
    private var topplinje: some ToolbarContent {
        ToolbarItem(placement: .navigation) {
            Button { Task { await store.byttFavoritt() } } label: {
                Image(systemName: store.erFavoritt ? "star.fill" : "star")
                    .foregroundStyle(store.erFavoritt ? T.gullLys : T.tekst)
                    .contentTransition(.symbolEffect(.replace))
            }
            .accessibilityLabel(store.erFavoritt ? "Fjern fra Mine steder" : "Legg til i Mine steder")
        }
        ToolbarItem(placement: .principal) {
            Button { visSteder = true } label: {
                HStack(spacing: 8) {
                    Image(systemName: store.minPosisjon?.id == store.sted.id ? "location.fill" : "location")
                        .font(.system(size: 15, weight: .semibold))
                    Text(store.sted.navn).font(S.sora(17, .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                    Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold))
                }
                .foregroundStyle(T.tekst)
                .padding(.horizontal, 6)
            }
            .contextMenu {
                Button { visStedsark = true } label: { Label("Stedsark", systemImage: "info.circle") }
                Button { store.underside = .sammenlign } label: { Label("MET mot modeller", systemImage: "chart.bar.xaxis") }
            }
            .accessibilityLabel("Sted: \(store.sted.navn). Mine steder")
        }
        ToolbarItemGroup(placement: .primaryAction) {
            Button { visAppvelger = true } label: { Image(systemName: "square.grid.3x3.fill") }
                .accessibilityLabel("Skjold-tjenestene")
            Menu {
                Section(store.bruker?.visningsnavn ?? "") {
                    Button { visSteder = true } label: { Label("Mine steder", systemImage: "star") }
                    Button { visStedsark = true } label: { Label("Stedsark", systemImage: "info.circle") }
                    Button { store.underside = .detaljer } label: { Label("Detaljer", systemImage: "gauge.with.dots.needle.33percent") }
                    Button { store.underside = .sammenlign } label: { Label("MET mot modeller", systemImage: "chart.bar.xaxis") }
                    Button { visProfil = true } label: { Label("Profil og innstillinger", systemImage: "person.crop.circle") }
                }
                Section("For utviklere") {
                    Button { visForhandsvis = true } label: { Label("Forhåndsvis vær", systemImage: "cloud.sun.rain") }
                }
                Button(role: .destructive) { Task { await store.loggUt() } } label: { Label("Logg ut", systemImage: "rectangle.portrait.and.arrow.right") }
            } label: {
                Avatar(bruker: store.bruker, storrelse: 28)
            }
            .menuIndicator(.hidden)
            .accessibilityLabel("Profil og meny")
        }
    }

    // ── bunnen ──────────────────────────────────────────────────────────────

    /// Tilbehøret over fanelinja (iOS 26): Nå / 10 dager / 21 dager på Varsel, ellers stedet og temperaturen nå
    /// (trykk for å gå til varselet).
    @ViewBuilder
    private var tilbehor: some View {
        if store.fane == .varsel {
            visningsvalg.padding(.horizontal, 10)
        } else {
            Button { store.fane = .varsel } label: {
                HStack(spacing: 10) {
                    VaerSymbol(kode: store.vaer?.na?.symbol, storrelse: 26)
                    Text(store.sted.navn).font(S.sora(15, .semibold)).lineLimit(1)
                    Spacer(minLength: 6)
                    Text(F.grad(store.vaer?.na?.temp)).font(S.sora(17, .semibold)).monospacedDigit()
                }
                .foregroundStyle(T.tekst)
                .padding(.horizontal, 16)
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(store.sted.navn), \(F.grad(store.vaer?.na?.temp)). Gå til varselet")
        }
    }

    private var visningsvalg: some View {
        @Bindable var store = store
        return Segmentvalg(tittel: "Visning", valg: $store.visning, alternativer: Visning.allCases.map { ($0, $0.tittel) })
    }

    /// Over fanelinja: brikken for «Forhåndsvis vær», og (der systemet ikke har tilbehør) Nå / 10 dager / 21 dager.
    @ViewBuilder
    private func bunnInnfelt(_ fane: Fane) -> some View {
        let visValg = fane == .varsel && !Systemet.harFaneTilbehor
        if forhandsvis != nil || visValg {
            VStack(spacing: 10) {
                if let f = forhandsvis, fane != .kart { forhandsvisBrikke(f) }
                if visValg {
                    visningsvalg
                        .padding(6)
                        .glass(Capsule())
                        .frame(maxWidth: 460)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
        }
    }

    /// Brikken mens «Forhåndsvis vær» er på: navnet på værtypen, forrige og neste, og avslutt.
    private func forhandsvisBrikke(_ f: VaerForhandsvisning) -> some View {
        GlassGruppe(avstand: 8) {
            HStack(spacing: 8) {
                GlassRund(symbol: "chevron.left", storrelse: 44, etikett: "Forrige værtype") { forhandsvis = f.bladd(-1) }
                Button { visForhandsvis = true } label: {
                    HStack(spacing: 8) {
                        VaerSymbol(kode: f.kode, storrelse: 22, animert: true)
                        Text(f.navn).font(S.sora(14, .semibold)).foregroundStyle(T.tekst).lineLimit(1)
                    }
                }
                .glassKnapp()
                .accessibilityLabel("Forhåndsviser \(f.navn). Bytt værtype")
                GlassRund(symbol: "chevron.right", storrelse: 44, etikett: "Neste værtype") { forhandsvis = f.bladd(1) }
                GlassRund(symbol: "xmark", storrelse: 44, etikett: "Avslutt forhåndsvisningen") { forhandsvis = nil }
            }
        }
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}

/// Mine steder som ark (fra stedsvelgeren øverst): søk, Min posisjon, stjerne og de tre neste dagene.
struct MineStederArk: View {
    @Environment(\.dismiss) private var lukk

    var body: some View {
        NavigationStack {
            StederView()
                .navigationTitle("Mine steder")
                .tittelInnebygd()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button { lukk() } label: { Image(systemName: "xmark") }
                            .keyboardShortcut(.cancelAction)
                            .accessibilityLabel("Lukk")
                    }
                }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 600)
        #endif
    }
}

/// Hva systemet har av Liquid Glass-komponenter.
enum Systemet {
    /// Liquid Glass (glassEffect, glassknapper og glassark) finnes fra iOS, iPadOS og macOS 26.
    static var harGlass: Bool {
        if #available(iOS 26.0, macOS 26.0, *) { return true }
        return false
    }

    /// Tilbehøret over fanelinja (tabViewBottomAccessory) finnes fra iOS 26.
    static var harFaneTilbehor: Bool {
        #if os(iOS)
        if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }
}

extension View {
    /// iOS 26: fanelinja krymper når du blar nedover, og tilbehøret står over den. Ellers som før.
    @ViewBuilder
    func fanelinjeMedTilbehor<Tilbehor: View>(@ViewBuilder _ tilbehor: () -> Tilbehor) -> some View {
        #if os(iOS)
        if #available(iOS 26.0, *) {
            let innhold = tilbehor()
            self
                .tabBarMinimizeBehavior(.onScrollDown)
                .tabViewBottomAccessory { innhold }
        } else {
            self
        }
        #else
        self
        #endif
    }

    /// Liten tittel i navigasjonslinja (stedsvelgeren står i midten), og gjennomsiktig linje over himmelen.
    @ViewBuilder
    func tittelInnebygd() -> some View {
        #if os(iOS)
        self
            .toolbarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
        #else
        self
        #endif
    }
}
