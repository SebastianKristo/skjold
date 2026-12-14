import SwiftUI

/* ---------------- Skjold Torden: skallet ---------------- */
// Øverst: glasskapsler med stjerne (Mine steder), stedsvelgeren og til høyre appvelgeren (3 × 3) og profilen.
// Nederst: Nå / 10 dager / 21 dager (på Varsel), fanelinja Varsel / Forhold / Kart og en egen rund søkeknapp.
// Undersidene (Dagsforløp, Detaljer, Sammenlign) har tilbakeknapp og beholder fanelinja.

struct HovedView: View {
    @Environment(TordenStore.self) private var store
    @State private var visAppvelger = false
    @State private var visProfil = false
    @State private var visStedsark = false
    @State private var visForhandsvis = false
    /// «Forhåndsvis vær»: viser himmelen for en valgt værtype i stedet for været nå.
    @State private var forhandsvis: VaerForhandsvisning?
    @Namespace private var glassNS
    @Namespace private var faneNS

    /// Kp nå (fra Forhold), så himmelen kan vise nordlys.
    private var kpNa: Double? {
        let naa = Date().timeIntervalSince1970 * 1000
        let p = store.forhold?.nordlys?.perioder ?? []
        return p.last(where: { $0.tid <= naa })?.kp ?? p.first?.kp
    }

