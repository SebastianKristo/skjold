#if os(macOS)
  import SwiftUI
  import WebKit

  struct MacServerStyle: Decodable {
    var wordmark: String?
    var mark: String?
    var badges: Bool?
    var badgeLeft: Bool?
    var descriptions: Bool?
    var recaps: Bool?
    var accent: String?
    var logo: NSImage? {
      guard let mark, mark.hasPrefix("data:image/"), mark.utf8.count < 550000,
        let raw = mark.split(separator: ",").last, let data = Data(base64Encoded: String(raw))
      else { return nil }
      return NSImage(data: data)
    }
    var tint: Color {
      guard let accent, accent.hasPrefix("#"), accent.count == 7,
        let rgb = Int(accent.dropFirst(), radix: 16)
      else { return WebUI.accent }
      return Color(
        red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
        blue: Double(rgb & 255) / 255)
    }
  }
  extension EnvironmentValues {
    @Entry var serverStyle = MacServerStyle()
  }
  extension Notification.Name {
    static let mediaStyleSaved = Notification.Name("SkjoldMediaStyleSaved")
  }
  struct MacMediaDestination: Identifiable {
    let id = UUID()
    let title: String
    let route: String
    init(_ title: String, _ route: String) {
      self.title = title
      self.route = route
    }
  }
  struct MacMediaMenu: View {
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var data
    @Environment(AppModel.self) private var model
    @State private var year = false
    var body: some View {
      Menu {
        Button("Mitt seerår", systemImage: "chart.bar") { year = true }
        entry("Fjernkontroll", "appletvremote.gen1", "/fjernkontroll")
        entry("Kinomodus", "tv", "/kino")
        if (data.extras?.liveChannels ?? 0) > 0 {
          entry("Flervisning og TV-varsler", "rectangle.split.2x2", "/tv")
        }
        entry("Mine kanaler", "play.rectangle.on.rectangle", "/tv/egne")
        if data.extras?.freeFilms?.enabled == true {
          Button("Gratis filmer", systemImage: "film") { router.go(.freeFilms) }
        }
        entry("Nedlastinger på serveren", "arrow.down.circle", "/downloads?tab=server")
        if model.isAdmin {
          Divider()
          entry("Bibliotekverktøy", "wrench.and.screwdriver", "/verktoy")
          entry("Serveroppsett", "server.rack", "/oppsett")
        }
        Divider()
        entry("Hele nettversjonen", "globe", "/")
      } label: {
        Image(systemName: "square.grid.2x2").frame(width: 32, height: 32)
      }
      .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help("Medieverktøy")
      .accessibilityLabel("Medieverktøy")
      .sheet(isPresented: $year) { MacViewingYear() }
    }
    private func entry(_ title: String, _ icon: String, _ route: String) -> some View {
      Button(title, systemImage: icon) { router.mediaDestination = .init(title, route) }
    }
  }

  // Independent, in-memory web session. Never inject the Keychain bearer into page scripts.
  @MainActor final class MacToolSession {
    lazy var store = WKWebsiteDataStore.nonPersistent()
    func reset() { store = .nonPersistent() }
  }
  struct MacServerView: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.dismiss) private var dismiss
    let target: MacMediaDestination
    var modal = true
    @State private var browser = BrowserState()
    var body: some View {
      VStack(spacing: 0) {
        HStack {
          Button {
            browser.view?.goBack()
          } label: {
            Image(systemName: "chevron.left")
          }.disabled(!browser.canBack).help("Tilbake")
          Button {
            browser.retry()
          } label: {
            Image(systemName: "arrow.clockwise")
          }.help("Last inn på nytt")
          Text(target.title).bold()
          Spacer()
          if browser.loading { ProgressView().controlSize(.small) }
          Text(browser.host ?? model.api.baseURL.host ?? "").foregroundStyle(.secondary).lineLimit(1)
          if modal { Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction) }
        }.padding(12)
        Divider()
        if let url = model.api.url(target.route) {
          ToolWebView(url: url, store: router.toolSession.store, state: browser)
            .overlay {
              if let error = browser.error {
                VStack {
                  Text(error)
                  Button("Prøv igjen") { browser.retry() }
                }.frame(maxWidth: .infinity, maxHeight: .infinity).background(WebUI.bg)
              }
            }
        } else {
          Text("Ugyldig serveradresse")
        }
      }.frame(
        minWidth: modal ? 680 : 0, idealWidth: 1040, maxWidth: .infinity,
        minHeight: modal ? 460 : 0, idealHeight: 690, maxHeight: .infinity)
    }
  }
  @Observable @MainActor private final class BrowserState: NSObject, WKNavigationDelegate {
    weak var view: WKWebView?
    var initial: URL?
    var host: String?
    var canBack = false
    var loading = false
    var error: String?
    func retry() { if let initial { view?.load(URLRequest(url: initial)) } }
    func webView(
      _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
      decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
      guard let url = action.request.url, let scheme = url.scheme,
        ["https", "http", "blob", "about"].contains(scheme)
      else {
        decisionHandler(.cancel)
        return
      }
      if action.targetFrame == nil {
        decisionHandler(.cancel)
        if scheme == "https" && action.navigationType == .linkActivated {
          NSWorkspace.shared.open(url)
        }
        return
      }
      decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
      loading = true
      error = nil
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
      host = webView.url?.host
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      loading = false
      host = webView.url?.host
      canBack = webView.canGoBack
    }
    func webView(
      _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
      withError reason: Error
    ) { failed(reason) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError reason: Error) {
      failed(reason)
    }
    func failed(_ reason: Error) {
      guard (reason as NSError).code != NSURLErrorCancelled else { return }
      loading = false
      error = reason.localizedDescription
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
      loading = false
      error = "Nettsiden ble avsluttet."
    }
  }
  private struct ToolWebView: NSViewRepresentable {
    let url: URL
    let store: WKWebsiteDataStore
    let state: BrowserState
    func makeNSView(context: Context) -> WKWebView {
      let config = WKWebViewConfiguration()
      config.websiteDataStore = store
      config.preferences.isElementFullscreenEnabled = true
      let view = WKWebView(frame: .zero, configuration: config)
      view.allowsBackForwardNavigationGestures = true
      view.navigationDelegate = state
      state.view = view
      state.initial = url
      state.retry()
      return view
    }
    func updateNSView(_ view: WKWebView, context: Context) {}
    static func dismantleNSView(_ view: WKWebView, coordinator: ()) {
      view.navigationDelegate = nil
      view.stopLoading()
      view.pauseAllMediaPlayback(completionHandler: nil)
    }
  }

  private struct MacViewingYear: View {
    struct Report: Decodable {
      struct Rank: Decodable {
        let name: String
        let seconds: Double
      }
      let seconds: Double
      let movies, episodes, streak, days, marathon, discoveries: Int
      let monthly, devices, genres, series: [Rank]
    }
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var year = Calendar.current.component(.year, from: Date())
    @State private var server = false
    @State private var report: Report?
    @State private var error: String?
    var body: some View {
      VStack(alignment: .leading, spacing: 16) {
        HStack {
          Text("Mitt seerår").font(.title.bold())
          Picker("År", selection: $year) {
            ForEach((2000...Calendar.current.component(.year, from: Date())).reversed(), id: \.self)
            { Text(String($0)).tag($0) }
          }.frame(width: 125)
          if model.isAdmin { Toggle("Hele serveren", isOn: $server) }
          Spacer()
          Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction)
        }
        if let report {
          Text(
            "\(Int(report.seconds/3600)) timer · \(report.movies) filmer · \(report.episodes) episoder"
          ).font(.title2.bold())
          Text(
            "\(report.days) aktive dager · \(report.streak) dager på rad · \(report.discoveries) nye titler"
          )
          ScrollView {
            ranks("Måneder", report.monthly)
            ranks("Serier", report.series)
            ranks("Sjangre", report.genres)
            ranks("Enheter", report.devices)
          }
        } else if let error {
          Text(error)
        } else {
          ProgressView()
        }
        Spacer(minLength: 0)
      }.padding(24).frame(width: 660, height: 500)
        .task(id: "\(year)-\(server)") {
          report = nil
          error = nil
          do {
            let value: Report = try await model.api.get(
              "/api/me/year",
              query: [
                .init(name: "year", value: String(year)),
                .init(name: "server", value: server ? "1" : "0"),
              ])
            if !Task.isCancelled { report = value }
          } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
        }
    }
    @ViewBuilder private func ranks(_ title: String, _ rows: [Report.Rank]) -> some View {
      if !rows.isEmpty {
        Text(title).font(.headline).frame(maxWidth: .infinity, alignment: .leading).padding(.top)
        let high = max(1, rows.map(\.seconds).max() ?? 1)
        ForEach(rows.indices, id: \.self) { i in
          HStack {
            Text(rows[i].name).lineLimit(1).frame(width: 180, alignment: .leading)
            ProgressView(value: rows[i].seconds, total: high)
            Text("\(Int(rows[i].seconds/60)) min").monospacedDigit().frame(
              width: 95, alignment: .trailing)
          }
        }
      }
    }
  }
