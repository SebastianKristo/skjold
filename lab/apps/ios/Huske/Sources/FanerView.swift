import SwiftUI

/* ---------------- Skjold Huske: listene som faner (valgfritt, iPhone) ---------------- */
// Slås på i «…» på forsiden eller i Innstillinger → Visning. Øverst står I dag, Flagget og listene dine som faner du
// blar sideveis i, og under står lista som er valgt (samme OppgaveListeView som ellers). Den runde +-knappen og
// verktøylinja er de samme som på forsiden.

struct FanerView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark
    @State private var sti: [HuskeRute] = []
    @State private var valgt: HuskeUtvalg = .smart("na")
    @Namespace private var strek

    private struct Fane: Identifiable {
        let id: HuskeUtvalg
        let navn: String
    }

    private var faner: [Fane] {
        let faste: [Fane] = ["na", "fremover", "merket"].map { Fane(id: .smart($0), navn: HuskeStore.smartNavn($0)) }
        let lister: [Fane] = store.gruppert.flatMap { $0.lister }.map { Fane(id: .liste($0.id), navn: $0.name) }
        return faste + lister
    }

    var body: some View {
        NavigationStack(path: $sti) {
            VStack(spacing: 0) {
                fanelinje
                Divider()
                OppgaveListeView(utvalg: valgt)
                    .id(valgt)
            }
            .navigationTitle("Huske")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItemGroup(placement: HuskePlassering.venstre) {
                    HuskeProfilMeny()
                    Button { ark.appvelger = true } label: { Label("Skjold-tjenestene", systemImage: "square.grid.3x3.fill") }
                }
            }
            .navigationDestination(for: HuskeRute.self) { r in
                switch r {
                case .utvalg(let u): OppgaveListeView(utvalg: u)
                case .sok: SokView()
                }
            }
        }
        .overlay(alignment: .bottomTrailing) { HuskeNyKnapp() }
        .onAppear {
            if let u = store.utvalg, faner.contains(where: { $0.id == u }) { valgt = u }
            store.velg(valgt)
        }
        .onChange(of: valgt) { _, ny in store.velg(ny) }
        .onChange(of: ark.sok) { _, ny in
            if ny {
                sti.append(.sok)
                ark.sok = false
            }
        }
        .onChange(of: store.navigerTil) { _, ny in
            if let u = ny {
                valgt = u
                store.navigerTil = nil
            }
        }
        .sheet(item: Binding(get: { store.valgtOppgave.map { HuskeValgtId(id: $0) } }, set: { store.valgtOppgave = $0?.id })) { v in
            NavigationStack {
                DetaljerView(oppgaveId: v.id) { store.valgtOppgave = nil }
            }
            .presentationDetents([.medium, .large])
            .environment(store)
        }
    }

    private var fanelinje: some View {
        ScrollViewReader { rulle in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: DS.Space.lg) {
                    ForEach(faner) { f in
                        let aktiv = f.id == valgt
                        Button {
                            withAnimation(.snappy(duration: DS.Motion.fast)) { valgt = f.id }
                        } label: {
                            VStack(spacing: 6) {
                                Text(f.navn)
                                    .font(HuskeSkrift.sora(15, .semibold, relativTil: .subheadline))
                                    .foregroundStyle(aktiv ? HuskeFarge.gull : Color.secondary)
                                ZStack {
                                    Capsule().fill(Color.clear).frame(height: 3)
                                    if aktiv {
                                        Capsule().fill(HuskeFarge.gull).frame(height: 3)
                                            .matchedGeometryEffect(id: "strek", in: strek)
                                    }
                                }
                            }
                            .fixedSize()
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .id(f.id)
                        .accessibilityAddTraits(aktiv ? [.isSelected, .isButton] : .isButton)
                    }
                }
                .padding(.horizontal, DS.Space.lg)
                .padding(.top, DS.Space.sm)
            }
            .onChange(of: valgt) { _, ny in withAnimation { rulle.scrollTo(ny, anchor: .center) } }
        }
    }
}
