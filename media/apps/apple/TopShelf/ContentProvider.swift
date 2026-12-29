import TVServices

final class ContentProvider: TVTopShelfContentProvider {
    override func loadTopShelfContent(completionHandler: @escaping (TVTopShelfContent?) -> Void) {
        guard let folder = ShelfSnapshot.folder,
              let data = try? Data(contentsOf: folder.appendingPathComponent("snapshot.json")),
              let snapshot = try? JSONDecoder().decode(ShelfSnapshot.self, from: data) else {
            completionHandler(nil)
            return
        }
        var sections: [TVTopShelfItemCollection<TVTopShelfSectionedItem>] = []
        for (name, entries) in [("Fortsett å se", snapshot.resume), ("Nylig lagt til", snapshot.recent)] {
            let items = entries.compactMap { entry -> TVTopShelfSectionedItem? in
                let image = folder.appendingPathComponent(entry.key + ".jpg")
                guard FileManager.default.fileExists(atPath: image.path),
                      let url = URL(string: "skjoldtv://shelf/" + entry.key) else { return nil }
                let item = TVTopShelfSectionedItem(identifier: entry.key)
                item.imageShape = .poster
                item.title = entry.title
                item.setImageURL(image, for: [.screenScale1x, .screenScale2x])
                item.displayAction = TVTopShelfAction(url: url)
                item.playAction = TVTopShelfAction(url: url.appendingPathComponent("play"))
                return item
            }
            if !items.isEmpty {
                let section = TVTopShelfItemCollection(items: items)
                section.title = name
                sections.append(section)
            }
        }
        completionHandler(sections.isEmpty ? nil : TVTopShelfSectionedContent(sections: sections))
    }
}
