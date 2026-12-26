import SwiftData
import SwiftUI

struct PlanlagtSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(\.dynamicTypeSize) private var tekst
    @AppStorage(Nokkel.mandag, store: .felles) private var mandag = true
    @Query(filter: #Predicate<Oppgave> { $0.dagTall != nil && $0.fullfoert == nil }) private var medDato: [Oppgave]
    @State private var visMaaned = false
    @State private var uke = 0
    @State private var maaned = 0

    var body: some View {
        let idag = nav.idag
        // Tre vilkår i samme filter er for tungt for kompilatoren.
        let alle = medDato.filter { $0.slettet == nil }
        let perDag = Dictionary(grouping: alle) { $0.dag ?? idag }
        let antall = perDag.mapValues(\.count)

        List {
            Hode {
                if visMaaned {
                    Maanedskalender(maaned: $maaned, valgt: nav.valgtDag, antall: antall, paaHode: true, velg: velg)
                } else {
                    ukevisning(antall)
                }
            }
            if let dag = nav.valgtDag {
                valgtDag(dag, perDag[dag] ?? [])
            } else if alle.isEmpty {
                TomSide(ikon: "calendar", tittel: "Ingenting er planlagt", tekst: "Oppgaver med dato vises her.").siderad()
            } else {
                agenda(perDag)
            }
        }
        .hovedside("Planlagt") {
            Button(visMaaned ? "Vis uke" : "Vis måned", systemImage: visMaaned ? "chart.bar" : "calendar") {
                withAnimation(.smooth(duration: 0.4)) { visMaaned.toggle() }
            }
        }
    }

    private func velg(_ d: Dag) {
        Haptikk.spill(.valg)
        withAnimation(.snappy(duration: 0.25)) { nav.valgtDag = nav.valgtDag == d ? nil : d }
    }

    // MARK: Uke

    private func ukevisning(_ antall: [Dag: Int]) -> some View {
        let start = nav.idag.pluss(uke * 7 - (mandag ? nav.idag.ukedag : (nav.idag.ukedag + 1) % 7))
        let dager = (0..<7).map(start.pluss)
        let sum = dager.reduce(0) { $0 + (antall[$1] ?? 0) }
        let mest = max(4, dager.map { antall[$0] ?? 0 }.max() ?? 0)
        let navn = dager[0].maaned == dager[6].maaned
            ? Norsk.maaned(dager[0]).medStorForbokstav
            : "\(Norsk.maaned(dager[0]).medStorForbokstav) og \(Norsk.maaned(dager[6]))"
        return VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text(navn).font(.snart(18, .fet, .headline))
                    Text(sum == 0 ? "Ingenting denne uka" : "\(Norsk.antall(sum, "oppgave", "oppgaver")) denne uka")
                        .font(.under).foregroundStyle(Farge.paaHode)
                        .contentTransition(.numericText(value: Double(sum)))
                }
                .accessibilityElement(children: .combine)
                Spacer()
                Bladknapper(forrige: "Forrige uke", neste: "Neste uke") { r in
                    withAnimation(.smooth(duration: 0.35)) { uke += r; nav.valgtDag = nil }
                }
            }
            if tekst.isAccessibilitySize {
                VStack(spacing: 6) { ForEach(dager, id: \.self) { stordag($0, antall[$0] ?? 0) } }
            } else {
                HStack(spacing: 7) {
                    ForEach(Array(dager.enumerated()), id: \.offset) { i, d in
                        Dagsoyle(dag: d, antall: antall[d] ?? 0, mest: mest, nummer: i, erIdag: d == nav.idag, valgt: d == nav.valgtDag) { velg(d) }
                    }
                }
            }
        }
    }

    private func stordag(_ d: Dag, _ n: Int) -> some View {
        Button { velg(d) } label: {
            HStack {
                Text("\(Norsk.ukedag(d).medStorForbokstav) \(d.dag).")
                Spacer()
                Text("\(n)").monospacedDigit()
            }
            .font(.snart(16, .halvfet))
            .padding(.horizontal, 14).frame(minHeight: 48)
            .foregroundStyle(d == nav.valgtDag ? Farge.paaGul : .white)
            .background(d == nav.valgtDag ? AnyShapeStyle(Farge.gul) : AnyShapeStyle(.white.opacity(0.12)), in: .rect(cornerRadius: 16))
        }
        .buttonStyle(Trykkstil())
        .accessibilityLabel("\(Norsk.ukedag(d)) \(d.dag)., \(Norsk.antall(n, "oppgave", "oppgaver"))")
    }

    // MARK: Oppgaver

    @ViewBuilder private func valgtDag(_ dag: Dag, _ oppgaver: [Oppgave]) -> some View {
        HStack {
            Text(Norsk.relativ(dag, idag: nav.idag)).font(.snart(22, .fet, .title2)).accessibilityAddTraits(.isHeader)
            Spacer()
            Pille(tekst: "Vis alle dager") { withAnimation(.snappy(duration: 0.25)) { nav.valgtDag = nil } }
        }
        .siderad(topp: 18, bunn: 12)
        if oppgaver.isEmpty {
            TomSide(ikon: "calendar", tittel: "Ledig dag", tekst: "Ingenting er planlagt denne dagen.") {
                Button("Legg til oppgave") { nav.nyOppgave(dag: dag) }.buttonStyle(Hovedknapp(slag: .sterk))
            }
            .siderad()
        } else {
            Oppgaverader(oppgaver: oppgaver.sortert(.frist))
        }
    }

    @ViewBuilder private func agenda(_ perDag: [Dag: [Oppgave]]) -> some View {
        let forfalt = perDag.filter { $0.key < nav.idag }.flatMap(\.value).sortert(.frist)
        if !forfalt.isEmpty {
            Dagsoverskrift(tekst: "Over fristen", dato: nil, slag: .forfalt).modifier(Tidslinjerad(topp: 20, bunn: 8, forste: true))
            Oppgaverader(oppgaver: forfalt, tidslinje: true)
        }
        let dager = perDag.keys.filter { $0 >= nav.idag }.sorted()
        ForEach(dager, id: \.self) { d in
            let navn = Norsk.relativ(d, idag: nav.idag)
            Dagsoverskrift(
                tekst: navn,
                dato: nav.idag.dagerTil(d) < 7 ? "\(d.dag). \(Norsk.maaned(d).prefix(3))" : Norsk.ukedag(d).medStorForbokstav,
                slag: d == nav.idag ? .idag : .vanlig
            )
            .modifier(Tidslinjerad(topp: 22, bunn: 8, forste: forfalt.isEmpty && d == dager.first))
            Oppgaverader(oppgaver: (perDag[d] ?? []).sortert(.frist), tidslinje: true)
        }
    }
}

