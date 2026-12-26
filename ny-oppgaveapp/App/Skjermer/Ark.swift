import SwiftData
import SwiftUI

/// Topplinjen i et ark: lukk til venstre, tittel i midten og lagre til høyre.
struct Arktopp: View {
    let tittel: String
    var kanLagre = true
    let lukk: () -> Void
    let lagre: () -> Void

    var body: some View {
        HStack {
            Button(action: lukk) { knapp("xmark", Farge.felt, Farge.tekst) }.accessibilityLabel("Avbryt")
            Text(tittel).font(.snart(17, .fet, .headline)).frame(maxWidth: .infinity).accessibilityAddTraits(.isHeader)
            Button(action: lagre) { knapp("checkmark", Farge.gul, Farge.paaGul).opacity(kanLagre ? 1 : 0.4) }
                .disabled(!kanLagre).accessibilityLabel("Lagre").accessibilityIdentifier("lagre")
        }
        .buttonStyle(Trykkstil())
        .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 10)
    }

    private func knapp(_ i: String, _ bak: Color, _ foran: Color) -> some View {
        Image(systemName: i).font(.system(size: 17, weight: .semibold)).foregroundStyle(foran)
            .frame(width: 46, height: 46).background(bak, in: .circle)
    }
}

extension View {
    func arkstil() -> some View {
        foregroundStyle(Farge.tekst)
            .presentationDragIndicator(.visible)
            .presentationBackground(Farge.bakgrunn)
            .presentationCornerRadius(32)
    }
}

struct NyOppgaveArk: View {
    let start: Utkast
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.dismiss) private var lukk
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }) private var lister: [Liste]
    @AppStorage(Nokkel.vanligVarsel, store: .felles) private var vanligVarsel = 0
    @AppStorage(Nokkel.standardliste, store: .felles) private var standardliste = ""
    @State private var tekst = ""
    @State private var utkast: Utkast
    @State private var forrige = Tolket()
    @State private var startet = false
    @State private var visDato = false
    @State private var forkast = false
    @FocusState private var skriver: Bool

    init(start: Utkast) {
        self.start = start
        _utkast = State(initialValue: start)
    }

    private var kanLagre: Bool { !utkast.tittel.trimmet.isEmpty }
    private var urort: Bool { tekst.trimmet.isEmpty && utkast == grunnlag }
    private var grunnlag: Utkast {
        var u = start
        if u.listeId == nil { u.listeId = UUID(uuidString: standardliste).flatMap { id in lister.first { $0.id == id }?.id } }
        return u
    }

    var body: some View {
        VStack(spacing: 0) {
            Arktopp(tittel: "Ny oppgave", kanLagre: kanLagre, lukk: avbryt, lagre: lagre)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    TextField("Hva skal du huske?", text: $tekst)
                        .font(.snart(18, .middels)).focused($skriver).submitLabel(.done).onSubmit(lagre)
                        .padding(.horizontal, 16).frame(minHeight: 56)
                        .background(Farge.felt, in: .rect(cornerRadius: 18))
                        .accessibilityIdentifier("nytekst")
                    forstaatt
                    if GlimtAIKonto.delt.visHandlinger {
                        GlimtAIKnapp(handling: .tolk, tekst: tekst, oppgaver: []) { lukk() }
                    }
                    Hurtigdatoer(dag: utkast.dag) { d in
                        if utkast.dag == d { utkast.fjernDato() } else { utkast.dag = d }
                    }
                    Oppgavefelter(utkast: $utkast, visDato: $visDato)
                    Button("Legg til", action: lagre).buttonStyle(Hovedknapp()).disabled(!kanLagre)
                }
                .padding(.horizontal, 18).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .safeAreaInset(edge: .top) {
            if handlinger.lagringsfeil {
                Text("Kunne ikke lagre. Prøv igjen.").font(.rad).foregroundStyle(Farge.fare)
            }
        }
        .arkstil()
        .interactiveDismissDisabled(!urort)
        .onChange(of: tekst) { _, ny in
            let t = NorskTekst.tolk(ny, idag: .idag, naa: Klokke.minutt(.now))
            withAnimation(.snappy(duration: 0.2)) {
                utkast.fyll(fra: t, forrige: forrige, start: grunnlag, vanligVarsel: vanligVarsel < 0 ? nil : vanligVarsel)
            }
            forrige = t
        }
        .onAppear {
            guard !startet else { return }
            startet = true
            utkast = grunnlag
            skriver = true
        }
        .alert("Forkaste oppgaven?", isPresented: $forkast) {
            Button("Forkast", role: .destructive) { lukk() }
            Button("Fortsett å skrive", role: .cancel) {}
        } message: { Text("Det du har skrevet, blir borte.") }
    }

    private var forstaatt: some View {
        let deler = [
            utkast.dag.map { Norsk.relativ($0, idag: nav.idag) }, utkast.minutt.map { "kl. \(Norsk.klokke($0))" },
            utkast.gjentakelse?.rawValue, utkast.prioritet > 0 ? "\(Prioritet.tekst(utkast.prioritet).lowercased()) prioritet" : nil,
        ].compactMap(\.self) + utkast.etiketter.map { "#\($0)" }
        return VStack(alignment: .leading, spacing: 2) {
            if tekst.trimmet.isEmpty || deler.isEmpty {
                Text("Prøv «ring mamma i morgen kl. 18»").foregroundStyle(Farge.dempet)
            } else {
                Text(kanLagre ? utkast.tittel : "Uten tittel").font(.snart(15, .fet, .subheadline))
                Text(deler.joined(separator: ", ")).foregroundStyle(Farge.dempet).accessibilityIdentifier("forstaatt")
            }
        }
        .font(.snart(15, .vanlig, .subheadline))
        .padding(.horizontal, 4)
        .accessibilityElement(children: .combine)
    }

    private func lagre() {
        guard kanLagre else { return }
        if handlinger.leggTil(utkast) { lukk() }
    }

    private func avbryt() { if urort { lukk() } else { forkast = true } }
}

