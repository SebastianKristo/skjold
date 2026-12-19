import Foundation
import UIKit
import WebKit
import Capacitor

// Ekte Liquid Glass (iOS 26) på de faste knappene i Skjold Notat for iPhone og iPad.
// CSS kan ikke lage systemets glass i en WKWebView. Derfor sender web-appen (src/glass.js) hvor knappene står og
// hva de viser, og her tegnes de som systemets glassknapper i et eget lag over appvisningen.
// Trykk sendes tilbake som hendelsen «trykk» med id-en til knappen; web-appen kjører samme handling som før.
// Laget slipper alle andre trykk gjennom til appvisningen.
// Eldre iOS, eller bygget med eldre Xcode: tilgjengelig() svarer aktiv = false, og appen viser CSS-knappene som før.
@objc(GlassPlugin)
public class GlassPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GlassPlugin"
    public let jsName = "SkjoldGlass"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "tilgjengelig", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vis", returnType: CAPPluginReturnPromise)
    ]

    private var lag: UIView?

    static var støttes: Bool {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }

    /// {aktiv: true} når glassknappene kan brukes (iOS 26 og nyere).
    @objc func tilgjengelig(_ call: CAPPluginCall) {
        call.resolve(["aktiv": Self.støttes])
    }

    /// Viser akkurat disse knappene (de andre fjernes). {knapper: [...], morkt: true}. Tom liste skjuler alt.
    /// Hver knapp: id, x, y, b, h (punkter i appvisningen), gruppe, valgt, prikk og deler.
    /// En del er én trykkflate i knappen: id, symbol (SF Symbol), tekst, bilde (data-URL, PNG i 3x), etikett, dempet, fet, venstre,
    /// farge (#rrggbb).
    @objc func vis(_ call: CAPPluginCall) {
        let knapper = (call.getArray("knapper") ?? []).compactMap { $0 as? JSObject }.compactMap { GlassKnapp($0) }
        let mørkt = call.getBool("morkt") ?? true
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            #if compiler(>=6.2)
            if #available(iOS 26.0, *), let web = self.bridge?.webView {
                let lag = (self.lag as? GlassLag) ?? self.lagNytt(i: web)
                lag.oppdater(knapper, mørkt: mørkt)
                call.resolve(["vist": knapper.count])
                return
            }
            #endif
            call.resolve(["vist": 0])
        }
    }

    #if compiler(>=6.2)
    @available(iOS 26.0, *)
    private func lagNytt(i web: WKWebView) -> GlassLag {
        let lag = GlassLag(frame: web.bounds)
        lag.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        lag.trykk = { [weak self] id in self?.notifyListeners("trykk", data: ["id": id]) }
        web.addSubview(lag)
        self.lag = lag
        return lag
    }
    #endif
}

// ---------- Det web-appen sender ----------

struct GlassDel: Equatable {
    let id: String
    let symbol: String?
    let tekst: String?
    let bilde: String?
    let etikett: String?
    let dempet: Bool
    let fet: Bool
    let venstre: Bool
    /// Fargen på ikonet og teksten (#rrggbb), for eksempel gull på Sett inn og Kommentarer i skrivesiden.
    let farge: String?
}

struct GlassKnapp {
    let id: String
    let ramme: CGRect
    let gruppe: String
    let valgt: Bool
    let prikk: Bool
    let deler: [GlassDel]

    init?(_ o: JSObject) {
        guard let id = o["id"] as? String else { return nil }
        let b = Self.tall(o["b"]), h = Self.tall(o["h"])
        guard b > 0, h > 0 else { return nil }
        self.id = id
        ramme = CGRect(x: Self.tall(o["x"]), y: Self.tall(o["y"]), width: b, height: h)
        gruppe = o["gruppe"] as? String ?? "standard"
        valgt = o["valgt"] as? Bool ?? false
        prikk = o["prikk"] as? Bool ?? false
        let liste = (o["deler"] as? JSArray ?? []).compactMap { $0 as? JSObject }
        deler = liste.map { d in
            GlassDel(id: d["id"] as? String ?? id,
                     symbol: d["symbol"] as? String,
                     tekst: d["tekst"] as? String,
                     bilde: d["bilde"] as? String,
                     etikett: d["etikett"] as? String,
                     dempet: d["dempet"] as? Bool ?? false,
                     fet: d["fet"] as? Bool ?? false,
                     venstre: d["venstre"] as? Bool ?? false,
                     farge: d["farge"] as? String)
        }
        guard !deler.isEmpty else { return nil }
    }

