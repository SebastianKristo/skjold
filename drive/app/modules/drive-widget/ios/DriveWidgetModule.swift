import ExpoModulesCore
import WidgetKit

public class DriveWidgetModule: Module {
    public func definition() -> ModuleDefinition {
        Name("DriveWidget")
        Function("save") { (json: String) in
            guard let group = UserDefaults(suiteName: "group.no.kristo.skjold.drive.widgets"),
                  group.string(forKey: "snapshot") != json else { return }
            group.set(json, forKey: "snapshot")
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
