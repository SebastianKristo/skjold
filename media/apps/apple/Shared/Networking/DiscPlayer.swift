import SwiftUI
import AVFoundation
import ImageIO

// Delegate callbacks are serialized on OperationQueue.main, including teardown.
@MainActor
private final class DiscStream: NSObject, ObservableObject, URLSessionDataDelegate {
    @Published var image: CGImage?
    @Published var ended = false
    let id = UUID().uuidString
    private var session: URLSession?
    private var bytes = Data()
    private let engine = AVAudioEngine()
    private let sound = AVAudioPlayerNode()
    private let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    private var api: APIClient?

    override init() {
        super.init()
        engine.attach(sound)
        engine.connect(sound, to: engine.mainMixerNode, format: format)
    }

    func start(_ client: APIClient, item: String, source: String) {
        api = client
        let s = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
        session = s
        try? engine.start()
        sound.play()
        guard let r = request("/api/items/\(APIClient.pathComponent(item))/dvd", ["session":id,"sourceId":source]) else { ended = true; return }
        s.dataTask(with: r).resume()
    }

    private func request(_ path: String, _ body: [String:Any]) -> URLRequest? {
        guard let api, let url = api.url(path), let token = api.token else { return nil }
        var r = URLRequest(url: url)
        r.httpMethod = "POST"
        r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return r
    }

    func command(_ action: String, x: CGFloat = 0, y: CGFloat = 0) {
        guard let r = request("/api/dvd/\(id)/control", ["action":action,"x":x,"y":y]) else { return }
        URLSession.shared.dataTask(with: r).resume()
    }

    func stop() {
        command("stop")
        session?.invalidateAndCancel()
        session = nil
        sound.stop()
        engine.stop()
    }

    nonisolated func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        MainActor.assumeIsolated {
            guard self.session === session else { return }
            bytes.append(data)
            while bytes.count >= 5 {
                let kind = bytes[bytes.startIndex]
                let n = bytes.dropFirst().prefix(4).reduce(0) { $0 * 256 + Int($1) }
                guard n <= 4194304 && kind <= 2 else { ended = true; stop(); return }
                guard bytes.count >= n + 5 else { return }
                let packet = Data(bytes.dropFirst(5).prefix(n))
                bytes.removeFirst(5+n)
                if kind == 1, let src = CGImageSourceCreateWithData(packet as CFData, nil) {
                    image = CGImageSourceCreateImageAtIndex(src, 0, nil)
                } else if kind == 2 && n >= 4 && engine.isRunning {
                    let frames = AVAudioFrameCount(n/4)
                    guard let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames),
                          let channels = buf.floatChannelData else { continue }
                    buf.frameLength = frames
                    packet.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
                        for i in 0..<(n/4) {
                            for c in 0..<2 {
                                channels[c][i] = Float(raw.loadUnaligned(fromByteOffset: i*4+c*2, as: Int16.self)) / 32768
                            }
                        }
                    }
                    sound.scheduleBuffer(buf)
                }
            }
        }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        MainActor.assumeIsolated {
            if self.session === session { ended = true; stop() }
        }
    }
}

struct DiscViewer: View {
    let api: APIClient
    let item: String
    let source: String
    @StateObject private var stream = DiscStream()
    @Environment(\.dismiss) private var dismiss
    @State private var paused = false

    var body: some View {
        VStack {
            GeometryReader { geo in
                ZStack {
                    if stream.ended { Text("DVD-avspillingen er avsluttet. Sjekk at DVD-en er ukryptert.") }
                    else if let image = stream.image {
                        let factor = min(geo.size.width / CGFloat(image.width), geo.size.height / CGFloat(image.height))
                        let w = CGFloat(image.width) * factor, h = CGFloat(image.height) * factor
                        Image(decorative: image, scale: 1).resizable().frame(width: w, height: h)
                        #if os(tvOS)
                            .focusable()
                            .onTapGesture { stream.command("enter") }
                            .onMoveCommand { direction in
                                switch direction {
                                case .left: stream.command("left")
                                case .right: stream.command("right")
                                case .up: stream.command("up")
                                case .down: stream.command("down")
                                default: break
                                }
                            }
                        #else
                            .onTapGesture { point in stream.command("click", x: point.x/w, y: point.y/h) }
                        #endif
                    } else { ProgressView() }
                }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    Button("Meny") { stream.command("root") }
                    Button("Titler") { stream.command("title") }
                    Button("Lyd") { stream.command("audio") }
                    Button("Tekst") { stream.command("subtitles") }
                }.padding(8).skjoldGlass(in: Capsule())
            }
            HStack {
                Button("←") { stream.command("left") }
                Button("↑") { stream.command("up") }
                Button("OK") { stream.command("enter") }
                Button("↓") { stream.command("down") }
                Button("→") { stream.command("right") }
                Button(paused ? "Spill" : "Pause") {
                    paused.toggle()
                    stream.command(paused ? "pause" : "play")
                }
                Button("Lukk") { dismiss() }
            }.padding(8).skjoldGlass(in: Capsule())
        }
        .padding().background(Color.black).preferredColorScheme(.dark)
        #if os(macOS)
        .frame(minWidth: 800, minHeight: 600)
        #endif
        .onAppear { stream.start(api, item: item, source: source) }
        .onDisappear { stream.stop() }
    }
}
