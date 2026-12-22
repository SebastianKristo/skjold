#if os(iOS)
import SwiftUI
import WidgetKit

struct WidgetSync: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scene
    @State private var key: String?
    @State private var active = 0
    var identity: String { "\(model.phase):\(model.widgetOwner ?? ""):\(model.showProfilePicker)" }

    func body(content: Content) -> some View {
        content
            .onOpenURL { url in
                if url.scheme == "skjoldmedia", url.host == "widget" { key = url.lastPathComponent }
                else { model.handleOpenURL(url) }
            }
            .onChange(of: scene) { _, phase in
                if phase == .active { active += 1 }
            }
            .task(id: identity + (key ?? "")) {
                guard model.phase != .launching else { return }
                let snapshot = WidgetSnapshot.read()
                if snapshot?.owner != model.widgetOwner || model.showProfilePicker {
                    WidgetSync.clear()
                }
                guard let request = key else { return }
                key = nil
                guard let snapshot, snapshot.owner == model.widgetOwner, !model.showProfilePicker else { return }
                for kind in MediaKind.allCases {
                    if let row = snapshot.lists[kind.identifier]?.first(where: { $0.key == request }) {
                        switch kind {
                        case .resume, .next: model.play(row.id)
                        case .favorites: model.openItem(row.id)
                        case .calendar:
                            if row.id.isEmpty {
                                model.widgetCalendarDay = row.time
                                model.selectedTab = .calendar
                            }
                            else { model.openItem(row.id) }
                        }
                        return
                    }
                }
            }
            .task(id: identity + ":\(active):\(model.libraryVersion)") {
                guard let owner = model.widgetOwner, !model.showProfilePicker else { return }
                try? await Task.sleep(for: .milliseconds(500))
                guard !Task.isCancelled else { return }
                await refresh(owner)
            }
    }

    static func clear() {
        if let url = WidgetSnapshot.file { try? FileManager.default.removeItem(at: url) }
        WidgetCenter.shared.reloadAllTimelines()
    }

    @MainActor private func refresh(_ owner: String) async {
        let configured: [WidgetInfo] = await withCheckedContinuation { continuation in
            WidgetCenter.shared.getCurrentConfigurations { result in
                continuation.resume(returning: (try? result.get()) ?? [])
            }
        }
        guard !configured.isEmpty, model.widgetOwner == owner, !Task.isCancelled else { return }
        let api = model.api
        let previous = WidgetSnapshot.read()
        let old = previous?.owner == owner ? previous : nil
        var data = WidgetSnapshot(owner: owner)
        func make(_ item: ItemSummary, _ kind: MediaKind) -> WidgetRow {
            let episode = item.episodeNumber.map { "S\(item.seasonNumber ?? 1) E\($0)" }
            let remaining = item.runtime.map { max(1, Int(ceil(($0 - item.userData.position) / 60))) }
            var row = WidgetRow(id: item.id, title: item.showTitle ?? item.title,
                                subtitle: episode ?? item.year.map(String.init) ?? "",
                                progress: item.userData.progress, minutes: kind == .resume ? remaining : nil)
            if let prior = old?.lists[kind.identifier]?.first(where: { $0.id == item.id }) {
                row.key = prior.key
                row.artwork = prior.artwork
            }
            return row
        }
        func save(_ items: [ItemSummary], _ kind: MediaKind) async {
            var rows = items.prefix(8).map { make($0, kind) }
            for i in rows.indices where rows[i].artwork == nil && i < 5 {
                guard !Task.isCancelled, owner == model.widgetOwner else { return }
                if let url = api.imageURL(items[i].posterUrl ?? items[i].thumbUrl, width: 200),
                   let (bytes, _) = try? await URLSession.shared.data(from: url), bytes.count < 160000,
                   UIImage(data: bytes) != nil { rows[i].artwork = bytes }
            }
            data.lists[kind.identifier] = rows
        }
        let kinds = Set(configured.map(\.kind))
        do {
            if kinds.contains(MediaKind.resume.identifier) || kinds.contains(MediaKind.next.identifier) {
                let home = try await api.home()
                for kind in [MediaKind.resume, .next] where kinds.contains(kind.identifier) {
                    await save(kind == .resume ? home.continueWatching : home.nextUp, kind)
                }
            }
            if kinds.contains(MediaKind.favorites.identifier) {
                var q = ItemQuery()
                q.favoritesOnly = true
                q.limit = 8
                let page = try await api.items(q)
                await save(page.items, .favorites)
            }
            if configured.contains(where: { $0.kind == MediaKind.calendar.identifier || $0.family == .systemLarge || $0.family == .systemExtraLarge }) {
                let fmt = DateFormatter()
                fmt.locale = Locale(identifier: "en_US_POSIX")
                fmt.dateFormat = "yyyy-MM-dd"
                let days = try await api.calendar(from: fmt.string(from: Date()), to: fmt.string(from: Date().addingTimeInterval(1209600)), mine: true)
                var events: [WidgetRow] = []
                for day in days.days {
                    for event in day.items {
                        let raw = event.airDateUtc ?? event.summary.premiereDate ?? day.date
                        guard let start = ArrDate.parse(raw) else { continue }
                        let dateOnly = !raw.contains("T")
                        let date = dateOnly ? Calendar.current.dateInterval(of: .day, for: start)?.end.addingTimeInterval(-1) ?? start : start
                        guard date > Date() else { continue }
                        var row = make(event.summary, .calendar)
                        row.id = event.isInLibrary ? event.librarySummary.id : ""
                        row.key = old?.lists[MediaKind.calendar.identifier]?.first { $0.time == date && $0.title == row.title && $0.subtitle == row.subtitle }?.key ?? UUID().uuidString
                        row.time = date
                        row.dateOnly = dateOnly
                        events.append(row)
                    }
                }
                data.lists[MediaKind.calendar.identifier] = Array(events.sorted { $0.time! < $1.time! }.prefix(8))
            }
        } catch {
            data.offline = true
            data.lists.merge(old?.lists ?? [:]) { current, _ in current }
        }
        guard owner == model.widgetOwner, !model.showProfilePicker, !Task.isCancelled, let file = WidgetSnapshot.file else { return }
        do {
            try JSONEncoder().encode(data).write(to: file, options: [.atomic, .completeFileProtection])
            var url = file
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? url.setResourceValues(values)
            WidgetCenter.shared.reloadAllTimelines()
        } catch { return }
    }
}
#endif
