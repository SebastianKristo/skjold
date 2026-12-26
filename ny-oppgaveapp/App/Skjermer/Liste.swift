import SwiftData
import SwiftUI

struct ListeSkjerm: View {
    @Bindable var liste: Liste
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Mappe> { $0.slettet == nil }, sort: \Mappe.rekkefoelge) private var mapper: [Mappe]
    @State private var merket: Set<UUID>?
    @State private var bekreft: Liste?
    @State private var navngir: Navngiving?
    @State private var navn = ""

    enum Navngiving: Identifiable {
        case ny, endre(Seksjon)
        var id: String { if case .endre(let s) = self { s.id.uuidString } else { "ny" } }
    }

    var body: some View {
        let alle = liste.synligeOppgaver
        let aapne = alle.filter { !$0.erFullfoert }.sortert(liste.sortering)
        let ferdige = alle.filter(\.erFullfoert).sorted { ($0.fullfoert ?? .distantPast) > ($1.fullfoert ?? .distantPast) }
        let seksjoner = liste.sorterteSeksjoner

        Group {
            if liste.kolonner && merket == nil {
                kolonner(aapne, seksjoner)
            } else {
                List {
                    Sidetittel(tekst: liste.navn, under: under).siderad(bunn: 14)
                    if aapne.isEmpty && seksjoner.isEmpty {
                        TomSide(ikon: liste.ikon, tittel: "Ingen åpne oppgaver", tekst: "Legg til det første du skal huske.") {
                            Button("Ny oppgave") { nav.nyOppgave() }.buttonStyle(Hovedknapp(slag: .sterk))
                        }
                        .siderad()
                    }
                    rader(aapne.filter { $0.seksjon == nil })
                    ForEach(seksjoner) { s in
                        let i = aapne.filter { $0.seksjon == s }
                        seksjonshode(s, i.count).siderad(topp: 14, bunn: 2)
                        if !s.lukket {
                            rader(i)
                            leggTil(s).siderad()
                        }
                    }
                    if liste.visFullfoerte && !ferdige.isEmpty {
                        Overskrift("Fullført").siderad(topp: 22, bunn: 8)
                        Oppgaverader(oppgaver: ferdige, valg: Radvalg(visDato: true, visListe: false), merket: valgbinding)
                    }
                }
                .underside()
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) { Sakvisning(slag: .list, id: liste.fjern).padding(.horizontal, 18) }
        .toolbar { verktoy(alle) }
        .flervalg($merket, oppgaver: alle)
        .bekreftSletting($bekreft) { nav.sti.removeLast() }
        .alert(tittelNavngiving, isPresented: .init(get: { navngir != nil }, set: { if !$0 { navngir = nil } }), presenting: navngir) { n in
            TextField("Navn", text: $navn)
            Button("Lagre") { lagreSeksjon(n) }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private var under: String? {
        let deler = [liste.mappe?.navn, liste.delt ? "Delt liste" : nil,
                     liste.sortering == .manuell ? nil : "Sortert etter \(liste.sortering.navnet.lowercased())"].compactMap(\.self)
        return deler.isEmpty ? nil : deler.joined(separator: " · ")
    }

    private var valgbinding: Binding<Set<UUID>>? { Binding($merket) }

    private func rader(_ o: [Oppgave]) -> some View {
        Oppgaverader(
            oppgaver: o, valg: Radvalg(visDato: true, visListe: false), merket: valgbinding,
            flytt: liste.sortering == .manuell ? { handlinger.sorterOm(o, fra: $0, til: $1) } : nil
        )
    }

    private func seksjonshode(_ s: Seksjon, _ antall: Int) -> some View {
        HStack(spacing: 4) {
            Foldeoverskrift(tekst: s.navn, antall: antall, aapen: !s.lukket) { s.lukket.toggle(); handlinger.lagre() }
            Menu {
                Button("Gi nytt navn", systemImage: "pencil") { navn = s.navn; navngir = .endre(s) }
                Button("Slett seksjonen", systemImage: "trash", role: .destructive) { handlinger.slettSeksjon(s) }
            } label: {
                Image(systemName: "ellipsis").frame(width: 44, height: 44).foregroundStyle(Farge.dempet)
            }
            .accessibilityLabel("Valg for \(s.navn)")
        }
    }

    private func leggTil(_ s: Seksjon?) -> some View {
        Button {
            var u = Utkast()
            u.listeId = liste.id
            u.seksjonId = s?.id
            nav.ark = .ny(u)
        } label: {
            HStack(spacing: 12) { Ikon("plus"); Text("Legg til her").font(.snart(16, .halvfet)); Spacer() }
                .foregroundStyle(Farge.dempet).padding(.horizontal, 16).frame(minHeight: 50)
        }
        .buttonStyle(Trykkstil())
    }

    private func kolonner(_ aapne: [Oppgave], _ seksjoner: [Seksjon]) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Sidetittel(tekst: liste.navn, under: nil).padding(.horizontal, 18)
                ScrollView(.horizontal) {
                    HStack(alignment: .top, spacing: 12) {
                        kolonne(nil, aapne.filter { $0.seksjon == nil })
                        ForEach(seksjoner) { s in kolonne(s, aapne.filter { $0.seksjon == s }) }
                    }
                    .scrollTargetLayout()
                }
                .contentMargins(.horizontal, 18, for: .scrollContent)
                .scrollTargetBehavior(.viewAligned)
                .scrollIndicators(.hidden)
            }
            .padding(.bottom, 100)
        }
        .underside()
    }

    private func kolonne(_ s: Seksjon?, _ o: [Oppgave]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Overskrift(tekst: s?.navn ?? "Uten seksjon") { Text("\(o.count)") }
            VStack(spacing: 0) {
                ForEach(Array(o.enumerated()), id: \.element.id) { i, x in
                    Oppgaverad(oppgave: x, valg: Radvalg(visDato: true, visListe: false), forste: i == 0, siste: i == o.count - 1, kanSveipes: false)
                }
            }
            leggTil(s)
        }
        .containerRelativeFrame(.horizontal) { b, _ in b * 0.82 }
    }

    @ToolbarContentBuilder private func verktoy(_ alle: [Oppgave]) -> some ToolbarContent {
        if merket == nil {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu("Sorter", systemImage: "arrow.up.arrow.down") {
                    Picker("Sorter etter", selection: $liste.sortering) {
                        ForEach(Sortering.allCases, id: \.self) { Text($0.navnet).tag($0) }
                    }
                }
                Menu("Mer", systemImage: "ellipsis") {
                    Button("Listeinfo", systemImage: "info.circle") { nav.ark = .liste(liste) }
                    Button("Velg flere", systemImage: "checkmark.circle") { withAnimation { merket = [] } }
                    Button("Ny seksjon", systemImage: "rectangle.split.1x2") { navn = ""; navngir = .ny }
                    Section {
                        Toggle("Vis som kolonner", systemImage: "rectangle.split.3x1", isOn: $liste.kolonner)
                        Toggle("Vis fullførte", systemImage: "eye", isOn: $liste.visFullfoerte)
                    }
                    if !liste.erInnboks {
                        Menu("Flytt til mappe", systemImage: "folder") {
                            Button("Ingen mappe") { handlinger.flytt(liste, til: nil) }
                            ForEach(mapper) { m in Button(m.navn) { handlinger.flytt(liste, til: m) } }
                        }
                        Button("Slett listen", systemImage: "trash", role: .destructive) { bekreft = liste }
                    }
                }
            }
        }
    }

    private var tittelNavngiving: String { if case .endre = navngir { "Gi seksjonen nytt navn" } else { "Ny seksjon" } }

    private func lagreSeksjon(_ n: Navngiving) {
        let t = navn.trimmet
        guard !t.isEmpty else { return }
        switch n {
        case .ny:
            let s = Seksjon(navn: t)
            handlinger.kontekst.insert(s)
            withAnimation { s.liste = liste }
        case .endre(let s): s.navn = t
        }
        handlinger.lagre()
    }
}

