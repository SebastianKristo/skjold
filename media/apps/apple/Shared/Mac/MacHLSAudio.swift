#if os(macOS)
  import AVFoundation
  import CoreAudio

  // Route only this AVPlayer to a private device. The processed output is rendered
  // on a different device, outside the tap, to prevent feedback.
  @available(macOS 14.2, *)
  final class MacHLSAudio {
    private var source: AudioDeviceID = 0
    private var tap: AudioObjectID = 0
    private var renderer: AudioDeviceID = 0
    private var proc: AudioDeviceIOProcID?
    private weak var player: AVPlayer?
    private var previousUID: String?
    private let sourceUID = UUID().uuidString
    enum Failure: Error { case unsupported }
    private func check(_ status: OSStatus) throws {
      if status != noErr { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }
    private func read<T>(
      _ object: AudioObjectID, _ selector: AudioObjectPropertySelector,
      _ value: inout T, scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
    ) throws {
      var address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: 0)
      var size = UInt32(MemoryLayout<T>.size)
      try withUnsafeMutableBytes(of: &value) { bytes in
        try check(AudioObjectGetPropertyData(object, &address, 0, nil, &size, bytes.baseAddress!))
      }
    }
    func prepare(filter: MacSoundFilter) throws {
      let system = AudioObjectID(kAudioObjectSystemObject)
      var output: AudioDeviceID = 0
      try read(system, kAudioHardwarePropertyDefaultOutputDevice, &output)
      var rawUID: Unmanaged<CFString>?
      try read(output, kAudioDevicePropertyDeviceUID, &rawUID)
      guard let deviceUID = rawUID?.takeRetainedValue() as String? else {
        throw Failure.unsupported
      }
      var address = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject,
        mScope: kAudioObjectPropertyScopeGlobal, mElement: 0)
      var pid = getpid()
      var process: AudioObjectID = 0
      var size = UInt32(MemoryLayout<AudioObjectID>.size)
      try check(
        AudioObjectGetPropertyData(
          system, &address, UInt32(MemoryLayout<pid_t>.size), &pid, &size, &process))
      guard process != 0 else { throw Failure.unsupported }
      var spec: [String: Any] = [
        kAudioAggregateDeviceUIDKey: sourceUID, kAudioAggregateDeviceNameKey: "Skjold HLS",
        kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceMainSubDeviceKey: deviceUID,
        kAudioAggregateDeviceSubDeviceListKey: [
          [kAudioSubDeviceUIDKey: deviceUID, kAudioSubDeviceInputChannelsKey: 0]
        ],
      ]
      try check(AudioHardwareCreateAggregateDevice(spec as CFDictionary, &source))
      let desc = CATapDescription(processes: [process], deviceUID: sourceUID, stream: 0)
      desc.isPrivate = true
      desc.muteBehavior = .mutedWhenTapped
      try check(AudioHardwareCreateProcessTap(desc, &tap))
      var fmt = AudioStreamBasicDescription()
      try read(tap, kAudioTapPropertyFormat, &fmt)
      guard fmt.mChannelsPerFrame == 2, fmt.mBytesPerFrame == 8 else { throw Failure.unsupported }
      filter.prepare(fmt)
      guard filter.channels == 2 else { throw Failure.unsupported }
      spec[kAudioAggregateDeviceUIDKey] = UUID().uuidString
      spec[kAudioAggregateDeviceNameKey] = "Skjold lyd"
      spec[kAudioAggregateDeviceTapListKey] = [
        [kAudioSubTapUIDKey: desc.uuid.uuidString, kAudioSubTapDriftCompensationKey: true]
      ]
      spec[kAudioAggregateDeviceTapAutoStartKey] = true
      try check(AudioHardwareCreateAggregateDevice(spec as CFDictionary, &renderer))
      var out = AudioStreamBasicDescription()
      try read(
        renderer, kAudioDevicePropertyStreamFormat, &out, scope: kAudioObjectPropertyScopeOutput)
      guard out.mSampleRate == fmt.mSampleRate, out.mChannelsPerFrame == 2, out.mBytesPerFrame == 8,
        out.mFormatID == fmt.mFormatID, out.mFormatFlags & kAudioFormatFlagIsFloat != 0
      else { throw Failure.unsupported }
      // Only read the specific input stream belonging to the tap. Never use
      // the physical device's input channels.
      var inputAddr = AudioObjectPropertyAddress(
        mSelector: kAudioDevicePropertyStreams, mScope: kAudioObjectPropertyScopeInput, mElement: 0)
      let index = 0
      var allSize: UInt32 = 0
      try check(AudioObjectGetPropertyDataSize(renderer, &inputAddr, 0, nil, &allSize))
      guard allSize == UInt32(MemoryLayout<AudioStreamID>.size) else { throw Failure.unsupported }
      try check(
        AudioDeviceCreateIOProcIDWithBlock(&proc, renderer, nil) { _, input, _, output, _ in
          let inputs = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input))
          guard inputs.count == index + 1, output.pointee.mNumberBuffers == 1 else { return }
          let src = inputs[index]
          let dst = output.pointee.mBuffers
          guard src.mNumberChannels == 2, dst.mNumberChannels == 2,
            src.mDataByteSize == dst.mDataByteSize,
            let a = src.mData, let b = dst.mData
          else { return }
          memcpy(b, a, Int(src.mDataByteSize))
          filter.process(output, Int(src.mDataByteSize) / 8)
        })
      try check(AudioDeviceStart(renderer, proc))
    }
    @MainActor func connect(_ player: AVPlayer) {
      self.player = player
      previousUID = player.audioOutputDeviceUniqueID
      player.audioOutputDeviceUniqueID = sourceUID
    }
    func stop() {
      if player?.audioOutputDeviceUniqueID == sourceUID {
        player?.audioOutputDeviceUniqueID = previousUID
      }
      player = nil
      if let proc {
        AudioDeviceStop(renderer, proc)
        AudioDeviceDestroyIOProcID(renderer, proc)
        self.proc = nil
      }
      if renderer != 0 {
        AudioHardwareDestroyAggregateDevice(renderer)
        renderer = 0
      }
      if tap != 0 {
        AudioHardwareDestroyProcessTap(tap)
        tap = 0
      }
      if source != 0 {
        AudioHardwareDestroyAggregateDevice(source)
        source = 0
      }
    }
    deinit { stop() }
  }
#endif