    private static func tall(_ v: JSValue?) -> CGFloat {
        if let n = v as? NSNumber { return CGFloat(n.doubleValue) }
        return 0
    }
}

// ---------- Glasset (iOS 26) ----------

#if compiler(>=6.2)

/// Laget over appvisningen. Knapper i samme gruppe ligger i én UIGlassContainerEffect, så de smelter sammen
/// som i systemets verktøylinjer. Alt som ikke er en knapp slipper trykk gjennom til appvisningen.
@available(iOS 26.0, *)
final class GlassLag: UIView {
    var trykk: ((String) -> Void)?
    private var grupper: [String: UIVisualEffectView] = [:]
    private var visninger: [String: GlassVisning] = [:]

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) brukes ikke") }

    /// Bredden da web-appen sist sendte knappene.
    private var målbredde: CGFloat = 0

    /// Vinduet ble bredere eller smalere (rotasjon, iPhone Duo brettet ut eller sammen, delt skjerm på iPad,
    /// Mac-vinduet dratt). Da står knappene på gamle plasser til web-appen måler på nytt (resize i src/glass.js).
    /// Skjul dem så lenge, i stedet for å la dem henge over feil sted. Høyden alene (tastaturet) endrer ingenting.
    override func layoutSubviews() {
        super.layoutSubviews()
        if målbredde > 0 && abs(bounds.width - målbredde) > 0.5 {
            for v in visninger.values { v.alpha = 0 }
        }
    }

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let treff = super.hitTest(point, with: event)
        var v = treff
        while let u = v, u !== self {
            if u is UIControl { return treff }
            v = u.superview
        }
        return nil
    }

    func oppdater(_ knapper: [GlassKnapp], mørkt: Bool) {
        overrideUserInterfaceStyle = mørkt ? .dark : .light
        if let forelder = superview {
            frame = forelder.bounds
            forelder.bringSubviewToFront(self)
        }
        let ider = Set(knapper.map { $0.id })
        for (id, v) in visninger where !ider.contains(id) {
            v.removeFromSuperview()
            visninger[id] = nil
        }
        for k in knapper {
            let gruppe = grupper[k.gruppe] ?? lagGruppe(k.gruppe)
            let ny = visninger[k.id] == nil
            let v = visninger[k.id] ?? GlassVisning()
            if v.superview !== gruppe.contentView { gruppe.contentView.addSubview(v) }
            visninger[k.id] = v
            v.trykk = { [weak self] id in self?.trykk?(id) }
            // En knapp som kommer til (side åpnet, tastatur borte, meny lukket) tones inn, så den ikke dukker opp brått
            v.vis(k, tonInn: ny)
            if v.alpha < 1 {
                UIView.animate(withDuration: 0.15, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) { v.alpha = 1 }
            }
        }
        målbredde = bounds.width
        for (navn, g) in grupper where g.contentView.subviews.isEmpty {
            g.removeFromSuperview()
            grupper[navn] = nil
        }
    }

    private func lagGruppe(_ navn: String) -> UIVisualEffectView {
        let effekt = UIGlassContainerEffect()
        effekt.spacing = 6
        let g = UIVisualEffectView(effect: effekt)
        g.frame = bounds
        g.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(g)
        grupper[navn] = g
        return g
    }
}

/// Én glassknapp: sirkel eller kapsel (kapselformen gir sirkel når bredde = høyde), med én eller flere trykkflater.
@available(iOS 26.0, *)
final class GlassVisning: UIVisualEffectView {
    var trykk: ((String) -> Void)?
    private let rad = UIStackView()
    private let prikk = UIView()
    private var sisteDeler: [GlassDel] = []
    private var sisteValgt: Bool?

