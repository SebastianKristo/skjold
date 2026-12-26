import SwiftUI

/// Det synken ikke kan avgjøre selv: to ulike endringer, noe som er slettet av andre, eller en endring serveren ikke godtok.
struct Sakvisning: View {
    let slag: Slag
    let id: String
    @Environment(Handlinger.self) private var handlinger

    var body: some View {
        if let synk = handlinger.synk, let sak = synk.sak(slag, id) {
            VStack(alignment: .leading, spacing: 10) {
                switch sak {
                case .konflikt(let felt):
                    tittel("Endret to steder")
                    let lister = (try? handlinger.kontekst.fetch(.init(sortBy: [SortDescriptor(\Liste.rekkefoelge)]))) ?? []
                    ForEach(felt.keys.sorted(), id: \.self) { n in
                        if let k = felt[n] {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(Feltkart.navn(n)).font(.snart(15, .fet, .subheadline))
                                Text("Vises nå: \(Feltkart.vis(n, k.theirs, lister: lister))")
                                Text("Fra telefonen: \(Feltkart.vis(n, k.mine, lister: lister))").foregroundStyle(Farge.dempet)
                            }
                            .font(.under)
                        }
                    }
                    knapper("Bruk min", "Behold det som vises") { try synk.brukMin(slag, id) } andre: { try synk.brukServerens(slag, id) }
                case .slettetAvAndre:
                    tittel(slag == .list ? "Listen er slettet av andre" : "Oppgaven er slettet av andre")
                    knapper("Behold den", "Slett her også") { try synk.behold(slag, id) } andre: { try synk.slettOgsaaHer(slag, id) }
                case .avvist(let tekst):
                    tittel("Ikke lagret på serveren")
                    Text(tekst).font(.under)
                    Button("Prøv igjen") { proev { try synk.provAvvistIgjen(slag, id) } }.buttonStyle(Hovedknapp(slag: .rolig))
                }
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Farge.kort, in: .rect(cornerRadius: 24))
            .overlay { RoundedRectangle(cornerRadius: 24).strokeBorder(Farge.gulkant, lineWidth: 1.5) }
            .accessibilityElement(children: .contain).accessibilityIdentifier("sak")
        }
    }

    private func tittel(_ t: String) -> some View {
        Label(t, systemImage: "exclamationmark.triangle").font(.rad).accessibilityAddTraits(.isHeader)
    }

    private func knapper(_ a: String, _ b: String, _ foerste: @escaping () throws -> Void, andre: @escaping () throws -> Void) -> some View {
        VStack(spacing: 8) {
            Button(a) { proev(foerste) }.buttonStyle(Hovedknapp())
            Button(b) { proev(andre) }.buttonStyle(Hovedknapp(slag: .rolig))
        }
    }

    private func proev(_ gjor: () throws -> Void) {
        do { try withAnimation(.snappy(duration: 0.25)) { try gjor() } } catch { handlinger.lagringsfeil = true }
    }
}
