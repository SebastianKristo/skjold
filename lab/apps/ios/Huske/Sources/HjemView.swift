import SwiftUI
#if os(iOS)
import UIKit
#endif

/* ---------------- Skjold Huske: forsiden og sidepanelet ---------------- */
// Det samme innholdet to steder: forsiden på iPhone (NavigationStack) og sidepanelet på iPad og Mac (NavigationSplitView).
// Øverst de faste listene som fargede kort i to kolonner. Under: «Mine lister» som gruppert liste med runde ikoner i
// listefargen, antall og pil, og gruppene (som kan foldes). Verktøylinja: profil og Skjold-tjenestene til venstre, ny liste,
// «…» og søk til høyre. Den runde +-knappen nede til høyre legges på av HovedView.

struct HjemView: View {
    enum Modus { case forside, sidepanel }

    let modus: Modus
    let velg: (HuskeUtvalg) -> Void
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark

    init(modus: Modus, velg: @escaping (HuskeUtvalg) -> Void) {
        self.modus = modus
        self.velg = velg
    }

    private var valg: Binding<HuskeUtvalg?> {
        Binding(get: { modus == .sidepanel ? store.utvalg : nil }, set: { if let u = $0 { velg(u) } })
    }

    var body: some View {
        Group {
            if modus == .sidepanel {
                List(selection: valg) { innhold }
            } else {
                List { innhold }
            }
        }
        #if os(iOS)
        .listStyle(.insetGrouped)
        #else
        .listStyle(.sidebar)
        #endif
        .refreshable { await store.oppfrisk() }
        #if os(macOS)
        .navigationTitle("Huske")
        #else
        .navigationTitle(modus == .forside ? "" : "Huske")
        #endif
        .toolbar { verktoy }
    }

    @ViewBuilder private var innhold: some View {
        Section {
            HuskeSmartRutenett(valgt: modus == .sidepanel ? store.utvalg : nil) { velg($0) }
                .listRowInsets(EdgeInsets(top: DS.Space.xs, leading: 0, bottom: DS.Space.sm, trailing: 0))
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
        }
        if store.utenNett {
            Section {
                Label("Uten nett. Viser det som ble hentet sist.", systemImage: "wifi.slash")
                    .font(HuskeSkrift.sora(14, relativTil: .subheadline))
                    .foregroundStyle(.secondary)
            }
        }
        let deler = store.gruppert
        ForEach(Array(deler.enumerated()), id: \.element.id) { i, del in
            Section {
                if !(del.gruppe?.collapsed ?? false) {
                    ForEach(del.lister) { l in listeRad(l) }
                    if del.lister.isEmpty {
                        Text("Ingen lister. Hold inne en liste og velg «Flytt til gruppe».")
                            .font(HuskeSkrift.sora(13, relativTil: .footnote))
                            .foregroundStyle(.secondary)
                    }
                }
            } header: {
                VStack(alignment: .leading, spacing: DS.Space.sm) {
                    if i == 0 {
                        Text("Mine lister")
                            .font(HuskeSkrift.sora(24, .semibold, relativTil: .title2))
                            .foregroundStyle(.primary)
                            .accessibilityAddTraits(.isHeader)
                    }
                    gruppeTopp(del, alene: deler.count == 1)
                }
                .textCase(nil)
            } footer: {
                if i == deler.count - 1, let ha = store.oversikt?.ha?.text {
                    Label(ha, systemImage: "house")
                        .font(HuskeSkrift.sora(12, relativTil: .footnote))
                }
            }
        }
    }

    /* ---------- Listene ---------- */

    @ViewBuilder private func listeRad(_ l: HuskeListe) -> some View {
        Group {
            if modus == .forside {
                NavigationLink(value: HuskeRute.utvalg(.liste(l.id))) {
                    HuskeListeRad(liste: l)
                }
            } else {
                HuskeListeRad(liste: l, valgt: store.utvalg == .liste(l.id))
                    .tag(HuskeUtvalg.liste(l.id))
            }
        }
        .dropDestination(for: String.self) { ider, _ in
            for i in ider.compactMap({ Int($0) }) { store.flytt(i, tilListe: l.id) }
            return true
        }
        .contextMenu { ListeMeny(liste: l) }
    }

