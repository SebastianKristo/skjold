import Foundation
import UIKit
import WidgetKit
import ActivityKit
import CryptoKit

/// Appen → widgets og Live Activity. Kalles fra `AppModel.apply(_:host:)` for den aktive enheten.
/// Skriver siste status til App Group, laster widgetene på nytt ved låtbytte/spill-pause (volum maks hvert 5. s),
/// lagrer omslaget som liten JPEG og starter/oppdaterer/avslutter Live Activity.
@MainActor
final class WidgetBridge {
    static let shared = WidgetBridge()

    private var lastSig = ""
    private var lastVolume = -1
    private var lastReload = Date.distantPast
    private var coverSource = ""
    private var artKey = ""          // omslaget som er lagt rett i Live Activity-tilstanden (se ContentState.art)
    private var artData: Data? = nil
#if !targetEnvironment(macCatalyst)
    private var activity: Activity<SkjoldNowPlayingAttributes>? = Activity<SkjoldNowPlayingAttributes>.activities.first
    private var activityState: SkjoldNowPlayingAttributes.ContentState?
#endif
    private var endTask: Task<Void, Never>?
    private var started: Date? = nil      // fremdriften i aktiviteten (se ContentState.started)
    private var duration = 0
    private var position = 0

    func update(_ st: DevStatus, host: String, coverURL: String, presets: [String]) {
        var s = SkjoldShared.load()
        s.host = host
        s.room = st.name.isEmpty ? "Skjold" : st.name
        s.source = SharedNowPlaying.sourceLabel(st.input)
        let station = st.radioNow?.name ?? ""
        if st.input == "radio" && !station.isEmpty {
            if st.title.isEmpty {
                s.title = station
                let now = st.radioNow?.now ?? ""
                s.subtitle = now.isEmpty ? "Radio" : now
            } else {
                s.title = st.title
                s.subtitle = [st.artist, station].filter { !$0.isEmpty }.joined(separator: " · ")
            }
        } else {
            s.title = st.title.isEmpty ? s.source : st.title
            s.subtitle = st.artist
        }
        s.playing = st.playing
        s.volume = st.volume
        s.activePreset = st.preset
        if !presets.isEmpty { s.presets = presets }
        s.updated = Date()
        SkjoldShared.save(s)

        let sig = [s.title, s.subtitle, s.source, s.room, String(s.playing), s.presets.joined(separator: "|")].joined(separator: "\u{1}")
        let volumeChanged = s.volume != lastVolume
        if sig != lastSig {
            lastSig = sig
            reload()
        } else if volumeChanged && Date().timeIntervalSince(lastReload) > 5 {
            reload()
        }
        lastVolume = s.volume

        var img = coverURL
        if img.isEmpty, let rn = st.radioNow {   // kanallogo fra Skjold (/api/logo) før Lyrions bildeadresse
            img = rn.logo.isEmpty ? rn.image : DeviceLink.shared.coverURL(rn.logo, on: host)
        }
        // Fremdrift: «startet» flyttes bare ved spoling eller ny låt (mer enn 3 s avvik), så aktiviteten ikke oppdateres hvert sekund
        duration = st.duration
        position = st.position
        if st.duration > 0 {
            let anchor = Date().addingTimeInterval(-Double(st.position))
            if let a = started, abs(a.timeIntervalSince(anchor)) < 3 {} else { started = anchor }
        } else {
            started = nil
        }
        updateCover(img)
        updateActivity(s)
    }

    private func reload() {
        lastReload = Date()
        SkjoldShared.reloadWidgets()
    }

    // MARK: Omslag

    /// Sangomslag, ellers kanallogo (/api/logo, samme opphav som API-et). Bildet lagres som eget lite JPEG per
    /// kilde i App Group; nøkkelen settes i delt status og i Live Activity-tilstanden, så både widgets og
    /// aktiviteten (låseskjerm og Dynamic Island) tegnes på nytt med riktig bilde.
    private func updateCover(_ src: String) {
        guard src != coverSource else { return }
        coverSource = src
        guard src.lowercased().hasPrefix("http"), let url = URL(string: src) else {
            artKey = ""; artData = nil
            SkjoldShared.mutate { $0.hasCover = false; $0.coverKey = nil }
            reload()
            refreshActivity()
            return
        }
        let key = Self.key(src)
        if let f = SkjoldShared.coverFileFor(key: key), FileManager.default.fileExists(atPath: f.path) {   // allerede hentet
            if artKey != key, let d = try? Data(contentsOf: f) { artKey = key; artData = Self.tiny(d) }
            SkjoldShared.mutate { $0.hasCover = true; $0.coverKey = key }
            reload()
            refreshActivity()
            return
        }
        Task { [weak self] in
            let jpeg = await Self.thumbnail(url)
            guard let self, self.coverSource == src else { return }
            if let jpeg { self.artKey = key; self.artData = Self.tiny(jpeg) }   // også uten App Group
            if let jpeg, let f = SkjoldShared.coverFileFor(key: key), (try? jpeg.write(to: f, options: .atomic)) != nil {
                if let old = SkjoldShared.coverFile { try? jpeg.write(to: old, options: .atomic) }   // eldre widgets
                SkjoldShared.mutate { $0.hasCover = true; $0.coverKey = key }
                Self.prune(keep: key)
            } else {
                SkjoldShared.mutate { $0.hasCover = false; $0.coverKey = nil }
            }
            self.reload()
            self.refreshActivity()
        }
    }

