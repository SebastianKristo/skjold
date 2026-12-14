import SwiftUI

/* ---------------- Skjold Huske: påminnelsene i en liste eller en fast liste ---------------- */
// Stor tittel i listefargen, seksjoner som kan foldes, rund ring, dato i rødt når den er forfalt, og en tom rad nederst
// for å skrive en ny rett inn. Seksjonene og rekkefølgen kommer fra serveren (views og order). I en vanlig liste kan
// påminnelsene dras i ny rekkefølge (PUT /api/huske/lists/:id/order). I de faste listene kan en påminnelse dras til en liste
// i sidepanelet (iPad og Mac). Sveip: Fullført og Utsett til venstre, Slett, Flagg og Detaljer til høyre.

struct OppgaveListeView: View {
    let utvalg: HuskeUtvalg
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark
    @Environment(\.colorScheme) private var s
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var bredde
    #endif
    @State private var visFullforte = false
    @State private var lukket: Set<String> = []
    @State private var visDel = false
    @State private var nyttNavn = ""
    @State private var endrerNavn = false

    init(utvalg: HuskeUtvalg) {
        self.utvalg = utvalg
    }

    private var listeId: String? {
        if case .liste(let l) = utvalg { return l }
        return nil
    }

    private var farge: Color {
        switch utvalg {
        case .smart(let id): return HuskeFarge.smart(id)
        case .liste(let id): return HuskeFarge.liste(store.liste(id)?.color)
        }
    }

    private var kanSkrive: Bool { utvalg != .smart("gjort") }

    private var smal: Bool {
        #if os(iOS)
        return bredde == .compact
        #else
        return false
        #endif
    }

