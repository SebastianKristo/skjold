"""Koble det lokale Capacitor-prosjektet til Skjold-appenes delte domene."""
import plistlib
from pathlib import Path

prosjekt = Path("ios/App")
app = prosjekt / "App"
gruppe = "$(AppIdentifierPrefix)no.kristo.skjold.installasjon"
pl = app / "Info.plist"
info = plistlib.loads(pl.read_bytes())
info["SkjoldDomeneGruppe"] = gruppe
pl.write_bytes(plistlib.dumps(info))
rett = app / "App.entitlements"
obj = plistlib.loads(rett.read_bytes()) if rett.exists() else {}
grupper = obj.setdefault("keychain-access-groups", ["$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)"])
if gruppe not in grupper:
    grupper.append(gruppe)
rett.write_bytes(plistlib.dumps(obj))
pbx = prosjekt / "App.xcodeproj/project.pbxproj"
tekst = pbx.read_text()
if "CODE_SIGN_ENTITLEMENTS" not in tekst:
    assert tekst.count("PRODUCT_BUNDLE_IDENTIFIER = ") == 2
    pbx.write_text(tekst.replace("PRODUCT_BUNDLE_IDENTIFIER = ", "CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "))
else:
    assert tekst.count("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;") == 2
scene = app / "SceneDelegate.swift"
if scene.exists():
    scene.write_text(scene.read_text().replace("= CAPBridgeViewController()", "= SkjoldBridge()"))
    assert "SkjoldBridge()" in scene.read_text()
else:
    hoved = app / "Base.lproj/Main.storyboard"
    hoved.write_text(hoved.read_text().replace('customClass="CAPBridgeViewController" customModule="Capacitor"', 'customClass="SkjoldBridge"'))
    assert 'customClass="SkjoldBridge"' in hoved.read_text()
delegat = app / "AppDelegate.swift"
innhold = delegat.read_text().split("// MARK: SkjoldDomene")[0].rstrip()
delegat.write_text(innhold+"\n\n"+Path(__file__).with_name("SkjoldDomene.swift").read_text())
