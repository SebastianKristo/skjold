import SwiftData
import SwiftUI

struct IdagSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.dynamicTypeSize) private var tekst
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil && $0.dagTall != nil }) private var alle: [Oppgave]
    @State private var visFerdige = false

    var body: some View {
        let idag = nav.idag
        let aapne = alle.filter { FastVisning.idag.passer($0, idag: idag) }.sortert(.frist)
        let ferdige = alle.filter { $0.erFullfoert && ($0.dag == idag || $0.fullfoert.map { Dag($0) } == idag) }
        let plan = handlinger.glimtAIDag == idag ? handlinger.glimtAIPlan : []
        let rang = Dictionary(plan.enumerated().map { ($0.element, $0.offset) }, uniquingKeysWith: min)
        let ordnet = plan.isEmpty ? aapne : aapne.sorted { (rang[$0.id] ?? Int.max) < (rang[$1.id] ?? Int.max) }
        let forfalt = aapne.filter { $0.erForfalt(idag: idag) }
        let naarSomHelst = aapne.filter { $0.minutt == nil && !$0.erForfalt(idag: idag) }
        let medKlokke = aapne.filter { $0.minutt != nil && !$0.erForfalt(idag: idag) }

        List {
            Hode { hode(aapne: ordnet, ferdige: ferdige.count) }
            if GlimtAIKonto.delt.visHandlinger && !aapne.isEmpty {
                GlimtAIKnapp(handling: .planlegg, tekst: "", oppgaver: ordnet).siderad(topp: 12)
            }
            if aapne.isEmpty {
                TomSide(
                    ikon: "sun.max",
                    tittel: ferdige.isEmpty ? "Ingenting i dag" : "Alt er gjort",
                    tekst: ferdige.isEmpty ? "Trykk på pluss for å legge til noe." : "Du har ingen flere oppgaver i dag."
                )
                .siderad()
            }
            if ordnet.contains(where: { rang[$0.id] != nil }) {
                Overskrift("Dagsplan").siderad(topp: 12, bunn: 5)
                Oppgaverader(oppgaver: ordnet)
            } else {
                if !forfalt.isEmpty {
                    Text("Over fristen").font(.snart(17, .fet, .headline)).foregroundStyle(Farge.fare)
                        .accessibilityAddTraits(.isHeader).siderad(topp: 14, bunn: 6)
                    Oppgaverader(oppgaver: forfalt)
                }
                if !medKlokke.isEmpty {
                    Overskrift("Med klokkeslett").siderad(topp: 12, bunn: 5)
                    Oppgaverader(oppgaver: medKlokke)
                }
                if !naarSomHelst.isEmpty {
                    Overskrift("Når som helst").siderad(topp: 12, bunn: 5)
                    Oppgaverader(oppgaver: naarSomHelst)
                }
            }
            if !ferdige.isEmpty {
                Foldeoverskrift(tekst: "Fullført i dag", antall: ferdige.count, aapen: visFerdige) { visFerdige.toggle() }
                    .siderad(topp: 18, bunn: 4)
                if visFerdige { Oppgaverader(oppgaver: ferdige) }
            }
        }
        .hovedside("I dag") {
            Button("Søk", systemImage: "magnifyingglass") { nav.fane = .sok }.accessibilityIdentifier("sok-idag")
        }
    }

    @ViewBuilder private func hode(aapne: [Oppgave], ferdige: Int) -> some View {
        let naa = Klokke.minutt(.now)
        let harPlan = handlinger.glimtAIDag == nav.idag && aapne.first.map { handlinger.glimtAIPlan.contains($0.id) } == true
        let nesteTid = aapne.first { $0.dag == nav.idag && ($0.minutt ?? -1) >= naa }
        let neste = harPlan ? aapne.first : (nesteTid ?? aapne.first)
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .bottom, spacing: 0) {
                VStack(alignment: .leading, spacing: 14) {
                    Text("\(Norsk.ukedag(nav.idag).medStorForbokstav) \(nav.idag.dag). \(Norsk.maaned(nav.idag))")
                        .font(.snart(16)).fixedSize(horizontal: false, vertical: true)
                    Dagsstatus(ferdige: ferdige, alle: ferdige + aapne.count)
                }
                .layoutPriority(1)
                Spacer(minLength: 0)
                if tekst <= .xLarge {
                    Fjell().frame(maxWidth: 138).frame(height: 76)
                }
            }
            if let neste {
                Button { nav.gaa(.oppgave(neste.id)) } label: {
                    HStack(spacing: 12) {
                        Ikon("clock")
                        VStack(alignment: .leading, spacing: 1) {
                            Text(neste.minutt.map { "Neste, kl. \(Norsk.klokke($0))" } ?? "Neste").font(.under)
                            Text(neste.tittel).font(.snart(17, .fet)).lineLimit(tekst.isAccessibilitySize ? nil : 2).multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "chevron.right").fontWeight(.semibold).accessibilityHidden(true)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 6).frame(minHeight: 44)
                    .background(.white.opacity(0.12), in: .rect(cornerRadius: 20))
                }
                .buttonStyle(Trykkstil())
            }
        }
    }
}

private struct Dagsstatus: View {
    let ferdige: Int
    let alle: Int
    @Environment(Glimt.self) private var glimt
    @Environment(\.accessibilityReduceMotion) private var roligere
    @State private var vist = 0.0

    private var andel: Double { alle == 0 ? 0 : Double(ferdige) / Double(alle) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(ferdige) av \(alle) fullført").font(.snart(15, .halvfet)).monospacedDigit()
                .contentTransition(.numericText(value: Double(ferdige)))
            ProgressView(value: vist).tint(.white).frame(maxWidth: 144)
        }
            .animation(roligere ? nil : .snappy(duration: 0.25), value: vist)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { glimt.ring = $0 }
            .onAppear { vist = andel }
            .onDisappear { glimt.ring = nil }
            .onChange(of: andel) { vist = andel }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(ferdige) av \(alle) er gjort")
    }
}

struct Foldeoverskrift: View {
    let tekst: String
    let antall: Int
    let aapen: Bool
    let trykk: () -> Void

    var body: some View {
        Button { withAnimation(.snappy(duration: 0.25), trykk) } label: {
            HStack(spacing: 8) {
                Image(systemName: "chevron.down").font(.system(.footnote, weight: .bold))
                    .rotationEffect(.degrees(aapen ? 0 : -90)).accessibilityHidden(true)
                Text(tekst).font(.snart(17, .fet, .headline)).frame(maxWidth: .infinity, alignment: .leading)
                Text("\(antall)").font(.snart(15, .halvfet, .subheadline)).foregroundStyle(Farge.dempet).monospacedDigit()
            }
            .frame(minHeight: 44)
        }
        .buttonStyle(Trykkstil())
        .accessibilityValue(aapen ? "Åpen" : "Lukket")
    }
}
