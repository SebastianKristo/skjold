import SwiftUI
import UIKit

/// Vannrett bevegelse på en rad. Loddrett rulling og tilbakesveip fra kanten går foran.
private struct Sveipgest: UIGestureRecognizerRepresentable {
    let paa: Bool
    let endret: (UIGestureRecognizer.State, CGFloat) -> Void

    final class Vakt: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let p = g as? UIPanGestureRecognizer else { return false }
            let t = p.translation(in: nil), v = p.velocity(in: nil), flytt = t == .zero ? v : t
            // Fra venstre kant er bevegelsen systemets tilbakesveip.
            if p.location(in: nil).x - t.x < 24, flytt.x > 0 { return false }
            return Sveip.begynner(flytt.x, flytt.y)
        }

        func gestureRecognizer(_ g: UIGestureRecognizer, shouldBeRequiredToFailBy andre: UIGestureRecognizer) -> Bool {
            andre is UIPanGestureRecognizer && !(andre.view is UIScrollView) && !(andre is UIScreenEdgePanGestureRecognizer)
        }
    }

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Vakt { Vakt() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let g = UIPanGestureRecognizer()
        g.maximumNumberOfTouches = 1
        g.delegate = context.coordinator
        g.isEnabled = paa
        return g
    }

    func updateUIGestureRecognizer(_ g: UIPanGestureRecognizer, context: Context) { g.isEnabled = paa }

    func handleUIGestureRecognizerAction(_ g: UIPanGestureRecognizer, context: Context) { endret(g.state, g.translation(in: nil).x) }
}

/// Kort sveip viser Slett. Et langt sveip sletter med en gang, og Angre vises nederst.
struct Sveiperad: ViewModifier {
    let id: UUID
    let paa: Bool
    /// Usann når oppgaven ikke kunne slettes. Da glir raden tilbake.
    let slett: () -> Bool
    @Environment(Navigasjon.self) private var nav
    @Environment(\.accessibilityReduceMotion) private var ro
    @State private var dx: CGFloat = 0
    @State private var fra: CGFloat = 0
    @State private var bredde: CGFloat = 0
    @State private var over = false
    @State private var borte = false

    func body(content: Content) -> some View {
        content
            .offset(x: dx)
            .overlay {
                if dx != 0, !borte, nav.aapenSveip == id {
                    // Et trykk på en åpen rad lukker den.
                    Color.clear.contentShape(.rect).onTapGesture { lukk() }.offset(x: dx).accessibilityHidden(true)
                }
            }
            .background(alignment: dx < 0 ? .trailing : .leading) {
                if dx != 0 {
                    Button(action: utfoer) {
                        Image(systemName: "trash").font(.system(size: 20, weight: .semibold)).foregroundStyle(Farge.kort)
                            .scaleEffect(over && !ro ? 1.15 : 1)
                            .frame(width: Sveip.bredde).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: dx < 0 ? .trailing : .leading)
                            .background(Farge.fare)
                    }
                    .buttonStyle(.plain)
                    .frame(width: abs(dx))
                    .accessibilityLabel("Slett").accessibilityIdentifier("sveipslett")
                }
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { bredde = $0 }
            .gesture(Sveipgest(paa: paa && !borte, endret: flytt))
            // Etter Angre er det samme rad som kommer tilbake.
            .onAppear(perform: nullstill)
            .onChange(of: nav.aapenSveip) { _, ny in
                if ny != id, dx != 0, !borte { withAnimation(kurve(0.2)) { dx = 0 } }
            }
    }

    private func kurve(_ tid: Double) -> Animation? { ro ? nil : .timingCurve(0.22, 0.75, 0.25, 1, duration: tid) }

    private func flytt(_ s: UIGestureRecognizer.State, _ x: CGFloat) {
        switch s {
        case .began:
            fra = dx
            nav.aapenSveip = id
            fallthrough
        case .changed:
            dx = fra + x
            let ny = bredde > 0 && abs(dx) >= bredde * Sveip.andel
            if ny != over {
                withAnimation(ro ? nil : .snappy(duration: 0.15)) { over = ny }
                Haptikk.spill(.valg)
            }
        default:
            over = false
            switch Sveip.slipp(dx, bredde: bredde, avbrutt: s != .ended) {
            case .lukk: lukk()
            case .aapne(let til): withAnimation(kurve(0.2)) { dx = til }
            case .slett: utfoer()
            }
        }
    }

    private func nullstill() {
        guard borte else { return }
        borte = false
        dx = 0
    }

    private func lukk() {
        withAnimation(kurve(0.2)) { dx = 0 }
        if nav.aapenSveip == id { nav.aapenSveip = nil }
    }

    private func utfoer() {
        guard !borte else { return }
        borte = true
        let retning: CGFloat = dx < 0 ? -1 : 1
        withAnimation(kurve(Sveip.ut)) { dx = retning * max(bredde, 1) }
        Task {
            if !ro { try? await Task.sleep(for: .seconds(Sveip.ut)) }
            if nav.aapenSveip == id { nav.aapenSveip = nil }
            if slett() {
                // Raden er ute av listen når dette er over.
                try? await Task.sleep(for: .seconds(Sveip.vent + Sveip.lukking + 0.1))
                nullstill()
            } else {
                withAnimation(kurve(0.2)) { dx = 0 }
                borte = false
            }
        }
    }
}
