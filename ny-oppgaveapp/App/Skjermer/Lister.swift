import SwiftData
import SwiftUI

struct ListerSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil }) private var alle: [Oppgave]
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]
    @Query(sort: \Smartliste.rekkefoelge) private var smart: [Smartliste]
    @State private var bekreft: Liste?

    var body: some View {
        let aapne = alle.filter { !$0.erFullfoert }
        let etiketter = Dictionary(grouping: aapne.flatMap(\.etikettNavn)) { $0 }.mapValues(\.count).sorted { $0.key < $1.key }

        List {
            Hode { hode(aapne.count) }
            Overskrift("Mine lister").siderad(topp: 20, bunn: 8)
            ForEach(Array(lister.enumerated()), id: \.element.id) { i, l in
                Kortrad(forste: i == 0, siste: i == lister.count - 1, linje: 70) {
                    Button { nav.gaa(.liste(l.id)) } label: { Listerad(liste: l, idag: nav.idag) }.buttonStyle(Radstil())
                }
                .contextMenu {
                    Button("Listeinfo", systemImage: "info.circle") { nav.ark = .liste(l) }
                    if !l.erInnboks { Button("Slett", systemImage: "trash", role: .destructive) { bekreft = l } }
                }
                .siderad()
            }
            .onMove { fra, til in
                var ny = lister
                ny.move(fromOffsets: fra, toOffset: til)
                for (i, l) in ny.enumerated() { l.rekkefoelge = Double(i) }
                handlinger.lagre()
            }
            Overskrift(tekst: "Smartlister") {
                Button("Ny") { nav.ark = .smart(nil) }.frame(minWidth: 44, minHeight: 44)
                    .buttonStyle(Trykkstil()).accessibilityLabel("Ny smartliste")
            }
            .siderad(topp: 18, bunn: 4)
            if smart.isEmpty {
                Kortrad(forste: true, siste: true) {
                    Knapperad(ikon: "line.3.horizontal.decrease.circle", tittel: "Lag en smartliste", under: "Fyller seg selv etter regler du velger") { nav.ark = .smart(nil) }
                }
                .siderad()
            }
            ForEach(Array(smart.enumerated()), id: \.element.id) { i, s in
                let r = s.regler
                Kortrad(forste: i == 0, siste: i == smart.count - 1) {
                    Knapperad(ikon: "line.3.horizontal.decrease.circle", tittel: s.navn, under: r.beskrivelse,
                              verdi: "\(aapne.count { r.passer($0, idag: nav.idag) })") { nav.gaa(.smart(s.id)) }
                }
                .contextMenu {
                    Button("Rediger", systemImage: "pencil") { nav.ark = .smart(s) }
                    Button("Slett", systemImage: "trash", role: .destructive) { handlinger.slettSmart(s) }
                }
                .siderad()
            }
            if !etiketter.isEmpty {
                Overskrift("Etiketter").siderad(topp: 20, bunn: 8)
                Flyt {
                    ForEach(etiketter, id: \.key) { e in Pille(tekst: "#\(e.key)", antall: e.value) { nav.gaa(.etikett(e.key)) } }
                }
                .siderad()
            }
        }
        .hovedside("Lister") {
            Button("Ny liste", systemImage: "folder.badge.plus") { nav.ark = .liste(nil) }.accessibilityIdentifier("nyliste")
        }
        .bekreftSletting($bekreft)
    }

    private func hode(_ antall: Int) -> some View {
        VStack(spacing: 16) {
            Button { nav.gaa(.fast(.alle)) } label: {
                HStack(spacing: 14) {
                    Text("\(antall)").font(.snart(68, .fet, .largeTitle)).monospacedDigit().tracking(-3)
                        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                        .contentTransition(.numericText(value: Double(antall)))
                    VStack(alignment: .leading, spacing: 1) {
                        Text(antall == 1 ? "åpen oppgave" : "åpne oppgaver").font(.snart(18, .fet, .headline))
                        Text("Se alle").font(.under).foregroundStyle(Farge.paaHode)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").fontWeight(.semibold).accessibilityHidden(true)
                }
            }
            .buttonStyle(Trykkstil())
            HStack(spacing: 0) {
                ForEach([FastVisning.idag, .planlagt, .flagget, .fullfoert], id: \.self) { f in
                    let n = alle.count { f.passer($0, idag: nav.idag) }
                    Button { nav.gaa(.fast(f)) } label: {
                        VStack(spacing: 2) {
                            Image(systemName: f.ikon).font(.system(size: 17, weight: .medium)).frame(height: 22)
                            Text("\(n)").font(.snart(22, .fet)).monospacedDigit().contentTransition(.numericText(value: Double(n)))
                            Text(f.navn).font(.snart(13, .middels, .footnote)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 11)
                    }
                    .buttonStyle(Trykkstil())
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(f.navn), \(n)")
                    .accessibilityAddTraits(.isButton)
                }
            }
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .background(.white.opacity(0.12), in: .rect(cornerRadius: 22))
        }
    }
}

struct Kortrad<Innhold: View>: View {
    let forste: Bool
    let siste: Bool
    var linje: CGFloat = 52
    @ViewBuilder let innhold: Innhold

    var body: some View {
        let t: CGFloat = forste ? 24 : 0, b: CGFloat = siste ? 24 : 0
        innhold
            .background(Farge.kort)
            .overlay(alignment: .top) { if !forste { Farge.linje.frame(height: 1).padding(.leading, linje) } }
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: t, bottomLeadingRadius: b, bottomTrailingRadius: b, topTrailingRadius: t))
            .contentShape(.contextMenuPreview, .rect(cornerRadius: 24))
    }
}

