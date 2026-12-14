// Kopiert fra Skjoldlab: lab/apps/ios/FinansHub/Sources/CommonControls.swift (utdrag, linje 1–60, 225–286), commit f4a9c62e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import SwiftUI
import UIKit

/* ---------------- Prompt 30: felles knapper, ark, haptikk ved lukking, kantsveip og logoer ---------------- */
// Fasit: design/Mobil Papir App.dc.html, Abonnement Legg til ark.dc.html, Subscription OS.dc.html, Vaer.dc.html og
// prompts/prompt-30-pakke/claude-code-felles-knapper-ark.md, claude-code-vaer-haptikk.md, claude-code-tilbake-swipe-ios.md.

/* ---------- Haptikk ved lukking (én sentral funksjon) ---------- */

enum Haptic30 {
    nonisolated(unsafe) private static var last: Date = .distantPast

    /// Ett lett «tikk». To kall innen 250 ms (knapp + onDismiss) gir bare ett tikk.
    static func light() {
        let h: Haptics = Haptics.shared
        guard h.on, h.taps else { return }
        let now: Date = Date()
        if now.timeIntervalSince(last) < 0.25 { return }
        last = now
        onMain { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    }

    /// Kort tikk på 8–12 ms (skjul/vis, valg).
    static func soft() {
        let h: Haptics = Haptics.shared
        guard h.on, h.taps else { return }
        onMain { UIImpactFeedbackGenerator(style: .soft).impactOccurred() }
    }

    /// To korte tikk (oppdatering ferdig).
    static func double() {
        let h: Haptics = Haptics.shared
        guard h.on, h.done else { return }
        onMain { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) {
            MainActor.assumeIsolated { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
        }
    }

    private static func onMain(_ f: @escaping @MainActor () -> Void) {
        if Thread.isMainThread { MainActor.assumeIsolated { f() } } else { Task { @MainActor in f() } }
    }
}

/// Lett haptikk når noe som var åpent lukkes (ark, fullskjerm, popup). Ikke ved åpning.
struct DismissHaptic30: ViewModifier {
    let open: Bool

    func body(content: Content) -> some View {
        content.onChange(of: open) { (old: Bool, new: Bool) in
            if old && !new { Haptic30.light() }
        }
    }
}

extension View {
    func dismissHaptic30(_ open: Bool) -> some View {
        modifier(DismissHaptic30(open: open))
    }
}

// …

/* ---------- Vær: to flytende glassknapper ---------- */

/// Kart (venstre) og Steder ☰ (høyre), 52 × 52, glass rgba(10,20,35,.34) + blur, kant hvit 22 %, 18 pt fra sidene og
/// 6 pt over hjem-indikatoren. Ingen linje eller bakgrunn mellom dem; bare knappene tar imot trykk.
struct WxBottomButtons30: View {
    let map: () -> Void
    let places: () -> Void

    /// Plassen innholdet må holde fri nederst (52 + 6 + litt luft).
    static let height: CGFloat = 64

    /// Prompt 35 (claude-code-vaer-web.md → iOS): knappene står helt nede i hjørnene, på høyde med hjemstreken.
    /// Før la vi safe area to ganger (GeometryReader-ens bunn-inset + 6 pt), så de havnet ca. 40 pt for høyt.
    /// Nå: bunnen av skjermen + max(10, safe-area-inset − 22) ≈ 12 pt over bunnen med hjemstrek, 10 pt uten (som fasiten).
    var body: some View {
        // Hjemstreken leses fra vinduet, så foreldrenes safe area ikke kan legge den til én gang til.
        let sb: CGFloat = SafeAreaBottom.inset
        VStack(spacing: 0) {
            Spacer(minLength: 0)
            HStack(spacing: 10) {
                WxGlassButton30(icon: "map", stroke: 2, label: "Værkart", action: map)
                Spacer(minLength: 0)
                WxGlassButton30(icon: "menu", stroke: 2.2, label: "Steder og søk", action: places)
            }
            .tordenGlassGruppe(avstand: 10)
            .padding(.horizontal, 18)
            .padding(.bottom, Swift.max(10, sb - 22))
        }
        .ignoresSafeArea(.container, edges: .bottom)
        .ignoresSafeArea(.keyboard)
    }
}

struct WxGlassButton30: View {
    let icon: String
    let stroke: CGFloat
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Glyph22Icon(name: icon, size: 24, color: .white, stroke: stroke)
                .frame(width: 52, height: 52)
                .tordenGlass(Circle(), interaktiv: true) { v in
                    v
                    .background(.ultraThinMaterial, in: Circle())
                    .background(Color(hex: "#0a1423").opacity(0.34), in: Circle())
                    .overlay(Circle().stroke(Color.white.opacity(0.22), lineWidth: 1))
                    .clipShape(Circle())
                    .shadow(color: Color.black.opacity(0.45), radius: 12, x: 0, y: 8)
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Hjemindikatoren (safe area nederst) i nøkkelvinduet. Q26: lå før i den gamle kalenderen (Cal32b.bottomInset).
enum SafeAreaBottom {
    @MainActor static var inset: CGFloat {
        let scene: UIWindowScene? = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let w: UIWindow? = scene?.windows.first(where: { $0.isKeyWindow }) ?? scene?.windows.first
        return w?.safeAreaInsets.bottom ?? 0
    }
}
