#!/usr/bin/env python3
"""Gjør de genererte Capacitor-prosjektene (npx cap add) klare som Skjold Notat-apper.
Kjøres i CI etter `npx cap sync`. Trygt å kjøre flere ganger.

Android:
- http til egen server på hjemmenettet (usesCleartextTraffic), som før.
- skjoldnotat:// åpner appen igjen etter «Logg inn med Skjold» (server/collab.js).
- Vinduet krymper for tastaturet (adjustResize).
- Ikke kant-til-kant på Android 15: statuslinjen får appens farge (StatusBar i src/native.js),
  og navigasjonslinjen er mørk som appen.

iOS (iPhone og iPad):
- Kort navn under ikonet: «Notater» (Android får det fra appName i capacitor.config.json ved «cap add»).
- Norsk som utviklingsspråk, så systemets menyer og dialoger (kopier/lim inn, utskrift, deling) er på norsk.
- skjoldnotat:// som over.
- iPad: alle retninger og delt skjerm (UIRequiresFullScreen = false).
- iPhone: stående og liggende (ikke låst). Brettbare iPhone (iPhone Duo) bytter mellom smal og bred visning når den
  brettes ut; web-appen velger smal eller bred layout etter bredden (useWide i src/App.jsx), ikke etter enheten.
- Mac («Designed for iPad», Mac med Apple-chip): samme app. Vinduet kan endre størrelse, men ikke bli mindre enn
  det smale oppsettet trenger (sizeRestrictions i SceneDelegate). Når vinduet endrer størrelse, settes rammen til
  appvisningen på nytt (SkjoldBakgrunn.tilpass), ellers måler ikke WKWebView høyden igjen, og et grått bånd står nederst.
- http til egen server (NSAllowsArbitraryLoads), som før.
- Laveste iOS-versjon 15.0 i appen og alle tilleggene (Xcode 26 støtter ikke 14).
- Scener (UIScene): iOS 27 stopper apper uten scener ved oppstart. Capacitor-malen har ingen, så vi legger til en
  SceneDelegate i AppDelegate.swift og scenelisten i Info.plist. Lenker (skjoldnotat://) sendes videre til Capacitor.
- Bakgrunnen bak appvisningen (vinduet, visningskontrolleren og WKWebView) får appens grå/hvite bakgrunn, som følger
  lyst/mørkt tema. Ellers er det svart bak tastaturet, og de runde hjørnene på tastaturet får svarte flekker.
  Velger brukeren et annet tema enn systemet, setter src/native.js samme farge via Utskrift.bakgrunn.

Bruk: python3 scripts/native-app.py android|ios
"""
import os, plistlib, re, sys