    var body: some View {
        let seksjoner = store.seksjoner(utvalg)
        List {
            Section {
                topp
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: DS.Space.sm, leading: DS.Space.lg, bottom: DS.Space.xs, trailing: DS.Space.lg))
            }
            if !store.ko.isEmpty {
                Section {
                    ForEach(store.ko) { p in koRad(p) }
                } header: {
                    seksjonsTopp(HuskeSeksjonVisning(id: "ko", tittel: "Venter på nett · \(store.ko.count)", tone: nil, oppgaver: []), kanFoldes: false)
                }
            }
            ForEach(seksjoner) { sek in
                Section {
                    if !lukket.contains(sek.id) {
                        if let listeId {
                            ForEach(sek.oppgaver) { t in rad(t, visListe: false) }
                                .onMove { fra, til in store.flyttIListe(listeId, fra: fra, til: til) }
                        } else {
                            ForEach(sek.oppgaver) { t in
                                rad(t, visListe: true).draggable(String(t.id))
                            }
                        }
                    }
                } header: {
                    if sek.tittel != nil { seksjonsTopp(sek, kanFoldes: true) }
                }
            }
            if kanSkrive {
                Section {
                    HuskeNyRad()
                        .listRowSeparator(.hidden)
                }
            }
            if seksjoner.isEmpty && store.ko.isEmpty && !kanSkrive { tom }
            if let listeId {
                let gjort = store.ferdige(iListe: listeId)
                if !gjort.isEmpty {
                    Section {
                        if visFullforte { ForEach(gjort) { t in rad(t, visListe: false) } }
                    } header: {
                        Button {
                            withAnimation(.easeOut(duration: DS.Motion.fast)) { visFullforte.toggle() }
                        } label: {
                            HStack {
                                Text("Fullført · \(gjort.count)")
                                Spacer()
                                Text(visFullforte ? "Skjul" : "Vis").foregroundStyle(farge)
                            }
                            .font(HuskeSkrift.sora(14, .semibold, relativTil: .subheadline))
                            .foregroundStyle(.secondary)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .textCase(nil)
                    }
                }
            }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, 10)
        .refreshable { await store.oppfrisk() }
        .navigationTitle(store.tittel(utvalg))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar { verktoy }
        .sheet(isPresented: $visDel) {
            if let l = store.liste(listeId) { DelListeView(liste: l).environment(store) }
        }
        .alert("Gi lista nytt navn", isPresented: $endrerNavn) {
            TextField("Navn", text: $nyttNavn)
            Button("Avbryt", role: .cancel) {}
            Button("Lagre") { if let listeId { store.endreListenavn(listeId, til: nyttNavn) } }
        }
    }

    /* ---------- Verktøylinja: del, …, søk ---------- */

    @ToolbarContentBuilder private var verktoy: some ToolbarContent {
        #if os(iOS)
        // Tittelen står stort i lista. I linja øverst vises den ikke, så den ikke står to ganger.
        ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
        #endif
        ToolbarItemGroup(placement: HuskePlassering.hoyre) {
            if let l = store.liste(listeId) {
                if l.mine {
                    Button { visDel = true } label: { Label("Del lista", systemImage: "person.crop.circle.badge.plus") }
                } else {
                    ShareLink(item: delTekst) { Label("Del", systemImage: "square.and.arrow.up") }
                }
            } else {
                ShareLink(item: delTekst) { Label("Del", systemImage: "square.and.arrow.up") }
            }
            Menu {
                listeMeny
            } label: {
                Label("Mer", systemImage: "ellipsis")
            }
            if smal {
                Button { ark.sok = true } label: { Label("Søk", systemImage: "magnifyingglass") }
            }
        }
    }

    @ViewBuilder private var listeMeny: some View {
        if let l = store.liste(listeId) {
            Button { ark.ny = true } label: { Label("Ny påminnelse", systemImage: "plus") }
            Button { withAnimation { visFullforte.toggle() } } label: {
                Label(visFullforte ? "Skjul fullførte" : "Vis fullførte", systemImage: visFullforte ? "eye.slash" : "eye")
            }
            ShareLink(item: delTekst) { Label("Del som tekst", systemImage: "square.and.arrow.up") }
            if l.mine {
                Button { visDel = true } label: { Label("Del med andre", systemImage: "person.2") }
                Button {
                    nyttNavn = l.name
                    endrerNavn = true
                } label: { Label("Gi nytt navn", systemImage: "pencil") }
            }
            Divider()
            ListeMeny(liste: l)
        } else {
            Button { ark.ny = true } label: { Label("Ny påminnelse", systemImage: "plus") }
            ShareLink(item: delTekst) { Label("Del som tekst", systemImage: "square.and.arrow.up") }
            if !lukket.isEmpty {
                Button { withAnimation { lukket = [] } } label: { Label("Vis alle seksjonene", systemImage: "rectangle.expand.vertical") }
            }
        }
        Divider()
        Button { Task { await store.oppfrisk() } } label: { Label("Hent på nytt", systemImage: "arrow.clockwise") }
    }

    /// Lista som tekst (Del): tittelen og de åpne påminnelsene med dato.
    private var delTekst: String {
        var linjer = [store.tittel(utvalg)]
        for sek in store.seksjoner(utvalg) {
            if let t = sek.tittel { linjer.append(""); linjer.append(t) }
            for o in sek.oppgaver { linjer.append("○ " + o.title + (o.dueText.map { " · " + $0 } ?? "")) }
        }
        return linjer.joined(separator: "\n")
    }

    /* ---------- Toppen: stor tittel i listefargen ---------- */

    @ViewBuilder private var topp: some View {
        VStack(alignment: .leading, spacing: DS.Space.xs) {
            HStack(alignment: .firstTextBaseline, spacing: DS.Space.sm) {
                Text(store.tittel(utvalg))
                    .font(HuskeSkrift.sora(34, .semibold, relativTil: .largeTitle))
                    .foregroundStyle(farge)
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                if let l = store.liste(listeId) {
                    HuskeStolpemaler(fylt: l.meter, tekst: l.meterText, farge: farge, hoyde: 18)
                }
            }
            if let u = undertekst {
                Text(u).font(HuskeSkrift.sora(13, relativTil: .footnote)).foregroundStyle(.secondary)
            }
            if let l = store.liste(listeId), l.sharedText != nil {
                HStack(spacing: DS.Space.sm) {
                    if l.members.count > 1 { HuskeMedlemmer(medlemmer: l.members, storrelse: 20) }
                    Text(l.sharedText ?? "").font(HuskeSkrift.sora(13, relativTil: .footnote)).foregroundStyle(.secondary)
                }
            }
            if store.utenNett {
                Label("Uten nett. Viser det som ble hentet sist.", systemImage: "wifi.slash")
                    .font(HuskeSkrift.sora(13, relativTil: .footnote)).foregroundStyle(.secondary)
            }
        }
    }

    private var undertekst: String? {
        switch utvalg {
        case .smart(let id):
            if id == "haster" { return "Det du har merket som haster" }
            return store.oversikt?.smart.first { $0.id == id }?.description
        case .liste(let id): return store.liste(id)?.sub
        }
    }

    /// Seksjonstoppen: fet tittel og en pil som folder seksjonen sammen.
    private func seksjonsTopp(_ sek: HuskeSeksjonVisning, kanFoldes: Bool) -> some View {
        let apen = !lukket.contains(sek.id)
        return Button {
            guard kanFoldes else { return }
            withAnimation(.easeOut(duration: DS.Motion.fast)) {
                if apen { lukket.insert(sek.id) } else { lukket.remove(sek.id) }
            }
        } label: {
            HStack {
                Text(sek.tittel ?? "")
                    .font(HuskeSkrift.sora(19, .semibold, relativTil: .title3))
                    .foregroundStyle(sek.tone == "over" ? HuskeFarge.f(.danger, s) : Color.primary)
                Spacer()
                if kanFoldes {
                    Image(systemName: "chevron.down")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(farge)
                        .rotationEffect(.degrees(apen ? 0 : -90))
                }
            }
            .padding(.top, DS.Space.sm)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .textCase(nil)
        .accessibilityLabel((sek.tittel ?? "") + (kanFoldes ? (apen ? ", åpen" : ", lukket") : ""))
    }

    private var tom: some View {
        ContentUnavailableView {
            Label("Ingenting fullført", systemImage: "checkmark.circle")
        } description: {
            Text("Det du fullfører de siste 30 dagene, havner her.")
        }
        .listRowSeparator(.hidden)
    }

    /* ---------- Radene ---------- */

    private func rad(_ t: HuskeOppgave, visListe: Bool) -> some View {
        HuskeOppgaveRad(oppgave: t, visListe: visListe, valgt: store.valgtOppgave == t.id)
            .huskeRadHandlinger(t)
    }

    private func koRad(_ p: HuskeKoPunkt) -> some View {
        HStack(alignment: .top, spacing: DS.Space.md) {
            Image(systemName: "icloud.and.arrow.up").foregroundStyle(.secondary).frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(p.tittel).font(HuskeSkrift.sora(16, relativTil: .body)).foregroundStyle(.secondary)
                if !p.bitTekst.isEmpty { Text(p.bitTekst).font(HuskeSkrift.mono(11)).foregroundStyle(.tertiary) }
            }
            Spacer()
        }
        .padding(.vertical, 6)
        .swipeActions { Button(role: .destructive) { store.fjernFraKo(p) } label: { Label("Fjern", systemImage: "trash") } }
        .contextMenu { Button(role: .destructive) { store.fjernFraKo(p) } label: { Label("Fjern", systemImage: "trash") } }
    }
}

