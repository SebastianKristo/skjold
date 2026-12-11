import SwiftUI

/* ---------------- Prompt 52: sideanimasjon (pgAnim / pgIn) ---------------- */
// Fasit: Homelab.dc.html → pgAnim/pgIn. Når en side åpnes, glir innholdet inn 18 pt fra høyre med fade (260 ms);
// tilbake gir 12 pt fra venstre (220 ms). Myk utkurve, ingen animasjon med «Reduser bevegelse».
// Retningen: Haptic34.back() (alle tilbake-knapper og kantsveipet, NavRoute.swift) merker «tilbake» rett før navigeringen.
// Ingen .id()/transition: visningene beholder tilstanden (scroll, felt); bare forskyvning og gjennomsiktighet animeres.
// Verdiene er bevegelses-tokenene (DS.Motion.page/back, distancePage/Back, easing .emphasized i shared/design/tokens.json),
// de samme som Android (PgIn52/PgBase52) og web (pageEnter). Brukes av ShellPageView (AppShell.swift): fanebytter og
// rotsider (Hjem → Ruter, Mer → …) glir inn; sider som legges på stakken får systemets push i stedet. Fanebytter glir ikke.

enum Pg52 {
    nonisolated(unsafe) private static var backAt: Date = .distantPast

    /// Kalles av Haptic34.back() (også når haptikk er av).
    nonisolated static func markBack() { backAt = Date() }

    /// true når siste sidebytte var «tilbake» (innen 0,8 s etter merket – kantsveipet navigerer ~250 ms senere).
    nonisolated static var isBack: Bool { Date().timeIntervalSince(backAt) < 0.8 }

    /// Nøkkelen for siden som vises i skallet (PaperShell.content).
    @MainActor static func key(_ s: Store) -> String {
        if s.newsOpen { return "news" }
        if let d = s.dishSel { return "dish:" + d }
        if let t = s.paperFin { return "fin:" + String(describing: t) }
        if let m = s.paperClassic { return "cl:" + String(describing: m) }
        if s.ruter24Full { return "avg" }
        if s.fam50Full { return "fam" }
        if s.full27 { return "f27:" + s.paperTab }
        return "pg:" + s.paperTab + (s.paperTxId.map { ":\($0)" } ?? "")
    }
}

struct Pg52Enter: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduce
    /// iPad/brett har egne overganger (PaperPage.wide46) – ingen ekstra glid der.
    @Environment(\.paperWide) private var wide
    let key: String
    /// Siden animasjonen sist startet for. nil før første visning (da glir ingenting).
    @State private var shown: String? = nil
    @State private var dx: CGFloat = 0
    @State private var op: Double = 1

    /// Ny side som ennå ikke har startet animasjonen. Før ble den nye siden tegnet ferdig i ett bilde, så skjult (onChange)
    /// og så tonet inn: et synlig blink ved hvert sidebytte. Nå står den i startposisjonen fra første bilde.
    private var starting: Bool { animates(from: shown, to: key) }

    /// Fanebytter glir ikke (som i systemets faneliste): fanen som blir synlig, går fra tom nøkkel til sin side.
    private func animates(from old: String?, to new: String) -> Bool {
        guard let old, !old.isEmpty, !new.isEmpty, old != new else { return false }
        return !reduce && !wide
    }

    private var startDx: CGFloat { Pg52.isBack ? -DS.Motion.distanceBack : DS.Motion.distancePage }

    func body(content: Content) -> some View {
        content
            .offset(x: starting ? startDx : dx)
            .opacity(starting ? 0 : op)
            .onAppear { if shown == nil { shown = key } }
            .onChange(of: key) { (old: String, new: String) in
                let run: Bool = animates(from: shown ?? old, to: new)
                shown = new
                guard run else { dx = 0; op = 1; return }
                let back: Bool = Pg52.isBack
                var t: Transaction = Transaction()
                t.disablesAnimations = true
                withTransaction(t) {
                    dx = back ? -DS.Motion.distanceBack : DS.Motion.distancePage
                    op = 0
                }
                let dur: Double = back ? DS.Motion.back : DS.Motion.page
                DispatchQueue.main.async {
                    withAnimation(DS.Motion.animation(dur, easing: .emphasized)) {
                        dx = 0
                        op = 1
                    }
                }
            }
    }
}

extension View {
    /// Prompt 52: inngangsanimasjon når `key` (siden) byttes.
    func pg52Enter(_ key: String) -> some View { modifier(Pg52Enter(key: key)) }
}
