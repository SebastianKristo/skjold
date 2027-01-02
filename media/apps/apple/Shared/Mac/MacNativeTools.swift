#if os(macOS)
  import SwiftUI
  import AVKit
  import UserNotifications

  struct MacNativeTools: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.dismiss) private var dismiss
    let target: MacMediaDestination
    var body: some View {
      VStack(alignment: .leading, spacing: 16) {
        HStack {
          Text(target.rawValue).font(.title.bold())
          Spacer()
          Button("Lukk") { dismiss() }.keyboardShortcut(.cancelAction)
        }
        Divider()
        if model.user?.isKid == false {
          switch target {
          case .remote: RemotePanel(remote: router.remote)
          case .multi: MultiChannel()
          case .queue: ServerDownloads()
          case .channels: PersonalChannels()
          case .cinema: CinemaShelf()
          case .tools: if model.isAdmin { LibraryWorkbench() }
          }
        }
      }.padding(24).frame(
        minWidth: 700, idealWidth: 950, maxWidth: .infinity, minHeight: 480, idealHeight: 640,
        maxHeight: .infinity)
    }
  }

  @MainActor @Observable final class MacRemoteSession {
    struct Device: Codable, Identifiable {
      let id, name, itemId, title: String
      let position: Double
      let paused: Bool
    }
    struct Command: Decodable {
      let action, itemId: String
      let position: Double
    }
    struct Reply: Decodable {
      let devices: [Device]
      let command: Command?
    }
    struct Control: Encodable {
      let target, action: String
      let position: Double
      let source: String?
    }
    var enabled = false
    private(set) var id = UUID().uuidString
    var devices: [Device] = []
    var error = ""
    func reset() {
      enabled = false
      devices = []
      error = ""
      id = UUID().uuidString
    }
    func run(_ model: AppModel, router: MacRouter) async {
      let host = MacPlayerHost.shared
      let key = id
      while enabled && key == id && !Task.isCancelled && model.user?.isKid == false && !model.isDemo
      {
        let c = host.session?.controller
        if c?.partySync == nil && c?.isOffline != true && host.stream == nil {
          let peer = Device(
            id: key, name: Host.current().localizedName ?? "Mac", itemId: c?.itemId ?? "",
            title: c?.title ?? "", position: max(0, c?.currentTime ?? 0),
            paused: c?.isPaused ?? true)
          do {
            let r: Reply = try await model.api.send("POST", "/api/me/remote", body: peer)
            guard enabled, key == id, !Task.isCancelled else { return }
            devices = r.devices
            error = ""
            if let cmd = r.command, host.session?.controller === c, host.stream == nil {
              if cmd.action == "open" {
                router.mediaDestination = nil
                model.play(cmd.itemId, startPosition: cmd.position)
              } else if cmd.itemId == c?.itemId {
                switch cmd.action {
                case "pause": c?.pause()
                case "play": c?.play()
                case "seek": c?.seek(to: cmd.position)
                default: break
                }
              }
            }
          } catch {
            if key == id {
              devices = []
              self.error = error.localizedDescription
            }
          }
        } else {
          devices = []
          error = "Fjernstyring er satt på pause under denne avspillingen."
        }
        try? await Task.sleep(for: .seconds(2))
      }
    }
  }
  private struct RemotePanel: View {
    @Environment(AppModel.self) private var model
    @Bindable var remote: MacRemoteSession
    @State private var status = ""
    var body: some View {
      Toggle("Tillat fjernstyring mellom enhetene mine i denne økten", isOn: $remote.enabled)
        .onChange(of: remote.enabled) { _, v in
          if !v {
            remote.reset()
            status = ""
          }
        }
      if remote.enabled {
        Text(remote.error.isEmpty ? status : remote.error)
        List(remote.devices) { d in
          VStack(alignment: .leading, spacing: 10) {
            Text(d.name + (d.id == remote.id ? " · denne Macen" : "")).font(.headline)
            if d.itemId.isEmpty {
              Text("Ingen avspilling")
            } else {
              Text(d.title + " · " + Format.clock(d.position))
              HStack {
                Button("−10 s") { send(d, "seek", max(0, d.position - 10)) }
                Button(d.paused ? "Spill av" : "Pause") { send(d, d.paused ? "play" : "pause") }
                Button("+30 s") { send(d, "seek", d.position + 30) }
                Menu("Flytt til") {
                  ForEach(remote.devices.filter { $0.id != d.id }) { receiver in
                    Button(receiver.name) { send(receiver, "move", 0, d.id) }
                  }
                }.fixedSize().disabled(remote.devices.count < 2)
              }
            }
          }.padding(.vertical, 8)
        }
      }
      Spacer(minLength: 0)
    }
    func send(
      _ d: MacRemoteSession.Device, _ action: String, _ position: Double = 0,
      _ source: String? = nil
    ) {
      Task {
        do {
          try await model.api.perform(
            "POST", "/api/me/remote/control",
            body: MacRemoteSession.Control(
              target: d.id, action: action, position: position, source: source))
          status = "Kommando sendt til " + d.name
        } catch { status = error.localizedDescription }
      }
    }
  }

  private struct MultiChannel: View {
    @Environment(AppModel.self) private var model
    @State private var channels: [MacLiveChannel] = []
    @State private var selected: [String] = []
    @State private var sound = ""
    @State private var message = ""
    @State private var search = ""
    @State private var reminders = Set<String>()
    var body: some View {
      HStack {
        VStack(alignment: .leading) {
          TextField("Finn kanal", text: $search)
          List(
            channels.filter { search.isEmpty || $0.name.localizedCaseInsensitiveContains(search) }
          ) { c in
            VStack(alignment: .leading) {
              Toggle(
                c.name,
                isOn: Binding(
                  get: { selected.contains(c.id) },
                  set: { v in
                    if v {
                      selected.append(c.id)
                      if sound.isEmpty { sound = c.id }
                    } else {
                      selected.removeAll { $0 == c.id }
                      if sound == c.id { sound = selected.first ?? "" }
                    }
                  })
              ).disabled(selected.count >= 4 && !selected.contains(c.id))
              if let next = c.next, let title = next.title, let date = parse(next.start),
                date > Date(), let id = next.id
              {
                Button {
                  Task { await remind(id, c.name, title, date) }
                } label: {
                  Label(title, systemImage: reminders.contains(id) ? "bell.fill" : "bell")
                    .lineLimit(1)
                }.buttonStyle(.borderless).help("Varsle før " + title)
              }
            }.padding(.vertical, 4)
          }
          Text(
            message.isEmpty
              ? "Velg opptil fire kanaler. Trykk på bjellen for å få varsel." : message
          ).font(.caption)
        }.frame(width: 220)
        if selected.isEmpty {
          ContentUnavailableView("Velg kanaler", systemImage: "rectangle.split.2x2")
        } else {
          LazyVGrid(
            columns: Array(repeating: GridItem(.flexible()), count: selected.count == 1 ? 1 : 2)
          ) {
            ForEach(selected, id: \.self) { id in
              if let c = channels.first(where: { $0.id == id }) {
                VStack {
                  MacLivePlayerView(muted: sound != id, channel: c).aspectRatio(
                    16 / 9, contentMode: .fit)
                  Button {
                    sound = id
                  } label: {
                    Label(
                      c.name, systemImage: sound == id ? "speaker.wave.2.fill" : "speaker.slash")
                  }
                }
              }
            }
          }
        }
      }.task {
        let pending = await UNUserNotificationCenter.current().pendingNotificationRequests()
        reminders = Set(pending.map(\.identifier))
        while !Task.isCancelled {
          do {
            channels = try await model.api.macLiveChannels()
            message = channels.isEmpty ? "Ingen kanaler tilgjengelig." : ""
          } catch { message = error.localizedDescription }
          try? await Task.sleep(for: .seconds(60))
        }
      }
    }
    func parse(_ s: String?) -> Date? {
      guard let s else { return nil }
      let f = ISO8601DateFormatter()
      f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      return f.date(from: s) ?? ISO8601DateFormatter().date(from: s)
    }
    func remind(_ id: String, _ channel: String, _ title: String, _ date: Date) async {
      let center = UNUserNotificationCenter.current()
      if reminders.contains(id) {
        center.removePendingNotificationRequests(withIdentifiers: [id])
        reminders.remove(id)
        return
      }
      do {
        guard try await center.requestAuthorization(options: [.alert, .sound]) else {
          message = "Tillat varslinger i Systeminnstillinger."
          return
        }
        let content = UNMutableNotificationContent()
        content.title = channel
        content.body = title + " starter snart"
        content.sound = .default
        try await center.add(
          UNNotificationRequest(
            identifier: id, content: content,
            trigger: UNTimeIntervalNotificationTrigger(
              timeInterval: max(1, date.timeIntervalSinceNow - 60), repeats: false)))
        reminders.insert(id)
      } catch { message = error.localizedDescription }
    }
  }

  private struct ServerDownloads: View {
    @Environment(AppModel.self) private var model
    struct Row: Decodable, Identifiable {
      let kind, title, status: String
      let id: Int
      let progress: Double
      let statusText, quality, subtitle: String?
      var key: String { kind + String(id) }
    }
    struct Reply: Decodable {
      struct Failure: Decodable { let error: String }
      let items: [Row]
      let errors: [Failure]
    }
    @State private var reply: Reply?
    @State private var error = ""
    @State private var candidate: Row?
    var body: some View {
      if !error.isEmpty { Text(error) }
      if let reply {
        ForEach(reply.errors.indices, id: \.self) { Text(reply.errors[$0].error) }
        if reply.items.isEmpty {
          ContentUnavailableView("Tom nedlastingskø", systemImage: "arrow.down.circle")
        }
        List(reply.items, id: \.key) { row in
          HStack {
            VStack(alignment: .leading) {
              Text(row.title).bold()
              Text(
                [row.subtitle, row.quality, row.statusText ?? row.status].compactMap { $0 }.joined(
                  separator: " · "))
              ProgressView(value: max(0, min(1, row.progress)))
            }
            if model.isAdmin { Button("Fjern") { candidate = row } }
          }.padding(6)
        }
      } else if error.isEmpty {
        ProgressView()
      }
      Spacer(minLength: 0)
        .task {
          while !Task.isCancelled {
            await load()
            try? await Task.sleep(for: .seconds(6))
          }
        }
        .alert(item: $candidate) { row in
          Alert(
            title: Text("Fjern «" + row.title + "» fra køen?"),
            primaryButton: .destructive(Text("Fjern")) { Task { await remove(row) } },
            secondaryButton: .cancel(Text("Avbryt")))
        }
    }
    func load() async {
      do {
        reply = try await model.api.get("/api/arr/queue")
        error = ""
      } catch { self.error = error.localizedDescription }
    }
    func remove(_ row: Row) async {
      do {
        try await model.api.perform(
          "DELETE", "/api/arr/queue/" + APIClient.pathComponent(row.kind) + "/" + String(row.id))
        await load()
      } catch { self.error = error.localizedDescription }
    }
  }
