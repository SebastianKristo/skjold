// Kopiert fra Skjoldlab: lab/apps/ios/SharedUI/MotionTimeline.swift, commit 446f5b3e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import Combine
import SwiftUI

/* ---------------- Evige animasjoner som respekterer «Reduser bevegelse» ---------------- */
// Fase 4 (C-ios H11): 16 TimelineView(.animation) gikk uten pause når brukeren har slått på Reduser bevegelse.
// MotionTimeline er samme TimelineView, men står stille (viser ett bilde) når accessibilityReduceMotion er på.
// Den står også stille når appen ikke er aktiv (scenePhase) og når visningen ikke vises (onDisappear, f.eks. under et
// fullskjermsark eller i en annen fane). I Strømsparingsmodus tegnes høyst 30 bilder i sekundet.
// Delt mellom Homelab, widgetene, Kalender og Mac (SharedUI i project.yml).

struct MotionTimeline<Content: View>: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @State private var visible: Bool = true
    @State private var lowPower: Bool = ProcessInfo.processInfo.isLowPowerModeEnabled
    /// Minste tid mellom bildene (nil = skjermens takt).
    let interval: Double?
    /// Egen pause i tillegg (f.eks. når animasjonen er ferdig).
    let paused: Bool
    let content: (TimelineViewDefaultContext) -> Content

    init(interval: Double? = nil, paused: Bool = false, @ViewBuilder content: @escaping (TimelineViewDefaultContext) -> Content) {
        self.interval = interval
        self.paused = paused
        self.content = content
    }

    /// I Strømsparing: minst 1/30 s mellom bildene.
    private var effectiveInterval: Double? {
        guard lowPower else { return interval }
        return Swift.max(interval ?? 0, 1.0 / 30.0)
    }

    var body: some View {
        let stop: Bool = paused || reduceMotion || !visible || scenePhase == .background
        TimelineView(.animation(minimumInterval: effectiveInterval, paused: stop)) { (ctx: TimelineViewDefaultContext) in
            content(ctx)
        }
        .onAppear { visible = true }
        .onDisappear { visible = false }
        .onReceive(NotificationCenter.default.publisher(for: Notification.Name.NSProcessInfoPowerStateDidChange).receive(on: RunLoop.main)) { _ in
            lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        }
    }
}
