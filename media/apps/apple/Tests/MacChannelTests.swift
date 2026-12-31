import Foundation

@main
struct MacChannelTests {
    static func main() throws {
        let suite = "media.tests." + UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = MacChannelStore(server: "test", user: "a", defaults: defaults)
        let items = [MacChannelStore.Entry(id: "a", title: "A", seconds: 10),
                     .init(id: "b", title: "B", seconds: 20)]
        try store.save([.init(id: "local-1", name: "Test", created: 1, items: items)])
        let row = try store.records()[0]
        let current = row.schedule(at: 41.5)
        precondition(current.programs[0].id == "b" && current.programs[0].start == 41000)
        precondition(current.programs[1].start == 61000)
        precondition(current.upNext(after: "b") == ["a", "b"])
        precondition(row.schedule(at: 11).programs[0].id == "b")
        let other = try MacChannelStore(server: "test", user: "b", defaults: defaults).records()
        let different = try MacChannelStore(server: "other", user: "a", defaults: defaults).records()
        precondition(other.isEmpty && different.isEmpty)
        try store.save([])
        let empty = try store.records()
        precondition(empty.isEmpty)
        print("Mac channel tests passed")
    }
}
