#if os(macOS)
  import SwiftUI
  import AVKit
  import UniformTypeIdentifiers

  private let plus = "/api/media-plus/"
  private struct MediaHit: Decodable, Identifiable { let id, title: String }
  private struct MediaDesk: Decodable {
    struct Report: Decodable, Identifiable {
      let id, item, title, category, message, status, answer: String
    }
    struct Shelf: Decodable, Identifiable {
      let id, name: String
      let shared: Int
    }
    let reports: [Report]
    let shelves: [Shelf]
  }
  private struct ServerPanel: Codable {
    struct Health: Codable {
      let engine: String
      let memoryMiB, mbps, active: Double
    }
    struct Node: Codable {
      let url: String
      let ms, busy, capacity: Int?
    }
    struct Entry: Codable, Identifiable {
      let id: String
      let label: String?
      let expires: Double
    }
    struct Event: Codable { let at, action: String }
    let os: Bool
    let health: Health
    let nodes: [Node]
    let invites, keys: [Entry]
    let events: [Event]
  }
  private struct Check: Decodable {
    struct Finding: Decodable { let id, title, issue: String }
    let count: Int
    let total: Int?
    let issues: [Finding]
  }
  private struct Mail: Decodable {
    var available = false, email = "", news = false, errors = false
  }
  private struct Book: Decodable, Identifiable {
    let id, title, ext: String
    let position: Double
  }
  private struct Snapshot: Codable {
    struct Record: Codable {
      let id: String
      let played, favorite, plays: Int
      let position: Double
      let last: String?
      func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(played, forKey: .played)
        try c.encode(favorite, forKey: .favorite)
        try c.encode(plays, forKey: .plays)
        try c.encode(position, forKey: .position)
        try c.encode(last, forKey: .last)
      }
    }
    let version: Int
    let engine: String
    let records: [Record]
  }
  struct MacMediaReport: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let item: String
    @State private var category = "Bilde"
    @State private var text = ""
    @State private var error = ""
    @State private var sending = false
    var body: some View {
      VStack(alignment: .leading, spacing: 18) {
        Text("Rapporter feil").font(.title.bold())
        Picker("Hva gjelder det?", selection: $category) {
          ForEach(["Bilde", "Lyd", "Undertekster", "Feil utgave", "Metadata", "Annet"], id: \.self)
          { Text($0) }
        }
        TextField("Hva skjedde, og når i filmen?", text: $text, axis: .vertical).lineLimit(4...10)
        Text("Svar vises under Meldinger og samlinger.").foregroundStyle(.secondary)
        if !error.isEmpty { Text(error).foregroundStyle(.red) }
        HStack {
          Button("Avbryt") { dismiss() }
          Spacer()
          Button("Send til administrator") {
            sending = true
            Task {
              defer { sending = false }
              do {
                try await model.api.perform(
                  "POST", plus + "issues",
                  body: ["item": item, "category": category, "message": text])
                dismiss()
              } catch { self.error = error.localizedDescription }
            }
          }.buttonStyle(.borderedProminent).disabled(sending || text.isEmpty || text.count > 1000)
        }
      }.padding(28).frame(width: 460)
    }
  }

  struct MacMediaTools: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let page: MacSettingsPage
    @State private var desk: MediaDesk?
    @State private var admin: ServerPanel?
    @State private var audit: Check?
    @State private var mail = Mail()
    @State private var email = ""
    @State private var code = ""
    @State private var invite = ""
    @State private var keyName = ""
    @State private var secret = ""
    @State private var mood = ""
    @State private var listID = ""
    @State private var name = ""
    @State private var source = "tmdb"
    @State private var search = ""
    @State private var hits: [MediaHit] = []
    @State private var books: [Book] = []
    @State private var selected: Book?
    @State private var offset = 0
    @State private var busy = false
    @State private var message = ""
    @State private var failed = false
    @State private var confirmImport = false
    @State private var answers: [String: String] = [:]
    @State private var states: [String: String] = [:]
    @AppStorage("media.automatic") private var automatic = false
    var body: some View {
      MacSettingsPageLayout(page: page) {
        if model.user?.isKid == true || (page.isAdmin && !model.isAdmin) {
          Text("Du har ikke tilgang til denne siden.")
        } else if page == .tjenester {
          MediaServicesForm()
        } else {
          HStack {
            Button("Oppdater", systemImage: "arrow.clockwise") { run { try await load() } }
            if busy { ProgressView().controlSize(.small) }
            Text(message).foregroundStyle(failed ? Color.red : Brand.goldLight).textSelection(
              .enabled)
          }
          Group {
            if page == .boker { library }
            if page == .epost { mailForm }
            if page == .meldinger, let desk {
              messages(desk)
              personal
              if model.isAdmin, let admin { administration(admin) }
            }
          }.disabled(busy)
        }
      }.task { if page != .tjenester && model.user?.isKid != true { run { try await load() } } }
        .sheet(item: $selected, onDismiss: { run { try await load() } }) {
          MediaReader(book: $0, api: model.api)
        }
        .confirmationDialog(
          "Oppdater seerhistorikken for denne profilen?", isPresented: $confirmImport
        ) {
          Button("Velg sikkerhetskopi") { run { try await restore() } }
        } message: {
          Text(
            "Treff erstatter eksisterende favoritter, sett-status og posisjoner. Ta en kopi først.")
        }
    }
    private func run(_ action: @escaping @MainActor () async throws -> Void) {
      guard !busy else { return }
      busy = true
      message = ""
      failed = false
      Task {
        defer { busy = false }
        do { try await action() } catch {
          failed = true
          message = error.localizedDescription
        }
      }
    }
    private func load() async throws {
      switch page {
      case .meldinger:
        desk = try await model.api.get(plus + "desk")
        if model.isAdmin {
          admin = try await model.api.get(plus + "admin")
          audit = try await model.api.get(plus + "audit")
        }
      case .epost:
        mail = try await model.api.get("/api/me/media-mail")
        email = mail.email
      case .boker:
        books = try await model.api.get(
          plus + "books",
          query: [.init(name: "q", value: search), .init(name: "offset", value: String(offset))])
      default: break
      }
    }
    private func change(_ path: String, _ body: [String: MacJSON]? = nil, method: String = "POST") {
      run {
        try await model.api.perform(method, plus + path, body: body)
        message =
          path == "audit" ? "Kontrollen er startet. Oppdater for å se resultatet." : "Lagret"
        try await load()
      }
    }
    @ViewBuilder private func messages(_ desk: MediaDesk) -> some View {
      GroupBox("Feilrapporter") {
        VStack(alignment: .leading, spacing: 12) {
          if desk.reports.isEmpty {
            Text("Ingen meldinger ennå. Rapporter feil fra menyen ved en film eller episode.")
          }
          ForEach(desk.reports) { r in
            DisclosureGroup(r.status + " · " + r.title + " · " + r.category) {
              VStack(alignment: .leading) {
                Text(r.message).textSelection(.enabled)
                if !r.answer.isEmpty { Text(r.answer).foregroundStyle(Brand.goldLight) }
                Button("Vis tittel") { router.open(item: r.item) }
                if model.isAdmin {
                  Picker(
                    "Status",
                    selection: Binding(
                      get: { states[r.id] ?? r.status }, set: { states[r.id] = $0 })
                  ) {
                    ForEach(["Åpen", "Undersøkes", "Løst"], id: \.self) { Text($0) }
                  }
                  TextField(
                    "Svar",
                    text: Binding(get: { answers[r.id] ?? r.answer }, set: { answers[r.id] = $0 }))
                  Button("Send svar") {
                    change(
                      "issues/" + r.id,
                      [
                        "status": .string(states[r.id] ?? r.status),
                        "answer": .string(answers[r.id] ?? r.answer),
                      ], method: "PUT")
                  }
                }
              }.padding(10)
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
      }
      GroupBox("Samlinger") {
        VStack(alignment: .leading, spacing: 12) {
          Text("Del med alle voksne på serveren. Bare du kan gjøre endringer.").foregroundStyle(
            .secondary)
          ForEach(desk.shelves) { s in
            Toggle(
              s.name,
              isOn: Binding(
                get: { s.shared != 0 },
                set: { change("share", ["id": .string(s.id), "share": .bool($0)]) })
            ).toggleStyle(.switch)
          }
          Divider()
          HStack {
            Picker("Fra", selection: $source) {
              Text("TMDB").tag("tmdb")
              Text("MDBList").tag("mdb")
            }
            TextField("Liste-ID", text: $listID)
            TextField("Navn", text: $name)
            Button("Importer") {
              change(
                "import",
                ["source": .string(source), "list": .string(listID), "name": .string(name)])
            }.disabled(name.isEmpty || listID.isEmpty)
          }
        }.padding(12)
      }
    }
    @ViewBuilder private var personal: some View {
      GroupBox("Filmtips") {
        VStack(alignment: .leading, spacing: 10) {
          Text("Sender ønsket, nylig sette titler og korte beskrivelser til serverens KI-modell.")
            .foregroundStyle(.secondary)
          HStack {
            TextField("Hva har du lyst til å se?", text: $mood)
            Button("Finn forslag") {
              run {
                hits = try await model.api.send("POST", plus + "suggest", body: ["mood": mood])
                if hits.isEmpty { message = "Ingen treff" }
              }
            }.disabled(mood.isEmpty)
          }
          ForEach(hits) { hit in Button(hit.title) { router.open(item: hit.id) } }
        }.padding(12)
      }
      GroupBox("Min seerhistorikk") {
        HStack {
          Button("Lagre kopi") {
            run {
              try save(try await model.api.data("GET", plus + "backup"), name: "Seerhistorikk")
            }
          }
          Button("Gjenopprett fra kopi") { confirmImport = true }
          Spacer()
        }.padding(12)
      }
      GroupBox("Forbindelse") {
        VStack(alignment: .leading, spacing: 12) {
          Toggle("Tilpass startkvalitet til målt hastighet i ti minutter", isOn: $automatic)
          Button("Mål båndbredde") {
            run {
              let start = ContinuousClock.now
              var count = 0
              for _ in 0..<3 { count += try await model.api.data("GET", plus + "speed").count }
              let d = start.duration(to: .now).components
              let rate =
                Double(count) * 8e-6 / max(0.001, Double(d.seconds) + Double(d.attoseconds) * 1e-18)
              UserDefaults.standard.set(rate, forKey: "media.rate")
              UserDefaults.standard.set(Date(), forKey: "media.measured")
              UserDefaults.standard.set(
                model.api.baseURL.absoluteString, forKey: "media.measuredServer")
              message = String(format: "%.1f Mbit/s", rate)
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
      }
    }
    private func save(_ data: Data, name: String) throws {
      let panel = NSSavePanel()
      panel.allowedContentTypes = [.json]
      panel.nameFieldStringValue = name + ".json"
      if panel.runModal() == .OK, let url = panel.url { try data.write(to: url, options: .atomic) }
    }
    private func restore() async throws {
      let panel = NSOpenPanel()
      panel.allowedContentTypes = [.json]
      guard panel.runModal() == .OK, let url = panel.url else { return }
      guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max) <= 10_000_000
      else { throw CocoaError(.fileReadTooLarge) }
      let copy = try JSONDecoder().decode(Snapshot.self, from: Data(contentsOf: url))
      struct Result: Decodable { let restored, skipped: Int }
      let r: Result = try await model.api.send("POST", plus + "restore", body: copy)
      message = "\(r.restored) oppdatert · \(r.skipped) hoppet over"
    }
    @ViewBuilder private func administration(_ panel: ServerPanel) -> some View {
      GroupBox("Bibliotekskontroll") {
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Button("Hurtigkontroll") { change("audit", ["deep": .bool(false)]) }
            Button("Grundig kontroll") { change("audit", ["deep": .bool(true)]) }
            if let audit { Text("\(audit.count) filer · \(audit.total ?? 0) funn") }
          }
          if let audit {
            ForEach(audit.issues.indices, id: \.self) { i in
              let x = audit.issues[i]
              Button(x.title + " · " + x.issue) { router.open(item: x.id) }
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
      }
      if !panel.os {
        GroupBox("Inviter med e-post") {
          VStack(alignment: .leading) {
            Text("Gir tilgang til hele biblioteket som voksen. Engangslenken varer i 48 timer.")
            HStack {
              TextField("E-postadresse", text: $invite)
              Button("Inviter") { change("invites", ["email": .string(invite)]) }.disabled(
                invite.isEmpty)
            }
            ForEach(panel.invites) { x in
              HStack {
                Text("Utløper " + Date(timeIntervalSince1970: x.expires / 1000).formatted())
                Button("Trekk tilbake") { change("invites/" + x.id, method: "DELETE") }
              }
            }
          }.padding(12)
        }
      }
      GroupBox("Server og noder") {
        VStack(alignment: .leading, spacing: 12) {
          let h = panel.health
          Text(
            "\(h.engine) · \(Int(h.memoryMiB)) MiB · \(h.mbps.formatted()) Mbit/s · \(Int(h.active)) aktive jobber"
          )
          ForEach(panel.nodes, id: \.url) { n in
            Text(
              n.url + " · "
                + (n.ms.map { "\($0) ms · \(n.busy ?? 0) av \(n.capacity ?? 0) opptatt" }
                  ?? "Ikke tilgjengelig"))
          }
          Button("Lagre diagnostikk") {
            run { try save(JSONEncoder().encode(panel.health), name: "Media-status") }
          }
          DisclosureGroup("Hendelseslogg") {
            ForEach(panel.events.indices, id: \.self) { i in
              Text(panel.events[i].at + " · " + panel.events[i].action)
            }
          }
          if !panel.os {
            DisclosureGroup("Nøkler for serverstatus") {
              HStack {
                TextField("Navn på nøkkel", text: $keyName)
                Button("Opprett") {
                  run {
                    struct Key: Decodable { let token: String }
                    let result: Key = try await model.api.send(
                      "POST", plus + "keys", body: ["label": keyName])
                    secret = result.token
                    try await load()
                  }
                }.disabled(keyName.isEmpty)
              }
              if !secret.isEmpty {
                Text("Kopier nå. Nøkkelen vises kun her.").foregroundStyle(.secondary)
                Text(secret).textSelection(.enabled)
                Button("Skjul") { secret = "" }
              }
              ForEach(panel.keys) { x in
                HStack {
                  Text(x.label ?? "Nøkkel")
                  Button("Tilbakekall") {
                    secret = ""
                    change("keys/" + x.id, method: "DELETE")
                  }
                }
              }
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(12)
      }
    }
    private var mailForm: some View {
      VStack(alignment: .leading, spacing: 16) {
        if mail.available {
          TextField("E-postadresse", text: $email)
          Button("Send bekreftelseskode") {
            run {
              try await model.api.perform("POST", "/api/me/media-mail/code", body: ["email": email])
              message = "Sjekk innboksen"
            }
          }
          TextField("Kode fra e-post", text: $code)
          Toggle("Nytt i biblioteket", isOn: $mail.news)
          if model.isAdmin { Toggle("Serverfeil", isOn: $mail.errors) }
          Button("Lagre") { updateMail(false) }.disabled(email != mail.email && code.count != 6)
        } else {
          Text("E-post er ikke konfigurert på serveren.")
        }
        if !mail.email.isEmpty { Button("Fjern e-postadresse") { updateMail(true) } }
      }
    }
    private func updateMail(_ remove: Bool) {
      run {
        var body: [String: MacJSON] = [
          "news": .bool(mail.news), "errors": .bool(mail.errors), "remove": .bool(remove),
        ]
        if !code.isEmpty { body["code"] = .string(code) }
        try await model.api.perform("PUT", "/api/me/media-mail", body: body)
        code = ""
        try await load()
        message = "Lagret"
      }
    }
    private var library: some View {
      VStack(alignment: .leading, spacing: 12) {
        HStack {
          TextField("Søk i bøker", text: $search).onSubmit {
            offset = 0
            run { try await load() }
          }
          Button("Søk") {
            offset = 0
            run { try await load() }
          }
          if model.isAdmin {
            Button("Skann bokmappe") {
              offset = 0
              change("books/scan")
            }
          }
        }
        if books.isEmpty {
          Text("Ingen bøker funnet. Serveren må ha en bokmappe (SKJOLD_BOOK_ROOT).")
        }
        ForEach(books) { b in
          Button {
            selected = b
          } label: {
            HStack(spacing: 14) {
              Image(systemName: ["epub", "cbz"].contains(b.ext) ? "book" : "headphones")
                .foregroundStyle(Brand.goldLight)
              Text(b.title)
              Spacer()
              if b.position > 0 { Text("Fortsett").foregroundStyle(Brand.goldLight) }
              Text(b.ext.uppercased()).font(.caption.monospaced())
            }.padding(12).contentShape(Rectangle())
          }.buttonStyle(.plain)
          Divider()
        }
        HStack {
          Button("Forrige") {
            offset -= 60
            run { try await load() }
          }.disabled(offset == 0)
          Button("Neste") {
            offset += 60
            run { try await load() }
          }.disabled(books.count < 60)
        }
      }
    }
  }

  private struct MediaReader: View {
    let book: Book
    let api: APIClient
    @Environment(\.dismiss) private var dismiss
    @State private var page = 0
    @State private var pages = 0
    @State private var text = ""
    @State private var error = ""
    @State private var image: NSImage?
    @State private var player: AVPlayer?
    @State private var playing = false
    @State private var position = 0.0
    @State private var duration = 0.0
    private var path: String { plus + "books/" + book.id }
    private var audio: Bool { !["cbz", "epub"].contains(book.ext) }
    var body: some View {
      VStack(spacing: 18) {
        HStack {
          Text(book.title).font(.title2.bold()).lineLimit(2)
          Spacer()
          Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction)
        }
        if !error.isEmpty { Text(error).foregroundStyle(.red) }
        if audio {
          if let player {
            Slider(
              value: Binding(
                get: { position },
                set: {
                  position = $0
                  player.seek(to: CMTime(seconds: $0, preferredTimescale: 600))
                }), in: 0...max(1, duration))
            HStack {
              Button(playing ? "Pause" : "Spill av") {
                if playing {
                  player.pause()
                  playing = false
                } else {
                  player.play()
                  playing = true
                }
              }
              Text("\(Int(position)/60) min av \(Int(duration)/60) min")
            }
          }
        } else if pages > 0 {
          ScrollView {
            if let image {
              Image(nsImage: image).resizable().scaledToFit()
            } else {
              Text(text).font(.system(size: 19, design: .serif)).lineSpacing(7).textSelection(
                .enabled
              ).frame(maxWidth: .infinity, alignment: .leading)
            }
          }.id(page)
          HStack {
            Button("Forrige") { page -= 1 }.disabled(page == 0)
            Text("\(page+1) av \(pages)")
            Button("Neste") { page += 1 }.disabled(page >= pages - 1)
          }
        } else if error.isEmpty {
          ProgressView()
        }
      }
      .padding(28).frame(width: 680, height: audio ? 240 : 540)
      .task { await openBook() }
      .task(id: page) { if pages > 0 { await readPage() } }
      .onDisappear {
        if let player {
          player.pause()
          let end = duration > 0 && position >= duration - 1
          Task { await save(end ? 0 : position) }
        }
      }
    }
    private func save(_ point: Double) async {
      do { try await api.perform("PUT", path, body: ["position": point]) } catch {
        if !Task.isCancelled { self.error = error.localizedDescription }
      }
    }
    private func readPage() async {
      text = ""
      image = nil
      error = ""
      let index = page
      do {
        let bytes = try await api.data(
          "GET", path, query: [.init(name: "page", value: String(index))])
        try Task.checkCancellation()
        if book.ext == "epub" {
          text = try JSONDecoder().decode([String: String].self, from: bytes)["text"] ?? ""
        } else if let picture = NSImage(data: bytes) {
          image = picture
        } else {
          throw CocoaError(.fileReadCorruptFile)
        }
        await save(Double(index))
      } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
    private func openBook() async {
      do {
        if audio {
          guard let url = api.url(path, authenticated: true) else { throw APIError.invalidURL }
          let p = AVPlayer(url: url)
          guard let item = p.currentItem else { throw APIError.invalidURL }
          let length = try await item.asset.load(.duration).seconds
          guard length.isFinite, length > 0 else { throw CocoaError(.fileReadCorruptFile) }
          duration = length
          position = min(length, book.position)
          await p.seek(to: CMTime(seconds: position, preferredTimescale: 600))
          player = p
          var last = position
          while !Task.isCancelled {
            try await Task.sleep(for: .milliseconds(500))
            if p.status == .failed || item.status == .failed {
              throw item.error ?? CocoaError(.fileReadCorruptFile)
            }
            let t = p.currentTime().seconds
            if t.isFinite { position = max(0, t) }
            playing = p.timeControlStatus != .paused
            if abs(last - position) > 8 {
              last = position
              await save(position)
            }
          }
        } else {
          let count: [String: Int] = try await api.get(path)
          guard let value = count["pages"], value > 0 else {
            throw CocoaError(.fileReadCorruptFile)
          }
          pages = value
          page = min(value - 1, Int(book.position))
          if page == 0 { await readPage() }
        }
      } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
    }
  }
#endif
