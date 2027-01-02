#if os(macOS)
import Foundation

struct MacChannel: Decodable, Identifiable {
    struct Program: Decodable {
        let id, title: String
        let start, end: Double
    }
    let id, name: String
    var number: Int? = nil
    var logo: String? = nil
    var dynamic: Bool? = nil
    let programs: [Program]
    let order: [String]

    func upNext(after id: String) -> [String] {
        guard let i = order.firstIndex(of: id) else { return [] }
        return Array(order.dropFirst(i + 1)) + Array(order.prefix(i + 1))
    }
}

struct MacChannelStore {
    struct Entry: Codable {
        let id, title: String
        let seconds: Double
    }
    struct Record: Codable {
        let id, name: String
        let created: Double
        let items: [Entry]

        func schedule(at now: Double) -> MacChannel {
            let cycle = items.reduce(0.0) { $0 + $1.seconds }
            var programs: [MacChannel.Program] = []
            if cycle > 0 {
                var offset = max(0, now - created).truncatingRemainder(dividingBy: cycle)
                var i = 0
                while i + 1 < items.count && offset >= items[i].seconds {
                    offset -= items[i].seconds
                    i += 1
                }
                var start = ((now - offset) * 1000).rounded()
                for j in 0..<8 {
                    let item = items[(i + j) % items.count]
                    let end = start + (item.seconds * 1000).rounded()
                    programs.append(.init(id: item.id, title: item.title, start: start, end: end))
                    start = end
                }
            }
            return MacChannel(id: id, name: name, programs: programs, order: items.map(\.id))
        }
    }
    let server, user: String
    var defaults = UserDefaults.standard
    private var key: String { "media.channels.v1.\(server.utf8.count).\(server).\(user)" }

    func ordered(_ channels: [MacChannel]) -> [MacChannel] {
        let ids = defaults.stringArray(forKey: key + ".order") ?? []
        return channels.sorted { (ids.firstIndex(of: $0.id) ?? ids.count) < (ids.firstIndex(of: $1.id) ?? ids.count) }
    }

    func rememberOrder(_ channels: [MacChannel]) {
        defaults.set(channels.map(\.id), forKey: key + ".order")
    }

    func records() throws -> [Record] {
        guard let data = defaults.data(forKey: key) else { return [] }
        return try JSONDecoder().decode([Record].self, from: data)
    }

    func save(_ rows: [Record]) throws {
        defaults.set(try JSONEncoder().encode(rows), forKey: key)
    }
}
#endif
