import WidgetKit
import ExpoModulesCore
import UIKit
import Network

private final class SkjoldAktivitet: UIActivity {
  override var activityType: UIActivity.ActivityType? { .init("no.kristo.bilder.skjolddeling") }
  override var activityTitle: String? { "Del med Skjold" }
  override var activityImage: UIImage? { UIImage(systemName: "person.2") }
  override func canPerform(withActivityItems activityItems: [Any]) -> Bool { true }
  override func perform() { activityDidFinish(true) }
}

/// «Del» i Skjold Bilder: systemets delingsark med selve filene (bilder og videoer i appens hurtigbuffer).
/// Med fil-adresser vises «Arkiver bilde/video», AirPlay, AirDrop, Meldinger og de andre appene, også for flere filer.
/// expo-sharing tar bare én fil, og Share i React Native bare én adresse.
public class SkjoldDelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SkjoldDel")
    AsyncFunction("widgetWrite") { (key:String, json:String) in
      guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:"group.no.kristo.skjold.bilder") else { return }
      for name in ["backup","photos"] where key=="clear" || key==name || (name=="photos" && key=="offline") {
        let file=dir.appendingPathComponent(name+".json")
        if key=="clear" {
          try? FileManager.default.removeItem(at:file)
        } else {
          var data=Data(json.utf8)
          if key=="offline", let old=try? Data(contentsOf:file), var obj=try? JSONSerialization.jsonObject(with:old) as? [String:Any] {
            obj["offline"]=true
            data=try JSONSerialization.data(withJSONObject:obj)
          }
          if (try? Data(contentsOf:file))==data { continue }
          try data.write(to:file,options:[.atomic,.completeFileProtection])
          var local=file
          var flags=URLResourceValues()
          flags.isExcludedFromBackup=true
          try? local.setResourceValues(flags)
        }
        WidgetCenter.shared.reloadTimelines(ofKind:name=="backup" ? "BilderBackup":"BilderAlbum")
      }
    }

    // Standardruten kan være mobil selv med fungerende Wi-Fi. Krev en
    // brukbar rute på Wi-Fi, ikke bare at grensesnittet finnes.
    AsyncFunction("harWifiRute") { (promise: Promise) in
      let monitor = NWPathMonitor(requiredInterfaceType: .wifi)
      let queue = DispatchQueue(label: "no.kristo.bilder.backup.wifi")
      monitor.pathUpdateHandler = { path in
        guard monitor.pathUpdateHandler != nil else { return }
        monitor.pathUpdateHandler = nil
        monitor.cancel()
        promise.resolve(path.status == .satisfied && path.usesInterfaceType(.wifi))
      }
      monitor.start(queue: queue)
      queue.asyncAfter(deadline: .now() + 3) {
        guard monitor.pathUpdateHandler != nil else { return }
        monitor.pathUpdateHandler = nil
        monitor.cancel()
        promise.resolve(false)
      }
    }

    // Expo kan returnere UNKNOWN når en VPN-tunnel ligger foran Wi-Fi.
    // Sjekk transporten på den aktive ruten, aldri bare om Wi-Fi er slått på.
    AsyncFunction("nettTransport") { (promise: Promise) in
      let monitor = NWPathMonitor()
      let queue = DispatchQueue(label: "no.kristo.bilder.nett")
      monitor.pathUpdateHandler = { path in
        guard monitor.pathUpdateHandler != nil else { return }
        monitor.pathUpdateHandler = nil
        monitor.cancel()
        if path.status != .satisfied { promise.resolve("NONE") }
        else if path.usesInterfaceType(.wifi) { promise.resolve("WIFI") }
        else if path.usesInterfaceType(.wiredEthernet) { promise.resolve("ETHERNET") }
        else if path.usesInterfaceType(.cellular) { promise.resolve("CELLULAR") }
        else { promise.resolve("UNKNOWN") }
      }
      monitor.start(queue: queue)
      queue.asyncAfter(deadline: .now() + 3) {
        guard monitor.pathUpdateHandler != nil else { return }
        monitor.pathUpdateHandler = nil
        monitor.cancel()
        promise.resolve("UNKNOWN")
      }
    }

    // typer brukes på Android. Her leser delingsarket typen ut fra endelsen, som appen alltid setter riktig.
    AsyncFunction("delFiler") { (stier: [URL], typer: [String], tittel: String?, promise: Promise) in
      let filer = stier.filter { $0.isFileURL && FileManager.default.fileExists(atPath: $0.path) }
      guard !filer.isEmpty else {
        promise.reject("E_INGEN_FILER", "Fant ingen filer å dele.")
        return
      }
      guard let vindu = self.appContext?.utilities?.currentViewController() else {
        promise.reject("E_INGEN_VISNING", "Fant ikke vinduet delingsarket skal vises i.")
        return
      }
      let ark = UIActivityViewController(activityItems: filer, applicationActivities: [SkjoldAktivitet()])
      if let tittel { ark.title = tittel }
      // Kalles når arket lukkes (og kan kalles mer enn én gang): løs løftet bare første gang.
      var ferdig = false
      ark.completionWithItemsHandler = { aktivitet, fullfort, _, _ in
        if ferdig { return }
        ferdig = true
        promise.resolve(["fullfort": fullfort, "aktivitet": aktivitet?.rawValue ?? ""])
      }
      // iPad og Mac: arket er en popover og trenger et ankerpunkt (nederst på midten, uten pil).
      if let pop = ark.popoverPresentationController {
        let b = vindu.view.bounds
        pop.sourceView = vindu.view
        pop.sourceRect = CGRect(x: b.midX, y: b.maxY - 80, width: 1, height: 1)
        pop.permittedArrowDirections = []
      }
      vindu.present(ark, animated: true)
    }
    .runOnQueue(.main)
  }
}