struct Hurtigdatoer: View {
    let dag: Dag?
    let velg: (Dag) -> Void
    @Environment(Navigasjon.self) private var nav

    var body: some View {
        let i = nav.idag, tilLordag = (5 - i.ukedag + 7) % 7
        let valg = [("I dag", i), ("I morgen", i.pluss(1)), ("Lørdag", i.pluss(tilLordag)), ("Mandag", i.pluss(7 - i.ukedag))]
            .reduce(into: [(String, Dag)]()) { r, v in if !r.contains(where: { $0.1 == v.1 }) { r.append(v) } }
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(valg, id: \.0) { v in
                    Pille(tekst: v.0, valgt: dag == v.1) { Haptikk.spill(.valg); withAnimation(.snappy(duration: 0.2)) { velg(v.1) } }
                }
            }
        }
        .scrollIndicators(.hidden)
        .contentMargins(.horizontal, 18, for: .scrollContent)
        .padding(.horizontal, -18)
    }
}

/// Dato, klokkeslett, gjentakelse og varsel for én oppgave.
struct DatoArk: View {
    @Binding var utkast: Utkast
    @Environment(Navigasjon.self) private var nav
    @Environment(\.dismiss) private var lukk

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(sammendrag).font(.snart(24, .fet, .title2)).tracking(-0.5).accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Ferdig") { lukk() }.font(.snart(16, .fet)).foregroundStyle(Farge.bakgrunn)
                    .padding(.horizontal, 18).frame(minHeight: 46).background(Farge.tekst, in: .capsule).buttonStyle(Trykkstil())
            }
            .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 12)
            ScrollView {
                VStack(spacing: 14) {
                    Hurtigdatoer(dag: utkast.dag) { utkast.dag = $0 }
                    Dagsvalg(dag: $utkast.dag, minutt: Binding(get: { utkast.minutt }, set: { utkast.minutt = $0; utkast.rett(idag: nav.idag) }))
                    Kort {
                        Valgrad(ikon: "repeat", tittel: "Gjenta", verdi: utkast.gjentakelse?.navn ?? "Aldri",
                                valg: Binding(get: { utkast.gjentakelse }, set: { utkast.gjentakelse = $0; utkast.rett(idag: nav.idag) })) {
                            Text("Aldri").tag(Gjentakelse?.none)
                            ForEach(Gjentakelse.allCases) { Text($0.navn).tag(Gjentakelse?.some($0)) }
                        }
                        Valgrad(ikon: "bell", tittel: "Varsel", verdi: Varseltid.tekst(utkast.varselFoer),
                                valg: Binding(get: { utkast.varselFoer }, set: { utkast.varselFoer = $0; utkast.rett(idag: nav.idag) })) {
                            Text("Av").tag(Int?.none)
                            ForEach(Varseltid.valg, id: \.self) { Text(Varseltid.tekst($0)).tag(Int?.some($0)) }
                        }
                    }
                    if utkast.dag != nil {
                        Button("Fjern dato") { withAnimation(.snappy(duration: 0.25)) { utkast.fjernDato() } }.buttonStyle(Hovedknapp(slag: .rolig))
                    }
                }
                .padding(.horizontal, 18).padding(.bottom, 24)
            }
        }
        .arkstil()
    }

    private var sammendrag: String {
        guard let d = utkast.dag else { return "Uten dato" }
        return Norsk.relativ(d, idag: nav.idag) + (utkast.minutt.map { " kl. \(Norsk.klokke($0))" } ?? "")
    }
}