/// Alle visninger som fyller seg selv: I dag, Flagget, etiketter og smartlister.
struct UtvalgSkjerm: View {
    enum Kilde { case fast(FastVisning), smart(Smartliste), etikett(String) }
    let kilde: Kilde
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil }) private var alle: [Oppgave]
    @State private var sortering = Sortering.frist
    @State private var merket: Set<UUID>?
    @State private var bekreftRydding = false

    var body: some View {
        let passer = alle.filter(erMed)
        let o = erFullfoert ? passer.sorted { ($0.fullfoert ?? .distantPast) > ($1.fullfoert ?? .distantPast) } : passer.sortert(sortering)
        List {
            Sidetittel(tekst: navn, under: under).siderad(bunn: 14)
            if o.isEmpty {
                TomSide(ikon: ikon, tittel: "Ingenting her", tekst: erFullfoert ? "Fullførte oppgaver vises her." : "Oppgaver som passer, dukker opp av seg selv.").siderad()
            }
            Oppgaverader(oppgaver: o, valg: Radvalg(visDato: true), merket: Binding($merket))
            if erFullfoert && !o.isEmpty && merket == nil {
                Button("Fjern alle fullførte") { bekreftRydding = true }.buttonStyle(Hovedknapp(slag: .rolig)).siderad(topp: 18)
            }
        }
        .underside()
        .toolbar {
            if merket == nil {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if !erFullfoert {
                        Menu("Sorter", systemImage: "arrow.up.arrow.down") {
                            Picker("Sorter etter", selection: $sortering) {
                                ForEach(Sortering.allCases.filter { $0 != .manuell }, id: \.self) { Text($0.navnet).tag($0) }
                            }
                        }
                    }
                    Menu("Mer", systemImage: "ellipsis") {
                        Button("Velg flere", systemImage: "checkmark.circle") { withAnimation { merket = [] } }
                        if case .smart(let s) = kilde {
                            Button("Rediger regler", systemImage: "pencil") { nav.ark = .smart(s) }
                            Button("Slett smartliste", systemImage: "trash", role: .destructive) { nav.sti.removeLast(); handlinger.slettSmart(s) }
                        }
                    }
                }
            }
        }
        .flervalg($merket, oppgaver: o)
        .alert("Fjerne \(o.count) fullførte?", isPresented: $bekreftRydding) {
            Button("Fjern", role: .destructive) { handlinger.slett(o) }
            Button("Avbryt", role: .cancel) {}
        } message: { Text("Du kan angre rett etterpå.") }
    }

    private var erFullfoert: Bool { if case .fast(.fullfoert) = kilde { true } else { false } }

    private func erMed(_ o: Oppgave) -> Bool {
        switch kilde {
        case .fast(let f): f.passer(o, idag: nav.idag)
        case .smart(let s): s.regler.passer(o, idag: nav.idag)
        case .etikett(let e): !o.erFullfoert && o.etikettNavn.contains(e)
        }
    }

    private var navn: String {
        switch kilde {
        case .fast(let f): f.navn
        case .smart(let s): s.navn
        case .etikett(let e): "#\(e)"
        }
    }

    private var ikon: String {
        switch kilde {
        case .fast(let f): f.ikon
        case .smart: "line.3.horizontal.decrease.circle"
        case .etikett: "tag"
        }
    }

    private var under: String? { if case .smart(let s) = kilde { s.regler.beskrivelse } else { nil } }
}

