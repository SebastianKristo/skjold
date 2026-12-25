import SwiftUI

/// Oppsettet de fire hovedsidene deler: blått felt øverst, tittel til venstre og innstillinger i hjørnet.
struct Hovedside<Knapper: View>: ViewModifier {
    let tittel: String
    @ViewBuilder let knapper: Knapper
    @Environment(Navigasjon.self) private var nav
    @Environment(\.colorScheme) private var modus

    func body(content: Content) -> some View {
        content
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .contentMargins(.bottom, 100, for: .scrollContent)
            .background {
                VStack(spacing: 0) {
                    Farge.hode.frame(height: 150)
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
                    Button("Innstillinger", systemImage: "gearshape") { nav.gaa(.innstillinger) }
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
    @ViewBuilder let innhold: Innhold

    var body: some View {
        innhold
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 22)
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
