import SwiftData
import SwiftUI

/// Mappene under Lister, to i bredden.
struct Mappekort: View {
    let mapper: [Mappe]
    @Environment(Navigasjon.self) private var nav
    @Environment(\.dynamicTypeSize) private var tekst
    @State private var navngir: Mappe?
    @State private var navn = ""

    var body: some View {
        let kolonner = Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: tekst.isAccessibilitySize ? 1 : 2)
        LazyVGrid(columns: kolonner, spacing: 10) {
            ForEach(mapper) { m in
                Button { nav.gaa(.mappe(m.id)) } label: { kort(m) }
                    .buttonStyle(Trykkstil())
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Mappen \(m.navn), \(Norsk.antall(m.antallAapne, "åpen oppgave", "åpne oppgaver"))")
                    .accessibilityAddTraits(.isButton)
                    .accessibilityIdentifier("mappe-\(m.navn)")
                    .contextMenu { Mappevalg(mappe: m) { navn = m.navn; navngir = m } }
            }
        }
        .navngiMappe($navngir, navn: $navn)
    }

    private func kort(_ m: Mappe) -> some View {
        let lister = m.synligeLister.map(\.navn).joined(separator: " · "), antall = m.antallAapne
        return VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .top) {
                Mappeikon()
                Spacer()
                Text("\(antall)").font(.snart(15)).foregroundStyle(Farge.dempet).monospacedDigit().contentTransition(.numericText(value: Double(antall)))
            }
            .padding(.bottom, 7)
            Text(m.navn).font(.snart(17, .fet)).foregroundStyle(Farge.tekst)
            Text(lister.isEmpty ? "Ingen lister" : lister).font(.under).foregroundStyle(Farge.dempet)
        }
        .multilineTextAlignment(.leading)
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 128, alignment: .topLeading)
        .background(Farge.kort, in: .rect(cornerRadius: 24))
    }
}

struct Mappeikon: View {
    var body: some View {
        Image(systemName: "folder.fill").font(.system(size: 27)).foregroundStyle(Farge.gul)
            .overlay { Image(systemName: "folder").font(.system(size: 27, weight: .medium)).foregroundStyle(Farge.gulkant) }
            .accessibilityHidden(true)
    }
}

/// Valgene for en mappe. De samme i hurtigmenyen og på mappesiden.
struct Mappevalg: View {
    let mappe: Mappe
    let giNavn: () -> Void
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger

    var body: some View {
        Button("Ny liste", systemImage: "plus") { nav.ark = .nyListe(mappe.id) }
        Button("Gi nytt navn", systemImage: "pencil", action: giNavn)
        Section("Alle listene og oppgavene blir beholdt under Mine lister.") {
            Button("Fjern mappe", systemImage: "folder.badge.minus") {
                if case .mappe(let id) = nav.sti.last, id == mappe.id { nav.sti.removeLast() }
                handlinger.fjernMappe(mappe)
            }
        }
    }
}

private struct Mappenavn: ViewModifier {
    @Binding var mappe: Mappe?
    @Binding var navn: String
    @Environment(Handlinger.self) private var handlinger

    func body(content: Content) -> some View {
        content.alert("Gi mappen nytt navn", isPresented: .init(get: { mappe != nil }, set: { if !$0 { mappe = nil } }), presenting: mappe) { m in
            TextField("Navn", text: $navn)
            Button("Lagre") { handlinger.endreNavn(m, navn) }
            Button("Avbryt", role: .cancel) {}
        }
    }
}

extension View {
    func navngiMappe(_ mappe: Binding<Mappe?>, navn: Binding<String>) -> some View { modifier(Mappenavn(mappe: mappe, navn: navn)) }
}

/// Alle oppgavene i en mappe, samlet per liste. Hver liste har sin egen pluss.
struct MappeSkjerm: View {
    let mappe: Mappe
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil && !$0.erInnboks }, sort: \Liste.rekkefoelge) private var alle: [Liste]
    @State private var navngir: Mappe?
    @State private var navn = ""

    var body: some View {
        let lister = mappe.synligeLister, andre = alle.filter { $0.mappe != mappe }
        List {
            Sidetittel(tekst: mappe.navn, under: Norsk.antall(mappe.antallAapne, "åpen oppgave", "åpne oppgaver")).siderad(bunn: 10)
            Overskrift(tekst: "Lister") {
                Button { nav.ark = .nyListe(mappe.id) } label: { Label("Ny liste", systemImage: "plus").frame(minHeight: 44) }
                    .buttonStyle(Trykkstil()).accessibilityIdentifier("nylisteimappe")
            }
            .siderad(topp: 4, bunn: 4)
            if lister.isEmpty {
                TomSide(ikon: "folder", tittel: "Mappen er tom", tekst: "Lag en ny liste, eller flytt en du har fra før.").siderad()
            }
            ForEach(Array(lister.enumerated()), id: \.element.id) { i, l in
                Kortrad(forste: i == 0, siste: i == lister.count - 1) {
                    Knapperad(ikon: l.ikon, tittel: l.navn, verdi: "\(l.synligeOppgaver.count { !$0.erFullfoert })") { nav.gaa(.liste(l.id)) }
                }
                .contextMenu {
                    Button("Listeinfo", systemImage: "info.circle") { nav.ark = .liste(l) }
                    Button("Flytt ut av mappen", systemImage: "arrow.up.right") { handlinger.flytt(l, til: nil) }
                }
                .siderad()
            }
            if !andre.isEmpty {
                Menu {
                    ForEach(andre) { l in Button(l.fulltNavn, systemImage: l.ikon) { handlinger.flytt(l, til: mappe) } }
                } label: {
                    HStack(spacing: 12) { Ikon("arrow.down.to.line"); Text("Flytt liste hit").font(.snart(16, .halvfet)); Spacer() }
                        .foregroundStyle(Farge.dempet).padding(.horizontal, 16).frame(minHeight: 50).contentShape(.rect)
                }
                .buttonStyle(Trykkstil()).accessibilityIdentifier("flyttlistehit")
                .siderad(topp: 4)
            }
            ForEach(lister) { l in
                let aapne = l.synligeOppgaver.filter { !$0.erFullfoert }.sortert(l.sortering)
                Overskrift(tekst: l.navn) {
                    Button { leggTil(i: l) } label: {
                        Image(systemName: "plus").font(.system(.body, weight: .semibold)).dynamicTypeSize(...DynamicTypeSize.xxLarge).foregroundStyle(Farge.paaGul)
                            .frame(width: 34, height: 34).background(Farge.gul, in: .circle).frame(width: 44, height: 44)
                    }
                    .buttonStyle(Trykkstil())
                    .accessibilityLabel("Ny oppgave i \(l.navn)").accessibilityIdentifier("pluss-\(l.navn)")
                }
                .siderad(topp: 18, bunn: 4)
                if aapne.isEmpty {
                    Text("Ingen åpne oppgaver").font(.snart(15)).foregroundStyle(Farge.dempet).padding(.horizontal, 2).padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading).siderad()
                }
                Oppgaverader(oppgaver: aapne, valg: Radvalg(visDato: true, visListe: false))
            }
        }
        .underside()
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu("Mer", systemImage: "ellipsis") { Mappevalg(mappe: mappe) { navn = mappe.navn; navngir = mappe } }
            }
        }
        .navngiMappe($navngir, navn: $navn)
    }

    /// Oppgaver fra en mappe trenger ingen dato.
    private func leggTil(i l: Liste) {
        var u = Utkast()
        u.listeId = l.id
        nav.ark = .ny(u)
    }
}
