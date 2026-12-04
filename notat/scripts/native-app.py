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
- Norsk som utviklingsspråk, så systemets menyer og dialoger (kopier/lim inn, utskrift, deling) er på norsk.
- skjoldnotat:// som over.
- iPad: alle retninger og delt skjerm (UIRequiresFullScreen = false).
- http til egen server (NSAllowsArbitraryLoads), som før.
- Laveste iOS-versjon 15.0 i appen og alle tilleggene (Xcode 26 støtter ikke 14).

Bruk: python3 scripts/native-app.py android|ios
"""
import os, plistlib, re, sys

SCHEME = 'skjoldnotat'
BG = '#0b0b0c'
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
    d['CFBundleDisplayName'] = 'Skjold Notat'
    d['UIRequiresFullScreen'] = False
    d['NSAppTransportSecurity'] = {'NSAllowsArbitraryLoads': True}
    types = [t for t in d.get('CFBundleURLTypes', []) if SCHEME not in t.get('CFBundleURLSchemes', [])]
    types.append({'CFBundleURLName': 'no.kristo.marg', 'CFBundleURLSchemes': [SCHEME]})
    d['CFBundleURLTypes'] = types
    # Statuslinjen styres av appen (lys eller mørk tekst etter temaet)
    d['UIViewControllerBasedStatusBarAppearance'] = True
    with open(pl, 'wb') as f:
        plistlib.dump(d, f)
    ios_versjon()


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
    print('Klar:', sys.argv[1])
