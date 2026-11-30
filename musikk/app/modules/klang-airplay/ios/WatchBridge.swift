import Foundation
import WatchConnectivity

/// Apple Watch: hva som skal ligge på klokka, og selve sangene.
///
/// iPhonen laster ned hver sang fra Skjold-serveren (mp3) og sender den som fil til klokka med
/// WatchConnectivity. Systemet tar overføringen i bakgrunnen, også når appene ikke er åpne, og klokka
/// spiller filene selv, uten iPhonen. Lista over spillelister/album sendes som «application context».
final class WatchBridge: NSObject, WCSessionDelegate {
  static let shared = WatchBridge()

  private struct Job { let id: String; let url: URL; let kind: String }
  private let q = DispatchQueue(label: "no.kristo.skjold.musikk.watch")
  private var pending: [Job] = []
  private var running = Set<String>()
  private let maxParallel = 2
  private lazy var cacheDir: URL = {
    let u = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("watch", isDirectory: true)
    try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
    return u
  }()

  private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }

  func start() {
    guard let s = session else { return }
    if s.delegate !== self { s.delegate = self }
    if s.activationState != .activated { s.activate() }
  }

  func status() -> [String: Any] {
    guard let s = session else { return ["supported": false] }
    let have = (s.receivedApplicationContext["have"] as? [String]) ?? []
    let queued = q.sync { pending.count + running.count }
    return [
      "supported": true,
      "activated": s.activationState == .activated,
      "paired": s.activationState == .activated && s.isPaired,
      "installed": s.activationState == .activated && s.isWatchAppInstalled,
      "reachable": s.isReachable,
      "onWatch": have.count,
      "transferring": s.activationState == .activated ? s.outstandingFileTransfers.count : 0,
      "downloading": queued,
    ]
  }

  /// library: JSON med samlingene (vises på klokka). files: JSON-liste med { id, url, kind } som skal ligge der.
  func sync(library: String, files: String) {
    start()
    guard let s = session, s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
    try? s.updateApplicationContext(["library": library, "at": Date().timeIntervalSince1970])
    guard let data = files.data(using: .utf8),
          let list = try? JSONSerialization.jsonObject(with: data) as? [[String: String]] else { return }
    let have = Set((s.receivedApplicationContext["have"] as? [String]) ?? [])
    let sending = Set(s.outstandingFileTransfers.compactMap { $0.file.metadata?["id"] as? String })
    q.async {
      let queued = Set(self.pending.map(\.id)).union(self.running)
      for f in list {
        guard let id = f["id"], let raw = f["url"], let url = URL(string: raw) else { continue }
        let kind = f["kind"] ?? "track"
        // Omslag sendes alltid på nytt (små); sanger bare når klokka ikke har dem.
        if kind == "track" && (have.contains(id) || sending.contains(id)) { continue }
        if kind == "cover" && sending.contains(id) { continue }
        if queued.contains(id) { continue }
        self.pending.append(Job(id: id, url: url, kind: kind))
      }
      // Sanger som ikke lenger skal på klokka: dropp dem fra køen.
      let wanted = Set(list.compactMap { $0["id"] })
      self.pending.removeAll { !wanted.contains($0.id) }
      self.pump()
    }
  }

  private func pump() {
    while running.count < maxParallel, !pending.isEmpty {
      let job = pending.removeFirst()
      running.insert(job.id)
      let task = URLSession.shared.downloadTask(with: job.url) { tmp, resp, _ in
        defer { self.q.async { self.running.remove(job.id); self.pump() } }
        guard let tmp = tmp, (resp as? HTTPURLResponse)?.statusCode ?? 500 < 300 else { return }
        let safe = job.id.map { $0.isLetter || $0.isNumber ? String($0) : "_" }.joined()
        let dest = self.cacheDir.appendingPathComponent("\(job.kind)_\(safe).\(job.kind == "cover" ? "jpg" : "mp3")")
        try? FileManager.default.removeItem(at: dest)
        do { try FileManager.default.moveItem(at: tmp, to: dest) } catch { return }
        guard let s = self.session, s.activationState == .activated else { return }
        s.transferFile(dest, metadata: ["id": job.id, "kind": job.kind])
      }
      task.resume()
    }
  }

  // MARK: WCSessionDelegate

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }

  func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
    // Kopien på iPhonen trengs ikke lenger når klokka har fått den.
    if error == nil { try? FileManager.default.removeItem(at: fileTransfer.file.fileURL) }
  }
}
