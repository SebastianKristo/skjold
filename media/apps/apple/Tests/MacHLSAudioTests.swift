// Compile with MacAudio.swift and MacHLSAudio.swift on macOS 14.2+.
// Pass a localhost HLS URL containing a non-silent stereo test tone.
import AVFoundation

@main struct MacHLSAudioTests {
    @MainActor static func main() async throws {
        guard let value = CommandLine.arguments.dropFirst().first,
              let url = URL(string: value), url.host == "127.0.0.1",
              url.pathExtension == "m3u8" else { throw URLError(.badURL) }
        let player = AVPlayer(url: url)
        let previous = player.audioOutputDeviceUniqueID
        let route = MacHLSAudio()
        defer { route.stop(); player.pause() }
        player.play()
        try await Task.sleep(for: .seconds(3))
        precondition(player.currentItem?.status == .readyToPlay)
        let filter = MacSoundFilter(voice: true, night: true, delay: 50)
        try await Task.detached { try route.prepare(filter: filter) }.value
        route.connect(player)
        let seeked = await player.seek(to: .zero)
        precondition(seeked)
        player.play()
        try await Task.sleep(for: .seconds(5))
        route.stop()
        precondition(filter.envelope > 0 && player.currentTime().seconds > 0)
        precondition(player.audioOutputDeviceUniqueID == previous)
        print("OK: HLS, seek, audio signal, restore output")
    }
}
