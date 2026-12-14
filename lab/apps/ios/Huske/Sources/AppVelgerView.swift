import SwiftUI

/* ---------------- Skjold Huske: Skjold-tjenestene (appvelgeren) ---------------- */
// Rutenettknappen øverst til venstre. Åpner de andre Skjold-appene med lenkeskjemaet deres (samme tabell som
// appvelgeren på web, scripts/appvelger/lag-appvelger.mjs). Er appen ikke installert og Huske er logget inn mot en
// Skjoldlab-server, åpnes Skjoldlab og Kalender der i nettleseren. Mot Skjold Huske (egen tjeneste, app «huske» i
// /api/discovery) finnes ikke de sidene, så da sier Huske fra, som for de andre. Fargene er designtokenene, ikke hex.

struct AppVelgerView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.openURL) private var apne
    @Environment(\.dismiss) private var lukk
    /// Usant når /api/discovery sier at serveren er Skjold Huske (den har ikke Lab- og Kalender-sidene).
    @State private var erSkjoldlab = true

    struct App: Identifiable {
        let id: String
        let navn: String
        let symbol: String
        let farge: Color
        /// Lenkeskjemaene som åpner appen (det første som virker, brukes).
        let skjemaer: [String]
        /// Stien på Skjoldlab-serveren når appen ikke er installert (bare Lab, Kalender og Huske).
        let sti: String?
    }

    static let apper: [App] = [
        App(id: "musikk", navn: "Musikk", symbol: "music.note", farge: HuskeFarge.gull, skjemaer: ["skjoldklang"], sti: nil),
        App(id: "media", navn: "Media", symbol: "film", farge: DS.SkjoldKonto.ringMedia, skjemaer: ["skjoldmedia"], sti: nil),
        App(id: "bilder", navn: "Bilder", symbol: "photo.on.rectangle", farge: DS.SkjoldKonto.ringBilder, skjemaer: ["skjoldbilder"], sti: nil),
        App(id: "drive", navn: "Drive", symbol: "folder", farge: DS.category(.red), skjemaer: ["skjolddrive"], sti: nil),
        App(id: "kontor", navn: "Kontor", symbol: "doc.text", farge: DS.category(.blue), skjemaer: ["skjoldkontor", "skjolddokument"], sti: nil),
        App(id: "skriv", navn: "Skriv", symbol: "pencil.line", farge: DS.SkjoldKonto.ringSkriv, skjemaer: ["skjoldskriv"], sti: nil),
        App(id: "notat", navn: "Notat", symbol: "note.text", farge: DS.SkjoldKonto.ringNotat, skjemaer: ["skjoldnotat"], sti: nil),
        App(id: "lab", navn: "Lab", symbol: "server.rack", farge: DS.category(.green), skjemaer: ["homelab"], sti: "/"),
        App(id: "kalender", navn: "Kalender", symbol: "calendar", farge: DS.category(.red), skjemaer: ["kalender"], sti: "/kalender/"),
        App(id: "huske", navn: "Huske", symbol: "checklist", farge: HuskeFarge.gull, skjemaer: [], sti: nil),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 82), spacing: DS.Space.md)], spacing: DS.Space.lg) {
                    ForEach(AppVelgerView.apper) { a in
                        Button { trykk(a) } label: { flis(a) }
                            .buttonStyle(.plain)
                            .disabled(a.id == "huske")
                    }
                }
                .padding(DS.Space.lg)
            }
            .navigationTitle("Skjold-tjenestene")
            .task {
                let o = await HuskeKonto.oppdag(adresse: store.adresse)
                erSkjoldlab = o.app != "huske"
            }
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { lukk() } label: { Label("Lukk", systemImage: "xmark") }
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 420, minHeight: 320)
        #endif
    }

    private func flis(_ a: App) -> some View {
        VStack(spacing: 6) {
            Image(systemName: a.symbol)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(DS.onCategory)
                .frame(width: 58, height: 58)
                .background(a.farge.gradient, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                .overlay {
                    if a.id == "huske" {
                        RoundedRectangle(cornerRadius: 15, style: .continuous).strokeBorder(Color.primary.opacity(0.6), lineWidth: 2)
                    }
                }
            Text(a.navn)
                .font(HuskeSkrift.sora(12.5, relativTil: .caption))
                .foregroundStyle(.primary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(a.id == "huske" ? a.navn + ", du er her" : a.navn)
    }

    /// Prøver skjemaene etter tur. Virker ingen, åpnes nettsiden (Lab, Kalender) eller en melding.
    private func trykk(_ a: App) {
        prov(a, a.skjemaer)
    }

    private func prov(_ a: App, _ igjen: [String]) {
        guard let skjema = igjen.first, let url = URL(string: skjema + "://") else {
            if erSkjoldlab, let sti = a.sti, let url = URL(string: HuskeAPI.rydd(store.adresse) + sti) {
                apne(url)
                lukk()
            } else {
                store.vis("Skjold " + a.navn + " er ikke installert på denne enheten.")
            }
            return
        }
        apne(url) { ok in
            if ok { lukk() } else { prov(a, Array(igjen.dropFirst())) }
        }
    }
}