    var body: some View {
        @Bindable var store = store
        ZStack(alignment: .top) {
            Himmel(valg: forhandsvis?.valg ?? HimmelValg.fra(store.vaer, kp: kpNa))
                .bakgrunnForlenget()

            innhold
                .frame(maxWidth: .infinity, maxHeight: .infinity)

            if let t = store.toast {
                Toast(tekst: t).padding(.top, 70).zIndex(2)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { bunn }
        .animation(.easeInOut(duration: 0.25), value: store.toast)
        .sheet(isPresented: $visAppvelger) { AppvelgerView() }
        .sheet(isPresented: $visProfil) { ProfilView() }
        .sheet(isPresented: $visStedsark) { StedsarkView() }
        .sheet(isPresented: $visForhandsvis) { ForhandsvisVaerView(valg: $forhandsvis) }
        .animation(.spring(response: 0.4, dampingFraction: 0.85), value: forhandsvis)
        .preferredColorScheme(.dark)
        .tint(T.gullLys)
    }

    @ViewBuilder
    private var innhold: some View {
        if let u = store.underside {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    switch u {
                    case .dagsforlop(let d): DagsforlopView(dato: d)
                    case .detaljer: DetaljerView()
                    case .sammenlign: SammenlignView()
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 24)
                .frame(maxWidth: innholdBredde)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
            .mykKant()
            .transition(.move(edge: .trailing).combined(with: .opacity))
        } else {
            switch store.fane {
            case .kart:
                KartView()
                    .safeAreaInset(edge: .top, spacing: 0) { topp.padding(.horizontal, 16).padding(.bottom, 8) }
            case .steder:
                StederView()
            case .varsel, .forhold:
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        topp
                        if store.vaer == nil, store.laster {
                            LasterVisning()
                        } else if store.vaer == nil, let f = store.feil {
                            FeilVisning(tekst: f) { Task { await store.lastVaer() } }
                        } else if store.fane == .forhold {
                            ForholdView()
                        } else {
                            switch store.visning {
                            case .na: NaView()
                            case .tiDager: TiDagerView()
                            case .tjueEn: TjueEnView()
                            }
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 8)
                    .padding(.bottom, 24)
                    .frame(maxWidth: innholdBredde)
                    .frame(maxWidth: .infinity)
                }
                .scrollIndicators(.hidden)
                .mykKant()
                .refreshable { await store.lastVaer() }
            }
        }
    }

    // ── toppen ──────────────────────────────────────────────────────────────

    private var topp: some View {
        GlassGruppe(avstand: 10) {
            HStack(spacing: 10) {
                GlassRund(symbol: store.erFavoritt ? "star.fill" : "star", storrelse: 50, farge: store.erFavoritt ? T.gullLys : T.tekst,
                          etikett: store.erFavoritt ? "Fjern fra Mine steder" : "Legg til i Mine steder") {
                    Task { await store.byttFavoritt() }
                }
                .glassID("stjerne", i: glassNS)

                Button { store.fane = .steder; store.underside = nil } label: {
                    HStack(spacing: 10) {
                        Image(systemName: store.minPosisjon?.id == store.sted.id ? "location.fill" : "location")
                            .font(.system(size: 17, weight: .semibold))
                        Text(store.sted.navn).font(S.sora(19, .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                        Image(systemName: "chevron.down").font(.system(size: 13, weight: .bold))
                    }
                    .foregroundStyle(T.tekst)
                    .padding(.horizontal, 16)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .glass(Capsule(), tonet: Color(hex: 0x2B3CA8).opacity(0.25), interaktiv: true)
                .glassID("sted", i: glassNS)
                .contextMenu {
                    Button { visStedsark = true } label: { Label("Stedsark", systemImage: "info.circle") }
                    Button { store.underside = .sammenlign } label: { Label("Sammenlign modellene", systemImage: "chart.bar.xaxis") }
                }
                .accessibilityLabel("Sted: \(store.sted.navn). Bytt sted")

                GlassRund(symbol: "square.grid.3x3.fill", storrelse: 50, etikett: "Skjold-tjenestene") { visAppvelger = true }
                    .glassID("apper", i: glassNS)

                Menu {
                    Section(store.bruker?.visningsnavn ?? "") {
                        Button { visStedsark = true } label: { Label("Stedsark", systemImage: "info.circle") }
                        Button { store.underside = .detaljer } label: { Label("Detaljer", systemImage: "gauge.with.dots.needle.33percent") }
                        Button { store.underside = .sammenlign } label: { Label("Sammenlign modellene", systemImage: "chart.bar.xaxis") }
                        Button { visProfil = true } label: { Label("Profil og innstillinger", systemImage: "person.crop.circle") }
                    }
                    Section("For utviklere") {
                        Button { visForhandsvis = true } label: { Label("Forhåndsvis vær", systemImage: "cloud.sun.rain") }
                    }
                    Button(role: .destructive) { Task { await store.loggUt() } } label: { Label("Logg ut", systemImage: "rectangle.portrait.and.arrow.right") }
                } label: {
                    Avatar(bruker: store.bruker, storrelse: 36)
                        .frame(width: 50, height: 50)
                        .contentShape(Circle())
                }
                .menuStyle(.button)
                .buttonStyle(.plain)
                .menuIndicator(.hidden)
                .glass(Circle(), interaktiv: true)
                .glassID("profil", i: glassNS)
                .accessibilityLabel("Profil og meny")
            }
        }
    }

    /// Brikken øverst mens «Forhåndsvis vær» er på: navnet på værtypen, bytt og avslutt.
    private func forhandsvisBrikke(_ f: VaerForhandsvisning) -> some View {
        GlassGruppe(avstand: 8) {
            HStack(spacing: 8) {
                GlassRund(symbol: "chevron.left", storrelse: 40, etikett: "Forrige værtype") { forhandsvis = f.bladd(-1) }
                Button { visForhandsvis = true } label: {
                    HStack(spacing: 8) {
                        VaerSymbol(kode: f.kode, storrelse: 24, animert: true)
                        Text(f.navn).font(S.sora(14, .semibold)).foregroundStyle(T.tekst).lineLimit(1)
                    }
                    .padding(.leading, 10).padding(.trailing, 14).frame(height: 40)
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .glass(Capsule(), tonet: T.gull.opacity(0.22), interaktiv: true)
                .accessibilityLabel("Forhåndsviser \(f.navn). Bytt værtype")
                GlassRund(symbol: "chevron.right", storrelse: 40, etikett: "Neste værtype") { forhandsvis = f.bladd(1) }

                Button { forhandsvis = nil } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).foregroundStyle(T.tekst)
                        .frame(width: 40, height: 40).contentShape(Circle())
                }
                .buttonStyle(.plain)
                .glass(Circle(), interaktiv: true)
                .accessibilityLabel("Avslutt forhåndsvisningen")
            }
        }
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }

    // ── bunnen ──────────────────────────────────────────────────────────────

    private var bunn: some View {
        @Bindable var store = store
        // Segmentet, fanelinja og søkeknappen står i én glassgruppe, så segmentet smelter inn og ut av fanelinja
        // når du bytter fane, og markeringen flyter mellom fanene.
        return GlassGruppe(avstand: 14) {
            VStack(spacing: 12) {
                if let f = forhandsvis { forhandsvisBrikke(f) }
                if store.fane == .varsel, store.underside == nil {
                    Segment(valg: $store.visning, alternativer: Visning.allCases.map { ($0, $0.tittel) }, hoyde: 54)
                        .glassID("segment", i: glassNS)
                        .transition(.opacity.combined(with: .scale(scale: 0.92, anchor: .bottom)))
                }
                HStack(spacing: 14) {
                    GlassGruppe(avstand: 0) {
                        HStack(spacing: 0) {
                            ForEach([Fane.varsel, .forhold, .kart]) { f in
                                faneKnapp(f)
                            }
                        }
                    }
                    .padding(6)
                    .glass(Capsule(), tonet: Color(hex: 0x2B3CA8).opacity(0.22))
                    .glassID("faner", i: glassNS)

                    Button { velg(.steder) } label: {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 22, weight: .semibold))
                            .foregroundStyle(store.fane == .steder ? Color(hex: 0x8FB4FF) : T.tekst)
                            .frame(width: 66, height: 66)
                            .contentShape(Circle())
                    }
                    .buttonStyle(.plain)
                    .glass(Circle(), tonet: store.fane == .steder ? Color(hex: 0x2B3CA8).opacity(0.35) : nil, interaktiv: true)
                    .glassID("sok", i: glassNS)
                    .keyboardShortcut("f", modifiers: .command)
                    .accessibilityLabel("Søk etter sted")
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 6)
        .padding(.top, 6)
        .frame(maxWidth: innholdBredde)
        .frame(maxWidth: .infinity)
    }

    private func faneKnapp(_ f: Fane) -> some View {
        let valgt = store.fane == f && store.underside == nil || (store.underside != nil && f == .varsel && store.fane == .varsel)
        return Button { velg(f) } label: {
            VStack(spacing: 3) {
                Image(systemName: f.symbol).font(.system(size: 19, weight: .semibold))
                    .symbolEffect(.bounce, value: valgt)
                Text(f.tittel).font(S.sora(13, .semibold))
            }
            .foregroundStyle(valgt ? Color(hex: 0x8FB4FF) : T.tekst)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background { if valgt { ValgtMarkering(form: Capsule(), navnerom: faneNS, id: "fane") } }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }

    private func velg(_ f: Fane) {
        withAnimation(.spring(response: 0.38, dampingFraction: 0.82)) {
            store.underside = nil
            store.fane = f
        }
    }
}
