import SwiftData
import SwiftUI

struct Radvalg: Equatable {
    var visDato = false
    var visListe = true
    var uthev = ""
}

/// Rader som deler ett kort, med sveip, hurtigmeny og eventuelt flytting.
struct Oppgaverader: View {
    let oppgaver: [Oppgave]
    var valg = Radvalg()
    var merket: Binding<Set<UUID>>?
    var flytt: ((IndexSet, Int) -> Void)?
    /// Loddrett linje til venstre, som i Planlagt.
    var tidslinje = false

    var body: some View {
        let siste = oppgaver.count - 1
        ForEach(Array(oppgaver.enumerated()), id: \.element.id) { i, o in
            Oppgaverad(oppgave: o, valg: valg, forste: i == 0, siste: i == siste, merket: merket)
                .modifier(Tidslinjerad(paa: tidslinje))
        }
        .onMove(perform: merket == nil ? flytt : nil)
    }
}

struct Oppgaverad: View {
    let oppgave: Oppgave
    var valg = Radvalg()
    var forste = true
    var siste = true
    var merket: Binding<Set<UUID>>?
    /// Av når raden ligger i noe som selv rulles sidelengs.
    var kanSveipes = true
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Environment(Glimt.self) private var glimt
    @Environment(\.accessibilityReduceMotion) private var roligere
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @State private var hakeramme = CGRect.zero
    @State private var velgerDato = false

    private var valgt: Bool { merket?.wrappedValue.contains(oppgave.id) ?? false }
    private var ferdig: Bool { merket == nil ? handlinger.erMerket(oppgave) : valgt }

    var body: some View {
        HStack(alignment: .top, spacing: 4) {
            Button(action: trykkRad) {
                VStack(alignment: .leading, spacing: 3) {
                    tittel
                    Radinfo(oppgave: oppgave, valg: valg, idag: nav.idag)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 12)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityHint(merket == nil ? "Åpner oppgaven" : "")
            .accessibilityActions { if merket == nil { Button("Slett") { handlinger.slett([oppgave]) } } }
            if oppgave.flagget, !stor {
                flagg.padding(.top, 16)
            }
            Button(action: trykkHake) {
                Hake(paa: ferdig)
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { hakeramme = $0 }
                    .frame(width: 48, height: 52)
                    .contentShape(.rect)
            }
            .buttonStyle(Trykkstil())
            .accessibilityLabel(merket != nil ? "Velg \(oppgave.tittel)" : oppgave.erFullfoert ? "Åpne \(oppgave.tittel) igjen" : "Fullfør \(oppgave.tittel)")
            .accessibilityAddTraits(ferdig ? .isSelected : [])
        }
        .padding(.leading, 16).padding(.trailing, 6)
        .background(valgt ? AnyShapeStyle(Farge.hake.opacity(0.14)) : AnyShapeStyle(.clear))
        .background(Farge.kort)
        .modifier(Sveiperad(id: oppgave.id, paa: kanSveipes && merket == nil) { handlinger.slett([oppgave], etterSveip: true) })
        .overlay(alignment: .top) {
            if !forste { Farge.linje.frame(height: 1).padding(.leading, 16) }
        }
        .clipShape(form)
        .contentShape(.contextMenuPreview, .rect(cornerRadius: 24))
        .contextMenu { if merket == nil { Oppgavemeny(oppgave: oppgave, velgDato: { velgerDato = true }) } }
        .sheet(isPresented: $velgerDato) {
            FlereDatoArk(tittel: "Velg dato", dag: oppgave.dag, minutt: oppgave.minutt) { handlinger.settDato([oppgave], dag: $0, minutt: $1) }
        }
    }

    private var stor: Bool { tekststorrelse.isAccessibilitySize }

    private var flagg: some View {
        Image(systemName: "flag.fill").font(.system(.footnote)).foregroundStyle(Farge.tone).accessibilityLabel("Flagget")
    }

    private var form: UnevenRoundedRectangle {
        let t: CGFloat = forste ? 24 : 0, b: CGFloat = siste ? 24 : 0
        return UnevenRoundedRectangle(topLeadingRadius: t, bottomLeadingRadius: b, bottomTrailingRadius: b, topTrailingRadius: t)
    }

    private var tittel: some View {
        let gjort = merket == nil && ferdig
        // Med svært stor tekst får tittelen hele bredden, så lange ord ikke deles.
        let oppsett = stor ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 5))
        return oppsett {
            if oppgave.prioritet > 0 || (stor && oppgave.flagget) {
                HStack(spacing: 10) {
                    if oppgave.prioritet > 0 {
                        Text(String(repeating: "!", count: oppgave.prioritet)).font(.snart(17, .ekstrafet)).foregroundStyle(Farge.tone)
                            .accessibilityLabel("\(Prioritet.tekst(oppgave.prioritet)) prioritet")
                    }
                    if stor, oppgave.flagget { flagg }
                }
            }
            Text(uthevet).font(.rad).strikethrough(gjort).foregroundStyle(gjort ? Farge.dempet : Farge.tekst)
                .multilineTextAlignment(.leading)
        }
        .animation(.easeOut(duration: 0.2), value: gjort)
    }

    private var uthevet: AttributedString {
        var t = AttributedString(oppgave.tittel)
        if !valg.uthev.isEmpty, let r = t.range(of: valg.uthev, options: [.caseInsensitive]) {
            t[r].backgroundColor = Farge.gul
            t[r].foregroundColor = Farge.paaGul
        }
        return t
    }

    private func trykkRad() {
        if merket != nil { velg() } else { nav.gaa(.oppgave(oppgave.id)) }
    }

    private func trykkHake() {
        if merket != nil { return velg() }
        let starter = !handlinger.erMerket(oppgave)
        handlinger.trykkHake(oppgave)
        if starter, !roligere { glimt.vis(fra: hakeramme, for: oppgave.id) }
        else { glimt.prikker.removeAll { $0.oppgaveID == oppgave.id } }
    }

    private func velg() {
        Haptikk.spill(.valg)
        withAnimation(.snappy(duration: 0.2)) { merket?.wrappedValue.formSymmetricDifference([oppgave.id]) }
    }
}

