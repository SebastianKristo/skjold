internal import Expo
import React
#if canImport(GoogleCast) && os(iOS)
import GoogleCast
#endif
import ReactAppDependencyProvider

@main
class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {
  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
#if canImport(GoogleCast) && os(iOS)
    // Chromecast (Google Cast). Ikke når iPad-appen kjører på en Mac: der finnes ikke Cast-støtten.
    if !ProcessInfo.processInfo.isiOSAppOnMac {
      // Krasjvern: glem Cast-økta fra forrige gang, så appen aldri prøver å gjenoppta den ved oppstart
      // (der krasjet den, og fortsatte å krasje ved hver oppstart).
      let defaults = UserDefaults.standard
      for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("GCK") || key.lowercased().contains("googlecast") || key.lowercased().contains("gck") {
        defaults.removeObject(forKey: key)
      }
      let criteria = GCKDiscoveryCriteria(applicationID: "CC1AD845") // Standard Media Receiver
      let options = GCKCastOptions(discoveryCriteria: criteria)
      options.startDiscoveryAfterFirstTapOnCastButton = true
      options.suspendSessionsWhenBackgrounded = false
      GCKCastContext.setSharedInstanceWith(options)
      GCKCastContext.sharedInstance().useDefaultExpandedMediaControls = false
    }
#endif
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    // The window is created and React Native is started by `SceneDelegate` under the
    // scene-based life cycle (required by the iOS 27 SDK).
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  // Extension point for config-plugins

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    // needed to return the correct URL for expo-dev-client.
    bridge.bundleURL ?? bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
