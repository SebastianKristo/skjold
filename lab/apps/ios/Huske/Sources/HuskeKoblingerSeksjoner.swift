import SwiftUI

/* ---------------- Innstillinger: Påminnelser og Google Tasks ---------------- */
// To seksjoner i InnstillingerView (ArkView.swift). Påminnelser synkes på enheten (HuskePaminnelser.swift),
// Google Tasks synkes av serveren (Skjold Huske, /api/google), så appen viser bare status og knappene.

struct HuskeKoblingerSeksjoner: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.openURL) private var apne
    @Environment(\.scenePhase) private var fase
    @State private var paminnelser = HuskePaminnelser.delt
    @State private var google: [String: Any]?
    @State private var googleFinnes = true
    @State private var googleÅpner = false

    var body: some View {
        paminnelseSeksjon
        if googleFinnes { googleSeksjon }
    }

    /* --- Påminnelser --- */

    @ViewBuilder private var paminnelseSeksjon: some View {
        Section {
            Toggle("Synk med Påminnelser", isOn: Binding(get: { paminnelser.på }, set: { paminnelser.på = $0 }))
            if paminnelser.på {
                if paminnelser.nektet {
                    Text("Huske har ikke tilgang til Påminnelser. Gi tilgang i Innstillinger på enheten (Personvern → Påminnelser).")
                        .font(.footnote).foregroundStyle(.secondary)
                } else {
                    ForEach(paminnelser.kalendere) { kal in
                        Picker(kal.navn, selection: Binding(get: { paminnelser.koblinger[kal.id] ?? "" }, set: { ny in
                            paminnelser.koblinger[kal.id] = ny.isEmpty ? nil : ny
                            paminnelser.planlegg()
                        })) {
                            Text("Ikke synk").tag("")
                            ForEach(store.oversikt?.lists ?? []) { l in
                                // Én Huske-liste kan bare kobles til én liste i Påminnelser.
                                if paminnelser.koblinger[kal.id] == l.id || !paminnelser.koblinger.values.contains(l.id) {
                                    Text(l.name).tag(l.id)
                                }
                            }
                        }
                    }
                    HStack {
                        Button(paminnelser.synker ? "Synker …" : "Synk nå") { Task { await paminnelser.synk() } }
                            .huskeGlassknapp()
                            .disabled(paminnelser.synker)
                        Spacer()
                        Button("Koble fra", role: .destructive) { Task { await paminnelser.glemAlt(); paminnelser.på = false } }
                            .huskeGlassknapp()
                    }
                    if let f = paminnelser.feil {
                        Label(f, systemImage: "exclamationmark.circle").font(.footnote).foregroundStyle(.red)
                    } else if let s = paminnelser.sistSynket {
                        Text("Sist synket " + s.formatted(date: .omitted, time: .shortened)).font(.footnote).foregroundStyle(.secondary)
                    }
                }
            }
        } header: {
            Text("Påminnelser")
        } footer: {
            Text("Velg hvilken Huske-liste hver liste i Påminnelser skal følge. Tittel, notat, forfall med klokkeslett, ferdig, prioritet og lenke synkes begge veier. Flagg, etiketter og deloppgaver blir bare i Huske.")
        }
        .onAppear { paminnelser.lesKalendere() }
    }

    /* --- Google Tasks --- */

    @ViewBuilder private var googleSeksjon: some View {
        Section {
            if let g = google {
                let klar = (g["klientKlar"] as? Bool) ?? false
                let koblet = (g["koblet"] as? Bool) ?? false
                if !klar && !koblet {
                    Text("Administratoren har ikke satt opp Google Tasks på serveren ennå.").font(.footnote).foregroundStyle(.secondary)
                } else if !koblet {
                    Button(googleÅpner ? "Åpner Google …" : "Koble til Google Tasks") { kobleTil() }
                        .huskeGlassknapp()
                        .disabled(googleÅpner)
                } else {
                    if let feil = g["feil"] as? String, !feil.isEmpty {
                        Label(feil, systemImage: "exclamationmark.circle").font(.footnote).foregroundStyle(.red)
                    } else if let iso = g["sistSynket"] as? String, let d = ISO8601DateFormatter.medBrøk.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) {
                        LabeledContent("Sist synket", value: d.formatted(date: .abbreviated, time: .shortened))
                    } else {
                        Text("Venter på første synk …").font(.footnote).foregroundStyle(.secondary)
                    }
                    ForEach(Array(((g["koblinger"] as? [[String: Any]]) ?? []).enumerated()), id: \.offset) { _, k in
                        LabeledContent((k["googleNavn"] as? String) ?? "Google", value: (k["listeNavn"] as? String) ?? "")
                    }
                    HStack {
                        Button("Synk nå") { googleKall("POST", "/api/google/synk", "Synket med Google Tasks") }
                            .huskeGlassknapp()
                        Spacer()
                        Button("Koble fra", role: .destructive) { googleKall("DELETE", "/api/google", "Google Tasks er koblet fra") }
                            .huskeGlassknapp()
                    }
                }
            } else {
                ProgressView()
            }
        } header: {
            Text("Google Tasks")
        } footer: {
            Text("Serveren synker med Google Tasks hvert femte minutt, og med en gang når du endrer noe. Velg hvilke lister som synkes i Innstillinger på web.")
        }
        .task(id: fase) { if fase == .active { await hentGoogle() } }
    }

    private func hentGoogle() async {
        do {
            let d = try await store.api.rå("GET", "/api/google")
            google = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:]
        } catch let f as HuskeFeil where f.status == 404 {
            googleFinnes = false // eldre server uten Google Tasks
        } catch {
            if google == nil { google = [:] }
        }
    }

    private func kobleTil() {
        googleÅpner = true
        Task {
            defer { googleÅpner = false }
            do {
                let d = try await store.api.rå("POST", "/api/google/start", kropp: ["retur": "app"])
                if let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let s = o["url"] as? String, let url = URL(string: s) {
                    apne(url)
                }
            } catch let f as HuskeFeil {
                store.vis(f.melding)
            } catch {
                store.vis("Kunne ikke åpne Google.")
            }
        }
    }

    private func googleKall(_ metode: String, _ sti: String, _ ferdig: String) {
        Task {
            do {
                let d = try await store.api.rå(metode, sti)
                google = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? google
                store.vis(ferdig)
            } catch let f as HuskeFeil {
                store.vis(f.melding)
            } catch {
                store.vis("Noe gikk galt.")
            }
        }
    }
}

private extension ISO8601DateFormatter {
    static let medBrøk: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
}