struct Radinfo: View {
    let oppgave: Oppgave
    let valg: Radvalg
    let idag: Dag

    var body: some View {
        let forfalt = oppgave.erForfalt(idag: idag), deler = oppgave.deloppgaver ?? []
        let harInfo = forfalt || oppgave.minutt != nil || valg.visListe || (valg.visDato && oppgave.dag != nil)
            || oppgave.gjentakelse != nil || !deler.isEmpty || !oppgave.notat.isEmpty || !oppgave.lenke.isEmpty
            || !(oppgave.bilder ?? []).isEmpty || !oppgave.etikettNavn.isEmpty
        if harInfo {
            Flyt(avstand: 9) {
                if forfalt, let d = oppgave.dag {
                    del("clock", Norsk.relativ(d, idag: idag)).foregroundStyle(Farge.fare).fontWeight(.semibold)
                        .accessibilityLabel("Over fristen, \(Norsk.relativ(d, idag: idag))")
                } else if valg.visDato, let d = oppgave.dag {
                    Text(Norsk.relativ(d, idag: idag))
                }
                if let m = oppgave.minutt { del("clock", Norsk.klokke(m)) }
                if valg.visListe, let l = oppgave.liste { Text(l.fulltNavn) }
                if let g = oppgave.gjentakelse { del("repeat", g.rawValue) }
                if !deler.isEmpty { del("checklist", "\(deler.count { $0.fullfoert }) av \(deler.count)") }
                if !oppgave.notat.isEmpty { Image(systemName: "note.text").accessibilityLabel("Har notat") }
                if !oppgave.lenke.isEmpty { Image(systemName: "link").accessibilityLabel("Har lenke") }
                if !(oppgave.bilder ?? []).isEmpty { Image(systemName: "photo").accessibilityLabel("Har bilde") }
                ForEach(oppgave.etikettNavn, id: \.self) { Text("#\($0)") }
            }
            .font(.under)
            .foregroundStyle(Farge.dempet)
        }
    }

    private func del(_ ikon: String, _ tekst: String) -> some View {
        HStack(spacing: 4) {
            Image(systemName: ikon).font(.system(.caption)).accessibilityHidden(true)
            Text(tekst)
        }
    }
}

