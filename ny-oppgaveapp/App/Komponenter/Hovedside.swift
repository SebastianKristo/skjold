import SwiftUI

private extension EnvironmentValues {
    @Entry var hodestrekk: CGFloat = 0
}

/// Oppsettet de fire hovedsidene deler: blått felt øverst, tittel til venstre og profil i hjørnet.
struct Hovedside<Knapper: View>: ViewModifier {
    @State private var drag: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var ro
    let tittel: String
    @ViewBuilder let knapper: Knapper
    @Environment(Navigasjon.self) private var nav
    @Environment(\.colorScheme) private var modus

    func body(content: Content) -> some View {
        content
            .listStyle(.plain)
            .modifier(OppfriskListe())
            .onScrollGeometryChange(for: CGFloat.self) { g in
                max(0, -g.contentOffset.y - g.contentInsets.top).rounded()
            } action: { _, verdi in
                drag = verdi
            }
            .environment(\.hodestrekk, ro ? 0 : 38 * drag / (100 + drag))
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .contentMargins(.bottom, 100, for: .scrollContent)
            .background {
                VStack(spacing: 0) {
                    Farge.hode.frame(height: 150 + drag)
                    Farge.bakgrunn
                }
                .ignoresSafeArea()
            }
            .navigationTitle(tittel)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Text(tittel).font(.snart(26, .fet, .title2)).foregroundStyle(.white).fixedSize()
                        .accessibilityAddTraits(.isHeader)
                }
                .sharedBackgroundVisibility(.hidden)
                ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    knapper
                    Button("Profil og innstillinger", systemImage: "person") { nav.gaa(.innstillinger) }
                        .accessibilityIdentifier("innstillinger")
                }
            }
            .toolbarBackground(Farge.linjehode(modus), for: .navigationBar)
            .toolbarBackgroundVisibility(.visible, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
    }
}

extension View {
    func hovedside(_ tittel: String, @ViewBuilder knapper: () -> some View) -> some View {
        modifier(Hovedside(tittel: tittel, knapper: knapper))
    }

    func hovedside(_ tittel: String) -> some View { hovedside(tittel) { EmptyView() } }

    /// Vanlig rad i en rullbar side, uten systemets bakgrunn og linjer.
    func siderad(topp: CGFloat = 0, bunn: CGFloat = 0) -> some View {
        listRowInsets(EdgeInsets(top: topp, leading: 18, bottom: bunn, trailing: 18))
            .listRowSeparator(.hidden)
            .listRowBackground(Farge.bakgrunn)
    }
}

/// Det blå hodet. Rad i listen, så det ruller med innholdet.
struct Hode<Innhold: View>: View {
    @Environment(\.hodestrekk) private var strekk
    @ViewBuilder let innhold: Innhold

    var body: some View {
        innhold
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 22 + strekk)
            .listRowInsets(EdgeInsets())
            .listRowSeparator(.hidden)
            .listRowBackground(
                ZStack {
                    Farge.bakgrunn
                    UnevenRoundedRectangle(bottomLeadingRadius: 34, bottomTrailingRadius: 34).fill(Farge.hode)
                }
            )
    }
}

struct OppfriskListe: ViewModifier {
    @State private var strekk: CGFloat = 0
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger

    func body(content: Content) -> some View {
        content
            .scrollIndicators(.hidden)
            .onScrollPhaseChange { _, fase in
                if fase == .interacting, nav.aapenSveip != nil { nav.aapenSveip = nil }
                // Strekk nedover henter på nytt. Feltet øverst strekker seg, uten tekst eller hjul.
                if fase == .decelerating || fase == .animating, strekk > 90 { strekk = 0; Task { await oppdater() } }
            }
            .onScrollGeometryChange(for: CGFloat.self) { max(0, -$0.contentOffset.y - $0.contentInsets.top).rounded() } action: { _, ny in
                strekk = ny == 0 ? 0 : max(strekk, ny)
            }
            .accessibilityAction(named: "Oppdater") { Task { await oppdater() } }
    }

    @MainActor private func oppdater() async {
        nav.idag = .idag
        handlinger.hentFraWidget()
        await Varsler.delt.oppdaterStatus()
        await handlinger.synk?.naa()
    }
}
