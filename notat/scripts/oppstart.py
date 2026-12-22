"""Match systemets første flate med vektoranimasjonen i index.html."""
from pathlib import Path
import json


def oppstart(root, plattform):
    if plattform == 'android':
        res = Path(root) / 'android/app/src/main/res'
        for folder, color in [('values','#FFFFFF'), ('values-night','#0C0C0E')]:
            dest = res / folder / 'skjold_start.xml'
            dest.parent.mkdir(exist_ok=True)
            dest.write_text(f'<resources><color name="skjold_start">{color}</color></resources>')
        style = res / 'values/styles.xml'
        xml = style.read_text()
        if '@color/skjold_start' not in xml:
            old = '<item name="android:background">@drawable/splash</item>'
            if old not in xml:
                raise ValueError('Ukjent Android-oppstartsmal')
            style.write_text(xml.replace(old, '''<item name="android:windowBackground">@color/skjold_start</item>
        <item name="windowSplashScreenBackground">@color/skjold_start</item>
        <item name="windowSplashScreenAnimatedIcon">@android:color/transparent</item>''')
                .replace('<item name="android:background">@null</item>',
                         '<item name="android:windowBackground">@color/skjold_start</item>'))
        return
    app = Path(root) / 'ios/App/App'
    colors = app / 'Assets.xcassets/SkjoldStart.colorset'
    colors.mkdir(exist_ok=True)
    entries = []
    for mode, rgb in [('light', ('FF','FF','FF')), ('dark', ('0C','0C','0E'))]:
        parts = {k:'0x'+v for k,v in zip(('red','green','blue'),rgb)}
        entry = {'idiom':'universal','color':{'color-space':'srgb','components':dict(parts,alpha='1.000')}}
        if mode == 'dark':
            entry['appearances'] = [{'appearance':'luminosity','value':'dark'}]
        entries.append(entry)
    (colors / 'Contents.json').write_text(json.dumps({'colors':entries,'info':{'author':'xcode','version':1}}))
    path = app / 'Base.lproj/LaunchScreen.storyboard'
    xml = path.read_text()
    if 'SkjoldStart' not in xml:
        if 'image="Splash"' not in xml:
            raise ValueError('Ukjent iOS-oppstartsmal')
        body = xml[:xml.index('<resources>')].replace(' image="Splash"', '').replace(
            'systemColor="systemBackgroundColor"', 'name="SkjoldStart"')
        path.write_text(body + '''<resources>
        <namedColor name="SkjoldStart">
            <color red="1" green="1" blue="1" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>
        </namedColor>
    </resources>
</document>''')