struct Oppgavemeny: View {
    let oppgave: Oppgave
    let velgDato: () -> Void
    var visDetaljer = true
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]

    var body: some View {
        if visDetaljer {
            Button("Vis detaljer", systemImage: "info.circle") { nav.gaa(.oppgave(oppgave.id)) }
            Button(oppgave.erFullfoert ? "Åpne igjen" : "Fullfør", systemImage: "checkmark") { handlinger.trykkHake(oppgave) }
        }
        Section {
            Utsettvalg(oppgave: oppgave)
            Button("Velg dato", systemImage: "calendar", action: velgDato)
            Button(oppgave.flagget ? "Fjern flagg" : "Flagg", systemImage: oppgave.flagget ? "flag.slash" : "flag") {
                handlinger.flagg([oppgave], !oppgave.flagget)
            }
            Menu("Flytt til liste", systemImage: "folder") {
                Listemeny(lister: lister) { handlinger.flytt([oppgave], til: $0) }
            }
            if let s = oppgave.liste?.sorterteSeksjoner, !s.isEmpty, let l = oppgave.liste {
                Menu("Flytt til seksjon", systemImage: "rectangle.split.1x2") {
                    Button("Uten seksjon") { handlinger.flytt([oppgave], til: l) }
                    ForEach(s) { sek in Button(sek.navn) { handlinger.flytt([oppgave], til: l, seksjon: sek) } }
                }
            }
        }
        Section {
            Button("Lag kopi", systemImage: "doc.on.doc") { handlinger.kopier(oppgave) }
            Button("Slett", systemImage: "trash", role: .destructive) { handlinger.slett([oppgave]) }
        }
    }
}

struct Utsettvalg: View {
    let oppgave: Oppgave
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger

    var body: some View {
        Menu("Utsett", systemImage: "clock") {
            Button("Én time", systemImage: "clock") { handlinger.utsettEnTime(oppgave) }
            Button("I morgen", systemImage: "sun.max") { handlinger.utsett([oppgave], til: nav.idag.pluss(1)) }
            Button("Lørdag", systemImage: "calendar") { handlinger.utsett([oppgave], til: nav.idag.pluss((5 - nav.idag.ukedag + 7) % 7 == 0 ? 7 : (5 - nav.idag.ukedag + 7) % 7)) }
            Button("Neste uke", systemImage: "arrow.right") { handlinger.utsett([oppgave], til: nav.idag.pluss(7 - nav.idag.ukedag)) }
        }
    }
}

/// Listene i en meny, med mappene som undermenyer.
struct Listemeny: View {
    let lister: [Liste]
    let velg: (Liste) -> Void

    var body: some View {
        ForEach(lister.filter { $0.mappe == nil }) { l in Button(l.navn, systemImage: l.ikon) { velg(l) } }
        ForEach(lister.mapper) { m in
            Menu(m.navn, systemImage: "folder") {
                ForEach(m.synligeLister) { l in Button(l.navn, systemImage: l.ikon) { velg(l) } }
            }
        }
    }
}

/// Listene i en velger, gruppert etter mappe.
struct Listevalg: View {
    let lister: [Liste]

    var body: some View {
        ForEach(lister.filter { $0.mappe == nil }) { Label($0.navn, systemImage: $0.ikon).tag(UUID?.some($0.id)) }
        ForEach(lister.mapper) { m in
            Section(m.navn) { ForEach(m.synligeLister) { Label($0.navn, systemImage: $0.ikon).tag(UUID?.some($0.id)) } }
        }
    }
}

extension [Liste] {
    /// Mappene listene ligger i, i den rekkefølgen brukeren har gitt dem.
    var mapper: [Mappe] {
        Dictionary(compactMap(\.mappe).filter { $0.slettet == nil }.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            .values.sorted { $0.rekkefoelge < $1.rekkefoelge }
    }
}

/// En rad med plass til tidslinjen. Marginene ligger inni raden, så linjen ikke brytes.
struct Tidslinjerad: ViewModifier {
    var paa = true
    var topp: CGFloat = 0
    var bunn: CGFloat = 0
    var forste = false

    func body(content: Content) -> some View {
        if paa {
            content
                .padding(.top, topp).padding(.bottom, bunn).padding(.leading, 40).padding(.trailing, 18)
                .background(alignment: .leading) {
                    Farge.linje.frame(width: 2).padding(.leading, 23).padding(.top, forste ? topp + 14 : 0)
                }
                .listRowInsets(EdgeInsets())
                .listRowSeparator(.hidden)
                .listRowBackground(Farge.bakgrunn)
        } else {
            content.siderad(topp: topp, bunn: bunn)
        }
    }
}