#endif
#if os(macOS)
  private struct TitlePicker: View {
    @Environment(AppModel.self) private var model
    @Binding var ids: [String]
    var forChannel = false
    @State private var filter = "Hele biblioteket"
    var picked: ((ItemSummary) -> Void)? = nil
    @State private var query = ""
    @State private var missing = false
    @State private var offset = 0
    @State private var page: ItemsPage?
    @State private var error = ""
    @State private var names: [String: String] = [:]
    private var available: [ItemSummary] {
      (page?.items ?? []).filter { !forChannel || (($0.runtime ?? 0) > 0 && $0.runtime?.isFinite == true) }
    }
    var body: some View {
      VStack {
        HStack {
          if forChannel {
            Picker("Utvalg", selection: $filter) {
              ForEach(["Hele biblioteket", "Filmer", "Episoder", "Favorittfilmer", "Usette filmer", "Sjanger"], id: \.self) { Text($0) }
            }.fixedSize().onChange(of: filter) { _, _ in offset = 0; query = "" }
          }
          TextField(filter == "Sjanger" ? "Sjanger" : "Søk i filmer og episoder", text: $query)
          Toggle("Mangler norsk tekst", isOn: $missing)
        }
        if !error.isEmpty { Text(error) }
        HStack {
          List(available) { item in
            let name = [item.showTitle, item.title].compactMap { $0 }.joined(separator: " · ")
            Toggle(
              name,
              isOn: Binding(
                get: { ids.contains(item.id) },
                set: { v in
                  if v {
                    ids.append(item.id)
                    names[item.id] = name
                    picked?(item)
                  } else {
                    ids.removeAll { $0 == item.id }
                  }
                })
            ).disabled(ids.count >= 100 && !ids.contains(item.id))
          }
          List(ids, id: \.self) { id in
            HStack {
              Text(names[id] ?? id).lineLimit(1)
              Spacer()
              Button {
                ids.removeAll { $0 == id }
              } label: {
                Image(systemName: "xmark.circle")
              }
            }
          }.frame(width: 250)
        }
        HStack {
          Button("Forrige") { offset = max(0, offset - 50) }.disabled(offset == 0)
          Button("Neste") { offset += 50 }.disabled(offset + 50 >= (page?.total ?? 0))
          Text("\(page?.total ?? 0) treff")
          Spacer()
          Button("Velg siden") {
            for x in available where !ids.contains(x.id) && ids.count < 100 {
              ids.append(x.id)
              names[x.id] = x.title
              picked?(x)
            }
          }
          Button("Fjern valg (\(ids.count))") { ids = [] }
        }
      }.onChange(of: query) { _, _ in offset = 0 }.onChange(of: missing) { _, _ in offset = 0 }
        .task(id: "\(filter)|\(query)|\(missing)|\(offset)") {
          do {
            try await Task.sleep(for: .milliseconds(260))
            var q = MacItemQuery()
            q.types = ["movie", "episode"]
            if filter == "Episoder" { q.types = ["episode"] }
            if filter.hasSuffix("filmer") || filter == "Filmer" { q.types = ["movie"] }
            q.favorite = filter == "Favorittfilmer"
            q.unplayed = filter == "Usette filmer"
            if filter == "Sjanger" { q.genre = query } else { q.search = query }
            q.limit = 50
            q.offset = offset
            q.missingText = missing
            let p = try await model.api.macItems(q)
            try Task.checkCancellation()
            page = p
            error = ""
          } catch {
            if !Task.isCancelled {
              page = nil
              self.error = error.localizedDescription
            }
          }
        }
    }
  }
  private struct PersonalChannels: View {
    typealias Channel = MacChannel
    @State private var localOnly = false
    @State private var choices: [String: MacChannelStore.Entry] = [:]
    struct Create: Encodable {
      let name: String
      let ids: [String]
    }
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var channels: [Channel] = []
    @State private var selected: [String] = []
    @State private var name = ""
    @State private var create = false
    @State private var busy = false
    @State private var status = ""
    @State private var removing: Channel?
    @State private var guide: String?
    @State private var rulesOpen = false

    private func move(_ id: String, by step: Int) {
      guard let user = model.user?.id, let url = model.serverURL,
            let index = channels.firstIndex(where: { $0.id == id }),
            channels.indices.contains(index + step) else { return }
      channels.swapAt(index, index + step)
      MacChannelStore(server: model.serverInfo?.serverId ?? url.absoluteString, user: user).rememberOrder(channels)
    }

    private func listing(_ ch: Channel) -> some View {
      VStack(alignment: .leading, spacing: 8) {
        ForEach(ch.programs, id: \.start) { program in
          HStack {
            Text(Date(timeIntervalSince1970: program.start / 1000), style: .time)
              .monospacedDigit().frame(minWidth: 55, alignment: .leading)
            Text(program.title).lineLimit(2)
          }
        }
      }.padding(.leading, 6)
    }
    private struct Slot: Identifiable {
      let id: String
      let title: String
      let start: Date
    }
    private var programme: [Slot] {
      var start = Date()
      return selected.compactMap { id -> Slot? in
        guard let item = choices[id] else { return nil }
        defer { start.addTimeInterval(Double(item.seconds)) }
        return Slot(id: id, title: item.title, start: start)
      }
    }
    private let endpoint = "/api/me/channels"
    var body: some View {
      VStack(alignment: .leading) {
        if !status.isEmpty { Text(status) }
        if create {
          TextField("Kanalnavn", text: $name)
          if !selected.isEmpty {
            HStack {
              Text("Programoversikt · \(selected.count) titler").font(.headline)
              Spacer()
              Button("Bland titlene") { selected.shuffle() }.disabled(selected.count < 2)
            }
            ScrollView(.horizontal) {
              HStack {
                ForEach(programme) { slot in
                  VStack(alignment: .leading) {
                    Text(slot.start, style: .time).font(.caption.monospacedDigit())
                    Text(slot.title).lineLimit(1)
                  }.frame(width: 155, alignment: .leading).padding(10)
                    .background(.purple.opacity(0.18), in: RoundedRectangle(cornerRadius: 10))
                }
              }
            }.fixedSize(horizontal: false, vertical: true)
          }
          TitlePicker(ids: $selected, forChannel: true) { item in
            if let seconds = item.runtime, seconds.isFinite, seconds > 0 {
              choices[item.id] = .init(id: item.id, title: [item.showTitle, item.title].compactMap { $0 }.joined(separator: " · "), seconds: seconds)
            }
          }
          HStack {
            Button("Avbryt") { create = false }
            Button("Opprett kanal") { Task { await change("POST") } }.disabled(
              selected.isEmpty || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                || name.count > 64)
          }
        } else {
          HStack {
            Button("Ny kanal") { create = true }
            if !localOnly {
              Button("Automatiske kanaler") { rulesOpen = true }
                .sheet(isPresented: $rulesOpen) {
                  ChannelRulesSheet { Task { await change("GET") } }.environment(model)
                }
            }
          }.disabled(channels.count >= 12)
          List(channels) { ch in
            VStack(alignment: .leading) {
            HStack {
              if channels.count > 1 {
                VStack {
                  Button { move(ch.id, by: -1) } label: { Image(systemName: "chevron.up") }
                    .disabled(channels.first?.id == ch.id).accessibilityLabel("Flytt opp")
                  Button { move(ch.id, by: 1) } label: { Image(systemName: "chevron.down") }
                    .disabled(channels.last?.id == ch.id).accessibilityLabel("Flytt ned")
                }.buttonStyle(.borderless)
              }
              VStack(alignment: .leading) {
                HStack {
                  if let n = ch.number { Text(String(n)).monospacedDigit().foregroundStyle(.secondary) }
                  if let logo = ch.logo, !logo.isEmpty {
                    Text(logo).bold().padding(5).background(.quaternary, in: RoundedRectangle(cornerRadius: 6))
                  }
                  Text(ch.name).font(.headline)
                  if ch.dynamic == true { Image(systemName: "arrow.triangle.2.circlepath").help("Automatisk kanal") }
                }
                if ch.id.hasPrefix("local-") { Text("På denne Macen").foregroundStyle(.secondary) }
                if let p = ch.programs.first { Text("Nå · " + p.title) }
                if let next = ch.programs.dropFirst().first {
                  Text("Neste · " + next.title).foregroundStyle(.secondary)
                }
              }
              Spacer()
              if let p = ch.programs.first {
                Button(guide == ch.id ? "Skjul program" : "Programoversikt") {
                  guide = guide == ch.id ? nil : ch.id
                }
                Button("Se nå") {
                  start(ch, p, max(0, Date().timeIntervalSince1970 - p.start / 1000))
                }
                Button("Fra start") { start(ch, p, 0) }
              }
              Button("Slett") { removing = ch }
            }.padding(6)
            if guide == ch.id { listing(ch) }
            }
          }
        }
      }.disabled(busy)
        .alert(item: $removing) { ch in
          Alert(
            title: Text("Slett kanalen «" + ch.name + "»?"),
            primaryButton: .destructive(Text("Slett")) { Task { await change("DELETE", ch.id) } },
            secondaryButton: .cancel(Text("Avbryt")))
        }
        .task {
          while !Task.isCancelled {
            if !create && !busy { await change("GET") }
            try? await Task.sleep(for: .seconds(30))
          }
        }
    }
    func start(_ ch: Channel, _ p: Channel.Program, _ t: Double) {
      dismiss()
      model.play(p.id, startPosition: t)
      MacPlayerHost.shared.session?.controller.channelSchedule = ch.upNext(after: p.id)
    }
    func change(_ verb: String, _ id: String = "") async {
      guard !busy else { return }
      busy = true
      defer { busy = false }
      do {
        guard let user = model.user?.id, let url = model.serverURL else { throw APIError.unauthorized }
        let store = MacChannelStore(server: model.serverInfo?.serverId ?? url.absoluteString, user: user)
        var rows = try store.records()
        var remote = channels.filter { !$0.id.hasPrefix("local-") }
        if verb == "GET" {
          do {
            remote = try await model.api.get(endpoint)
            localOnly = false
          } catch APIError.notFound {
            remote = []
            localOnly = true
          }
        } else if verb == "POST" {
          if localOnly {
            let items = selected.compactMap { choices[$0] }
            guard items.count == selected.count, rows.count < 12 else {
              status = "Velg titler med kjent varighet. Du kan ha opptil 12 kanaler."
              return
            }
            rows.append(.init(id: "local-" + UUID().uuidString, name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                              created: Date().timeIntervalSince1970, items: items))
            try store.save(rows)
          } else {
            remote = try await model.api.send(verb, endpoint, body: Create(name: name, ids: selected))
          }
          create = false
          selected = []
          choices = [:]
          name = ""
        } else if verb == "DELETE" {
          if id.hasPrefix("local-") {
            rows.removeAll { $0.id == id }
            try store.save(rows)
          } else {
            remote = try await model.api.send(verb, endpoint + "/" + APIClient.pathComponent(id))
          }
        }
        let now = Date().timeIntervalSince1970
        channels = store.ordered(remote + rows.map { $0.schedule(at: now) })
        status = localOnly ? "Nye kanaler lagres bare på denne Macen for denne profilen." :
          (channels.isEmpty ? "Opprett en kanal med filmer og episoder fra biblioteket." : "")
      } catch { status = error.localizedDescription }
    }
  }

  private struct CinemaShelf: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var items: [ItemSummary] = []
    @State private var sort = "played"
    @State private var query = ""
    @State private var error = ""
    @State private var index = 0
    var body: some View {
      VStack(spacing: 16) {
        HStack {
          Picker("Vis", selection: $sort) {
            Text("Sist sett").tag("played")
            Text("Nye filmer").tag("added")
            Text("Favoritter").tag("favorite")
          }.pickerStyle(.segmented)
          TextField("Søk", text: $query).frame(width: 210)
        }
        if items.indices.contains(index) {
          let item = items[index]
          ZStack(alignment: .bottomLeading) {
            MacArtwork(
              url: model.api.imageURL(item.backdropUrl ?? item.posterUrl, width: 1600),
              title: item.title)
            LinearGradient(
              colors: [.clear, .black.opacity(0.95)], startPoint: .top, endPoint: .bottom)
            VStack(alignment: .leading) {
              Text([item.showTitle, item.title].compactMap { $0 }.joined(separator: " · ")).font(
                .largeTitle.bold())
              Text(item.genres.joined(separator: " · "))
              Button("Spill av i fullskjerm", systemImage: "play.fill") {
                dismiss()
                model.play(item.id)
                let host = MacPlayerHost.shared
                if host.window?.styleMask.contains(.fullScreen) == false { host.toggleFullScreen() }
              }.buttonStyle(.webPrimary).keyboardShortcut(.defaultAction)
            }.padding(28).foregroundStyle(.white)
          }.clipShape(RoundedRectangle(cornerRadius: 16))
          HStack {
            Button("Forrige") { index -= 1 }.keyboardShortcut(.leftArrow, modifiers: []).disabled(
              index == 0)
            Text("\(index+1) av \(items.count)")
            Button("Neste") { index += 1 }.keyboardShortcut(.rightArrow, modifiers: []).disabled(
              index + 1 >= items.count)
          }
        } else {
          Text(error.isEmpty ? "Ingen titler å vise" : error)
          Spacer()
        }
      }.task(id: sort + "|" + query) {
        do {
          try await Task.sleep(for: .milliseconds(250))
          var q = MacItemQuery()
          q.types = sort == "added" ? ["movie"] : ["movie", "episode"]
          q.sort = sort == "favorite" ? "title" : sort
          q.favorite = sort == "favorite"
          q.order = q.favorite ? "asc" : "desc"
          q.search = query
          let page = try await model.api.macItems(q)
          try Task.checkCancellation()
          index = 0
          items = page.items
          error = ""
        } catch {
          if !Task.isCancelled {
            items = []
            self.error = error.localizedDescription
          }
        }
      }
    }
  }

  struct MacFreeFilmsPage: View {
    struct Film: Decodable, Identifiable {
      struct Licence: Decodable { let label: String }
      struct Play: Decodable {
        let kind: String
        let url, watchUrl, videoId: String?
      }
      struct Episode: Decodable, Identifiable {
        let id, title, itemId: String
        let play: Play?
      }
      let id, title, source, sourceId: String
      let overview, posterUrl, thumbUrl, attribution: String?
      let licence: Licence
      let play: Play?
      let episodes: [Episode]?
      let downloadable: Bool?
    }
    struct Row: Decodable {
      let title: String
      let items: [Film]
    }
    struct Response: Decodable {
      struct Failure: Decodable { let message: String }
      let rows, sections: [Row]?
      let errors: [Failure]?
    }
    @Environment(AppModel.self) private var model
    @State private var query = ""
    @State private var rows: [Row] = []
    @State private var selection: Film?
    @State private var message = ""
    @State private var loading = false
    @State private var player: AVPlayer?
    var body: some View {
      VStack(alignment: .leading, spacing: 14) {
        HStack {
          Text("Gratis filmer").font(.title.bold())
          Spacer()
          if selection != nil { Button("Tilbake") { clear() } }
          TextField("Søk i gratis filmer", text: $query).frame(width: 260)
        }
        if loading { ProgressView() }
        if !message.isEmpty { Text(message) }
        if let player {
          VideoPlayer(player: player).frame(minHeight: 260)
          Button("Stopp") { stop() }
        } else if let selection {
          detail(selection)
        } else {
          ScrollView {
            ForEach(rows.indices, id: \.self) { i in
              Text(rows[i].title).font(.title2.bold()).frame(
                maxWidth: .infinity, alignment: .leading)
              ScrollView(.horizontal) {
                LazyHStack(alignment: .top, spacing: 16) {
                  ForEach(rows[i].items) { f in
                    Button {
                      Task { await loadItem(f.source, f.sourceId) }
                    } label: {
                      VStack(alignment: .leading) {
                        MacArtwork(
                          url: model.api.imageURL(f.posterUrl ?? f.thumbUrl, width: 320),
                          title: f.title
                        ).frame(width: 164, height: 224)
                        Text(f.title).lineLimit(2)
                      }.frame(width: 164)
                    }.buttonStyle(.plain).disabled(loading)
                  }
                }
              }.padding(.bottom, 20)
            }
          }
        }
      }.padding(22).onDisappear { stop() }.task(id: query) {
        clear()
        loading = true
        do {
          try await Task.sleep(for: .milliseconds(300))
          let r: Response = try await model.api.get(
            query.isEmpty ? "/api/free/rows" : "/api/free/search",
            query: query.isEmpty ? [] : [.init(name: "q", value: query)])
          try Task.checkCancellation()
          rows = r.rows ?? r.sections ?? []
          message = r.errors?.map(\.message).joined(separator: " · ") ?? ""
          if rows.isEmpty && message.isEmpty { message = "Ingen treff." }
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
        if !Task.isCancelled { loading = false }
      }
    }
    func detail(_ f: Film) -> some View {
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          Text(f.title).font(.title.bold())
          Text(f.overview ?? "")
          Text([f.licence.label, f.attribution].compactMap { $0 }.joined(separator: " · "))
            .foregroundStyle(.secondary)
          if let play = f.play { playButton(play) }
          if model.isAdmin && f.downloadable != false && f.source != "youtube" {
            Button("Last ned til biblioteket") {
              Task {
                do {
                  try await model.api.perform(
                    "POST", "/api/admin/free/downloads",
                    body: ["source": f.source, "id": f.sourceId])
                  message = "Lagt i nedlastingskøen."
                } catch { message = error.localizedDescription }
              }
            }
          }
          ForEach(f.episodes ?? []) { ep in
            HStack {
              Text(ep.title)
              Spacer()
              if let p = ep.play {
                playButton(p)
              } else {
                Button("Åpne") { Task { await loadItem("archive", ep.itemId) } }
              }
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    @ViewBuilder func playButton(_ p: Film.Play) -> some View {
      if p.kind == "youtube" {
        if let id = p.videoId, id.utf8.count == 11, id.range(of: "[^A-Za-z0-9_-]", options: .regularExpression) == nil,
           let url = URL(string: "https://www.youtube.com/watch?v=" + id) {
          Button("Åpne i YouTube", systemImage: "arrow.up.forward.app") {
            if let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.ios.youtube") {
              NSWorkspace.shared.open([url], withApplicationAt: app, configuration: .init()) { _, error in
                if error != nil { Task { @MainActor in message = "Kunne ikke åpne YouTube." } }
              }
            } else { message = "Ingen YouTube-app funnet. Kopier lenken for å åpne den selv." }
          }.buttonStyle(.webPrimary)
          Button("Kopier lenke") {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(url.absoluteString, forType: .string)
            message = "Lenken er kopiert."
          }
        } else { Text("Ugyldig YouTube-lenke.") }
      } else if let path = p.url, let url = model.api.mediaURL(path),
        ["http", "https"].contains(url.scheme ?? "")
      {
        Button("Spill av", systemImage: "play.fill") {
          MacPlayerHost.shared.close()
          let v = AVPlayer(url: url)
          player = v
          v.play()
        }.buttonStyle(.webPrimary)
      }
    }
    func stop() {
      player?.pause()
      player = nil
    }
    func clear() {
      stop()
      selection = nil
      message = ""
    }
    func loadItem(_ source: String, _ id: String) async {
      loading = true
      defer { loading = false }
      do {
        let f: Film = try await model.api.get(
          "/api/free/items/" + APIClient.pathComponent(source) + "/" + APIClient.pathComponent(id))
        selection = f
        message = ""
      } catch { message = error.localizedDescription }
    }
  }
#endif
#if os(macOS)
  private struct LibraryWorkbench: View {
    struct Plan: Codable {
      var inspect, posters, prepare, onImport: Bool
      var language: String
    }
    struct StateReply: Decodable {
      struct Session: Decodable { let title, device, method: String }
      struct GPU: Decodable {
        let name: String
        let load, temp: Double?
      }
      let plan: Plan
      let status: String
      let sessions: [Session]
      let gpu: [GPU]
    }
    struct Night: Codable {
      var enabled: Bool
      var language: String
    }
    struct Models: Decodable {
      let available: Bool
      let models: [String]
    }
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var ids: [String] = []
    @State private var action = "inspect"
    @State private var tab = 0
    @State private var busy = false
    @State private var progress = ""
    @State private var results: [String] = []
    @State private var state: StateReply?
    @State private var plan = Plan(
      inspect: false, posters: false, prepare: false, onImport: false, language: "nor")
    @State private var night: Night?
    @State private var models: [String] = []
    @State private var engine = ""
    @State private var confirm = false
    @State private var running: Task<Void, Never>?
    let automation = "/api/admin/automation"
    let subtitlePlan = "/api/admin/subtitle-night"
    var body: some View {
      VStack(alignment: .leading, spacing: 12) {
        Picker("Verktøy", selection: $tab) {
          Text("Bibliotek").tag(0)
          Text("Automatisering").tag(1)
          Text("Resultater").tag(2)
        }.pickerStyle(.segmented)
        if !progress.isEmpty { Text(progress).textSelection(.enabled) }
        if busy { Button("Stopp etter denne tittelen") { running?.cancel() } }
        if tab == 0 {
          TitlePicker(ids: $ids).disabled(busy)
          HStack {
            Picker("Handling", selection: $action) {
              Text("Kontroller mediefiler").tag("inspect")
              Text("Oppdater metadata").tag("refresh")
              Text("Finn intro og rulletekst").tag("intro")
              if !models.isEmpty { Text("Transkriber tale").tag("transcribe") }
            }
            if action == "transcribe" {
              Picker("Modell", selection: $engine) { ForEach(models, id: \.self) { Text($0) } }
            }
            Button("Kjør på \(ids.count) titler") {
              if action == "inspect" { begin() } else { confirm = true }
            }.disabled(ids.isEmpty)
          }.disabled(busy)
        } else if tab == 1 {
          if let state {
            Form {
              Section("Vedlikehold") {
                Toggle("Kontroller mediefiler", isOn: $plan.inspect)
                Toggle("Ta med bilder i sikkerhetskopien", isOn: $plan.posters)
                Toggle("Klargjør en populær tittel i 720p hver natt", isOn: $plan.prepare)
                Toggle("Finn undertekster ved import", isOn: $plan.onImport)
                Picker("Språk", selection: $plan.language) {
                  ForEach(["nor", "eng", "swe", "dan", "fin"], id: \.self) {
                    Text(Lang.name($0)).tag($0)
                  }
                }
                if let night = Binding($night) {
                  Toggle("Søk etter undertekster om natten", isOn: night.enabled)
                }
                Button("Lagre") { Task { await save() } }
              }
              Section("Avspilling") {
                Text(state.status)
                ForEach(state.sessions.indices, id: \.self) { i in
                  let s = state.sessions[i]
                  Text(s.title + " · " + s.device + " · " + s.method)
                }
                ForEach(state.gpu.indices, id: \.self) { i in
                  let g = state.gpu[i]
                  Text(
                    g.name + " · " + (g.load.map { String(Int($0)) + " %" } ?? "Ukjent belastning"))
                }
              }
            }.formStyle(.grouped).disabled(busy)
          } else {
            Button("Last inn på nytt") { Task { await load() } }
          }
        } else {
          List(results.indices, id: \.self) { Text(results[$0]).textSelection(.enabled) }
        }
        Spacer(minLength: 0)
      }.task { await load() }.onDisappear { running?.cancel() }
        .confirmationDialog("Kjør handlingen på \(ids.count) valgte titler?", isPresented: $confirm)
      { Button("Kjør") { begin() } }
    }
    func load() async {
      guard model.isAdmin else { return }
      do {
        let r: StateReply = try await model.api.get(automation)
        state = r
        plan = r.plan
        night = try? await model.api.get(subtitlePlan)
        if let m: Models = try? await model.api.get("/api/admin/transcription"), m.available {
          models = m.models
          engine = models.first ?? ""
        }
      } catch { progress = error.localizedDescription }
    }
    func save() async {
      guard model.isAdmin, !busy else { return }
      busy = true
      defer { busy = false }
      do {
        plan = try await model.api.send("PUT", automation, body: plan)
        if var n = night {
          n.language = plan.language
          try await model.api.perform("PUT", subtitlePlan, body: n)
        }
        progress = "Innstillingene er lagret."
      } catch { progress = error.localizedDescription }
    }
    func begin() {
      guard model.isAdmin, !busy else { return }
      busy = true
      results = []
      tab = 2
      running = Task {
        defer {
          busy = false
          progress = "Behandlet \(results.count) av \(ids.count) titler"
        }
        for id in ids {
          if Task.isCancelled || !model.isAdmin { return }
          progress = "Behandler \(results.count+1) av \(ids.count)"
          do {
            let d = try await model.api.item(id)
            try Task.checkCancellation()
            let text: String
            switch action {
            case "refresh":
              _ = try await model.api.refreshMetadata(id)
              text = "Metadata oppdatert"
            case "intro":
              try await model.api.detectSegments(id)
              text = "Analyse i kø"
            case "transcribe":
              try await model.api.perform(
                "POST", "/api/items/" + APIClient.pathComponent(id) + "/transcribe",
                body: ["model": engine, "language": plan.language])
              text = "Transkripsjon i kø"
            default:
              text =
                d.mediaSources.isEmpty
                ? "Mangler mediefil"
                : d.mediaSources.map {
                  "\($0.container) · \($0.audioTracks.count) lydspor · \($0.subtitleTracks.count) tekstspor"
                }.joined(separator: ", ")
            }
            results.append(d.title + " · " + text)
          } catch {
            if !Task.isCancelled { results.append(id + " · " + error.localizedDescription) }
          }
        }
      }
    }
  }
#endif
