import AVKit
import MediaPlayer
import ExpoModulesCore
import WidgetKit
#if canImport(ShazamKit)
import ShazamKit
#endif

/// Systemets AirPlay-knapp (samme som i Apple Music): trykk viser AirPlay-, Bluetooth- og HomePod-enhetene.
public class KlangAirplayModule: Module {
  static var shazamAvailable: Bool {
    #if canImport(ShazamKit)
    if #available(iOS 17.0, *) { return true }
    #endif
    return false
  }
  // Behold samme velger i vinduet også når systemmenyen er åpen i flere sekunder.
  @MainActor private lazy var routePicker: AVRoutePickerView = {
    let picker = AVRoutePickerView(frame: .zero)
    picker.isHidden = true
    picker.prioritizesVideoDevices = false
    return picker
  }()
  private var volumeObservation: NSKeyValueObservation?
  /// Pågående ShazamKit-lytting (SHManagedSession, iOS 17+), så den kan avbrytes.
  private var shazamSession: AnyObject?
  /// Skjult systemvolum-glidebryter: den eneste offisielle måten å endre enhetens volum på (som Apple Music).
  /// Når den ligger i vinduet, vises heller ikke systemets eget volum-HUD mens du drar.
  private lazy var volumeView: MPVolumeView = {
    let v = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 10, height: 10))
    v.alpha = 0.0001
    v.isUserInteractionEnabled = false
    return v
  }()

  private func attachVolumeView() {
    guard volumeView.superview == nil else { return }
    let window = UIApplication.shared.connectedScenes
      .compactMap { ($0 as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow }) ?? ($0 as? UIWindowScene)?.windows.first }
      .first
    window?.addSubview(volumeView)
  }

  public func definition() -> ModuleDefinition {
    Name("KlangAirplay")

    Events("onSystemVolume")

    // Enhetens eget volum (iPad/iPhone), 0–1. Det er dette volumknappene på siden styrer.
    Function("getSystemVolume") { () -> Float in
      try? AVAudioSession.sharedInstance().setActive(true)
      return AVAudioSession.sharedInstance().outputVolume
    }

    AsyncFunction("setSystemVolume") { (value: Float) in
      self.attachVolumeView()
      guard let slider = self.volumeView.subviews.compactMap({ $0 as? UISlider }).first else { return }
      slider.value = max(0, min(1, value))
      slider.sendActions(for: .valueChanged)
    }.runOnQueue(.main)

    OnStartObserving {
      DispatchQueue.main.async { self.attachVolumeView() }
      self.volumeObservation = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new]) { [weak self] session, _ in
        self?.sendEvent("onSystemVolume", ["volume": session.outputVolume])
      }
    }

    OnStopObserving {
      self.volumeObservation?.invalidate()
      self.volumeObservation = nil
    }

    // iPad-appen kjører på en Mac (Apple Silicon): da bruker appen Mac-oppsettet med sidemeny.
    Constants([
      "isMac": ProcessInfo.processInfo.isiOSAppOnMac || ProcessInfo.processInfo.isMacCatalystApp, "shazamKit": KlangAirplayModule.shazamAvailable])

    // Apple Watch: status (paret, appen installert, hvor mange sanger klokka har) og synkronisering.
    OnCreate {
      WatchBridge.shared.start()
    }

    Function("watchStatus") { () -> [String: Any] in
      return WatchBridge.shared.status()
    }

    Function("watchSync") { (library: String, files: String) in
      WatchBridge.shared.sync(library: library, files: files)
    }

    // Widgetene (Hjem-skjerm, låseskjerm, Mac): appen legger det som spilles og «Hør på nytt» i den
    // delte App Group-lagringen, og ber WidgetKit tegne widgetene på nytt.
    Function("setWidgetData") { (json: String) in
      UserDefaults(suiteName: "group.no.kristo.skjold.musikk")?.set(json, forKey: "widget")
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
    }

    // «Hvilken sang er dette?» med Apples ShazamKit: lytter via mikrofonen til sangen er funnet (eller ikke).
    AsyncFunction("recognizeMusic") { () async throws -> [String: String]? in
      #if canImport(ShazamKit)
      if #available(iOS 17.0, *) {
        let session = SHManagedSession()
        self.shazamSession = session
        defer { session.cancel(); self.shazamSession = nil }
        let result = await session.result()
        switch result {
        case .match(let match):
          guard let item = match.mediaItems.first else { return nil }
          return [
            "title": item.title ?? "",
            "artist": item.artist ?? "",
            "cover": item.artworkURL?.absoluteString ?? "",
            "isrc": item.isrc ?? "",
            "appleMusicUrl": item.appleMusicURL?.absoluteString ?? "",
          ]
        case .noMatch:
          return nil
        case .error(let error, _):
          throw error
        @unknown default:
          return nil
        }
      }
      #endif
      throw NSError(domain: "KlangAirplay", code: 1, userInfo: [NSLocalizedDescriptionKey: "ShazamKit krever iOS 17"])
    }

    Function("cancelRecognize") {
      #if canImport(ShazamKit)
      if #available(iOS 17.0, *) {
        (self.shazamSession as? SHManagedSession)?.cancel()
      }
      #endif
      self.shazamSession = nil
    }

    // Åpne systemets AirPlay-velger fra en vanlig knapp/rad (Skjold Cast-menyen), uten egen AirPlay-knapp.
    Function("showAirPlayPicker") {
      DispatchQueue.main.async {
        let picker = self.routePicker
        let window = UIApplication.shared.connectedScenes
          .compactMap { ($0 as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow }) }
          .first
        guard let window else { return }
        if picker.superview !== window { window.addSubview(picker) }
        if let button = picker.subviews.compactMap({ $0 as? UIButton }).first {
          button.sendActions(for: .touchUpInside)
        }
      }
    }

    OnDestroy {
      DispatchQueue.main.async { self.routePicker.removeFromSuperview() }
    }

    View(KlangAirplayView.self) {
      Prop("tint") { (view: KlangAirplayView, color: UIColor?) in
        view.picker.tintColor = color ?? .white
      }
      Prop("activeTint") { (view: KlangAirplayView, color: UIColor?) in
        view.picker.activeTintColor = color ?? .systemBlue
      }
    }
  }
}

public class KlangAirplayView: ExpoView {
  let picker = AVRoutePickerView()

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    picker.prioritizesVideoDevices = false
    picker.backgroundColor = .clear
    addSubview(picker)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
  }
}
