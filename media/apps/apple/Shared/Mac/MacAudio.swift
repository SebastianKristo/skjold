#if os(macOS)
  import SwiftUI
  import AVFoundation
  import MediaToolbox

  // One instance per track, accessed only by its audio tap.
  final class MacSoundFilter {
    let voice: Bool, night: Bool, delay: Int
    var channels = 0, index = 0
    var previous = [Float](), low = [Float](), ring = [Float]()
    var alpha: Float = 0, release: Float = 0, envelope: Float = 0
    init(voice: Bool, night: Bool, delay: Int) {
      self.voice = voice
      self.night = night
      self.delay = delay
    }
    func prepare(_ format: AudioStreamBasicDescription) {
      channels = 0
      let rate = format.mSampleRate
      guard format.mFormatID == kAudioFormatLinearPCM,
        format.mFormatFlags & kAudioFormatFlagIsFloat != 0, format.mBitsPerChannel == 32,
        (8000...192000).contains(rate), (1...32).contains(format.mChannelsPerFrame)
      else { return }
      channels = Int(format.mChannelsPerFrame)
      previous = Array(repeating: 0, count: channels)
      low = previous.map { _ in 0 }
      ring = Array(repeating: 0, count: Int(rate * Double(delay) / 1000) * channels)
      index = 0
      envelope = 0
      alpha = Float(1 - exp(-2 * Double.pi * 350 / rate))
      release = Float(exp(-1 / (0.15 * rate)))
    }
    func process(_ list: UnsafeMutablePointer<AudioBufferList>, _ frames: Int) {
      guard channels > 0 else { return }
      let buffers = UnsafeMutableAudioBufferListPointer(list)
      var count = 0
      for b in buffers {
        guard b.mData != nil, Int(b.mDataByteSize) >= frames * Int(b.mNumberChannels) * 4 else {
          return
        }
        count += Int(b.mNumberChannels)
      }
      guard count == channels else { return }
      for frame in 0..<frames {
        var channel = 0
        var peak: Float = 0
        for b in buffers {
          let stride = Int(b.mNumberChannels)
          let samples = b.mData!.assumingMemoryBound(to: Float.self).advanced(by: frame * stride)
          for j in 0..<stride {
            var x = samples[j]
            if voice {
              // Lift the speech band relative to bass and high frequencies.
              low[channel] += alpha * (x - low[channel])
              previous[channel] += min(1, alpha * 9) * (x - previous[channel])
              x = 0.75 * x + 0.65 * (previous[channel] - low[channel])
            }
            if !ring.isEmpty {
              let delayed = ring[index]
              ring[index] = x
              index = (index + 1) % ring.count
              x = delayed
            }
            samples[j] = x
            peak = max(peak, abs(x))
            channel += 1
          }
        }
        envelope = max(peak, envelope * release)
        let gain: Float = night ? min(2, 0.5 / max(envelope, 0.001)) : 1
        for b in buffers {
          let stride = Int(b.mNumberChannels)
          let samples = b.mData!.assumingMemoryBound(to: Float.self).advanced(by: frame * stride)
          for j in 0..<stride { samples[j] = max(-1, min(1, samples[j] * gain)) }
        }
      }
    }
    static func filter(_ tap: MTAudioProcessingTap) -> MacSoundFilter {
      Unmanaged<MacSoundFilter>.fromOpaque(MTAudioProcessingTapGetStorage(tap))
        .takeUnretainedValue()
    }
    func makeTap() -> MTAudioProcessingTap? {
      let ptr = Unmanaged.passRetained(self)
      var callbacks = MTAudioProcessingTapCallbacks(
        version: kMTAudioProcessingTapCallbacksVersion_0, clientInfo: ptr.toOpaque(),
        init: { _, client, out in out.pointee = client },
        finalize: { tap in
          Unmanaged<MacSoundFilter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).release()
        }, prepare: { tap, _, format in MacSoundFilter.filter(tap).prepare(format.pointee) },
        unprepare: nil,
        process: { tap, n, _, list, out, flags in
          guard MTAudioProcessingTapGetSourceAudio(tap, n, list, flags, nil, out) == noErr else {
            out.pointee = 0
            return
          }
          MacSoundFilter.filter(tap).process(list, Int(out.pointee))
        })
      var tap: MTAudioProcessingTap?
      guard
        MTAudioProcessingTapCreate(
          kCFAllocatorDefault, &callbacks, kMTAudioProcessingTapCreationFlag_PostEffects, &tap)
          == noErr
      else {
        ptr.release()
        return nil
      }
      return tap
    }
  }

  @MainActor @Observable final class MacSound {
    var voice = false
    var night = false
    var delay = 0.0
    var message = ""
    private var task: Task<Void, Never>?
    private var stopRoute: (() -> Void)?
    private(set) var usingHLS = false
    func configure(_ player: AVPlayer, hls: Bool) {
      let item = player.currentItem
      usingHLS = hls
      stopRoute?()
      stopRoute = nil
      task?.cancel()
      message = ""
      guard let item else { return }
      guard voice || night || delay > 0 else {
        item.audioMix = nil
        return
      }
      task = Task { [weak self, weak item, weak player] in
        try? await Task.sleep(for: .milliseconds(120))
        guard !Task.isCancelled, let item else { return }
        if hls {
          guard let self, let player, player.currentItem === item else { return }
          guard #available(macOS 14.2, *) else {
            message = "Lydvalg for HLS krever macOS 14.2 eller nyere."
            return
          }
          guard !player.isExternalPlaybackActive else {
            message = "HLS-lydvalg er utilgjengelige under AirPlay."
            return
          }
          let route = MacHLSAudio()
          do {
            let filter = MacSoundFilter(voice: voice, night: night, delay: Int(delay))
            message = "Klargjør lyd. Godkjenn systemlyd hvis macOS spør."
            try await Task.detached { try route.prepare(filter: filter) }.value
            guard !Task.isCancelled, player.currentItem === item, !player.isExternalPlaybackActive else {
                route.stop()
                return
            }
            route.connect(player)
            stopRoute = { route.stop() }
            message = "Lydbehandling er aktiv for HLS på denne Macen."
          } catch {
            route.stop()
            guard !Task.isCancelled else { return }
            message =
              "Vanlig lyd er i bruk. Sjekk tillatelsen for systemlyd og velg en stereoutgang."
          }
          return
        }
        let tracks = try? await item.asset.loadTracks(withMediaType: .audio)
        guard !Task.isCancelled, let self else { return }
        guard let tracks, !tracks.isEmpty,
          (item.asset as? AVURLAsset)?.url.pathExtension.lowercased() != "m3u8"
        else {
          message = "Lydvalgene krever direkte avspilling med et tilgjengelig lydspor."
          return
        }
        let mix = AVMutableAudioMix()
        var inputs = [AVMutableAudioMixInputParameters]()
        for track in tracks {
          let params = AVMutableAudioMixInputParameters(track: track)
          guard let tap = MacSoundFilter(voice: voice, night: night, delay: Int(delay)).makeTap()
          else {
            message = "Kunne ikke starte lydbehandlingen."
            return
          }
          params.audioTapProcessor = tap
          inputs.append(params)
        }
        mix.inputParameters = inputs
        item.audioMix = mix
      }
    }
  }

  struct MacSoundSheet: View {
    let player: AVPlayer
    @Bindable var sound: MacSound
    @Environment(\.dismiss) private var dismiss
    var body: some View {
      VStack(alignment: .leading, spacing: 18) {
        Text("Lydvalg").font(.title2.bold())
        Toggle("Fremhev tale", isOn: $sound.voice)
        Toggle("Nattmodus", isOn: $sound.night)
        Text("Forsink lyden med \(Int(sound.delay)) ms").monospacedDigit()
        Slider(value: $sound.delay, in: 0...2000, step: 25).accessibilityLabel("Lydforsinkelse")
        Text(
          sound.message.isEmpty
            ? (sound.usingHLS
              ? "HLS bruker Core Audio og kan kreve tillatelse for systemlyd. Bare spillerlyden behandles. Ingenting lagres."
              : "Lydvalgene gjelder i denne spilleren.") : sound.message
        ).foregroundStyle(.secondary)
        HStack {
          Button("Nullstill") {
            sound.voice = false
            sound.night = false
            sound.delay = 0
          }
          Spacer()
          Button("Ferdig") { dismiss() }.keyboardShortcut(.defaultAction)
        }
      }.padding(24).frame(width: 400)
        .onChange(of: sound.voice) { sound.configure(player, hls: sound.usingHLS) }
        .onChange(of: sound.night) { sound.configure(player, hls: sound.usingHLS) }
        .onChange(of: sound.delay) { sound.configure(player, hls: sound.usingHLS) }
    }
  }
#endif