    nonisolated private static func key(_ src: String) -> String {
        Insecure.SHA1.hash(data: Data(src.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    /// Behold bare de siste omslagene i den delte containeren.
    nonisolated private static func prune(keep: String, max: Int = 8) {
        guard let dir = SkjoldShared.coverFile?.deletingLastPathComponent(),
              let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey])
        else { return }
        let covers = files.filter { $0.lastPathComponent.hasPrefix("cover-") && $0.pathExtension == "jpg" }
        guard covers.count > max else { return }
        let sorted = covers.sorted {
            let a = (try? $0.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            let b = (try? $1.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
            return a > b
        }
        for f in sorted.dropFirst(max) where !f.lastPathComponent.contains(keep) { try? FileManager.default.removeItem(at: f) }
    }

    private func refreshActivity() {
        updateActivity(SkjoldShared.load())
    }

    nonisolated private static func thumbnail(_ url: URL) async -> Data? {
        guard let (d, _) = try? await URLSession.shared.data(from: url), let img = UIImage(data: d) else { return nil }
        let side: CGFloat = 240   // lite nok for Live Activity (bilder der må være små), skarpt nok for widgets
        let fmt = UIGraphicsImageRendererFormat()
        fmt.scale = 1   // ellers 3× (720 px) – for stort for Live Activity
        let r = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: fmt)
        let out = r.image { _ in
            let w = img.size.width, h = img.size.height
            let scale = max(side / max(w, 1), side / max(h, 1))
            let size = CGSize(width: w * scale, height: h * scale)
            img.draw(in: CGRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height))
        }
        return out.jpegData(compressionQuality: 0.8)
    }

    /// Omslaget som et lite JPEG (48 × 48) til Live Activity-tilstanden, under ~2,5 kB (ActivityKit tillater 4 kB i alt).
    nonisolated private static func tiny(_ jpeg: Data) -> Data? {
        guard let img = UIImage(data: jpeg) else { return nil }
        let side: CGFloat = 48
        let fmt = UIGraphicsImageRendererFormat()
        fmt.scale = 1
        let out = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: fmt).image { _ in
            let w = img.size.width, h = img.size.height
            let scale = max(side / max(w, 1), side / max(h, 1))
            img.draw(in: CGRect(x: (side - w * scale) / 2, y: (side - h * scale) / 2, width: w * scale, height: h * scale))
        }
        for q in [0.6, 0.4, 0.25] as [CGFloat] {
            if let d = out.jpegData(compressionQuality: q), d.count <= 2500 { return d }
        }
        return nil
    }

    // MARK: Live Activity

    private func updateActivity(_ s: SharedNowPlaying) {
        #if !targetEnvironment(macCatalyst)   // Live Activity finnes ikke på Mac
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        // «Denne iPhonen»: iOS viser sin egen mediespiller (LocalPlay → MPNowPlayingInfoCenter), så aktiviteten tas bort
        if LocalPlay.shared.on {
            if let a = activity {
                activity = nil; activityState = nil; endTask?.cancel(); endTask = nil
                Task { await a.end(nil, dismissalPolicy: .immediate) }
            }
            return
        }
        let hasTime = duration > 0
        let state = SkjoldNowPlayingAttributes.ContentState(title: s.title, subtitle: s.subtitle, source: s.source,
                                                            playing: s.playing, volume: s.volume,
                                                            cover: s.hasCover ? s.coverKey : nil,
                                                            art: (!artKey.isEmpty && artKey == Self.key(coverSource)) ? artData : nil,
                                                            started: hasTime && s.playing ? started : nil,
                                                            duration: hasTime ? duration : nil,
                                                            position: hasTime && !s.playing ? position : nil)
        if s.playing {
            endTask?.cancel()
            endTask = nil
            if let a = activity {
                guard state != activityState else { return }
                activityState = state
                Task { await a.update(ActivityContent(state: state, staleDate: nil)) }
            } else if UIApplication.shared.applicationState == .active {
                let attrs = SkjoldNowPlayingAttributes(room: s.room)
                activity = try? Activity.request(attributes: attrs, content: ActivityContent(state: state, staleDate: nil), pushType: nil)
                activityState = state
            }
        } else if let a = activity {
            if state != activityState {
                activityState = state
                Task { await a.update(ActivityContent(state: state, staleDate: nil)) }
            }
            guard endTask == nil else { return }
            // Pause: la aktiviteten stå et par minutter (rask gjenopptak), så avslutt.
            endTask = Task { [weak self] in
                try? await Task.sleep(for: .seconds(120))
                guard !Task.isCancelled else { return }
                await a.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .immediate)
                self?.activity = nil
                self?.activityState = nil
                self?.endTask = nil
            }
        }
        #endif
    }
}
