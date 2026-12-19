import ExpoModulesCore
import UIKit

public class KlangPadColumnModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KlangPadColumn")
    View(KlangPadColumnView.self) {}
  }
}

// Split.Column har sin egen UINavigationController. Fanene inne i kolonnen
// har allerede en navigasjonslinje, så skjul kun den ytre, tomme linjen.
public final class KlangPadColumnView: ExpoView {
  public override func didMoveToWindow() {
    super.didMoveToWindow()
    oppdaterKolonne()
  }

  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    oppdaterKolonne()
  }

  private func oppdaterKolonne() {
    guard window != nil, traitCollection.userInterfaceIdiom == .pad else { return }
    // Vent til UIKit har satt opp kolonnene og er ferdig med layout.
    DispatchQueue.main.async { [weak self] in
      guard let self, self.window != nil else { return }
      var neste = self.next
      while let ledd = neste {
        if let nav = ledd as? UINavigationController,
           let split = nav.splitViewController,
           split.viewController(for: .primary) === nav || split.viewController(for: .secondary) === nav {
          if !nav.isNavigationBarHidden {
            nav.setNavigationBarHidden(true, animated: false)
          }
          return
        }
        neste = ledd.next
      }
    }
  }
}