SCHEME = 'skjoldnotat'
BG = '#191919'
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def android():
    mf = os.path.join(root, 'android/app/src/main/AndroidManifest.xml')
    s = open(mf).read()
    if 'usesCleartextTraffic' not in s:
        s = s.replace('<application', '<application android:usesCleartextTraffic="true"', 1)
    if 'windowSoftInputMode' not in s:
        s = s.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"', 1)
    if f'android:scheme="{SCHEME}"' not in s:
        filt = f'''
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="{SCHEME}" />
            </intent-filter>
'''
        # Rett etter hovedaktivitetens første intent-filter
        i = s.index('</intent-filter>', s.index('android:name=".MainActivity"')) + len('</intent-filter>')
        s = s[:i] + filt + s[i:]
    open(mf, 'w').write(s)

    res = os.path.join(root, 'android/app/src/main/res')
    st = os.path.join(res, 'values/styles.xml')
    s = open(st).read()
    m = re.search(r'(<style name="AppTheme.NoActionBar"[^>]*>)(.*?)(</style>)', s, re.S)
    body = m.group(2)
    if 'navigationBarColor' not in body:
        body = body.rstrip() + f'\n        <item name="android:navigationBarColor">{BG}</item>\n        <item name="android:statusBarColor">{BG}</item>\n    '
        s = s[:m.start(2)] + body + s[m.end(2):]
        open(st, 'w').write(s)
    # Android 15: samme tema, men uten tvungen kant-til-kant (ellers ligger appen under statuslinjen)
    v35 = os.path.join(res, 'values-v35')
    os.makedirs(v35, exist_ok=True)
    parent = re.search(r'parent="([^"]+)"', m.group(1)).group(1)
    open(os.path.join(v35, 'styles.xml'), 'w').write(f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="{parent}">{body.rstrip()}
        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>
    </style>
</resources>
''')


def ios():
    pl = os.path.join(root, 'ios/App/App/Info.plist')
    with open(pl, 'rb') as f:
        d = plistlib.load(f)
    d['CFBundleDevelopmentRegion'] = 'nb'
    d['CFBundleLocalizations'] = ['nb']
    d['CFBundleAllowMixedLocalizations'] = True
    # Kort navn under ikonet (som appName i capacitor.config.json). Appen heter fortsatt Skjold Notat i App Store og inne i appen.
    d['CFBundleDisplayName'] = 'Notater'
    d['UIRequiresFullScreen'] = False
    # Ingen låst retning (Apple: brettbare iPhone og iPad skal kunne rotere og endre størrelse)
    alle = ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']
    d['UISupportedInterfaceOrientations'] = alle
    d['UISupportedInterfaceOrientations~ipad'] = alle + ['UIInterfaceOrientationPortraitUpsideDown']
    d['NSAppTransportSecurity'] = {'NSAllowsArbitraryLoads': True}
    types = [t for t in d.get('CFBundleURLTypes', []) if SCHEME not in t.get('CFBundleURLSchemes', [])]
    types.append({'CFBundleURLName': 'no.kristo.skjold.notat', 'CFBundleURLSchemes': [SCHEME]})
    d['CFBundleURLTypes'] = types
    # Scener (se toppen): én scene med Main.storyboard (CAPBridgeViewController), i stedet for UIMainStoryboardFile.
    d.pop('UIMainStoryboardFile', None)
    d['UIApplicationSceneManifest'] = {
        'UIApplicationSupportsMultipleScenes': False,
        'UISceneConfigurations': {'UIWindowSceneSessionRoleApplication': [{
            'UISceneConfigurationName': 'Default Configuration',
            'UISceneDelegateClassName': 'SkjoldSceneDelegate',
            'UISceneStoryboardFile': 'Main',
        }]},
    }
    # Statuslinjen styres av appen (lys eller mørk tekst etter temaet)
    d['UIViewControllerBasedStatusBarAppearance'] = True
    with open(pl, 'wb') as f:
        plistlib.dump(d, f)
    ios_scene()
    ios_versjon()


SCENE_MERKE = '// Skjold Notat: scener (UIScene).'
SCENE = '''

// Skjold Notat: scener (UIScene). iOS 27 stopper apper uten scener ved oppstart (lagt til av scripts/native-app.py).
// Vinduet lages fra Main.storyboard (Info.plist → UIApplicationSceneManifest). Lenker og aktiviteter går videre til Capacitor,
// så «Logg inn med Skjold» (skjoldnotat://) virker som før.
@objc(SkjoldSceneDelegate)
class SkjoldSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // Appens bakgrunn bak tastaturet og under appvisningen (ellers svart i hjørnene ved tastaturet)
        SkjoldBakgrunn.mal(window)
        DispatchQueue.main.async { [weak self] in SkjoldBakgrunn.mal(self?.window) }
        // Mac («Designed for iPad»): vinduet kan dras større og mindre, men ikke smalere enn telefonoppsettet
        if ProcessInfo.processInfo.isiOSAppOnMac, let vindusscene = scene as? UIWindowScene {
            vindusscene.sizeRestrictions?.minimumSize = CGSize(width: 390, height: 560)
        }
        if let url = connectionOptions.urlContexts.first?.url { åpne(url) }
        if let aktivitet = connectionOptions.userActivities.first { fortsett(aktivitet) }
    }

    // Vinduet endret størrelse (Mac: brukeren drar i kanten; iPad: delt visning og Stage Manager).
    // WKWebView i iPad-appen på Mac måler ikke alltid høyden på nytt, og da står et grått bånd nederst.
    func windowScene(_ windowScene: UIWindowScene, didUpdate previousCoordinateSpace: UICoordinateSpace,
                     interfaceOrientation previousInterfaceOrientation: UIInterfaceOrientation,
                     traitCollection previousTraitCollection: UITraitCollection) {
        SkjoldBakgrunn.tilpass(window)
        DispatchQueue.main.async { [weak self] in SkjoldBakgrunn.tilpass(self?.window) }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for kontekst in URLContexts { åpne(kontekst.url) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) { fortsett(userActivity) }

    private func åpne(_ url: URL) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    private func fortsett(_ aktivitet: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: aktivitet, restorationHandler: { _ in })
    }
}

// Skjold Notat: bakgrunnen bak appvisningen. Appvisningen krymper ikke for tastaturet (Keyboard resize «none», se
// src/tastatur.js), men det som ligger bak (vinduet) synes rundt de runde hjørnene på tastaturet og når vinduet
// endrer størrelse (delt visning, Slide Over, Stage Manager). Oppstartsflaten: #0C0C0E ved oppstart i mørkt, hvit i lyst.
enum SkjoldBakgrunn {
    static let farge = UIColor { trekk in
        trekk.userInterfaceStyle == .dark ? UIColor(red: 0x0C / 255.0, green: 0x0C / 255.0, blue: 0x0E / 255.0, alpha: 1) : .white
    }

