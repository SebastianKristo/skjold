import SwiftUI

// The root stays mounted while a single display-linked clock drives all layers.
@MainActor private var launchPlayed = false

struct SkjoldLaunch<Logo: View>: ViewModifier {
    let name: String
    let accent: Color
    @ViewBuilder let logo: (LaunchFrame) -> Logo
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.colorScheme) private var scheme
    @State private var visible = !launchPlayed
    @State private var start = Date()
    private static var duration: Double { 1.35 }

    func body(content: Content) -> some View {
        content.overlay {
            if visible {
                TimelineView(.animation(minimumInterval: 1/60)) { context in
                    let f = LaunchFrame(ms: max(0, context.date.timeIntervalSince(start)*1000), reduced: reduced)
                    ZStack {
                        (scheme == .dark ? Color(red: 12/255, green: 12/255, blue: 14/255) : .white)
                        Circle().fill(RadialGradient(colors: [accent.opacity(0.18), .clear], center: .center, startRadius: 0, endRadius: 168))
                            .frame(width: 340, height: 340).opacity(f.ease(0, 490))
                        logo(f).scaleEffect(f.scale)
                        let label = f.ease(459, 297)
                        HStack(spacing: 6) {
                            Text("SKJOLD").foregroundStyle(scheme == .dark ? Color.white : .black)
                            Text(name).foregroundStyle(accent)
                        }
                        .font(.custom("Manrope-Bold", fixedSize: 16)).tracking(1.5)
                        .offset(y: 85 + 9*(1-label)).opacity(label)
                    }.opacity(1-f.exit)
                }
                .ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
                .task {
                    launchPlayed = true
                    start = Date()
                    try? await Task.sleep(for: .seconds(Self.duration))
                    visible = false
                }
            }
        }
    }
}

struct LaunchFrame {
    let ms: Double
    let reduced: Bool
    func ease(_ delay: Double, _ length: Double) -> Double {
        if reduced { return 1 }
        let t = min(1,max(0,(ms-delay)/length))
        return 1 - pow(1-t,3)
    }
    func spring(_ delay: Double) -> Double {
        let t = min(1,max(0,(ms-delay)/410)) - 1
        return reduced ? 1 : 1 + 2.2*t*t*t + 1.2*t*t
    }
    var exit: Double {
        let t = min(1,max(0,(ms-1053)/297))
        return t*t*(3-2*t)
    }
    var scale: Double {
        reduced ? 1 : 0.65 + 0.395*ease(0,311) - 0.045*ease(311,175) + 0.08*exit
    }
}

struct CalendarLaunchMark: View {
    let frame: LaunchFrame
    var body: some View {
        let paper = frame.spring(90)
        ZStack(alignment: .top) {
            Color(red: 1, green: 253/255, blue: 248/255)
                .scaleEffect(x: 1, y: 0.29+0.71*paper, anchor: .top)
            Color(red: 178/255, green: 58/255, blue: 42/255).frame(height: 39)
            Text(verbatim: "TIR").font(.custom("IBMPlexMono-SemiBold", fixedSize: 20))
                .foregroundStyle(.white).frame(height: 39)
                .opacity(frame.ease(180,160)).offset(y: -13*(1-frame.spring(180)))
            Text(verbatim: "19").font(.custom("Newsreader-Regular", fixedSize: 82))
                .foregroundStyle(Color(red: 27/255, green: 26/255, blue: 23/255))
                .frame(height: 97).offset(y: 45 + 25*(1-frame.spring(270)))
                .opacity(frame.ease(270,200))
        }.frame(width: 136, height: 136).clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
    }
}
