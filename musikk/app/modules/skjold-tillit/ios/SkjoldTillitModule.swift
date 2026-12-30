import ExpoModulesCore

public class SkjoldTillitModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SkjoldTillit")

    Function("sett") { (verter: [String], der: String, pin: String) -> Bool in
      guard let data = Data(base64Encoded: der) else {
        SkjoldTillit.fjern()
        return false
      }
      return SkjoldTillit.sett(verter: verter, der: data, pin: pin)
    }

    Function("fjern") { () -> Void in
      SkjoldTillit.fjern()
    }

    Function("avvist") { () -> Bool in
      return SkjoldTillit.avvist()
    }
  }
}