/// Dato og klokkeslett for én eller flere oppgaver, uten andre felter.
struct FlereDatoArk: View {
    let tittel: String
    @State var dag: Dag?
    @State var minutt: Int?
    let ferdig: (Dag?, Int?) -> Void
    @Environment(\.dismiss) private var lukk

    var body: some View {
        VStack(spacing: 0) {
            Arktopp(tittel: tittel, lukk: { lukk() }, lagre: { lukk(); ferdig(dag, minutt) })
            ScrollView {
                VStack(spacing: 14) {
                    Hurtigdatoer(dag: dag) { dag = $0 }
                    Dagsvalg(dag: $dag, minutt: $minutt)
                    if dag != nil {
                        Button("Fjern dato") { dag = nil; minutt = nil }.buttonStyle(Hovedknapp(slag: .rolig))
                    }
                }
                .padding(.horizontal, 18).padding(.bottom, 24)
            }
        }
        .arkstil()
    }
}

private struct Dagsvalg: View {
    @Binding var dag: Dag?
    @Binding var minutt: Int?
    @Environment(Navigasjon.self) private var nav
    @State private var maaned = 0

    var body: some View {
        VStack(spacing: 14) {
            Maanedskalender(maaned: $maaned, valgt: dag) { d in
                Haptikk.spill(.valg)
                withAnimation(.snappy(duration: 0.2)) { dag = d }
            }
            .padding(14).background(Farge.kort, in: .rect(cornerRadius: 24))
            Kort {
                Bryterrad(ikon: "clock", tittel: "Klokkeslett", paa: Binding(
                    get: { minutt != nil },
                    set: { paa in withAnimation(.snappy(duration: 0.25)) { minutt = paa ? min(1380, (Klokke.minutt(.now) / 60 + 1) * 60) : nil; if paa, dag == nil { dag = nav.idag } } }
                ))
                if minutt != nil {
                    DatePicker("Klokkeslett", selection: tid, displayedComponents: .hourAndMinute)
                        .datePickerStyle(.wheel).labelsHidden().environment(\.locale, Locale(identifier: "nb_NO")).frame(maxWidth: .infinity)
                }
            }
        }
        .onAppear {
            if let dag { maaned = (dag.aar - nav.idag.aar) * 12 + dag.maaned - nav.idag.maaned }
        }
    }

    private var tid: Binding<Date> {
        Binding(
            get: { Dag(2027, 1, 14).tidspunkt(minutt: minutt ?? 0) ?? .now },
            set: { minutt = Klokke.minutt($0) }
        )
    }
}

struct ListeArk: View {
    let liste: Liste?
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.dismiss) private var lukk
    @State private var navn: String
    @State private var ikon: String
    @FocusState private var skriver: Bool

    static let ikoner = [
        ("list.bullet", "Liste"), ("house", "Hus"), ("person.2", "Folk"), ("bag", "Pose"), ("cart", "Handlevogn"), ("briefcase", "Koffert"),
        ("mountain.2", "Fjell"), ("car", "Bil"), ("heart", "Hjerte"), ("figure.run", "Trening"), ("book", "Bok"), ("graduationcap", "Skole"),
        ("airplane", "Fly"), ("gift", "Gave"), ("fork.knife", "Mat"), ("leaf", "Blad"), ("pawprint", "Dyr"), ("wrench.and.screwdriver", "Verktøy"),
    ]

    init(liste: Liste?) {
        self.liste = liste
        _navn = State(initialValue: liste?.navn ?? "")
        _ikon = State(initialValue: liste?.ikon ?? "list.bullet")
    }

    var body: some View {
        VStack(spacing: 0) {
            Arktopp(tittel: liste == nil ? "Ny liste" : "Listeinfo", kanLagre: !navn.trimmet.isEmpty, lukk: { lukk() }, lagre: lagre)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TextField("Navn på listen", text: $navn).font(.snart(18, .middels)).focused($skriver).submitLabel(.done).onSubmit(lagre)
                        .padding(.horizontal, 16).frame(minHeight: 56).background(Farge.felt, in: .rect(cornerRadius: 18))
                        .accessibilityIdentifier("listenavn")
                    Overskrift("Ikon")
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 50), spacing: 8)], spacing: 8) {
                        ForEach(Self.ikoner, id: \.0) { i in
                            Button { Haptikk.spill(.valg); withAnimation(.snappy(duration: 0.2)) { ikon = i.0 } } label: {
                                Image(systemName: i.0).font(.system(size: 19, weight: .medium)).frame(maxWidth: .infinity, minHeight: 50)
                                    .foregroundStyle(ikon == i.0 ? Farge.bakgrunn : Farge.tekst)
                                    .background(ikon == i.0 ? Farge.tekst : Farge.felt, in: .rect(cornerRadius: 16))
                            }
                            .buttonStyle(Trykkstil())
                            .accessibilityLabel(i.1).accessibilityAddTraits(ikon == i.0 ? .isSelected : [])
                        }
                    }
                    if let liste {
                        let alle = liste.synligeOppgaver, ferdige = alle.count { $0.erFullfoert }
                        Overskrift("Oversikt")
                        Kort(linje: 16) {
                            Radinnhold(ikon: nil, tittel: "Åpne", verdi: "\(alle.count - ferdige)", pil: false)
                            Radinnhold(ikon: nil, tittel: "Fullført", verdi: "\(ferdige)", pil: false)
                        }
                    }
                }
                .padding(.horizontal, 18).padding(.bottom, 24)
            }
        }
        .safeAreaInset(edge: .top) {
            if handlinger.lagringsfeil {
                Text("Kunne ikke lagre. Prøv igjen.").font(.rad).foregroundStyle(Farge.fare)
            }
        }
        .arkstil()
        .presentationDetents([.medium, .large])
        .onAppear { skriver = liste == nil }
    }

    private func lagre() {
        let n = navn.trimmet
        guard !n.isEmpty else { return }
        if let liste {
            liste.navn = n
            liste.ikon = ikon
        } else {
            handlinger.kontekst.insert(Liste(navn: n, ikon: ikon))
        }
        guard handlinger.lagre() else { return }
        lukk()
        handlinger.meld(liste == nil ? "Listen er laget" : "Listen er oppdatert")
    }
}

