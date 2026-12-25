import ExpoModulesCore
import UIKit

public class PakkerTabsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PakkerTabs")
    View(PakkerTabsView.self) {
      Events("onSelect")
      Prop("selected") { (view, index: Int) in
        if (0..<3).contains(index) { view.tabs.selectedIndex = index }
      }
      Prop("unread") { (view, count: Int) in
        view.tabs.viewControllers?[1].tabBarItem.badgeValue = count > 0 ? String(count) : nil
      }
      Prop("dark") { (view, dark: Bool) in
        view.overrideUserInterfaceStyle = dark ? .dark : .light
        view.tabs.tabBar.tintColor = dark ? view.lime : .systemBlue
      }
    }
  }
}

final class PakkerTabsView: ExpoView, UITabBarControllerDelegate {
  let tabs = UITabBarController()
  let onSelect = EventDispatcher()
  let lime = UIColor(red: 0.81, green: 1, blue: 0.22, alpha: 1)
  private let add = UIButton(type: .system)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    if #available(iOS 26.0, *) {
      tabs.mode = .tabBar
      tabs.traitOverrides.horizontalSizeClass = .compact
      tabs.viewControllers = [("Pakker","shippingbox"), ("Varsler","bell"), ("Arkiv","archivebox")].map { name, icon in
        let screen = UIViewController()
        screen.view.backgroundColor = .clear
        screen.tabBarItem = UITabBarItem(title: name, image: UIImage(systemName: icon), selectedImage: UIImage(systemName: icon + ".fill"))
        return screen
      }
      tabs.view.backgroundColor = .clear
      tabs.delegate = self
      addSubview(tabs.view)
      var config = UIButton.Configuration.prominentGlass()
      config.cornerStyle = .capsule
      config.baseBackgroundColor = lime
      config.baseForegroundColor = .black
      config.image = UIImage(systemName: "plus", withConfiguration: UIImage.SymbolConfiguration(pointSize: 23, weight: .medium))
      add.configuration = config
      add.accessibilityLabel = "Legg til pakke"
      add.addAction(UIAction { [weak self] _ in self?.onSelect(["index": 3]) }, for: .touchUpInside)
      addSubview(add)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      tabs.willMove(toParent: nil)
      tabs.removeFromParent()
    } else if tabs.parent == nil {
      var responder: UIResponder? = next
      while let current = responder {
        if let parent = current as? UIViewController {
          parent.addChild(tabs)
          tabs.didMove(toParent: parent)
          break
        }
        responder = current.next
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    tabs.view.frame = CGRect(x: 0, y: 0, width: max(0, bounds.width - 66), height: bounds.height)
    // Match the floating bar's visible 62 pt capsule above the home indicator.
    let diameter: CGFloat = 62
    let inset = max(12, safeAreaInsets.bottom - 13)
    add.frame = CGRect(x: bounds.width - diameter - 22, y: bounds.height - inset - diameter, width: diameter, height: diameter)
  }

  func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
    onSelect(["index": tabBarController.selectedIndex])
  }
}