    /// Toppen på en gruppe: navnet og en pil som folder gruppen (lagres på serveren). Uten grupper: ingenting.
    @ViewBuilder private func gruppeTopp(_ del: HuskeGruppeVisning, alene: Bool) -> some View {
        if let g = del.gruppe {
            Button { store.veksleGruppe(g) } label: {
                HStack {
                    Text(g.name).font(HuskeSkrift.sora(15, .semibold, relativTil: .subheadline))
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .rotationEffect(.degrees(g.collapsed ? -90 : 0))
                }
                .foregroundStyle(.secondary)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(g.name + (g.collapsed ? ", lukket" : ", åpen"))
        } else if !alene {
            Text("Uten gruppe").font(HuskeSkrift.sora(15, .semibold, relativTil: .subheadline)).foregroundStyle(.secondary)
        }
    }

    /* ---------- Verktøylinja ---------- */

    @ToolbarContentBuilder private var verktoy: some ToolbarContent {
        ToolbarItemGroup(placement: HuskePlassering.venstre) {
            HuskeProfilMeny()
            Button { ark.appvelger = true } label: { Label("Skjold-tjenestene", systemImage: "square.grid.3x3.fill") }
        }
        ToolbarItemGroup(placement: HuskePlassering.hoyre) {
            Button { ark.nyListe = true } label: { Label("Ny liste", systemImage: "text.badge.plus") }
            Menu {
                HuskeMerMeny()
            } label: {
                Label("Mer", systemImage: "ellipsis")
            }
            if modus == .forside {
                Button { ark.sok = true } label: { Label("Søk", systemImage: "magnifyingglass") }
            }
        }
    }
}

/// Profilbildet øverst til venstre: hvem som er innlogget, Innstillinger, «Hva er nytt» og Logg ut.
struct HuskeProfilMeny: View {
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark

    var body: some View {
        Menu {
            Section(store.navn.isEmpty ? (store.oversikt?.me?.name ?? "Huske") : store.navn) {
                Button { ark.innstillinger = true } label: { Label("Innstillinger", systemImage: "gearshape") }
                Button { HvaErNyttVisning.shared.visAlle() } label: { Label("Hva er nytt", systemImage: "sparkles") }
            }
            Button(role: .destructive) { ark.loggUt = true } label: { Label("Logg ut", systemImage: "rectangle.portrait.and.arrow.right") }
        } label: {
            HuskeAvatar(tekst: store.oversikt?.me?.initials ?? "?", storrelse: 28)
        }
        .accessibilityLabel("Profil og innstillinger")
    }
}

/// «…» på forsiden: rediger lister og grupper, visningen (faner), innstillinger og hent på nytt.
struct HuskeMerMeny: View {
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark
    @AppStorage("huske.faner") private var faner = false

    var body: some View {
        Button { ark.ny = true } label: { Label("Ny påminnelse", systemImage: "plus") }
        Button { ark.nyListe = true } label: { Label("Ny liste", systemImage: "text.badge.plus") }
        Button { ark.grupper = true } label: { Label("Rediger lister og grupper", systemImage: "square.stack") }
        #if os(iOS)
        if UIDevice.current.userInterfaceIdiom == .phone {
            Toggle(isOn: $faner) { Label("Vis listene som faner", systemImage: "rectangle.split.3x1") }
        }
        #endif
        Divider()
        Button { ark.innstillinger = true } label: { Label("Innstillinger", systemImage: "gearshape") }
        Button { Task { await store.oppfrisk() } } label: { Label("Hent på nytt", systemImage: "arrow.clockwise") }
    }
}

/// Menyen for en liste: flytt til gruppe, slett eller forlat.
struct ListeMeny: View {
    let liste: HuskeListe
    @Environment(HuskeStore.self) private var store

    init(liste: HuskeListe) {
        self.liste = liste
    }

    var body: some View {
        Menu {
            ForEach(store.oversikt?.groups ?? []) { g in
                Button(g.name) { store.flyttListe(liste.id, tilGruppe: g.id) }
            }
            Button("Uten gruppe") { store.flyttListe(liste.id, tilGruppe: nil) }
        } label: { Label("Flytt til gruppe", systemImage: "square.stack") }
        if liste.mine {
            Button(role: .destructive) {
                store.utfor { try await $0.slettListe(liste.id); return "Slettet «" + liste.name + "»" }
            } label: { Label("Slett lista", systemImage: "trash") }
        } else {
            Button(role: .destructive) {
                store.utfor { try await $0.forlatListe(liste.id); return "Du har forlatt «" + liste.name + "»" }
            } label: { Label("Forlat lista", systemImage: "rectangle.portrait.and.arrow.right") }
        }
    }
}