private struct Dagsoverskrift: View {
    enum Slag { case forfalt, idag, vanlig }
    let tekst: String
    let dato: String?
    let slag: Slag

    var body: some View {
        HStack(spacing: 10) {
            Text(tekst).font(.snart(18, .fet, .headline)).foregroundStyle(slag == .forfalt ? Farge.fare : Farge.tekst)
                .accessibilityAddTraits(.isHeader)
            Spacer()
            if let dato { Text(dato).font(.snart(15, .halvfet, .subheadline)).foregroundStyle(Farge.dempet) }
        }
        .frame(minHeight: 28)
        .overlay(alignment: .leading) {
            // Punktet ligger midt på linjen til venstre for teksten.
            Circle()
                .strokeBorder(slag == .vanlig ? Farge.dempet : .clear, lineWidth: 2.5)
                .background(Circle().fill(slag == .forfalt ? Farge.fare : slag == .idag ? Farge.hake : Farge.bakgrunn))
                .frame(width: 12, height: 12)
                .background { if slag == .idag { Circle().fill(Farge.hake.opacity(0.3)).padding(-4) } }
                .offset(x: -22)
                .accessibilityHidden(true)
        }
    }
}

private struct Dagsoyle: View {
    let dag: Dag
    let antall: Int
    let mest: Int
    let nummer: Int
    let erIdag: Bool
    let valgt: Bool
    let trykk: () -> Void
    @Environment(\.accessibilityReduceMotion) private var roligere
    @State private var framme = false

    private var hoyde: CGFloat { antall == 0 ? 0 : max(26, 96 * CGFloat(antall) / CGFloat(mest)) }

