import SwiftUI
import WidgetKit
import ActivityKit
import AppIntents

/// Live Activity: låseskjerm og Dynamic Island mens noe spiller på Skjold – oppsatt som Apples mediespiller
/// (omslag, tittel, fremdriftslinje som går av seg selv, forrige/spill/neste). Når telefonen selv spiller
/// («Denne iPhonen»), bruker iOS sin egen mediespiller i stedet (LocalPlay → MPNowPlayingInfoCenter).
struct SkjoldLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SkjoldNowPlayingAttributes.self) { context in
            LockScreenActivityView(room: context.attributes.room, state: context.state)
                .activityBackgroundTint(Color.black.opacity(0.55))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ActivityCover(title: context.state.title, cover: context.state.cover, art: context.state.art, size: 56, radius: 12)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ActivityRoomBadge(room: context.attributes.room, playing: context.state.playing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.title).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                        Text(context.state.subtitle.isEmpty ? context.state.source : context.state.subtitle)
                            .font(.system(size: 13)).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 10) {
                        ActivityProgress(state: context.state)
                        ActivityTransport(playing: context.state.playing, size: 24)
                    }
                    .padding(.horizontal, 6).padding(.bottom, 4)
                }
            } compactLeading: {
                ActivityCover(title: context.state.title, cover: context.state.cover, art: context.state.art, size: 24, radius: 6)
            } compactTrailing: {
                ActivityBars(playing: context.state.playing)
            } minimal: {
                ActivityCover(title: context.state.title, cover: context.state.cover, art: context.state.art, size: 24, radius: 12)
            }
            .keylineTint(W.accent)
        }
    }
}

struct LockScreenActivityView: View {
    let room: String
    let state: SkjoldNowPlayingAttributes.ContentState

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                ActivityCover(title: state.title, cover: state.cover, art: state.art, size: 52, radius: 10)
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.title).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                    Text(state.subtitle.isEmpty ? state.source : state.subtitle)
                        .font(.system(size: 14)).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
                }
                Spacer(minLength: 6)
                ActivityRoomBadge(room: room, playing: state.playing)
            }
            ActivityProgress(state: state)
            ActivityTransport(playing: state.playing, size: 28)
        }
        .padding(.horizontal, 18).padding(.vertical, 16)
    }
}

/// Rommet det spilles i, som AirPlay-merket i Apples spiller.
struct ActivityRoomBadge: View {
    let room: String
    let playing: Bool
    var body: some View {
        VStack(alignment: .trailing, spacing: 3) {
            Image(systemName: "hifispeaker.fill").font(.system(size: 15, weight: .semibold)).foregroundStyle(W.accent2)
            Text(room).font(.system(size: 10, weight: .medium)).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
        }
        .frame(maxWidth: 90, alignment: .trailing)
    }
}

/// Fremdriftslinja med tider. Spiller den: går av seg selv (timerInterval). Pause: står stille. Direkte: «DIREKTE».
struct ActivityProgress: View {
    let state: SkjoldNowPlayingAttributes.ContentState

    var body: some View {
        if let dur = state.duration, dur > 0 {
            if state.playing, let start = state.started {
                let end = start.addingTimeInterval(Double(dur))
                HStack(spacing: 8) {
                    Text(start, style: .timer).font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.6)).frame(width: 42, alignment: .leading)
                    ProgressView(timerInterval: start...max(end, start.addingTimeInterval(1)), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        .progressViewStyle(.linear).tint(.white)
                    Text(timerInterval: Date()...max(end, Date().addingTimeInterval(1)), countsDown: true)
                        .font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.6)).frame(width: 42, alignment: .trailing)
                }
            } else {
                let pos = min(max(state.position ?? 0, 0), dur)
                HStack(spacing: 8) {
                    Text(Self.mmss(pos)).font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.6)).frame(width: 42, alignment: .leading)
                    ProgressView(value: Double(pos), total: Double(dur)).progressViewStyle(.linear).tint(.white)
                    Text("-" + Self.mmss(dur - pos)).font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundStyle(.white.opacity(0.6)).frame(width: 42, alignment: .trailing)
                }
            }
        } else {
            HStack(spacing: 8) {
                Capsule().fill(.white.opacity(0.25)).frame(height: 4)
                Text("DIREKTE").font(.system(size: 10, weight: .bold)).foregroundStyle(W.accent2)
            }
        }
    }

    static func mmss(_ s: Int) -> String { String(format: "%d:%02d", s / 60, s % 60) }
}

/// Forrige · spill/pause · neste, som i Apples spiller (store symboler uten ring).
struct ActivityTransport: View {
    let playing: Bool
    var size: CGFloat = 28

    var body: some View {
        HStack {
            Spacer()
            Button(intent: SkjoldPrevIntent()) {
                Image(systemName: "backward.fill").font(.system(size: size * 0.8)).frame(width: size * 1.8, height: size * 1.5)
            }
            .buttonStyle(.plain)
            Spacer()
            Button(intent: SkjoldPlayPauseIntent()) {
                Image(systemName: playing ? "pause.fill" : "play.fill").font(.system(size: size)).frame(width: size * 1.8, height: size * 1.5)
            }
            .buttonStyle(.plain)
            Spacer()
            Button(intent: SkjoldNextIntent()) {
                Image(systemName: "forward.fill").font(.system(size: size * 0.8)).frame(width: size * 1.8, height: size * 1.5)
            }
            .buttonStyle(.plain)
            Spacer()
        }
        .foregroundStyle(.white)
    }
}

/// Lydbølge i Dynamic Island (står stille på pause).
struct ActivityBars: View {
    let playing: Bool
    var body: some View {
        Image(systemName: playing ? "waveform" : "pause.fill")
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(W.accent2)
    }
}

struct ActivityCover: View {
    let title: String
    var cover: String? = nil
    var art: Data? = nil
    var size: CGFloat
    var radius: CGFloat = 10

    var body: some View {
        Group {
            if let img = SkjoldShared.coverImage(key: cover) ?? art.flatMap({ UIImage(data: $0) }) {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                ZStack {
                    Rectangle().fill(W.gradient(for: title))
                    Text(String(title.prefix(1))).font(W.sora(size * 0.4, true)).foregroundStyle(W.ink.opacity(0.85))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

struct ActivityControls: View {
    let playing: Bool
    var compact = false

    var body: some View {
        HStack(spacing: compact ? 8 : 18) {
            if !compact {
                Button(intent: SkjoldVolumeIntent(delta: -5)) { WRoundIcon(symbol: "speaker.minus.fill", size: 34) }
                    .buttonStyle(.plain)
            }
            Button(intent: SkjoldPlayPauseIntent()) {
                WRoundIcon(symbol: playing ? "pause.fill" : "play.fill", size: compact ? 38 : 42, filled: true)
            }
            .buttonStyle(.plain)
            Button(intent: SkjoldNextIntent()) { WRoundIcon(symbol: "forward.fill", size: compact ? 32 : 34) }
                .buttonStyle(.plain)
            if !compact {
                Button(intent: SkjoldVolumeIntent(delta: 5)) { WRoundIcon(symbol: "speaker.plus.fill", size: 34) }
                    .buttonStyle(.plain)
            }
        }
    }
}
