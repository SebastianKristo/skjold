#if os(iOS)
import Foundation

struct WidgetRow: Codable, Identifiable {
    var id: String
    var title: String
    var subtitle: String
    var progress = 0.0
    var minutes: Int?
    var time: Date?
    var dateOnly: Bool?
    var artwork: Data?
    var key = UUID().uuidString
    var link: URL? { URL(string: "skjoldmedia://widget/" + key) }
}

enum MediaKind: String, CaseIterable {
    case resume = "Fortsett å se", next = "Neste episode", calendar = "Kommer snart", favorites = "Mine favoritter"
    var identifier: String { "Media." + String(describing: self) }
}

struct WidgetSnapshot: Codable {
    var owner: String
    var updated = Date()
    var offline = false
    var lists: [String: [WidgetRow]] = [:]
    static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.no.kristo.skjold.media.widgets")?
            .appendingPathComponent("snapshot.json")
    }
    static func read() -> Self? {
        guard let file, let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Self.self, from: data)
    }
    func rows(_ kind: MediaKind, at date: Date) -> [WidgetRow] {
        (lists[kind.identifier] ?? []).filter { ($0.time ?? .distantFuture) >= date }
    }
}
#endif