    var body: some View {
        Button(action: trykk) {
            VStack(spacing: 7) {
                ZStack(alignment: .bottom) {
                    RoundedRectangle(cornerRadius: 16).fill(.white.opacity(0.12))
                    RoundedRectangle(cornerRadius: min(16, hoyde / 2)).fill(valgt ? Farge.gul : .white)
                        .overlay(alignment: .top) {
                            Text("\(antall)").font(.snart(14, .ekstrafet)).monospacedDigit().padding(.top, 4)
                                .foregroundStyle(valgt ? Farge.paaGul : Farge.hode)
                        }
                        .frame(height: framme ? hoyde : 0)
                        .opacity(antall == 0 ? 0 : 1)
                }
                .frame(height: 96)
                Text(Norsk.ukedag(dag).prefix(2)).font(.snart(13, .vanlig, .footnote))
                Text("\(dag.dag)").font(.snart(17, .fet)).monospacedDigit()
                    .frame(width: 32, height: 32)
                    .foregroundStyle(valgt ? Farge.paaGul : .white)
                    .background(valgt ? AnyShapeStyle(Farge.gul) : AnyShapeStyle(.white.opacity(erIdag ? 0.2 : 0)), in: .circle)
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(Trykkstil())
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .animation(.spring(duration: 0.45, bounce: 0.2), value: hoyde)
        .onAppear {
            guard !framme else { return }
            if roligere { framme = true } else {
                withAnimation(.spring(duration: 0.48, bounce: 0.2).delay(0.08 + Double(nummer) * 0.04)) { framme = true }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(Norsk.ukedag(dag)) \(dag.dag)., \(Norsk.antall(antall, "oppgave", "oppgaver"))")
        .accessibilityAddTraits(valgt ? [.isButton, .isSelected] : .isButton)
        .accessibilityIdentifier("dag-\(dag.tall)")
    }
}

struct Bladknapper: View {
    let forrige: String
    let neste: String
    let blad: (Int) -> Void

    var body: some View {
        HStack(spacing: 0) {
            Button { blad(-1) } label: { Image(systemName: "chevron.left").frame(width: 44, height: 44) }.accessibilityLabel(forrige)
            Button { blad(1) } label: { Image(systemName: "chevron.right").frame(width: 44, height: 44) }.accessibilityLabel(neste)
        }
        .font(.system(.body, weight: .semibold))
        .buttonStyle(Trykkstil())
    }
}

/// Månedskalender til Planlagt og datovelgeren.
struct Maanedskalender: View {
    @Binding var maaned: Int
    let valgt: Dag?
    var antall: [Dag: Int] = [:]
    var paaHode = false
    let velg: (Dag) -> Void
    @Environment(Navigasjon.self) private var nav
    @AppStorage(Nokkel.mandag, store: .felles) private var mandag = true

    var body: some View {
        let forste = Dag(nav.idag.aar, nav.idag.maaned, 1).plussMaaneder(maaned, anker: 1)
        let start = forste.pluss(-(mandag ? forste.ukedag : (forste.ukedag + 1) % 7))
        let rader = (forste.pluss(Dag.dagerI(maaned: forste.maaned, aar: forste.aar) - 1).tall > start.pluss(34).tall) ? 6 : 5
        VStack(spacing: 6) {
            HStack {
                Text("\(Norsk.maaned(forste).medStorForbokstav) \(String(forste.aar))").font(.snart(18, .fet, .headline))
                Spacer()
                Bladknapper(forrige: "Forrige måned", neste: "Neste måned") { r in withAnimation(.smooth(duration: 0.3)) { maaned += r } }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 2) {
                ForEach(0..<7, id: \.self) { i in
                    Text(Norsk.ukedag(start.pluss(i)).prefix(2)).font(.snart(13, .vanlig, .footnote)).opacity(0.85).accessibilityHidden(true)
                }
                ForEach(0..<(rader * 7), id: \.self) { i in dagknapp(start.pluss(i), i: forste.maaned) }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }

    private func dagknapp(_ d: Dag, i maaned: Int) -> some View {
        let er = d == valgt, idag = d == nav.idag, n = antall[d] ?? 0
        return Button { velg(d) } label: {
            Text("\(d.dag)").font(.snart(16, idag ? .ekstrafet : .halvfet)).monospacedDigit()
                .underline(idag && !er)
                .frame(maxWidth: .infinity, minHeight: 44)
                .overlay(alignment: .bottom) {
                    if n > 0 { Circle().frame(width: 4, height: 4).padding(.bottom, 5) }
                }
                .foregroundStyle(er ? (paaHode ? Farge.paaGul : Farge.bakgrunn) : idag ? (paaHode ? Farge.gul : Farge.tone) : paaHode ? Color.white : Farge.tekst)
                .background { if er { Capsule().fill(paaHode ? Farge.gul : Farge.tekst) } }
                .opacity(d.maaned == maaned || er ? 1 : 0.5)
        }
        .buttonStyle(Trykkstil())
        .accessibilityLabel("\(Norsk.ukedag(d)) \(d.dag). \(Norsk.maaned(d))" + (n > 0 ? ", \(Norsk.antall(n, "oppgave", "oppgaver"))" : ""))
        .accessibilityAddTraits(er ? .isSelected : [])
    }
}
