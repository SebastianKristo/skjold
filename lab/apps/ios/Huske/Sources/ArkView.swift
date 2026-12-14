import SwiftUI
#if os(iOS)
import UIKit
#endif

/* ---------------- Skjold Huske: arkene (deling, grupper og innstillinger) ---------------- */

/// Del en liste: velg hvem som skal ha tilgang (PUT /api/tasks/lists/:id/members). Bare eieren kan dele.
struct DelListeView: View {
    let liste: HuskeListe
    @Environment(HuskeStore.self) private var store
    @Environment(\.dismiss) private var lukk
    @State private var valgte: Set<String> = []

    init(liste: HuskeListe) {
        self.liste = liste
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(store.oversikt?.members ?? []) { p in
                        if p.id != store.oversikt?.me?.id {
                            Button {
                                if valgte.contains(p.id) { valgte.remove(p.id) } else { valgte.insert(p.id) }
                            } label: {
                                HStack {
                                    HuskeAvatar(tekst: HuskeMedlem(id: p.id, name: p.name).forbokstaver, storrelse: 26)
                                    Text(p.name)
                                    Spacer()
                                    if valgte.contains(p.id) { Image(systemName: "checkmark").foregroundStyle(HuskeFarge.gull) }
                                }
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } footer: {
                    Text("De du deler med, ser lista og endringene i sanntid. Påminnelsene går bare til den som har fått oppgaven.")
                }
            }
            .navigationTitle("Del «" + liste.name + "»")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Avbryt") { lukk() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lagre") {
                        let ider = Array(valgte)
                        store.utfor { try await $0.delListe(liste.id, med: ider); return ider.isEmpty ? "Bare deg nå" : "Delt" }
                        lukk()
                    }
                }
            }
            .onAppear { valgte = Set(liste.members.filter { $0.role != "owner" }.map { $0.id }) }
        }
        #if os(macOS)
        .frame(minWidth: 380, minHeight: 420)
        #endif
    }
}

