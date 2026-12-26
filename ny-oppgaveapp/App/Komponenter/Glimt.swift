import Observation
import SwiftUI

/// Øyeblikket når en oppgave fullføres: en gul prikk går fra haken til ringen.
@MainActor
@Observable
final class Glimt {
    struct Prikk: Identifiable, Equatable {
        let id = UUID()
        let oppgaveID: UUID
        let fra: CGPoint
        let til: CGPoint
    }

    @ObservationIgnored var ring: CGRect?
    var prikker: [Prikk] = []

    func vis(fra ramme: CGRect, for id: UUID) {
        guard let ring, ring.midY > 40, ramme != .zero else { return }
        prikker.append(Prikk(oppgaveID: id, fra: CGPoint(x: ramme.midX, y: ramme.midY), til: CGPoint(x: ring.midX, y: ring.midY)))
    }
}

struct GlimtLag: View {
    @Environment(Glimt.self) private var glimt

    var body: some View {
        GeometryReader { g in
            let start = g.frame(in: .global).origin
            ForEach(glimt.prikker) { p in
                GlimtPrikk(fra: p.fra - start, til: p.til - start) {
                    glimt.prikker.removeAll { $0.id == p.id }
                }
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

private struct GlimtPrikk: View {
    let fra: CGPoint
    let til: CGPoint
    let ferdig: () -> Void
    @State private var t = 0.0

    var body: some View {
        Circle()
            .fill(Farge.gul)
            .frame(width: 16, height: 16)
            .modifier(Bane(t: t, fra: fra, til: til))
            .onAppear {
                withAnimation(.timingCurve(0.45, 0, 0.2, 1, duration: 0.42)) { t = 1 } completion: { ferdig() }
            }
    }
}

private struct Bane: ViewModifier, Animatable {
    var t: Double
    let fra: CGPoint
    let til: CGPoint
    nonisolated var animatableData: Double { get { t } set { t = newValue } }

    func body(content: Content) -> some View {
        let midt = CGPoint(x: fra.x + (til.x - fra.x) * 0.35 - 40, y: fra.y + (til.y - fra.y) * 0.6)
        let u = 1 - t
        content
            .scaleEffect(0.5 + sin(.pi * t) * 0.6)
            .position(
                x: u * u * fra.x + 2 * u * t * midt.x + t * t * til.x,
                y: u * u * fra.y + 2 * u * t * midt.y + t * t * til.y
            )
    }
}

private func - (a: CGPoint, b: CGPoint) -> CGPoint { CGPoint(x: a.x - b.x, y: a.y - b.y) }
