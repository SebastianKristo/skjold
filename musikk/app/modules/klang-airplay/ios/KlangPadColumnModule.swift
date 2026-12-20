import ExpoModulesCore
import UIKit

public class KlangPadColumnModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KlangPadColumn")
    View(KlangPadColumnView.self) {
      Events("onValg", "onBredde")
      Prop("lister") { (view: KlangPadColumnView, lister: [[String]]) in
        if view.lister != lister { view.lister = lister }
        view.kobleTil()
      }
    }
  }
}

// Split.Column har sin egen UINavigationController. Fanene inne i kolonnen
// har allerede en navigasjonslinje, så skjul kun den ytre, tomme linjen.
public final class KlangPadColumnView: ExpoView {
  let onValg = EventDispatcher()
  let onBredde = EventDispatcher()
  private weak var vert: UITabBarController?
  private weak var listeknapp: UIButton?
  private var siste: CGFloat = 0
  var lister: [[String]] = [] { didSet { oppdaterListe() } }

  private func oppdaterListe() {
    listeknapp?.menu = UIMenu(children: lister.compactMap { rad -> UIAction? in
      guard rad.count == 2 else { return nil }
      return UIAction(title: rad[0]) { [weak self] _ in self?.onValg(["sti": rad[1]]) }
    })
  }

  private func knapp(_ tekst: String, _ symbol: String, _ sti: String?) -> UIButton {
    var stil = UIButton.Configuration.plain()
    stil.image = UIImage(systemName: symbol)
    stil.title = tekst
    stil.imagePadding = 12
    let knapp = UIButton(configuration: stil)
    knapp.contentHorizontalAlignment = .leading
    knapp.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    if let sti {
      knapp.addAction(UIAction { [weak self] _ in self?.onValg(["sti": sti]) }, for: .touchUpInside)
    }
    return knapp
  }

  // Bruk bare offentlige UIKit-grensesnitt. Systemet eier fanelinjen og animasjonen.
  func kobleTil(_ forsok: Int = 0) {
    guard #available(iOS 18.0, *), window != nil, vert == nil else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + (forsok == 0 ? 0 : 0.1)) { [weak self] in
      guard let self, self.vert == nil, let rot = self.window?.rootViewController else { return }
      func finn(_ kontroller: UIViewController) -> UITabBarController? {
        if let faner = kontroller as? UITabBarController, faner.mode == .tabSidebar { return faner }
        for barn in kontroller.children {
          if let svar = finn(barn) { return svar }
        }
        return nil
      }
      guard let faner = finn(rot) else {
        if forsok < 15 { self.kobleTil(forsok + 1) }
        return
      }
      self.vert = faner
      faner.sidebar.preferredLayout = .tile
      let lister = self.knapp("Spillelister", "music.note.list", nil)
      lister.showsMenuAsPrimaryAction = true
      self.listeknapp = lister
      self.oppdaterListe()
      let bunn = UIStackView(arrangedSubviews: [
        self.knapp("Favoritter", "star", "/(library)/favorites"), lister,
        self.knapp("Innstillinger", "gearshape", "/(home)/settings")
      ])
      bunn.axis = .vertical
      faner.sidebar.bottomBarView = bunn
      if #available(iOS 26.0, *) {
        let maal = BreddeMaaling()
        maal.isUserInteractionEnabled = false
        maal.translatesAutoresizingMaskIntoConstraints = false
        maal.endre = { [weak self] bredde in
          guard let self, bredde > 0, self.siste != bredde else { return }
          self.siste = bredde
          self.onBredde(["bredde": Double(bredde)])
        }
        faner.view.addSubview(maal)
        NSLayoutConstraint.activate([
          maal.leadingAnchor.constraint(equalTo: faner.contentLayoutGuide.leadingAnchor),
          maal.trailingAnchor.constraint(equalTo: faner.contentLayoutGuide.trailingAnchor),
          maal.topAnchor.constraint(equalTo: faner.view.topAnchor),
          maal.heightAnchor.constraint(equalToConstant: 1)
        ])
      }
    }
  }

  public override func didMoveToWindow() {
    kobleTil()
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


// Vent til UIKit har fullført breddeendringen før albumrutenettet måles på nytt.
private final class BreddeMaaling: UIView {
  var endre: ((CGFloat) -> Void)?
  override func layoutSubviews() {
    super.layoutSubviews()
    NSObject.cancelPreviousPerformRequests(withTarget: self, selector: #selector(rapporter), object: nil)
    perform(#selector(rapporter), with: nil, afterDelay: UIAccessibility.isReduceMotionEnabled ? 0 : 0.12)
  }
  @objc private func rapporter() { endre?(bounds.width) }
}
