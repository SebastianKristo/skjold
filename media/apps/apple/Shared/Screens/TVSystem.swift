#if os(tvOS)
import SwiftUI
import TVServices
import AppIntents

@MainActor @Observable final class TVRequest {
    static let shared = TVRequest()
    var query: String?
    var shelfURL: URL?
}
@available(tvOS 17.2, *)
struct FindSkjoldMedia: ShowInAppSearchResultsIntent {
    static var title: LocalizedStringResource = "Søk etter filmer og serier"
    @Parameter(title: "Film eller serie") var criteria: StringSearchCriteria
    @MainActor func perform() async throws -> some IntentResult {
        TVRequest.shared.query = criteria.term
        return .result()
    }
}
struct TVExperienceSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage("tvPosterRest") private var rest = false
    @AppStorage("tvPreviews") private var previews = true
    @AppStorage("tvShelfOwner") private var owner = ""
    var body: some View {
        Section("Apple TV") {
            Toggle("Lydløse videoklipp", isOn: $previews)
            Toggle("Vis plakater etter to minutter på Hjem", isOn: $rest)
            if !model.remoteKey.isEmpty && model.user?.isKid != true && ShelfSnapshot.folder != nil {
                Toggle("Vis filmene mine på Apple TV-hjemskjermen", isOn: Binding(
                    get: { owner == model.remoteKey }, set: { owner = $0 ? model.remoteKey : "" }))
                Text("Alle som bruker TV-en kan se disse titlene.").font(.caption)
            }
        }
    }
}
struct ShelfSync: ViewModifier {
    @Environment(AppModel.self) private var model
    @AppStorage("tvShelfOwner") private var owner = ""
    private let mapKey = "shelfItems"
    func body(content: Content) -> some View {
        let visible = !owner.isEmpty && owner == model.remoteKey && model.user?.isKid != true
        content
            .onOpenURL { if $0.scheme == "skjoldtv" && $0.host == "shelf" { TVRequest.shared.shelfURL = $0 } }
            .task(id: "\(model.phase)-\(visible)-\(owner)-\(model.libraryVersion)") {
                guard model.phase != .launching else { return }
                guard visible else {
                    guard UserDefaults.standard.dictionary(forKey: mapKey) != nil else { return }
                    if let folder = ShelfSnapshot.folder { try? FileManager.default.removeItem(at: folder) }
                    UserDefaults.standard.removeObject(forKey: mapKey)
                    TVTopShelfContentProvider.topShelfContentDidChange()
                    return
                }
                try? await refresh()
            }
            .task(id: "\(visible)-\(TVRequest.shared.shelfURL?.absoluteString ?? "")") {
                guard visible, let url = TVRequest.shared.shelfURL else { return }
                TVRequest.shared.shelfURL = nil
                let map = UserDefaults.standard.dictionary(forKey: mapKey)
                guard let key = url.pathComponents.dropFirst().first, let id = map?[key] as? String else { return }
                if url.lastPathComponent == "play" { model.play(id) }
                else { model.openItem(id) }
            }
    }
    @MainActor private func refresh() async throws {
        guard let folder = ShelfSnapshot.folder else { return }
        let home = try await model.api.home()
        try Task.checkCancellation()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var data = ShelfSnapshot()
        var map: [String:String] = [:]
        for (resume, items) in [(true, home.continueWatching), (false, home.recentMovies)] {
            for item in items.prefix(8) {
                try Task.checkCancellation()
                guard let url = model.api.imageURL(item.posterUrl ?? item.thumbUrl, width: 450),
                      let image = await ImagePipeline.shared.image(for: url),
                      let bytes = image.jpegData(compressionQuality: 0.82) else { continue }
                try Task.checkCancellation()
                let key = UUID().uuidString
                try bytes.write(to: folder.appendingPathComponent(key+".jpg"), options: .atomic)
                map[key] = item.id
                let entry = ShelfSnapshot.Entry(key: key, title: item.cardTitle)
                if resume { data.resume.append(entry) } else { data.recent.append(entry) }
            }
        }
        try Task.checkCancellation()
        try JSONEncoder().encode(data).write(to: folder.appendingPathComponent("snapshot.json"), options: .atomic)
        UserDefaults.standard.set(map, forKey: mapKey)
        TVTopShelfContentProvider.topShelfContentDidChange()
        for file in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            where file.pathExtension == "jpg" && map[file.deletingPathExtension().lastPathComponent] == nil {
            try? FileManager.default.removeItem(at: file)
        }
    }
}
#endif