struct SmartlisteArk: View {
    let smart: Smartliste?
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.dismiss) private var lukk
    @Query(sort: \Etikett.navn) private var etiketter: [Etikett]
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil && $0.fullfoert == nil }) private var alle: [Oppgave]
    @State private var navn: String
    @State private var regler: SmartRegler

    init(smart: Smartliste?) {
        self.smart = smart
        _navn = State(initialValue: smart?.navn ?? "")
        _regler = State(initialValue: smart?.regler ?? SmartRegler())
    }

    var body: some View {
        let treff = alle.count { regler.passer($0, idag: nav.idag) }
        VStack(spacing: 0) {
            Arktopp(tittel: smart == nil ? "Ny smartliste" : "Rediger smartliste", kanLagre: !navn.trimmet.isEmpty, lukk: { lukk() }, lagre: lagre)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    TextField("Navn", text: $navn).font(.snart(18, .middels)).submitLabel(.done)
                        .padding(.horizontal, 16).frame(minHeight: 56).background(Farge.felt, in: .rect(cornerRadius: 18))
                        .accessibilityIdentifier("smartnavn")
                    Overskrift("Vis oppgaver som har alt dette")
                    Kort {
                        Valgrad(ikon: "tag", tittel: "Etikett", verdi: regler.etikett.map { "#\($0)" } ?? "Alle", valg: $regler.etikett) {
                            Text("Alle").tag(String?.none)
                            ForEach(etiketter) { Text("#\($0.navn)").tag(String?.some($0.navn)) }
                        }
                        Valgrad(ikon: "exclamationmark", tittel: "Prioritet", verdi: regler.minstePrioritet == 0 ? "Alle" : "\(Prioritet.tekst(regler.minstePrioritet)) eller mer", valg: $regler.minstePrioritet) {
                            Text("Alle").tag(0)
                            ForEach(1..<4) { Text($0 == 3 ? "Høy" : "\(Prioritet.tekst($0)) eller mer").tag($0) }
                        }
                        Bryterrad(ikon: "flag", tittel: "Bare flagget", paa: $regler.flagget)
                        Bryterrad(ikon: "calendar", tittel: "Neste sju dager", under: "Også oppgaver over fristen", paa: $regler.nesteSjuDager)
                    }
                    Text("\(Norsk.antall(treff, "oppgave", "oppgaver")) passer nå").font(.under).foregroundStyle(Farge.dempet).monospacedDigit().padding(.horizontal, 4)
                }
                .padding(.horizontal, 18).padding(.bottom, 24)
            }
        }
        .safeAreaInset(edge: .top) {
            if handlinger.lagringsfeil {
                Text("Kunne ikke lagre. Prøv igjen.").font(.rad).foregroundStyle(Farge.fare)
            }
        }
        .arkstil()
    }

    private func lagre() {
        let n = navn.trimmet
        guard !n.isEmpty else { return }
        if let smart {
            smart.navn = n
            smart.regler = regler
        } else {
            handlinger.kontekst.insert(Smartliste(navn: n, regler: regler))
        }
        guard handlinger.lagre() else { return }
        lukk()
        handlinger.meld("Smartlisten er lagret")
    }
}
