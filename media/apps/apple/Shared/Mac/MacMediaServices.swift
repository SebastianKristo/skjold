#if os(macOS)
  import SwiftUI
  import UniformTypeIdentifiers

  private enum MediaOption: Codable, Equatable {
    case flag(Bool)
    case number(Int)
    case text(String)
    init(from decoder: Decoder) throws {
      let c = try decoder.singleValueContainer()
      if let b = try? c.decode(Bool.self) {
        self = .flag(b)
      } else if let i = try? c.decode(Int.self) {
        self = .number(i)
      } else {
        self = .text(try c.decode(String.self))
      }
    }
    func encode(to encoder: Encoder) throws {
      var c = encoder.singleValueContainer()
      switch self {
      case .flag(let x): try c.encode(x)
      case .number(let x): try c.encode(x)
      case .text(let x): try c.encode(x)
      }
    }
  }

  struct MediaServicesForm: View {
    @Environment(AppModel.self) private var model
    @State private var values: [String: MediaOption] = [:]
    @State private var original: [String: MediaOption] = [:]
    @State private var busy = false
    @State private var message = ""
    @State private var status = ""
    private let endpoint = "/api/admin/media-services"
    private let sections: [(String, [(String, String)])] = [
      (
        "E-post",
        [
          ("email", "Send e-post"), ("errors", "Varsle om feil"),
          ("additions", "Nytt i biblioteket"),
        ]
      ),
      (
        "KI-tjenester",
        [
          ("ai", "Aktiver KI"), ("model", "Modell"), ("recapModel", "Modell for tilbakeblikk"),
          ("suggestions", "Filmtips"), ("recaps", "Tilbakeblikk"),
          ("descriptions", "Oversett beskrivelser"), ("translate", "Oversett undertekster"),
          ("perDay", "Forespørsler per dag"),
        ]
      ),
      (
        "Språk og undertekster",
        [
          ("audioLanguage", "Lydspråk (tre bokstaver)"),
          ("subtitleLanguage", "Tekstspråk (tre bokstaver)"),
          ("fallback", "Reservespråk, f.eks. swe,dan,eng"), ("subtitleMode", "Tekstmodus"),
          ("preferSDH", "Foretrekk SDH"), ("subtitleJobs", "Bakgrunnsjobber"),
          ("autoTranslate", "Automatisk oversettelse"), ("autoOcr", "Bilde til tekst (OCR)"),
        ]
      ),
      (
        "Utseende",
        [
          ("accent", "Aksentfarge (#RRGGBB)"), ("wordmark", "Visningsnavn"), ("mark", "Logo"),
          ("favicon", "Nettleserikon"), ("background", "Innloggingsbilde"),
          ("badges", "Vis kvalitetsmerker"), ("badgeLeft", "Vis merker til venstre"),
        ]
      ),
      (
        "Nedlastinger",
        [
          ("downloads", "Tillat nedlasting"), ("convert", "Tillat konvertering"),
          ("preparations", "Samtidige forberedelser"), ("concurrent", "Samtidige nedlastinger"),
          ("daily", "Døgnkvote"), ("diskGiB", "Diskgrense i GiB"),
          ("mbps", "Hastighetsgrense i Mbit/s"),
        ]
      ),
      (
        "Direkte-TV og noder",
        [
          ("guideMinutes", "Minutter i programguiden"), ("liveRecent", "Nylige kanaler"),
          ("nodes", "Strømmingsnoder"), ("remoteTranscode", "Distribuert omkoding"),
        ]
      ),
    ]
    var body: some View {
      VStack(alignment: .leading, spacing: 16) {
        Text(status).foregroundStyle(.secondary)
        ForEach(sections.indices, id: \.self) { i in
          let group = sections[i]
          DisclosureGroup(group.0) {
            ForEach(group.1.indices, id: \.self) { j in
              let entry = group.1[j]
              control(entry.0, entry.1).padding(.vertical, 5)
            }
          }
          Divider()
        }
        HStack {
          Button("Lagre endringer") { Task { await update(true) } }.buttonStyle(.borderedProminent)
            .disabled(original == values)
          Button("Last inn på nytt") { Task { await update(false) } }
          Button("Test KI") { Task { await testAI() } }
          if busy { ProgressView().controlSize(.small) }
        }
        Text(message).textSelection(.enabled)
      }.disabled(busy).task { await update(false) }
    }
    @ViewBuilder private func control(_ key: String, _ title: String) -> some View {
      switch values[key] {
      case .flag(let current):
        Toggle(title, isOn: Binding(get: { current }, set: { values[key] = .flag($0) }))
          .toggleStyle(.switch)
      case .number(let current):
        let binding = Binding<Int>(get: { current }, set: { values[key] = .number($0) })
        if key == "guideMinutes" {
          Picker(title, selection: binding) {
            ForEach([60, 120, 180, 240, 360], id: \.self) { Text(String($0)) }
          }
        } else {
          HStack {
            Text(title)
            Spacer()
            TextField(title, value: binding, format: .number).frame(width: 110)
          }
        }
      case .text(let current):
        let binding = Binding<String>(get: { current }, set: { values[key] = .text($0) })
        if ["mark", "favicon", "background"].contains(key) {
          HStack {
            Text(title)
            Spacer()
            Button("Velg bilde") { choose(key) }
            if !current.isEmpty { Button("Fjern") { values[key] = .text("") } }
          }
        } else if key == "subtitleMode" {
          Picker(title, selection: binding) {
            Text("Automatisk").tag("auto")
            Text("Alltid").tag("always")
            Text("Kun tvungen").tag("forcedOnly")
            Text("Av").tag("off")
          }
        } else {
          HStack {
            Text(title)
            Spacer()
            TextField(title, text: binding).frame(maxWidth: 250)
          }
        }
      case nil: EmptyView()
      }
    }
    private func choose(_ key: String) {
      let panel = NSOpenPanel()
      panel.allowedContentTypes = [.png, .jpeg, .webP]
      guard panel.runModal() == .OK, let url = panel.url else { return }
      do {
        guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max) < 412000 else {
          message = "Velg et bilde under 412 kB."
          return
        }
        let data = try Data(contentsOf: url)
        guard NSImage(data: data) != nil,
          let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
        else { throw CocoaError(.fileReadCorruptFile) }
        values[key] = .text("data:" + mime + ";base64," + data.base64EncodedString())
        message = "Bildet er valgt. Lagre for å ta det i bruk."
      } catch { message = error.localizedDescription }
    }
    private func update(_ save: Bool) async {
      guard model.isAdmin else { return }
      busy = true
      defer { busy = false }
      do {
        if save {
          let changed = values.filter { original[$0.key] != $0.value }
          values = try await model.api.send("PUT", endpoint, body: changed)
          NotificationCenter.default.post(name:.mediaStyleSaved,object:nil)
          message = "Lagret"
        } else {
          struct Config: Decodable {
            let config: [String: MediaOption]
            let aiReady: Bool
            let nodes: [String]
            let smtp: [String: MediaOption]?
          }
          let reply: Config = try await model.api.get(endpoint)
          values = reply.config
          message = ""
          status =
            "KI " + (reply.aiReady ? "klar" : "ikke satt opp") + " · SMTP "
            + (reply.smtp == nil ? "ikke satt opp" : "klar") + " · " + String(reply.nodes.count)
            + " noder"
        }
        original = values
      } catch { message = error.localizedDescription }
    }
    private func testAI() async {
      busy = true
      defer { busy = false }
      do {
        let result: [String: String] = try await model.api.send(
          "POST", "/api/media-ai", body: ["task": "test", "text": "Test"])
        message = result["text"] ?? "OK"
      } catch { message = error.localizedDescription }
    }
  }
#endif
