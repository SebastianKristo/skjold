import SwiftData
import SwiftUI

struct SokSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil }) private var alle: [Oppgave]
    @Query(sort: \Etikett.navn) private var etiketter: [Etikett]
    @Query(filter: #Predicate<Mappe> { $0.slettet == nil }, sort: \Mappe.rekkefoelge) private var mapper: [Mappe]
    @State private var tekst = ""
    @State private var filter: Sokefilter?
    @FocusState private var skriver: Bool
    @Environment(\.dynamicTypeSize) private var storrelse

    var body: some View {
        let treff = alle.soek(tekst, filter: filter, idag: nav.idag)
        let soeker = !tekst.trimmet.isEmpty || filter != nil
        let brukte = etiketter.filter { e in (e.oppgaver ?? []).contains { $0.slettet == nil } }

        let forslag = mapper.prefix(4).map(\.navn) + brukte.prefix(12).map { "#" + $0.navn }

        List {
            Hode {
                VStack(spacing: 14) {
                    felt
                    if !forslag.isEmpty {
                        ScrollView(.horizontal) {
                            HStack(spacing: 8) {
                                ForEach(forslag, id: \.self) { q in
                                    Pille(tekst: q, valgt: tekst == q, paaHode: true) { withAnimation(.snappy(duration: 0.25)) { tekst = tekst == q ? "" : q } }
                                }
                            }
                        }
                        .scrollIndicators(.hidden)
                        .contentMargins(.horizontal, 18, for: .scrollContent)
                        .padding(.horizontal, -18)
                    }
                }
            }
            // Et spørsmål gir sjelden treff. Da velger brukeren oppgavene selv, og ingen er valgt på forhånd.
            let aapne = alle.filter { !$0.erFullfoert }.sortert(.frist)
            if GlimtAIKonto.delt.visHandlinger && !(treff.isEmpty && aapne.isEmpty) {
                GlimtAIKnapp(handling: .spor, tekst: tekst, oppgaver: treff.isEmpty ? aapne : treff, ingenValgt: treff.isEmpty).siderad(topp: 12)
            }
            if soeker {
                Overskrift(tekst: treff.count == 1 ? "1 treff" : "\(treff.count) treff") {
                    if let filter {
                        Button { withAnimation(.snappy(duration: 0.25)) { self.filter = nil } } label: {
                            HStack(spacing: 5) { Text(filter.navn); Image(systemName: "xmark") }.frame(minHeight: 44)
                        }
                        .buttonStyle(Trykkstil())
                        .accessibilityLabel("Fjern filteret \(filter.navn)")
                    }
                }
                .siderad(topp: 16, bunn: 6)
                if treff.isEmpty {
                    TomSide(ikon: "magnifyingglass", tittel: "Ingen treff", tekst: "Prøv et annet ord, eller fjern filteret.").siderad()
                }
                Oppgaverader(oppgaver: treff, valg: Radvalg(visDato: true, uthev: tekst.trimmet))
            } else {
                Overskrift("Gå gjennom").siderad(topp: 20, bunn: 8)
                ForEach(Array(Sokefilter.allCases.enumerated()), id: \.element) { i, f in
                    Kortrad(forste: i == 0, siste: i == Sokefilter.allCases.count - 1) {
                        Knapperad(ikon: f.ikon, flis: true, tittel: f.navn, verdi: "\(alle.count { f.passer($0, idag: nav.idag) })") {
                            withAnimation(.snappy(duration: 0.25)) { filter = f }
                        }
                    }
                    .siderad()
                }
            }
        }
        .scrollDismissesKeyboard(.immediately)
        .hovedside("Søk")
    }

    private var felt: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").fontWeight(.medium).accessibilityHidden(true)
            TextField("", text: $tekst, prompt: Text(storrelse.isAccessibilitySize ? "Søk" : "Oppgaver, mapper, etiketter").foregroundStyle(Color(lys: 0x5E626A, mork: 0x5E626A)))
                .font(.snart(17)).focused($skriver).submitLabel(.search).autocorrectionDisabled()
                .accessibilityLabel("Søk").accessibilityIdentifier("sokefelt")
            if !tekst.isEmpty {
                Button { tekst = "" } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                    .buttonStyle(Trykkstil()).accessibilityLabel("Tøm søket")
            }
        }
        .foregroundStyle(Farge.paaGul)
        .padding(.leading, 16).padding(.trailing, 4)
        .frame(minHeight: 50)
        .background(.white, in: .capsule)
        .onTapGesture { skriver = true }
    }
}