    init() {
        super.init(effect: nil)
        cornerConfiguration = .capsule()
        rad.axis = .horizontal
        rad.distribution = .fillEqually
        rad.alignment = .fill
        rad.frame = contentView.bounds
        rad.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        contentView.addSubview(rad)
        // Rød prikk (uleste i innboksen), samme plass som i web-knappen
        prikk.backgroundColor = UIColor(red: 0xeb / 255.0, green: 0x57 / 255.0, blue: 0x57 / 255.0, alpha: 1)
        prikk.layer.cornerRadius = 4
        prikk.isUserInteractionEnabled = false
        contentView.addSubview(prikk)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) brukes ikke") }

    func vis(_ k: GlassKnapp, tonInn: Bool = false) {
        frame = k.ramme
        prikk.isHidden = !k.prikk
        prikk.frame = CGRect(x: k.ramme.width - 21, y: 8, width: 8, height: 8)
        contentView.bringSubviewToFront(prikk)
        if k.deler == sisteDeler && k.valgt == sisteValgt { return }
        sisteDeler = k.deler
        sisteValgt = k.valgt
        let glass = UIGlassEffect()
        glass.isInteractive = true
        if k.valgt {
            glass.tintColor = UIColor { trekk in
                trekk.userInterfaceStyle == .dark ? UIColor(white: 1, alpha: 0.12) : UIColor(white: 0, alpha: 0.06)
            }
        }
        rad.arrangedSubviews.forEach { $0.removeFromSuperview() }
        let symbolstørrelse: CGFloat = (k.gruppe == "side" || k.gruppe == "skriv") ? 17 : 19
        for d in k.deler { rad.addArrangedSubview(knapp(d, symbolstørrelse: symbolstørrelse)) }
        if tonInn {
            // Glasset materialiserer seg når effekten settes i en animasjon (iOS 26); innholdet tones inn samtidig
            effect = nil
            rad.alpha = 0
            prikk.alpha = 0
            UIView.animate(withDuration: 0.2, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
                self.effect = glass
                self.rad.alpha = 1
                self.prikk.alpha = 1
            }
        } else {
            effect = glass
        }
    }

    private func knapp(_ d: GlassDel, symbolstørrelse: CGFloat) -> UIButton {
        var c = UIButton.Configuration.plain()
        c.baseForegroundColor = d.dempet ? .secondaryLabel : (d.farge.flatMap(Self.farge) ?? .label)
        c.imagePadding = 10
        c.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: d.venstre ? 8 : 0, bottom: 0, trailing: d.venstre ? 12 : 0)
        if let data = d.bilde, let bilde = Self.bilde(data) {
            c.image = bilde.withRenderingMode(.alwaysOriginal)
        } else if let s = d.symbol {
            c.image = UIImage(systemName: s)
            c.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: symbolstørrelse, weight: .medium)
        }
        if let t = d.tekst, !t.isEmpty {
            let skrift = UIFont.systemFont(ofSize: 17, weight: d.fet ? .semibold : .regular)
            c.attributedTitle = AttributedString(t, attributes: AttributeContainer([.font: skrift]))
            c.titleLineBreakMode = .byTruncatingTail
        }
        let b = UIButton(configuration: c)
        b.contentHorizontalAlignment = d.venstre ? .leading : .center
        b.accessibilityLabel = d.etikett ?? d.tekst
        let id = d.id
        b.addAction(UIAction { [weak self] _ in
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            self?.trykk?(id)
        }, for: .touchUpInside)
        return b
    }

    /// #rrggbb til UIColor
    private static func farge(_ hex: String) -> UIColor? {
        var h = hex.trimmingCharacters(in: .whitespaces)
        if h.hasPrefix("#") { h.removeFirst() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        return UIColor(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }

    private static var bilder: [String: UIImage] = [:]

    /// data:image/png;base64,… i 3x (web-appen tegner bildet tre ganger så stort som knappen viser det)
    private static func bilde(_ url: String) -> UIImage? {
        if let b = bilder[url] { return b }
        guard let komma = url.firstIndex(of: ","),
              let data = Data(base64Encoded: String(url[url.index(after: komma)...])),
              let b = UIImage(data: data, scale: 3) else { return nil }
        if bilder.count > 8 { bilder.removeAll() }
        bilder[url] = b
        return b
    }
}

#endif