struct Sidetittel: View {
    let tekst: String
    var under: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(tekst).font(.snart(33, .fet, .largeTitle)).tracking(-0.8).accessibilityAddTraits(.isHeader)
            if let under { Text(under).font(.snart(16)).foregroundStyle(Farge.dempet) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension View {
    /// Oppsettet for sider under hovedsidene.
    func underside() -> some View {
        listStyle(.plain)
            .modifier(OppfriskListe())
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .contentMargins(.bottom, 100, for: .scrollContent)
            .background(Farge.bakgrunn.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .foregroundStyle(Farge.tekst)
    }

    func flervalg(_ merket: Binding<Set<UUID>?>, oppgaver: [Oppgave]) -> some View {
        modifier(Flervalg(merket: merket, oppgaver: oppgaver))
    }
}

private struct Flervalg: ViewModifier {
    @Binding var merket: Set<UUID>?
    let oppgaver: [Oppgave]
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]
    @Query(sort: \Etikett.navn) private var etiketter: [Etikett]
    @State private var velgerDato = false
    @State private var bekreft = false

    private var valgte: [Oppgave] { oppgaver.filter { merket?.contains($0.id) ?? false } }
    private var paa: Bool { merket != nil }

    func body(content: Content) -> some View {
        content
            .navigationBarBackButtonHidden(paa)
            .navigationTitle(paa ? "\(merket?.count ?? 0) valgt" : "")
            .toolbar {
                if paa {
                    ToolbarItem(placement: .topBarLeading) {
                        Button(merket?.isEmpty == false ? "Fjern valg" : "Velg alle") {
                            withAnimation { merket = merket?.isEmpty == false ? [] : Set(oppgaver.map(\.id)) }
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) { Button("Ferdig", action: ferdig).fontWeight(.semibold) }
                }
            }
            .toolbarVisibility(paa ? .hidden : .automatic, for: .tabBar)
            .overlay(alignment: .bottom) { if paa { linje } }
            .onChange(of: paa) { nav.velgerFlere = paa }
            .onDisappear { nav.velgerFlere = false }
            .sheet(isPresented: $velgerDato) {
                FlereDatoArk(tittel: "Velg dato", dag: nav.idag, minutt: nil) { handlinger.settDato(valgte, dag: $0, minutt: $1); ferdig() }
            }
            .alert("Slette \(Norsk.antall(valgte.count, "oppgave", "oppgaver"))?", isPresented: $bekreft) {
                Button("Slett", role: .destructive) { handlinger.slett(valgte); ferdig() }
                Button("Avbryt", role: .cancel) {}
            } message: { Text("Du kan angre rett etterpå.") }
    }

    private func ferdig() { withAnimation(.snappy(duration: 0.25)) { merket = nil } }

    private var linje: some View {
        HStack(spacing: 0) {
            Button { velgerDato = true } label: { del("calendar", "Dato") }
            Menu {
                Listemeny(lister: lister) { handlinger.flytt(valgte, til: $0); ferdig() }
            } label: { del("folder", "Flytt") }
            Button { handlinger.flagg(valgte, !valgte.allSatisfy(\.flagget)); ferdig() } label: { del("flag", "Flagg") }
            Menu {
                if etiketter.isEmpty { Text("Lag etiketter i en oppgave først") }
                ForEach(etiketter) { e in Button("#\(e.navn)") { handlinger.merk(valgte, med: e.navn); ferdig() } }
            } label: { del("tag", "Etikett") }
            Button { handlinger.fullfor(valgte); ferdig() } label: { del("checkmark", "Fullfør") }
            Button { bekreft = true } label: { del("trash", "Slett") }
        }
        .buttonStyle(Trykkstil())
        .foregroundStyle(Farge.tekst)
        .disabled(valgte.isEmpty)
        .padding(.horizontal, 8)
        .glassEffect(.regular.interactive(), in: .capsule)
        .padding(.horizontal, 16).padding(.bottom, 8)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }

    private func del(_ ikon: String, _ tekst: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: ikon).font(.system(size: 19, weight: .medium)).frame(height: 24)
            Text(tekst).font(.snart(12, .halvfet, .caption)).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, minHeight: 64)
        .opacity(valgte.isEmpty ? 0.4 : 1)
    }
}
