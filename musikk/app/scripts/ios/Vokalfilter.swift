// Demper hovedvokalen på selve telefonen. Samme regel som serveren (server/src/karaoke.ts): lyd som er lik i begge
// kanalene mellom 90 og 11 000 Hz, er ofte hovedvokal. Bass, diskant og lyd til siden beholdes.
private final class VocalFilter {
  /// 1 er originalen, 0 er mest demping. Leses av lydtråden ved hvert vindu.
  var level: Float = 1
  private let size = 2048
  private let hop = 512
  private let log2n = vDSP_Length(11)
  private let setup: FFTSetup
  private let memory: UnsafeMutablePointer<Float>
  private let window, band, work: UnsafeMutablePointer<Float>
  private let input, output, real, imag: [UnsafeMutablePointer<Float>]
  private var rover: Int
  private var supported = false

  init?() {
    guard let setup = vDSP_create_fftsetup(11, FFTRadix(kFFTRadix2)) else { return nil }
    self.setup = setup
    rover = size - hop
    let half = size / 2
    let total = size * 2 + half + 2 * (size + size + half + half)
    let start = UnsafeMutablePointer<Float>.allocate(capacity: total)
    start.initialize(repeating: 0, count: total)
    memory = start
    var next = start
    func take(_ count: Int) -> UnsafeMutablePointer<Float> {
      defer { next += count }
      return next
    }
    window = take(size)
    work = take(size)
    band = take(half)
    input = [take(size), take(size)]
    output = [take(size), take(size)]
    real = [take(half), take(half)]
    imag = [take(half), take(half)]
    for i in 0..<size { window[i] = Float((0.5 - 0.5 * cos(2 * Double.pi * Double(i) / Double(size))).squareRoot()) }
  }

  deinit {
    vDSP_destroy_fftsetup(setup)
    memory.deallocate()
  }

  func prepare(_ format: AudioStreamBasicDescription) {
    supported = format.mFormatID == kAudioFormatLinearPCM && format.mBitsPerChannel == 32 && format.mChannelsPerFrame == 2
      && format.mFormatFlags & kAudioFormatFlagIsFloat != 0 && format.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0
    for bin in 0..<(size / 2) {
      let hertz = Float(bin) * Float(format.mSampleRate) / Float(size)
      band[bin] = min(1, max(0, (hertz - 90) / 100)) * min(1, max(0, (11000 - hertz) / 3500))
    }
    for channel in 0..<2 {
      vDSP_vclr(input[channel], 1, vDSP_Length(size))
      vDSP_vclr(output[channel], 1, vDSP_Length(size))
    }
    rover = size - hop
  }

  func process(_ list: UnsafeMutablePointer<AudioBufferList>, frames: Int) {
    let buffers = UnsafeMutableAudioBufferListPointer(list)
    guard supported, buffers.count == 2,
          let left = buffers[0].mData?.assumingMemoryBound(to: Float.self),
          let right = buffers[1].mData?.assumingMemoryBound(to: Float.self) else { return }
    let latency = size - hop
    for i in 0..<frames {
      input[0][rover] = left[i]
      input[1][rover] = right[i]
      left[i] = output[0][rover - latency]
      right[i] = output[1][rover - latency]
      rover += 1
      if rover == size {
        rover = latency
        transform()
      }
    }
  }

  private func transform() {
    let half = size / 2
    for channel in 0..<2 {
      vDSP_vmul(input[channel], 1, window, 1, work, 1, vDSP_Length(size))
      var split = DSPSplitComplex(realp: real[channel], imagp: imag[channel])
      work.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ctoz($0, 2, &split, 1, vDSP_Length(half)) }
      vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
    }
    let amount = 1 - min(1, max(0, level))
    let lr = real[0], li = imag[0], rr = real[1], ri = imag[1]
    if amount > 0 {
      for bin in 1..<half where band[bin] > 0 {
        let dr = lr[bin] - rr[bin], di = li[bin] - ri[bin]
        let distance = dr * dr + di * di
        let energy = lr[bin] * lr[bin] + li[bin] * li[bin] + rr[bin] * rr[bin] + ri[bin] * ri[bin]
        let factor = 1 - amount * band[bin] * max(0, 1 - 3 * distance / (energy + 1e-12))
        lr[bin] *= factor
        li[bin] *= factor
        rr[bin] *= factor
        ri[bin] *= factor
      }
    }
    // vDSP skalerer med 2 × størrelsen, og vinduene overlapper fire ganger (summen er 2).
    var scale = 1 / Float(4 * size)
    for channel in 0..<2 {
      var split = DSPSplitComplex(realp: real[channel], imagp: imag[channel])
      vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_INVERSE))
      work.withMemoryRebound(to: DSPComplex.self, capacity: half) { vDSP_ztoc(&split, 1, $0, 2, vDSP_Length(half)) }
      vDSP_vmul(work, 1, window, 1, work, 1, vDSP_Length(size))
      let out = output[channel]
      memmove(out, out + hop, (size - hop) * MemoryLayout<Float>.stride)
      vDSP_vclr(out + size - hop, 1, vDSP_Length(hop))
      vDSP_vsma(work, 1, &scale, out, 1, out, 1, vDSP_Length(size))
      memmove(input[channel], input[channel] + hop, (size - hop) * MemoryLayout<Float>.stride)
    }
  }

  /// Nye og gamle Xcode gir pekeren i to ulike former.
  private static func take<T>(_ create: (UnsafeMutablePointer<T?>) -> OSStatus) -> T? {
    var made: T?
    return create(&made) == noErr ? made : nil
  }
  private static func unwrap(_ tap: Unmanaged<MTAudioProcessingTap>?) -> MTAudioProcessingTap? { tap?.takeRetainedValue() }
  private static func unwrap(_ tap: MTAudioProcessingTap?) -> MTAudioProcessingTap? { tap }

  func mix(for track: AVAssetTrack) -> AVAudioMix? {
    var callbacks = MTAudioProcessingTapCallbacks(
      version: kMTAudioProcessingTapCallbacksVersion_0,
      clientInfo: Unmanaged.passRetained(self).toOpaque(),
      init: { _, info, storage in storage.pointee = info },
      finalize: { Unmanaged<VocalFilter>.fromOpaque(MTAudioProcessingTapGetStorage($0)).release() },
      prepare: { tap, _, format in
        Unmanaged<VocalFilter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue().prepare(format.pointee)
      },
      unprepare: nil,
      process: { tap, frames, _, list, got, flags in
        guard MTAudioProcessingTapGetSourceAudio(tap, frames, list, flags, nil, got) == noErr else { return }
        Unmanaged<VocalFilter>.fromOpaque(MTAudioProcessingTapGetStorage(tap)).takeUnretainedValue().process(list, frames: got.pointee)
      })
    guard let tap = Self.unwrap(Self.take { MTAudioProcessingTapCreate(kCFAllocatorDefault, &callbacks, kMTAudioProcessingTapCreationFlag_PostEffects, $0) }) else {
      if let info = callbacks.clientInfo { Unmanaged<VocalFilter>.fromOpaque(info).release() }
      return nil
    }
    let parameters = AVMutableAudioMixInputParameters(track: track)
    parameters.audioTapProcessor = tap
    let mix = AVMutableAudioMix()
    mix.inputParameters = [parameters]
    return mix
  }
}
