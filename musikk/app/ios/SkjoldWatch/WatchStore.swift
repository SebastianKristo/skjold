import Foundation
import WatchConnectivity

struct WTrack: Codable, Identifiable, Hashable {
  let id: String
  let title: String
  let artist: String
  let album: String?
  let durationMs: Double?
}

struct WCollection: Codable, Identifiable, Hashable {
  let id: String
  let name: String
  let kind: String
  let tracks: [WTrack]
}

struct WLibrary: Codable {
  var collections: [WCollection]
}

/// Biblioteket på klokka: lista fra iPhonen (application context) og sangfilene som er overført.
final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
  static let shared = WatchStore()

  @Published private(set) var collections: [WCollection] = []
  @Published private(set) var have: Set<String> = []
  /// Øker når et omslag kommer, så bildene tegnes på nytt.
  @Published private(set) var coverVersion = 0

  private let fm = FileManager.default
  private let root: URL
  private var libraryFile: URL { root.appendingPathComponent("library.json") }

  override init() {
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    root = docs.appendingPathComponent("music", isDirectory: true)
    try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    super.init()
    if let d = try? Data(contentsOf: libraryFile), let lib = try? JSONDecoder().decode(WLibrary.self, from: d) {
      collections = lib.collections
    }
    have = scan(collections)
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  static func safe(_ id: String) -> String {
    id.map { $0.isLetter || $0.isNumber ? String($0) : "_" }.joined()
  }

  func fileURL(for id: String) -> URL { root.appendingPathComponent("t_" + Self.safe(id) + ".mp3") }
  func coverURL(for id: String) -> URL { root.appendingPathComponent("c_" + Self.safe(id) + ".jpg") }
  func isAvailable(_ t: WTrack) -> Bool { have.contains(t.id) }
  func availableCount(_ c: WCollection) -> Int { c.tracks.filter { have.contains($0.id) }.count }

  private func scan(_ cols: [WCollection]) -> Set<String> {
    Set(cols.flatMap { $0.tracks.map(\.id) }.filter { fm.fileExists(atPath: fileURL(for: $0).path) })
  }

  /// Ny liste fra iPhonen: lagre den, og slett filer som ikke lenger hører til noen samling.
  private func apply(json: String) {
    guard let d = json.data(using: .utf8), let lib = try? JSONDecoder().decode(WLibrary.self, from: d) else { return }
    try? d.write(to: libraryFile, options: .atomic)
    var keep: Set<String> = ["library.json"]
    for c in lib.collections {
      keep.insert(coverURL(for: c.id).lastPathComponent)
      for t in c.tracks { keep.insert(fileURL(for: t.id).lastPathComponent) }
    }
    for name in (try? fm.contentsOfDirectory(atPath: root.path)) ?? [] where !keep.contains(name) {
      try? fm.removeItem(at: root.appendingPathComponent(name))
    }
    let found = scan(lib.collections)
    DispatchQueue.main.async {
      self.collections = lib.collections
      self.have = found
      self.report()
    }
  }

  /// Fortell iPhonen hvilke sanger klokka har, så den bare sender det som mangler.
  func report() {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
    try? WCSession.default.updateApplicationContext(["have": Array(have)])
  }

  // MARK: WCSessionDelegate

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if let json = session.receivedApplicationContext["library"] as? String {
      apply(json: json)
    } else {
      DispatchQueue.main.async { self.report() }
    }
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    if let json = applicationContext["library"] as? String { apply(json: json) }
  }

  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    guard let id = file.metadata?["id"] as? String else { return }
    let kind = (file.metadata?["kind"] as? String) ?? "track"
    let dest = kind == "cover" ? coverURL(for: id) : fileURL(for: id)
    // Filen må flyttes før metoden returnerer; systemet sletter den etterpå.
    try? fm.removeItem(at: dest)
    guard (try? fm.moveItem(at: file.fileURL, to: dest)) != nil else { return }
    DispatchQueue.main.async {
      if kind == "cover" {
        self.coverVersion += 1
      } else {
        self.have.insert(id)
        self.report()
      }
    }
  }
}
