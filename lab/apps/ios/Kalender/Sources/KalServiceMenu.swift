import SwiftUI

struct KalServiceMenu: View {
    @Environment(\.kal) private var t
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @AppStorage("kal.serviceFavorites") private var saved = "musikk,media,bilder,drive,kontor,skriv"
    @State private var editing = false
    @State private var links: [String: URL] = [:]
    @State private var loading = true
    @State private var unavailable = false

    private struct Directory: Decodable {
        struct Entry: Decodable { let id: String; let url: String? }
        let apps: [Entry]
    }

    private let services = ["musikk", "media", "bilder", "drive", "kontor", "skriv", "notat",
                            "glimt", "torden", "stack", "backup", "lab", "kalender", "huske", "cloud", "konto"]
    private let schemes = ["musikk": "skjoldklang", "media": "skjoldmedia", "bilder": "skjoldbilder",
                           "drive": "skjolddrive", "kontor": "skjoldkontor", "skriv": "skjoldskriv",
                           "notat": "skjoldnotat", "lab": "homelab", "huske": "huske"]
    private var favorites: [String] {
        saved.split(separator: ",").map(String.init).filter { services.contains($0) }
    }
    @Environment(\.colorScheme) private var scheme
    private var gold: Color { scheme == .dark ? DS.SkjoldKonto.ringCloud : t.ink }

    private func logo(_ id: String) -> Image {
        if let file = Bundle.main.path(forResource: "KalService-" + id, ofType: "png"),
           let image = UIImage(contentsOfFile: file) {
            return Image(uiImage: image)
        }
        return Image(systemName: "square.grid.3x3.fill")
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                HStack(spacing: 10) {
                    Circle().fill(AngularGradient(colors: [DS.SkjoldKonto.ringCloud, DS.SkjoldKonto.ringBilder,
                        DS.SkjoldKonto.ringMedia, DS.SkjoldKonto.ringSkriv, DS.SkjoldKonto.ringNotat], center: .center))
                        .frame(width: 18, height: 18)
                    VStack(alignment: .leading) {
                        Text("Skjold-tjenestene").font(.headline)
                        Text("Åpnes gjennom Skjold Cloud").font(.caption).foregroundStyle(t.mut)
                    }
                    Spacer()
                    Button { dismiss() } label: { Image(systemName: "xmark").frame(width: 44, height: 44) }
                        .accessibilityLabel("Lukk")
                }.padding(.leading, 12).padding(.vertical, 6)
                    .background(t.card, in: RoundedRectangle(cornerRadius: 18))
                VStack(spacing: 4) {
                    HStack {
                        Text("Favoritter").font(.subheadline.bold())
                        Spacer()
                        Button { editing.toggle() } label: {
                            Image(systemName: editing ? "checkmark" : "pencil").frame(width: 44, height: 44)
                                .background(gold.opacity(0.1), in: Circle())
                        }.accessibilityLabel(editing ? "Ferdig" : "Rediger favoritter")
                    }.foregroundStyle(gold).padding(.leading, 8)
                    if favorites.isEmpty { Text("Velg favoritter med blyanten").font(.caption) }
                    grid(favorites)
                }
                .padding(9)
                .background(DS.SkjoldKonto.ringCloud.opacity(0.08), in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(DS.SkjoldKonto.ringCloud.opacity(0.45)))
                if favorites.count < services.count {
                    VStack(alignment: .leading, spacing: 6) {
                        KalLabel(text: "FLERE TJENESTER")
                        grid(services.filter { !favorites.contains($0) })
                    }.padding(10).background(t.card, in: RoundedRectangle(cornerRadius: 18))
                }
            }.padding(12)
        }
        .buttonStyle(.plain)
        .foregroundStyle(t.ink)
        .background(t.bg)
        .frame(idealWidth: 360, idealHeight: 740)
        .task { await loadDirectory() }
        .alert("Tjenesten er ikke tilgjengelig", isPresented: $unavailable) {
            Button("OK", role: .cancel) {}
        } message: { Text("Sjekk at appen er installert eller koblet til Skjold Cloud.") }
    }

    private func grid(_ ids: [String]) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 3), spacing: 6) {
            ForEach(ids, id: \.self) { id in
                let favorite = favorites.contains(id)
                Button {
                    if editing {
                        saved = (favorite ? favorites.filter { $0 != id } : favorites + [id]).joined(separator: ",")
                    } else { open(id) }
                } label: {
                    VStack(spacing: 6) {
                        logo(id).renderingMode(.original).resizable().scaledToFit()
                            .frame(width: 46, height: 46).clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(alignment: .topTrailing) {
                                if editing {
                                    Image(systemName: favorite ? "minus.circle.fill" : "plus.circle.fill")
                                        .foregroundStyle(.white, t.red).offset(x: 6, y: -5)
                                }
                            }
                        Text(id.capitalized).font(.subheadline.weight(.medium)).lineLimit(1).minimumScaleFactor(0.7)
                    }.frame(maxWidth: .infinity, minHeight: 80).contentShape(Rectangle())
                }
                .accessibilityLabel((editing ? (favorite ? "Fjern fra favoritter, " : "Legg til i favoritter, ") : "") + id.capitalized)
                .disabled(loading && !editing && id != "kalender" && schemes[id] == nil)
            }
        }
    }

    private func loadDirectory() async {
        defer { loading = false }
        guard let data = try? await KalNet.get("/api/apps?her=kalender", timeout: 8),
              let directory = try? JSONDecoder().decode(Directory.self, from: data) else { return }
        let base = KalNet44.order(KalNet.session().0).first.flatMap { URL(string: $0) }
        for entry in directory.apps {
            guard let path = entry.url, let url = URL(string: path, relativeTo: base)?.absoluteURL,
                  ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else { continue }
            links[entry.id] = url
        }
    }

    private func open(_ id: String) {
        if id == "kalender" { dismiss(); return }
        if let scheme = schemes[id], let url = URL(string: scheme + "://") {
            openURL(url) { ok in
                if ok { dismiss() } else { openWeb(id) }
            }
        } else { openWeb(id) }
    }

    private func openWeb(_ id: String) {
        guard let url = links[id] else { unavailable = true; return }
        openURL(url) { ok in
            if ok { dismiss() } else { unavailable = true }
        }
    }
}
