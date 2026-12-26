import SwiftData
import SwiftUI

/// Forklarer hva Glimt gjør. Glimt slås på av seg selv når kontoen har tilgang.
struct GlimtAIInnstillinger: View {
    private let glimt = GlimtAIKonto.delt
    @Environment(Navigasjon.self) private var nav
    @AppStorage("GlimtAI.notat") private var notat = false

    var body: some View {
        Innstillingsramme(tittel: "Glimt") {
            Kort {
                Radinnhold(ikon: "sparkles", tittel: glimt.status.tekst, under: glimt.status.forklaring, pil: false)
                    .accessibilityElement(children: .combine).accessibilityIdentifier("glimtstatus")
                if glimt.status == .ikke_innlogget {
                    Knapperad(ikon: "person.crop.circle", tittel: "Logg inn med Skjold") { nav.gaa(.innlogging) }
                }
            }
            Gruppe("Dette kan Glimt gjøre") {
                Radinnhold(ikon: "text.badge.plus", tittel: "Lage oppgaver", under: "Skriv flere ting i én setning, og få dem som egne oppgaver.", pil: false)
                Radinnhold(ikon: "list.bullet.indent", tittel: "Dele opp", under: "Få forslag til trinn i en stor oppgave.", pil: false)
                Radinnhold(ikon: "sun.max", tittel: "Planlegge dagen", under: "Få forslag til rekkefølge og hva som kan vente.", pil: false)
                Radinnhold(ikon: "magnifyingglass", tittel: "Svare på spørsmål", under: "Spør om oppgavene du har valgt.", pil: false)
            }
            Gruppe("Hva Glimt får se") {
                Bryterrad(ikon: "note.text", tittel: "Ta med notater", paa: $notat)
            }
            Hint("Du ser alt som sendes, og godkjenner hvert forslag før noe endres. Glimt kjører på serveren din. Bilder og lenker sendes aldri.")
        }
        .onAppear { glimt.oppdater() }
    }
}

struct GlimtAIKnapp: View {
    let handling: GlimtAIValg
    let tekst: String
    let oppgaver: [Oppgave]
    /// Brukeren velger selv hvilke oppgaver som skal med.
    var ingenValgt = false
    var ferdig: () -> Void = {}
    @State private var vis = false
    @State private var lagret = false
    @State private var kilde: UUID?
    @Environment(Navigasjon.self) private var nav

    var body: some View {
        Button(handling.navn, systemImage: "sparkles") { GlimtAIKonto.delt.aapneArk += 1; vis = true }
            .buttonStyle(Hovedknapp(slag: .rolig))
            .sheet(isPresented: $vis, onDismiss: {
                GlimtAIKonto.delt.aapneArk = max(0, GlimtAIKonto.delt.aapneArk - 1)
                if let kilde { nav.gaa(.oppgave(kilde)); self.kilde = nil }
                if lagret { lagret = false; ferdig() }
            }) {
                GlimtAIArk(handling: handling, oppgaver: oppgaver, ingenValgt: ingenValgt, tekst: tekst) { id in
                    kilde = id
                    lagret = id == nil
                    vis = false
                }
            }
    }
}

private struct GlimtAIUtkast: Identifiable {
    let id = UUID()
    var valgt = true
    var tittel: String
    var dato = ""
    var tid = ""
    var prioritet = 0
    var liste: UUID?
    var deler = ""

    func verdi(_ sone: String) throws -> Utkast {
        var u = Utkast()
        u.tittel = String(tittel.trimmet.prefix(Skriving.maks))
        u.listeId = liste
        u.prioritet = prioritet
        u.deler = deler.split(separator: "\n").map { Utkast.Del(tittel: String($0).trimmet) }
        guard !u.tittel.isEmpty, u.tittel.utf16.count <= Skriving.maks, u.deler.count <= 20,
              u.deler.allSatisfy({ !$0.tittel.isEmpty && $0.tittel.utf16.count <= 200 }) else { throw GlimtAIFeil.svar }
        if !tid.isEmpty {
            let b = tid.replacingOccurrences(of: ".", with: ":").components(separatedBy: ":")
            guard b.count == 2, let h = Int(b[0]), let m = Int(b[1]), (0...23).contains(h),
                  b[1].count == 2, (0...59).contains(m) else { throw GlimtAIFeil.svar }
            u.minutt = h * 60 + m
        }
        u.dag = try GlimtAIKall.dato(dato.isEmpty ? nil : dato, u.minutt, sone)
        return u
    }
}

