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

    var body: some View {
        let siste = oppgaver.count - 1
        ForEach(Array(oppgaver.enumerated()), id: \.element.id) { i, o in
            Oppgaverad(oppgave: o, valg: valg, forste: i == 0, siste: i == siste, merket: merket)
                .siderad()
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
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Environment(Glimt.self) private var glimt
    @Environment(\.accessibilityReduceMotion) private var roligere
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @AppStorage(Nokkel.sveip, store: .felles) private var sveip = Sveipvalg.utsett.rawValue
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
        .overlay(alignment: .top) {
            if !forste { Farge.linje.frame(height: 1).padding(.leading, 16) }
        }
        .clipShape(form)
        .contentShape(.contextMenuPreview, .rect(cornerRadius: 24))
        .contextMenu { if merket == nil { Oppgavemeny(oppgave: oppgave, velgDato: { velgerDato = true }) } }
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            if merket == nil {
                Button(oppgave.erFullfoert ? "Åpne igjen" : "Fullfør", systemImage: oppgave.erFullfoert ? "arrow.uturn.backward" : "checkmark") { trykkHake() }
                    .tint(Farge.hake)
            }
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
            if merket == nil { ForEach(sveiperekke, id: \.self) { sveipknapp($0) } }
        }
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

    /// Valget fra innstillingene ligger ytterst og utføres ved fullt sveip.
    private var sveiperekke: [Sveipvalg] {
        let f = Sveipvalg(rawValue: sveip) ?? .utsett
        return [f] + Sveipvalg.allCases.filter { $0 != f }
    }

    @ViewBuilder private func sveipknapp(_ v: Sveipvalg) -> some View {
        switch v {
        case .utsett:
            Button("Utsett", systemImage: "clock") { handlinger.utsett([oppgave], til: max(nav.idag, oppgave.dag ?? nav.idag).pluss(1)) }
                .tint(Farge.dempet)
        case .flagg:
            Button(oppgave.flagget ? "Fjern flagg" : "Flagg", systemImage: "flag") { handlinger.flagg([oppgave], !oppgave.flagget) }
                .tint(Farge.tekst)
        case .slett:
            Button("Slett", systemImage: "trash") { handlinger.slett([oppgave]) }.tint(Farge.fare)
        }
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
                if valg.visListe, let l = oppgave.liste { Text(l.navn) }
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
                ForEach(lister) { l in Button(l.navn, systemImage: l.ikon) { handlinger.flytt([oppgave], til: l) } }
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