#endif
#if os(macOS)
  struct MacTranslation: View {
    @Environment(AppModel.self) private var model
    @Environment(\.serverStyle) private var style
    let text: String
    @State private var result: String?
    @State private var busy = false
    var body: some View {
      if style.descriptions == true && model.user?.isKid == false {
        VStack(alignment: .leading, spacing: 8) {
          Button(
            busy
              ? "Oversetter …"
              : (result == nil ? "Oversett med KI til norsk" : "Skjul oversettelse")
          ) {
            if result != nil {
              result = nil
              return
            }
            busy = true
            Task {
              defer { busy = false }
              struct Reply: Decodable { let text: String }
              do {
                let r: Reply = try await model.api.send(
                  "POST", "/api/media-ai", body: ["task": "descriptions", "text": text])
                result = r.text
              } catch { result = error.localizedDescription }
            }
          }.disabled(busy)
          if let result { Text(result).textSelection(.enabled) }
        }
      }
    }
  }
  struct MacLookBack: View {
    @Environment(AppModel.self) private var model
    @Environment(\.serverStyle) private var style
    @Environment(\.dismiss) private var dismiss
    let item: String
    struct Recap: Decodable {
      struct Line: Decodable {
        let at: Double
        let text: String
      }
      let lines: [Line]
      let summary: String?
    }
    struct Request: Encodable {
      let keyword: String
      let ai: Bool
    }
    @State private var recap: Recap?
    @State private var keyword = ""
    @State private var ai = false
    @State private var busy = false
    @State private var message = ""
    var body: some View {
      VStack(alignment: .leading, spacing: 15) {
        HStack {
          Text("Tilbakeblikk").font(.title.bold())
          Spacer()
          Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction)
        }
        Text("Replikker frem til der du sluttet å se.").foregroundStyle(.secondary)
        HStack {
          TextField("Søk i replikker", text: $keyword).onSubmit { Task { await load() } }
          if style.recaps == true { Toggle("Oppsummer med KI", isOn: $ai) }
          Button("Hent") { Task { await load() } }
        }.disabled(busy)
        if busy { ProgressView() }
        if !message.isEmpty { Text(message) }
        if let recap {
          if let summary = recap.summary { Text(summary).textSelection(.enabled) }
          List(recap.lines.indices, id: \.self) { i in
            let line = recap.lines[i]
            HStack(alignment: .top) {
              Text(String(format: "%02d:%02d", Int(line.at) / 60, Int(line.at) % 60))
                .monospacedDigit().foregroundStyle(.secondary)
              Text(line.text).textSelection(.enabled)
            }
          }
        }
        Spacer(minLength: 0)
      }.padding(22).frame(width: 620, height: 480).task { await load() }
    }
    private func load() async {
      guard !busy else { return }
      busy = true
      message = ""
      recap = nil
      defer { busy = false }
      do {
        let result: Recap = try await model.api.send(
          "POST", "/api/items/\(APIClient.pathComponent(item))/recap",
          body: Request(keyword: keyword, ai: ai))
        recap = result
        if result.lines.isEmpty { message = "Ingen replikker funnet." }
      } catch { message = error.localizedDescription }
    }
  }

  struct MacSubtitleActions: View {
    @Environment(AppModel.self) private var model
    let item: String
    let source: String
    let track: SubtitleTrack
    @Binding var message: String?
    let onChanged: () -> Void
    @State private var busy = false
    @State private var edit = false
    struct Job: Encodable {
      let sourceId, trackId, target: String
      let translate: Bool
    }
    var body: some View {
      Menu("Valg") {
        if track.textBased {
          Button("Lagre som SRT …") { Task { await export() } }
          if model.isAdmin { Button("Rediger undertekst") { edit = true } }
        }
        if model.isAdmin && (track.textBased || track.source == .embedded) {
          if !track.textBased { Button("Les med OCR") { Task { await job(false) } } }
          Button("Oversett til \((model.preferences.subtitleLanguage ?? "nor").uppercased())") {
            Task { await job(true) }
          }
        }
      }.fixedSize().disabled(busy)
        .sheet(isPresented: $edit) { MacCueEditor(track: track, onChanged: onChanged) }
    }
    private func job(_ translate: Bool) async {
      busy = true
      defer { busy = false }
      let language = (translate ? model.preferences.subtitleLanguage : track.language) ?? "nor"
      do {
        try await model.api.perform(
          "POST", "/api/items/\(APIClient.pathComponent(item))/subtitle-job",
          body: Job(
            sourceId: source, trackId: track.id, target: language.isEmpty ? "nor" : language,
            translate: translate))
        message = "Tekstjobben ligger i kø. Følg den under Aktivitet."
      } catch { message = error.localizedDescription }
    }
    private func export() async {
      let panel = NSSavePanel()
      panel.nameFieldStringValue = "Undertekst.srt"
      guard panel.runModal() == .OK, let url = panel.url else { return }
      busy = true
      defer { busy = false }
      do {
        let bytes = try await model.api.data(
          "GET", "/api/subtitles/\(APIClient.pathComponent(track.id)).srt")
        try bytes.write(to: url, options: .atomic)
        message = "Underteksten er lagret."
      } catch { message = error.localizedDescription }
    }
  }
  private struct MacCueEditor: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let track: SubtitleTrack
    let onChanged: () -> Void
    struct Cue: Codable, Equatable, Identifiable {
      let id = UUID()
      enum CodingKeys: String, CodingKey { case index, start, end, text }
      var index: Int
      var start, end: Double
      var text: String
    }
    struct Lines: Codable { var cues: [Cue] }
    @State private var cues: [Cue] = []
    @State private var original: [Cue] = []
    @State private var search = ""
    @State private var shift = 0.0
    @State private var busy = true
    @State private var loaded = false
    @State private var message = ""
    @State private var discard = false
    private var path: String { "/api/subtitles/\(APIClient.pathComponent(track.id))/cues" }
    private var filtered: [Cue] {
      search.isEmpty ? cues : cues.filter { $0.text.localizedCaseInsensitiveContains(search) }
    }
    // A field can commit its final edit after a row has moved or disappeared.
    private func binding(_ row: Cue) -> Binding<Cue> {
      Binding(get: { cues.first { $0.id == row.id } ?? row }, set: { value in
        if let i = cues.firstIndex(where: { $0.id == row.id }) { cues[i] = value }
      })
    }
    var body: some View {
      VStack(alignment: .leading, spacing: 12) {
        HStack {
          Text(track.displayName).font(.title2.bold()).lineLimit(1)
          Spacer()
          Button("Avbryt") { if cues == original { dismiss() } else { discard = true } }.disabled(
            busy)
          Button("Lagre for alle") { Task { await save() } }.disabled(
            busy || cues.isEmpty || cues == original)
        }
        HStack {
          TextField("Finn replikk", text: $search)
          TextField("Sekunder", value: $shift, format: .number).frame(width: 75)
          Button("Flytt alle (sek)") {
            for i in cues.indices {
              let change = max(-cues[i].start, shift)
              cues[i].start += change
              cues[i].end += change
            }
          }.disabled(!shift.isFinite || abs(shift) > 3600)
          Button("Angre alle") { cues = original }
          Button("Legg til") { insert(cues.count) }
        }.disabled(busy || !loaded)
        if busy { ProgressView() }
        if !message.isEmpty { Text(message).foregroundStyle(.orange) }
        Text("Start og slutt i sekunder").foregroundStyle(.secondary)
        List(filtered) { row in
          let cue = binding(row)
          Group {
            HStack {
              TextField(
                "Start", value: cue.start, format: .number.precision(.fractionLength(3))
              ).frame(width: 85)
              TextField("Slutt", value: cue.end, format: .number.precision(.fractionLength(3)))
                .frame(width: 85)
              TextField("Replikk", text: cue.text, axis: .vertical)
              Button {
                if let i = cues.firstIndex(where: { $0.id == row.id }) { insert(i + 1) }
              } label: {
                Image(systemName: "plus")
              }.help("Sett inn etter")
              Button {
                cues.removeAll { $0.id == row.id }
              } label: {
                Image(systemName: "trash")
              }.help("Fjern linje")
            }.buttonStyle(.borderless)
          }
        }.disabled(busy)
      }.padding(22).frame(width: 775, height: 540).interactiveDismissDisabled(
        busy || original != cues
      )
      .confirmationDialog("Forkaste endringene?", isPresented: $discard) {
        Button("Forkast", role: .destructive) { dismiss() }
      }
      .task {
        defer { busy = false }
        do {
          let r: Lines = try await model.api.get(path)
          cues = r.cues
          original = r.cues
          loaded = true
        } catch { message = error.localizedDescription }
      }
    }
    private func insert(_ i: Int) {
      let start = i > 0 ? cues[i - 1].end : 0
      let end = i < cues.count ? max(start + 0.1, min(start + 2, cues[i].start)) : start + 2
      search = ""
      cues.insert(Cue(index: i + 1, start: start, end: end, text: ""), at: i)
    }
    private func save() async {
      guard loaded && model.isAdmin && !busy && !cues.isEmpty else { return }
      var sorted = cues.sorted { $0.start < $1.start }
      for i in sorted.indices {
        guard sorted[i].start >= 0, sorted[i].end > sorted[i].start, sorted[i].end.isFinite,
          !sorted[i].text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else {
          message = "Sjekk tid og tekst på linje \(i+1)."
          return
        }
        sorted[i].index = i + 1
      }
      busy = true
      defer { busy = false }
      do {
        try await model.api.perform("PUT", path, body: Lines(cues: sorted))
        onChanged()
        dismiss()
      } catch { message = error.localizedDescription }
    }
  }
#endif