private struct GlimtAIArk: View {
    let handling: GlimtAIValg
    let oppgaver: [Oppgave]
    let ingenValgt: Bool
    @State var tekst: String
    let avslutt: (UUID?) -> Void
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.dismiss) private var lukk
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }) private var lister: [Liste]
    @AppStorage(Nokkel.standardliste, store: .felles) private var standard = ""
    @AppStorage("GlimtAI.notat") private var notat = false
    @State private var godkjent = false
    @State private var sendt: GlimtAIKall?
    @State private var kobling: [String: Oppgave] = [:]
    @State private var resultat: GlimtAISvar?
    @State private var utkast: [GlimtAIUtkast] = []
    @State private var hoppOver = Set<UUID>()
    @State private var startet = false
    @State private var valgte = Set<String>()
    @State private var sorter = false
    @State private var jobb: Task<Void, Never>?
    @State private var feil = ""
    private let konto = GlimtAIKonto.delt

    private var grunnlag: [Oppgave] {
        oppgaver.filter { !hoppOver.contains($0.id) && $0.slettet == nil }
    }
    private var listenavn: [String] {
        handling == .tolk ? lister.map { GlimtAIKall.rens($0.navn) }.sorted() : []
    }
    private func rad(_ o: Oppgave, ref: String? = nil) -> GlimtAIRad {
        GlimtAIRad(ref: ref, tittel: GlimtAIKall.rens(o.tittel), dag: o.dag.map(GlimtAIKall.iso),
                   minutt: o.minutt, liste: o.liste.map { GlimtAIKall.rens($0.navn) }, prioritet: o.prioritet,
                   deler: o.sorterteDeloppgaver.map { GlimtAIKall.rens($0.tittel) },
                   notat: notat && !o.notat.isEmpty ? GlimtAIKall.rens(o.notat) : nil)
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(handling.navn).font(.snart(23, .fet, .title2)).accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Lukk") { jobb?.cancel(); lukk() }.frame(minHeight: 44)
            }.padding(.horizontal, 18).padding(.top, 14)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let resultat {
                        if let svar = resultat.svar { Text(verbatim: svar) }
                        ForEach(Array((resultat.usikkert ?? []).enumerated()), id: \.offset) { _, t in
                            Text("Usikkert · \(t)").foregroundStyle(Farge.dempet)
                        }
                        switch handling {
                        case .spor:
                            ForEach(resultat.kilder ?? [], id: \.self) { ref in
                                if let o = kobling[ref], o.slettet == nil {
                                    Button(o.tittel, systemImage: "arrow.up.right") { avslutt(o.id) }.buttonStyle(Hovedknapp(slag: .rolig)).accessibilityIdentifier("glimt-kilde")
                                }
                            }
                        case .planlegg: plan(resultat)
                        case .tolk, .del_opp: redigering
                        }
                        Button("Endre forespørselen") { self.resultat = nil; feil = "" }.frame(minHeight: 44)
                    } else {
                        deling.disabled(jobb != nil)
                    }
                    if !feil.isEmpty { Text(feil).foregroundStyle(Farge.fare) }
                }.padding(18)
            }.scrollDismissesKeyboard(.interactively)
            VStack(spacing: 8) {
                if jobb != nil {
                    ProgressView("Glimt arbeider")
                    Button("Stopp") { jobb?.cancel() }.buttonStyle(Hovedknapp(slag: .rolig))
                } else if resultat == nil {
                    Button("Send til Glimt", action: send).buttonStyle(Hovedknapp())
                        .disabled(((handling == .tolk || handling == .spor) && tekst.trimmet.isEmpty) ||
                                  (handling != .tolk && grunnlag.isEmpty) || konto.status != .paa)
                    if konto.status != .paa { Text(konto.status.forklaring).font(.under).foregroundStyle(Farge.dempet) }
                } else if handling == .planlegg {
                    Button("Godkjenn valgte", action: lagre).buttonStyle(Hovedknapp()).disabled(!sorter && valgte.isEmpty)
                } else if handling != .spor {
                    Button("Lagre valgte", action: lagre).buttonStyle(Hovedknapp()).disabled(!utkast.contains(where: \.valgt))
                }
            }.padding(.horizontal, 18).padding(.bottom, 10)
        }.tint(Farge.tone).arkstil()
        .onAppear {
            if !startet && ingenValgt && oppgaver.count > 1 {
                hoppOver = Set(oppgaver.map(\.id))
            }
            startet = true
        }
        .onDisappear { jobb?.cancel() }
        // Forslaget hører til den gamle kontoen.
        .onChange(of: konto.runde) { jobb?.cancel(); lukk() }
    }

    @ViewBuilder private var deling: some View {
        if handling == .tolk || handling == .spor {
            TextField(handling == .tolk ? "Hva skal du huske?" : "Hva lurer du på?", text: $tekst, axis: .vertical)
                .accessibilityIdentifier("glimt-tekst").textFieldStyle(.roundedBorder)
        }
        Text("Dette sendes").font(.rad).accessibilityAddTraits(.isHeader)
        if !oppgaver.isEmpty { Text("Valgte oppgaver · \(grunnlag.count) av \(oppgaver.count)").font(.under) }
        Text("Dagens dato, klokkeslett og tidssone. \(notat ? "Notater er med." : "Ingen notater.") Glimt kjører på serveren din.").font(.under)
        if !tekst.isEmpty { Text(verbatim: GlimtAIKall.rens(tekst)) }
        if !listenavn.isEmpty { Text("Lister · " + listenavn.joined(separator: ", ")) }
        if oppgaver.count > 1 {
            if grunnlag.isEmpty {
                Button("Velg alle oppgaver") { hoppOver.removeAll() }.frame(minHeight: 44)
            } else {
                Button("Fjern alle valg") { hoppOver = Set(oppgaver.map(\.id)) }.frame(minHeight: 44)
            }
        }
        ForEach(oppgaver) { o in
            let r = rad(o)
            VStack(alignment: .leading, spacing: 6) {
                if oppgaver.count > 1 {
                    Toggle(r.tittel, isOn: Binding(get: { !hoppOver.contains(o.id) }, set: { taMed in
                        if taMed { hoppOver.remove(o.id) } else { hoppOver.insert(o.id) }
                    }))
                } else { Text(verbatim: r.tittel).font(.rad) }
                if !hoppOver.contains(o.id) {
                    Text(verbatim: [r.liste, r.dag, r.minutt.map(Norsk.klokke), "Prioritet \(o.prioritet)"].compactMap { $0 }.joined(separator: " · ")).font(.under)
                    if let deler = r.deler, !deler.isEmpty { Text(verbatim: deler.joined(separator: "\n")) }
                    if let notat = r.notat { Text(verbatim: notat) }
                }
            }.padding(16).background(Farge.kort, in: .rect(cornerRadius: 24))
        }
    }

    private var redigering: some View {
        ForEach($utkast) { $u in
            VStack(alignment: .leading, spacing: 10) {
                Toggle("Ta med", isOn: $u.valgt).accessibilityLabel("Ta med \(u.tittel)")
                TextField("Tittel", text: $u.tittel, axis: .vertical)
                if handling == .tolk {
                    TextField("Dato · ÅÅÅÅ-MM-DD", text: $u.dato).accessibilityLabel("Dato")
                    TextField("Tid · TT:MM", text: $u.tid).accessibilityLabel("Klokkeslett")
                    Picker("Liste", selection: $u.liste) {
                        ForEach(lister) { l in Text(l.navn).tag(Optional(l.id)) }
                    }
                    Picker("Prioritet", selection: $u.prioritet) {
                        ForEach(0...3, id: \.self) { i in Text(Prioritet.tekst(i)).tag(i) }
                    }
                    TextField("Deloppgaver, én per linje", text: $u.deler, axis: .vertical)
                }
            }.textFieldStyle(.roundedBorder).padding(16).background(Farge.kort, in: .rect(cornerRadius: 24))
        }
    }

    @ViewBuilder private func plan(_ r: GlimtAISvar) -> some View {
        Button("Velg alle") {
            valgte = Set((r.endringer ?? []).map(\.ref))
            sorter = r.rekkefolge?.isEmpty == false
        }.frame(minHeight: 44)
        if let orden = r.rekkefolge, !orden.isEmpty {
            Toggle("Bruk rekkefølgen", isOn: $sorter)
            ForEach(Array(orden.enumerated()), id: \.element) { i, ref in
                if let o = kobling[ref] { Text("\(i + 1). \(o.tittel)") }
            }
        }
        ForEach(r.endringer ?? [], id: \.ref) { f in
            if let o = kobling[f.ref] {
                Toggle(o.tittel, isOn: Binding(get: { valgte.contains(f.ref) }, set: { v in
                    if v { valgte.insert(f.ref) } else { valgte.remove(f.ref) }
                }))
                let fra = [o.dag.map(GlimtAIKall.iso), o.minutt.map(Norsk.klokke)].compactMap { $0 }.joined(separator: " ")
                Text("\(fra) → \(f.dag) \(f.minutt.map(Norsk.klokke) ?? "uten klokkeslett")").font(.rad)
                Text(verbatim: f.grunn).foregroundStyle(Farge.dempet)
            }
        }
    }

    private func send() {
        guard jobb == nil else { return }
        feil = ""
        var kart = [String: Oppgave]()
        let valgteOppgaver = grunnlag
        guard valgteOppgaver.count <= 60 else { feil = GlimtAIFeil.stor.localizedDescription; return }
        let rader = valgteOppgaver.map { o in
            let ref = UUID().uuidString
            kart[ref] = o
            return rad(o, ref: ref)
        }
        let k = GlimtAIKall(handling: handling, tekst: GlimtAIKall.rens(tekst),
                            idag: GlimtAIKall.iso(.idag), minutt: Klokke.minutt(.now), tidssone: TimeZone.current.identifier,
                            lister: listenavn, oppgaver: rader)
        kobling = kart
        sendt = k
        jobb = Task {
            defer { jobb = nil }
            do {
                _ = try k.data()
                let r = try await konto.forslag(k)
                try Task.checkCancellation()
                valgte = Set((r.endringer ?? []).map(\.ref))
                sorter = r.rekkefolge?.isEmpty == false
                let std = lister.first { $0.id.uuidString == standard } ?? lister.first(where: \.erInnboks)
                if handling == .del_opp {
                    utkast = (r.nye?.first?.deler ?? []).map { GlimtAIUtkast(tittel: $0) }
                } else {
                    utkast = (r.nye ?? []).map { n in
                        let liste = lister.first { $0.navn == n.liste } ?? std
                        return GlimtAIUtkast(tittel: n.tittel, dato: n.dag ?? "", tid: n.minutt.map(Norsk.klokke) ?? "",
                                             prioritet: n.prioritet ?? 0, liste: liste?.id, deler: (n.deler ?? []).joined(separator: "\n"))
                    }
                }
                resultat = r
            } catch is CancellationError { }
            catch {
                feil = ((error as? GlimtAIFeil) ?? .nett).localizedDescription
            }
        }
    }

    private func lagre() {
        guard !godkjent, let k = sendt, let r = resultat else { return }
        do {
            guard k.idag == GlimtAIKall.iso(.idag), k.tidssone == TimeZone.current.identifier else { throw GlimtAIFeil.utdatert }
            for original in k.oppgaver {
                guard let ref = original.ref, let o = kobling[ref], o.slettet == nil, !handlinger.erMerket(o),
                      rad(o, ref: ref) == original else { throw GlimtAIFeil.utdatert }
            }
            let ok: Bool
            switch handling {
            case .tolk:
                let nye = try utkast.filter(\.valgt).map { try $0.verdi(k.tidssone) }
                ok = handlinger.glimtAINye(nye)
            case .del_opp:
                guard let o = kobling.values.first else { throw GlimtAIFeil.utdatert }
                ok = handlinger.glimtAIDel(o, utkast.filter(\.valgt).map { $0.tittel.trimmet })
            case .planlegg:
                var flytt: [(Oppgave, Dag, Int?)] = []
                for f in r.endringer ?? [] where valgte.contains(f.ref) {
                    guard let o = kobling[f.ref], let d = try GlimtAIKall.dato(f.dag, f.minutt, k.tidssone) else { throw GlimtAIFeil.svar }
                    flytt.append((o, d, f.minutt))
                }
                let orden = sorter ? (r.rekkefolge ?? []).compactMap { kobling[$0] } : []
                ok = handlinger.glimtAIDagsplan(flytt, rekkefolge: orden)
            case .spor: return
            }
            guard ok else { throw GlimtAIFeil.lagring }
            godkjent = true
            avslutt(nil)
        } catch {
            feil = error as? GlimtAIFeil == .svar ? "Kontroller tittel, dato og klokkeslett." : error.localizedDescription
        }
    }
}