    static func mal(_ vindu: UIWindow?, _ farge: UIColor = SkjoldBakgrunn.farge) {
        guard let vindu = vindu else { return }
        vindu.backgroundColor = farge
        // viewIfLoaded: appvisningen lastes ikke for tidlig (kalles igjen når den er på plass)
        guard let visning = vindu.rootViewController?.viewIfLoaded else { return }
        visning.backgroundColor = farge
        if let web = finnWeb(visning) {
            web.backgroundColor = farge
            web.scrollView.backgroundColor = farge
            web.superview?.backgroundColor = farge
        }
    }

    // Appvisningen fyller hele vinduet. Rammen settes på nytt (med en liten endring først), så WebKit måler
    // høyden igjen. Så får web-appen en resize-hendelse, som for et vanlig nettleservindu.
    static func tilpass(_ vindu: UIWindow?) {
        guard let vindu = vindu, let visning = vindu.rootViewController?.viewIfLoaded, let web = finnWeb(visning) else { return }
        let mål = web === visning ? vindu.bounds : visning.bounds
        guard mål.width > 0, mål.height > 0 else { return }
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.frame = CGRect(x: mål.minX, y: mål.minY, width: mål.width, height: mål.height - 1)
        web.frame = mål
        web.setNeedsLayout()
        web.layoutIfNeeded()
        web.evaluateJavaScript("window.dispatchEvent(new Event('resize'))", completionHandler: nil)
    }

    private static func finnWeb(_ v: UIView) -> WKWebView? {
        if let w = v as? WKWebView { return w }
        for u in v.subviews { if let w = finnWeb(u) { return w } }
        return nil
    }
}
'''


def ios_scene():
    fil = os.path.join(root, 'ios/App/App/AppDelegate.swift')
    t = open(fil).read()
    # Eldre utgave av blokken (uten bakgrunnen) byttes ut, så skriptet kan kjøres på et ios/ som finnes fra før
    i = t.find(SCENE_MERKE)
    if i >= 0:
        t = t[:i]
    if 'import WebKit' not in t:
        t = t.replace('import UIKit', 'import UIKit\nimport WebKit', 1)
    open(fil, 'w').write(t.rstrip() + '\n' + SCENE)


IOS_MIN = '15.0'


def ios_versjon():
    # Appen selv
    pbx = os.path.join(root, 'ios/App/App.xcodeproj/project.pbxproj')
    if os.path.exists(pbx):
        t = open(pbx).read()
        t = re.sub(r'IPHONEOS_DEPLOYMENT_TARGET = [0-9.]+;', f'IPHONEOS_DEPLOYMENT_TARGET = {IOS_MIN};', t)
        open(pbx, 'w').write(t)
    # Tilleggene (CocoaPods): plattformen og hvert mål etter pod install
    pod = os.path.join(root, 'ios/App/Podfile')
    if os.path.exists(pod):
        t = open(pod).read()
        t = re.sub(r"platform :ios, '[0-9.]+'", f"platform :ios, '{IOS_MIN}'", t)
        if 'skjold-ios-min' not in t:
            hook = ("  # skjold-ios-min\n"
                    "  installer.pods_project.targets.each do |m|\n"
                    "    m.build_configurations.each do |c|\n"
                    f"      c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '{IOS_MIN}'\n"
                    "    end\n"
                    "  end\n")
            if 'post_install do |installer|' in t:
                t = t.replace('post_install do |installer|\n', 'post_install do |installer|\n' + hook, 1)
            else:
                t += '\npost_install do |installer|\n' + hook + 'end\n'
        open(pod, 'w').write(t)


if __name__ == '__main__':
    {'android': android, 'ios': ios}[sys.argv[1]]()
    if sys.argv[1] == "ios":
        import subprocess, shutil
        # Homebrew distribuerer xcodeproj i CocoaPods sitt eget Ruby-miljø.
        pod = os.path.realpath(shutil.which("pod") or "")
        gems = os.path.join(os.path.dirname(os.path.dirname(pod)), "libexec")
        env = os.environ.copy()
        ruby = "ruby"
        if os.path.isdir(os.path.join(gems, "gems")):
            env["GEM_HOME"] = gems
            brew_ruby = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(gems)))), "opt/ruby/bin/ruby")
            if os.path.isfile(brew_ruby):
                ruby = brew_ruby
        subprocess.run([ruby, os.path.join(root,"scripts/widget-ios.rb")], env=env, check=True)
    print('Klar:', sys.argv[1])
