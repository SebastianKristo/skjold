#if os(tvOS)
import Foundation
struct ShelfSnapshot: Codable {
    struct Entry: Codable {
        let key: String
        let title: String
    }
    var resume: [Entry] = []
    var recent: [Entry] = []
    static var folder: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.no.kristo.skjold.media.widgets")?
            .appendingPathComponent("Library/Caches/SkjoldTopShelf", isDirectory: true)
    }
}
#endif