/* ---------------- Det samme for alle rader: trykk, sveip og hold inne ---------------- */

extension View {
    /// Trykk åpner detaljene. Sveip til høyre: Fullført og Utsett. Til venstre: Slett, Flagg og Detaljer. Hold inne: menyen.
    func huskeRadHandlinger(_ t: HuskeOppgave) -> some View {
        modifier(HuskeRadHandlinger(oppgave: t))
    }
}

private struct HuskeRadHandlinger: ViewModifier {
    let oppgave: HuskeOppgave
    @Environment(HuskeStore.self) private var store

    func body(content: Content) -> some View {
        let t = oppgave
        content
            .onTapGesture { store.valgtOppgave = t.id }
            .swipeActions(edge: .leading, allowsFullSwipe: true) {
                Button { store.veksleFerdig(t) } label: { Label(t.done ? "Angre" : "Fullført", systemImage: t.done ? "arrow.uturn.backward" : "checkmark") }
                    .tint(HuskeFarge.gullMork)
                if !t.done {
                    Button { store.utsett(t) } label: { Label("Utsett", systemImage: "moon.zzz") }
                        .tint(DS.category(.blue))
                }
            }
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                Button(role: .destructive) { store.slett(t) } label: { Label("Slett", systemImage: "trash") }
                Button { store.veksleMerket(t) } label: { Label(t.flag ? "Fjern flagget" : "Flagg", systemImage: t.flag ? "bookmark.slash" : "bookmark") }
                    .tint(HuskeFarge.gull)
                Button { store.valgtOppgave = t.id } label: { Label("Detaljer", systemImage: "info.circle") }
                    .tint(DS.category(.neutral))
            }
            .contextMenu {
                Button { store.valgtOppgave = t.id } label: { Label("Detaljer", systemImage: "info.circle") }
                OppgaveMeny(oppgave: t)
            }
    }
}

/// Menyen for en oppgave (hold inne eller høyreklikk, og «…» i detaljene).
struct OppgaveMeny: View {
    let oppgave: HuskeOppgave
    @Environment(HuskeStore.self) private var store

    init(oppgave: HuskeOppgave) {
        self.oppgave = oppgave
    }

    var body: some View {
        Button { store.veksleFerdig(oppgave) } label: { Label(oppgave.done ? "Marker som ikke fullført" : "Fullført", systemImage: "checkmark.circle") }
        Button { store.veksleMerket(oppgave) } label: { Label(oppgave.flag ? "Fjern flagget" : "Flagg", systemImage: oppgave.flag ? "bookmark.slash" : "bookmark") }
        Button { store.veksleHaster(oppgave) } label: { Label(oppgave.urgent ? "Haster ikke" : "Haster", systemImage: "exclamationmark.2") }
        if !oppgave.done {
            Menu {
                if store.utsettValg.isEmpty {
                    ForEach(HuskeValg.utsettReserve) { v in
                        Button(v.navn) { store.utsett(oppgave, valg: v.id) }
                    }
                } else {
                    ForEach(store.utsettValg) { v in
                        Button(v.label) { store.utsett(oppgave, valg: v.id) }
                    }
                }
                if oppgave.snoozeUntil != nil {
                    Divider()
                    Button("Fjern utsettelsen") { store.utfor { try await $0.fjernUtsettelse(oppgave.id); return nil } }
                }
            } label: { Label("Utsett", systemImage: "moon.zzz") }
        }
        Menu {
            ForEach(store.oversikt?.lists ?? []) { l in
                Button(l.name) { store.flytt(oppgave.id, tilListe: l.id) }
                    .disabled(l.id == oppgave.list)
            }
        } label: { Label("Flytt til liste", systemImage: "folder") }
        Divider()
        Button(role: .destructive) { store.slett(oppgave) } label: { Label("Slett", systemImage: "trash") }
    }
}
