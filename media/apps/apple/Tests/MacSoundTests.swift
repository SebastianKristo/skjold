// swiftc Shared/Mac/MacAudio.swift Shared/Mac/MacHLSAudio.swift Tests/MacSoundTests.swift -o /tmp/MacSoundTests && /tmp/MacSoundTests
import AVFoundation

@main
struct MacSoundTests {
    static func main() {
        for interleaved in [true, false] {
            let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48000,
                                       channels: 2, interleaved: interleaved)!
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1200)!
            buffer.frameLength = 1200
            let channels = buffer.floatChannelData!
            let stride = buffer.stride
            func clear() {
                for i in 0..<1200 {
                    channels[0][i * stride] = 0
                    channels[1][i * stride] = 0
                }
            }
            let delay = MacSoundFilter(voice: false, night: false, delay: 25)
            precondition(delay.makeTap() != nil)
            delay.prepare(format.streamDescription.pointee)
            clear()
            channels[0][0] = 0.25
            channels[1][0] = -0.5
            delay.process(buffer.mutableAudioBufferList, 1200)
            for i in 0..<1200 {
                precondition(channels[0][i * stride] == 0 && channels[1][i * stride] == 0)
            }
            delay.process(buffer.mutableAudioBufferList, 1200)
            precondition(channels[0][0] == 0.25 && channels[1][0] == -0.5)
            let night = MacSoundFilter(voice: false, night: true, delay: 0)
            night.prepare(format.streamDescription.pointee)
            channels[0][0] = 1
            night.process(buffer.mutableAudioBufferList, 1200)
            precondition(channels[0][0] == 0.5 && channels[1][0] == -0.25)
            let voice = MacSoundFilter(voice: true, night: false, delay: 0)
            voice.prepare(format.streamDescription.pointee)
            clear()
            for i in 0..<1200 { channels[0][i * stride] = 0.5 }
            voice.process(buffer.mutableAudioBufferList, 1200)
            precondition(channels[0][10 * stride] > 0.5)
            precondition(channels[0][1199 * stride] < 0.4)
            for i in 0..<1200 { precondition(channels[1][i * stride] == 0) }
            print("OK: delay, stereo, night, voice, tap (interleaved: \(interleaved))")
        }
    }
}