private struct Listerad: View {
    let liste: Liste
    let idag: Dag

    var body: some View {
        let alle = liste.synligeOppgaver, aapne = alle.filter { !$0.erFullfoert }.sortert(.frist), neste = aapne.first
        let under = neste.map { o in o.tittel + (o.dag.map { ", " + Norsk.relativ($0, idag: idag).lowercased() } ?? "") } ?? "Ingen åpne oppgaver"
        HStack(spacing: 12) {
            ZStack {
                Fremdriftsring(andel: alle.isEmpty ? 0 : Double(alle.count - aapne.count) / Double(alle.count), bredde: 3.5, spor: Farge.felt, farge: Farge.hake)
                Image(systemName: liste.ikon).font(.system(size: 16, weight: .medium))
            }
            .frame(width: 44, height: 44)
            VStack(alignment: .leading, spacing: 1) {
                Text(liste.navn).font(.snart(17, .halvfet))
                Text(under).font(.under).foregroundStyle(Farge.dempet).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text("\(aapne.count)").font(.snart(16, .fet)).monospacedDigit().contentTransition(.numericText(value: Double(aapne.count)))
            Image(systemName: "chevron.right").font(.system(.footnote, weight: .semibold)).foregroundStyle(Farge.dempet)
        }
        .foregroundStyle(Farge.tekst)
        .padding(.leading, 14).padding(.trailing, 16).padding(.vertical, 10)
        .frame(minHeight: 68)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(liste.navn), \(Norsk.antall(aapne.count, "åpen oppgave", "åpne oppgaver"))")
        .accessibilityAddTraits(.isButton)
    }
}

extension View {
    func bekreftSletting(_ liste: Binding<Liste?>, etterpaa: @escaping () -> Void = {}) -> some View {
        modifier(Slettebekreftelse(liste: liste, etterpaa: etterpaa))
    }
}

private struct Slettebekreftelse: ViewModifier {
    @Binding var liste: Liste?
    let etterpaa: () -> Void
    @Environment(Handlinger.self) private var handlinger

    func body(content: Content) -> some View {
        content.alert(
            "Slette «\(liste?.navn ?? "")»?",
            isPresented: .init(get: { liste != nil }, set: { if !$0 { liste = nil } }),
            presenting: liste
        ) { l in
            Button("Slett", role: .destructive) { handlinger.slettListe(l); etterpaa() }
            Button("Avbryt", role: .cancel) {}
        } message: { l in
            let n = l.synligeOppgaver.count
            Text(n == 0 ? "Listen er tom." : "\(Norsk.antall(n, "oppgave", "oppgaver")) blir også slettet. Du kan angre rett etterpå.")
        }
    }
}
