import SwiftUI

/* ---------------- Skjold Huske: oppgavene i en liste eller en fast liste ---------------- */
// Seksjonene og rekkefølgen kommer fra serveren (views og order). I en vanlig liste kan oppgavene dras i ny rekkefølge
// (PUT /api/huske/lists/:id/order). I de faste listene kan en oppgave dras til en liste i sidepanelet (iPad og Mac).
// Sveip: Ferdig og Utsett. Hold inne (eller høyreklikk): Merk, Utsett, Flytt til liste og Slett.

struct OppgaveListeView: View {
    let utvalg: HuskeUtvalg
    /// Feltet «Skriv som du snakker» øverst (iPad og Mac). På iPhone ligger det nederst.
    var skrivOverst: Bool = false
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @State private var visGjort = false
    @State private var visDel = false

    init(utvalg: HuskeUtvalg, skrivOverst: Bool = false) {
        self.utvalg = utvalg
        self.skrivOverst = skrivOverst
    }

    private var listeId: String? {
        if case .liste(let l) = utvalg { return l }
        return nil
    }

    var body: some View {
        let seksjoner = store.seksjoner(utvalg)
        List {
            Section {
                topp
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: DS.Space.sm, leading: DS.Space.lg, bottom: DS.Space.sm, trailing: DS.Space.lg))
            }
            if !store.ko.isEmpty {
                Section {
                    ForEach(store.ko) { p in koRad(p) }
                } header: {
                    seksjonsTittel("Venter på nett · \(store.ko.count)", tone: nil)
                }
            }
            ForEach(seksjoner) { sek in
                Section {
                    if let listeId {
                        ForEach(sek.oppgaver) { t in rad(t, visListe: false) }
                            .onMove { fra, til in store.flyttIListe(listeId, fra: fra, til: til) }
                    } else {
                        ForEach(sek.oppgaver) { t in
                            rad(t, visListe: true).draggable(String(t.id))
                        }
                    }
                } header: {
                    if let t = sek.tittel { seksjonsTittel(t, tone: sek.tone) }
                }
            }
            if seksjoner.isEmpty && store.ko.isEmpty { tom }
            if let listeId {
                let gjort = store.ferdige(iListe: listeId)
                if !gjort.isEmpty {
                    Section {
                        if visGjort { ForEach(gjort) { t in rad(t, visListe: false) } }
                    } header: {
                        Button {
                            withAnimation(.easeOut(duration: DS.Motion.fast)) { visGjort.toggle() }
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: visGjort ? "chevron.down" : "chevron.right").font(.system(size: 9, weight: .bold))
                                Text("GJORT · \(gjort.count)")
                            }
                            .font(HuskeSkrift.mono(10.5))
                            .foregroundStyle(HuskeFarge.f(.textTertiary, s))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .environment(\.defaultMinListRowHeight, 10)
        .refreshable { await store.oppfrisk() }
        .sheet(isPresented: $visDel) {
            if let l = store.liste(listeId) { DelListeView(liste: l).environment(store) }
        }
    }

    /* ---------- Toppen ---------- */

    @ViewBuilder private var topp: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            HStack(alignment: .center, spacing: DS.Space.sm) {
                switch utvalg {
                case .smart(let id):
                    Image(systemName: HuskeFarge.smartSymbol(id)).font(.system(size: 13, weight: .bold)).foregroundStyle(DS.onCategory)
                        .frame(width: 26, height: 26).background(HuskeFarge.smart(id), in: Circle())
                case .liste(let id):
                    RoundedRectangle(cornerRadius: 3, style: .continuous).fill(HuskeFarge.liste(store.liste(id)?.color)).frame(width: 12, height: 12)
                }
                Text(store.tittel(utvalg))
                    .font(HuskeSkrift.sora(28, .semibold, relativTil: .title))
                    .foregroundStyle(HuskeFarge.f(.textPrimary, s))
                    .lineLimit(1)
                Spacer()
                if let l = store.liste(listeId) {
                    HuskeStolpemaler(fylt: l.meter, tekst: l.meterText, hoyde: 18)
                }
            }
            if let u = undertekst { Text(u).font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.textTertiary, s)) }
            if let l = store.liste(listeId), l.sharedText != nil || l.mine {
                HStack(spacing: DS.Space.sm) {
                    if l.members.count > 1 { HuskeMedlemmer(medlemmer: l.members) }
                    Text(l.sharedText ?? "Bare deg").font(HuskeSkrift.sora(12)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                    Spacer()
                    if l.mine {
                        Button { visDel = true } label: {
                            Label("Del", systemImage: "person.2").font(HuskeSkrift.sora(12, .semibold))
                                .padding(.horizontal, 10).padding(.vertical, 5)
                                .huskeGlass(Capsule(), interaktiv: true)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            if skrivOverst { SkrivFelt(plassholder: "Ny oppgave … prøv «tannlege fredag kl 10»").padding(.top, DS.Space.xs) }
            if store.utenNett {
                Label("Uten nett. Viser det som ble hentet sist.", systemImage: "wifi.slash")
                    .font(HuskeSkrift.sora(12)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
            }
        }
    }

    private var undertekst: String? {
        switch utvalg {
        case .smart(let id): return store.oversikt?.smart.first { $0.id == id }?.description
        case .liste(let id): return store.liste(id)?.sub
        }
    }

    private func seksjonsTittel(_ t: String, tone: String?) -> some View {
        Text(t.uppercased())
            .font(HuskeSkrift.mono(10.5))
            .tracking(1)
            .foregroundStyle(tone == "over" ? HuskeFarge.f(.danger, s) : HuskeFarge.f(.textTertiary, s))
    }

    private var tom: some View {
        VStack(spacing: DS.Space.sm) {
            Image(systemName: "checkmark.circle").font(.system(size: 30)).foregroundStyle(HuskeFarge.gull)
            Text(utvalg == .smart("gjort") ? "Ingenting fullført de siste 30 dagene" : "Ingenting her")
                .font(HuskeSkrift.sora(14, .semibold)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, DS.Space.xxl)
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }

    /* ---------- Radene ---------- */

    private func rad(_ t: HuskeOppgave, visListe: Bool) -> some View {
        HuskeOppgaveRad(oppgave: t, visListe: visListe, valgt: store.valgtOppgave == t.id)
            .onTapGesture { store.valgtOppgave = t.id }
            .listRowBackground(Color.clear)
            .listRowSeparatorTint(HuskeFarge.f(.lineSubtle, s))
            .listRowInsets(EdgeInsets(top: 0, leading: DS.Space.sm, bottom: 0, trailing: DS.Space.sm))
            .swipeActions(edge: .leading, allowsFullSwipe: true) {
                Button { store.veksleFerdig(t) } label: { Label(t.done ? "Angre" : "Ferdig", systemImage: "checkmark") }
                    .tint(HuskeFarge.gullMork)
            }
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                Button(role: .destructive) { store.slett(t) } label: { Label("Slett", systemImage: "trash") }
                if !t.done {
                    Button { store.utsett(t) } label: { Label("Utsett", systemImage: "moon.zzz") }
                        .tint(DS.category(.blue))
                }
            }
            .contextMenu { OppgaveMeny(oppgave: t) }
    }

    private func koRad(_ p: HuskeKoPunkt) -> some View {
        HStack(spacing: DS.Space.md) {
            Image(systemName: "icloud.and.arrow.up").foregroundStyle(HuskeFarge.f(.textTertiary, s)).frame(width: 20)
            VStack(alignment: .leading, spacing: 2) {
                Text(p.tittel).font(HuskeSkrift.sora(14.5, .semibold)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                if !p.bitTekst.isEmpty { Text(p.bitTekst).font(HuskeSkrift.mono(10.5)).foregroundStyle(HuskeFarge.f(.textTertiary, s)) }
            }
            Spacer()
        }
        .padding(.vertical, 8)
        .listRowBackground(Color.clear)
        .swipeActions { Button(role: .destructive) { store.fjernFraKo(p) } label: { Label("Fjern", systemImage: "trash") } }
        .contextMenu { Button(role: .destructive) { store.fjernFraKo(p) } label: { Label("Fjern", systemImage: "trash") } }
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
        Button { store.veksleFerdig(oppgave) } label: { Label(oppgave.done ? "Marker som ikke gjort" : "Ferdig", systemImage: "checkmark.circle") }
        Button { store.veksleMerket(oppgave) } label: { Label(oppgave.flag ? "Fjern merket" : "Merk", systemImage: oppgave.flag ? "bookmark.slash" : "bookmark") }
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