/// Grupper av lister: lag, gi nytt navn, slett, og dra listene i ny rekkefølge (PUT /api/huske/layout).
struct GrupperView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.dismiss) private var lukk
    @State private var nyGruppe = ""
    @State private var endrer: HuskeGruppe?
    @State private var nyttNavn = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        TextField("Ny gruppe", text: $nyGruppe)
                        Button("Lag") {
                            let n = nyGruppe.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !n.isEmpty else { return }
                            store.utfor { try await $0.nyGruppe(n); return "La til gruppen «" + n + "»" }
                            nyGruppe = ""
                        }
                        .disabled(nyGruppe.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
                ForEach(store.gruppert) { del in
                    Section {
                        ForEach(del.lister) { l in
                            HuskeListeRad(liste: l)
                                .contextMenu { ListeMeny(liste: l) }
                        }
                        .onMove { fra, til in store.flyttListe(iGruppe: del.gruppe?.id, fra: fra, til: til) }
                        if del.lister.isEmpty {
                            Text("Ingen lister. Hold inne en liste og velg «Flytt til gruppe».").font(.footnote).foregroundStyle(.secondary)
                        }
                    } header: {
                        HStack {
                            Text(del.gruppe?.name ?? "Uten gruppe")
                            Spacer()
                            if let g = del.gruppe {
                                Menu {
                                    Button("Gi nytt navn") {
                                        nyttNavn = g.name
                                        endrer = g
                                    }
                                    Button("Slett gruppen", role: .destructive) {
                                        store.utfor { try await $0.slettGruppe(g.id); return "Slettet gruppen. Listene er uten gruppe." }
                                    }
                                } label: { Image(systemName: "ellipsis.circle") }
                                .accessibilityLabel("Mer for " + g.name)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Grupper")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Ferdig") { lukk() } }
                #if os(iOS)
                ToolbarItem(placement: .topBarLeading) { EditButton() }
                #endif
            }
            .alert("Nytt navn", isPresented: Binding(get: { endrer != nil }, set: { if !$0 { endrer = nil } })) {
                TextField("Navn", text: $nyttNavn)
                Button("Avbryt", role: .cancel) { endrer = nil }
                Button("Lagre") {
                    if let g = endrer {
                        let n = nyttNavn
                        store.utfor { try await $0.endreGruppe(g.id, navn: n); return nil }
                    }
                    endrer = nil
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 420, minHeight: 480)
        #endif
    }
}

/// Innstillinger: varsler, steder for stedsvarsler, prøvevarsel og utlogging.
struct InnstillingerView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.dismiss) private var lukk
    @State private var stedNavn = ""
    @State private var stedType = "home"
    @State private var henterPosisjon = false
    @AppStorage("huske.faner") private var faner = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Konto") {
                    LabeledContent("Innlogget som", value: store.navn.isEmpty ? (store.oversikt?.me?.name ?? "–") : store.navn)
                    LabeledContent("Server", value: store.adresse)
                    Button("Logg ut", role: .destructive) {
                        store.loggUt()
                        lukk()
                    }
                }
                Section {
                    #if os(iOS)
                    if UIDevice.current.userInterfaceIdiom == .phone {
                        Toggle("Vis listene som faner", isOn: $faner)
                    }
                    #endif
                    Button("Hva er nytt") {
                        lukk()
                        HvaErNyttVisning.shared.visAlle()
                    }
                } header: {
                    Text("Visning")
                } footer: {
                    #if os(iOS)
                    Text("Faner: listene står øverst, og du blar mellom dem i stedet for å gå via forsiden (iPhone).")
                    #endif
                }
                Section {
                    Picker("Varsel før (med klokkeslett)", selection: Binding(get: { store.innstillinger?.defaultEarly ?? "1h" }, set: { v in
                        store.utfor { try await $0.lagreInnstillinger(["defaultEarly": v]); return nil }
                        Task { if let i = try? await store.api.innstillinger() { store.innstillinger = i } }
                    })) {
                        ForEach(HuskeValg.varsel) { v in Text(v.navn).tag(v.id) }
                    }
                    Picker("Utsett som standard", selection: Binding(get: { store.innstillinger?.snoozeDefault ?? store.utsettStandard }, set: { v in
                        store.utfor { try await $0.lagreInnstillinger(["snoozeDefault": v]); return nil }
                        Task { if let i = try? await store.api.innstillinger() { store.innstillinger = i } }
                    })) {
                        ForEach(store.utsettValg.isEmpty ? HuskeValg.utsettReserve : store.utsettValg.map { HuskeValgPunkt($0.id, $0.label) }) { v in
                            Text(v.navn).tag(v.id)
                        }
                    }
                    Button("Slå på varsler") {
                        Task {
                            let ja = await HuskeVarsler.spørOmLov()
                            store.vis(ja ? "Varsler er på" : "Varsler er av. Slå dem på i Innstillinger.")
                            await HuskeVarsler.planlegg(api: store.api)
                        }
                    }
                    Button("Send et prøvevarsel") {
                        store.utfor { try await $0.provevarsel(); return "Prøvevarselet er sendt" }
                    }
                } header: {
                    Text("Varsler")
                } footer: {
                    Text("Påminnelsene for de neste sju dagene ligger også på enheten, så de kommer selv om nettet er borte.")
                }
                // Påminnelser (på enheten) og Google Tasks (på serveren): HuskeKoblingerSeksjoner.swift.
                HuskeKoblingerSeksjoner()
                Section {
                    ForEach(store.steder) { st in
                        VStack(alignment: .leading) {
                            Text(st.name)
                            Text(HuskeValg.navn(HuskeValg.stedType, st.place ?? "")).font(.footnote).foregroundStyle(.secondary)
                        }
                        .swipeActions { Button("Slett", role: .destructive) { slettSted(st) } }
                        .contextMenu { Button("Slett", role: .destructive) { slettSted(st) } }
                    }
                    TextField("Navn på stedet (f.eks. Hytta)", text: $stedNavn)
                    Picker("Type", selection: $stedType) {
                        ForEach(HuskeValg.stedType) { v in Text(v.navn).tag(v.id) }
                    }
                    Button(henterPosisjon ? "Henter posisjonen …" : "Lagre der jeg er nå") { lagreHer() }
                        .disabled(stedNavn.trimmingCharacters(in: .whitespaces).isEmpty || henterPosisjon)
                } header: {
                    Text("Steder")
                } footer: {
                    Text("Stedsvarsler («når jeg kommer til hytta») bruker stedene her. Appen trenger tilgang til posisjonen «Alltid».")
                }
            }
            .formStyle(.grouped)
            .navigationTitle("Innstillinger")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button { lukk() } label: { Label("Ferdig", systemImage: "checkmark") }
                        .huskeHovedknapp()
                        .tint(HuskeFarge.gull)
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 560)
        #endif
    }

    private func slettSted(_ st: HuskeSted) {
        store.utfor { a in
            try await a.slettSted(st.id)
            return "Slettet «" + st.name + "»"
        }
        Task {
            try? await Task.sleep(nanoseconds: 600_000_000)
            if let s = try? await store.api.steder() { store.steder = s }
        }
    }

    private func lagreHer() {
        let navn = stedNavn.trimmingCharacters(in: .whitespacesAndNewlines)
        let type = stedType
        henterPosisjon = true
        Task {
            defer { henterPosisjon = false }
            guard let pos = await HuskePosisjon.hent() else {
                store.vis("Fant ikke posisjonen. Gi Huske tilgang til posisjon.")
                return
            }
            do {
                try await store.api.nyttSted(navn: navn, lat: pos.latitude, lon: pos.longitude, radius: 150, type: type)
                stedNavn = ""
                store.vis("Lagret «" + navn + "»")
                if let s = try? await store.api.steder() { store.steder = s }
                await HuskeStedsvarsler.delt.oppdater(api: store.api)
            } catch let f as HuskeFeil {
                store.vis(f.melding)
            } catch {
                store.vis("Kunne ikke lagre stedet.")
            }
        }
    }
}
