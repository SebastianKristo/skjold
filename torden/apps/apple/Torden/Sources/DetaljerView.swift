import SwiftUI

/* ---------------- Skjold Torden: Detaljer ---------------- */
// Kort i rutenett: føles som, skydekke, nedbør, luftfuktighet, lufttrykk, vind med kompass, månen, sola, UV,
// luftkvalitet, nordlys og en kort oppsummering av uka. Alt kommer fra Torden-serveren, unntatt månefasen (regnes ut her).

struct DetaljerView: View {
    @Environment(TordenStore.self) private var store

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(store.sted.navn).font(S.sora(15)).foregroundStyle(T.dempet)
            ForholdRutenett(alt: true)
            KrediteringLinje(kilder: ["met", "noaa"])
        }
        .task { await store.hentForhold() }
    }
}

/// Kortene i rutenett (to i bredden på telefon): føles som, mot i går (når det finnes målinger), nedbør, skydekke,
/// luftfuktighet, lufttrykk, vind med kompass, månefasen, soloppgang med kurve og UV-indeks. Med `alt` også
/// luftkvalitet, nordlys og ukas vær.
struct ForholdRutenett: View {
    @Environment(TordenStore.self) private var store
    var alt = true

    var body: some View {
        if let v = store.vaer, let na = v.na {
            let kol = [GridItem(.adaptive(minimum: 150, maximum: 360), spacing: 14)]
            VStack(alignment: .leading, spacing: 14) {
                LazyVGrid(columns: kol, spacing: 14) {
                    folesSom(na)
                    if let m = motIGaar(v) { m }
                    nedbor(v)
                    skydekke(na)
                    fukt(na)
                    trykk(na)
                }
                vind(na)
                maane
                LazyVGrid(columns: kol, spacing: 14) {
                    sol(v.sol)
                    uv(na)
                    if alt { luft }
                }
                if alt {
                    nordlys
                    ukasVaer(v)
                }
            }
        }
    }

    // ── kortene ─────────────────────────────────────────────────────────────

    private func lite<Innhold: View>(_ symbol: String, _ tittel: String, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            KortEtikett(symbol: symbol, tekst: tittel)
            innhold()
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, minHeight: 170, alignment: .topLeading)
        .padding(20)
        .kort(radius: 28)
        .accessibilityElement(children: .combine)
    }

    private func stortTall(_ s: String, _ farge: Color = T.tekst) -> some View {
        Text(s).font(S.tall(46)).foregroundStyle(farge).lineLimit(1).minimumScaleFactor(0.6)
    }

    private func folesSom(_ na: Na) -> some View {
        let diff = (na.folesSom ?? 0) - (na.temp ?? 0)
        return lite("thermometer.medium", "Føles som") {
            stortTall(F.grad(na.folesSom), T.temp(na.folesSom))
            Text(abs(diff) < 1.5 ? "Omtrent som den faktiske temperaturen." : "Vinden gjør at det føles \(F.heltall(abs(diff)))° kaldere.")
                .font(S.sora(15)).foregroundStyle(T.tekst)
        }
    }

    /// «Mot i går»: dagens høyeste mot gårsdagens høyeste fra målestasjonen. Bare når det finnes målinger fra i går.
    private func motIGaar(_ v: Vaer) -> AnyView? {
        let naa = Date().timeIntervalSince1970 * 1000
        let iGaar = F.isoDato(naa - 864e5, tz: store.tz)
        let malt = (store.forhold?.observasjoner?.punkter ?? []).filter { F.isoDato($0.tid, tz: store.tz) == iGaar }.compactMap(\.temp)
        let iDag = v.dager?.first { $0.dato == F.iDag(tz: store.tz) }?.tmaks
        guard malt.count >= 3, let gaar = malt.max(), let dag = iDag else { return nil }
        let diff = dag - gaar
        let tekst = abs(diff) < 1 ? "Omtrent som i går" : diff < 0 ? "Kaldere enn i går" : "Varmere enn i går"
        return AnyView(lite("chart.line.uptrend.xyaxis", "Mot i går") {
            stortTall((diff > 0 ? "+" : diff < 0 ? "−" : "") + F.grad(abs(diff)))
            Text(tekst).font(S.sora(15, .semibold)).foregroundStyle(T.tekst)
            VStack(alignment: .leading, spacing: 2) {
                Text("I dag  H: \(F.grad(dag))")
                Text("I går  H: \(F.grad(gaar))")
            }
            .font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
        })
    }

    private func skydekke(_ na: Na) -> some View {
        let s = na.sky ?? 0
        let tekst = s < 15 ? "Klar himmel." : s < 50 ? "Litt skyer." : s < 85 ? "Delvis skyet." : "Overskyet."
        return lite("cloud", "Skydekke") {
            stortTall("\(F.heltall(na.sky)) %")
            Text(tekst).font(S.sora(15)).foregroundStyle(T.tekst)
        }
    }

    private func nedbor(_ v: Vaer) -> some View {
        let iDag = F.iDag(tz: store.tz)
        let sum = (v.timer?[iDag] ?? []).reduce(0.0) { $0 + ($1.nedbor ?? 0) }
        let neste = (v.dager ?? []).first { $0.dato > iDag && ($0.nedbor ?? 0) >= 0.2 }
        return lite("drop", "Nedbør") {
            stortTall("\(F.komma(sum)) mm")
            Text("I dag").font(S.sora(16, .semibold)).foregroundStyle(T.tekst)
            if let n = neste {
                (Text("Neste ventet er ") + Text("\(F.komma(n.nedbor)) mm").foregroundColor(T.regn) + Text(" \(F.dagNavn(n.dato, tz: store.tz).lowercased())."))
                    .font(S.sora(15)).foregroundStyle(T.tekst)
            } else {
                Text("Ingen nedbør av betydning de neste dagene.").font(S.sora(15)).foregroundStyle(T.tekst)
            }
        }
    }

    private func fukt(_ na: Na) -> some View {
        lite("humidity", "Luftfuktighet") {
            stortTall("\(F.heltall(na.fukt)) %")
            Text("Duggpunktet er \(F.grad(na.duggpunkt)) akkurat nå.").font(S.sora(15)).foregroundStyle(T.tekst)
        }
    }

    private func trykk(_ na: Na) -> some View {
        lite("gauge.with.dots.needle.50percent", "Lufttrykk") {
            TrykkMaler(trykk: na.trykk ?? 1013)
                .frame(maxWidth: .infinity)
                .frame(height: 112)
        }
    }

    private func uv(_ na: Na) -> some View {
        let u = store.forhold?.uv
        let verdi = u?.na ?? na.uv ?? 0
        return lite("sun.max", "UV-indeks") {
            stortTall(F.heltall(verdi))
            Text(u?.naNivaa ?? nivaa(verdi)).font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
            UVSkala(verdi: verdi).frame(height: 14)
            if let m = u?.maks {
                Text(m < 3 ? "Lave nivåer hele dagen." : "Høyest \(F.heltall(m)) kl. \(F.klokke(u?.maksTid, tz: store.tz)).")
                    .font(S.sora(14)).foregroundStyle(T.tekst)
            }
        }
    }

    private func nivaa(_ uv: Double) -> String {
        uv < 3 ? "Lav" : uv < 6 ? "Moderat" : uv < 8 ? "Høy" : uv < 11 ? "Svært høy" : "Ekstrem"
    }

    private func vind(_ na: Na) -> some View {
        HStack(alignment: .center, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                KortEtikett(symbol: "wind", tekst: "Vind").padding(.bottom, 14)
                rad("Vind", "\(F.komma(na.vind)) m/s")
                Divider().overlay(T.linje)
                rad("Kast", "\(F.komma(na.kast)) m/s")
                Divider().overlay(T.linje)
                rad("Retning", "\(F.heltall(na.retning))° \(F.retningBokstav(na.retning))")
                Text(na.vindNavn.map { "\($0) fra \(na.fra ?? F.retningOrd(na.retning))." } ?? "")
                    .font(S.sora(14)).foregroundStyle(T.dempet).padding(.top, 8)
            }
            Kompass(vind: na.vind, retning: na.retning).frame(width: 140, height: 140)
        }
        .padding(20)
        .kort(radius: 28)
        .accessibilityElement(children: .combine)
    }

    private func rad(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
            Spacer()
            Text(b).font(S.sora(17)).foregroundStyle(Color(hex: 0xB9CCFF)).monospacedDigit()
        }
        .padding(.vertical, 10)
    }

    private var maane: some View {
        let f = Maanefase()
        return HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                KortEtikett(symbol: "moonphase.waxing.crescent", tekst: f.navn).padding(.bottom, 14)
                rad("Belyst", "\(Int((f.belyst * 100).rounded())) %")
                Divider().overlay(T.linje)
                rad("Neste fullmåne", f.dagerTilFull == 0 ? "i dag" : "\(f.dagerTilFull) dager")
                Divider().overlay(T.linje)
                rad("Neste nymåne", f.dagerTilNy == 0 ? "i dag" : "\(f.dagerTilNy) dager")
            }
            MaaneTegning(fase: f, storrelse: 120)
        }
        .padding(20)
        .kort(radius: 28)
        .accessibilityElement(children: .combine)
    }

    private func sol(_ s: Sol?) -> some View {
        lite("sunrise", s?.tilstand == "mørketid" ? "Mørketid" : s?.tilstand == "midnattssol" ? "Midnattssol" : "Soloppgang") {
            Text(F.klokke(s?.opp, tz: store.tz)).font(S.tall(40)).foregroundStyle(T.gullLys)
            SolBue(sol: s).frame(height: 56)
            Text("Solnedgang \(F.klokke(s?.ned, tz: store.tz))").font(S.sora(15, .semibold)).foregroundStyle(T.tekst)
        }
    }

    private var luft: some View {
        let l = store.forhold?.luft
        return lite("aqi.medium", "Luftkvalitet") {
            if let n = l?.na {
                stortTall(n.nivaa ?? "–")
                Text("PM2,5 \(F.komma(n.pm25)) · PM10 \(F.komma(n.pm10)) · NO₂ \(F.komma(n.no2)) µg/m³").font(S.sora(13)).foregroundStyle(T.tekst)
                if let s = l?.stasjon { Text(s).font(S.sora(12)).foregroundStyle(T.dempet) }
            } else {
                Text(store.forhold == nil ? "Henter …" : "Luftkvalitet finnes bare for steder i Norge.").font(S.sora(15)).foregroundStyle(T.tekst)
            }
        }
    }

    @ViewBuilder
    private var nordlys: some View {
        if let n = store.forhold?.nordlys {
            VStack(alignment: .leading, spacing: 10) {
                KortEtikett(symbol: "sparkles", tekst: "Nordlys")
                if let b = n.beste {
                    Text("Best sjanse: \(b.sjanse ?? "–")").font(S.sora(20, .semibold)).foregroundStyle(T.tekst)
                    Text("Kp \(F.komma(b.kp)) kl. \(F.klokke(b.tid, tz: store.tz)) \(F.dagNavn(F.isoDato(b.tid, tz: store.tz), tz: store.tz).lowercased()). Her trengs omtrent Kp \(F.komma(n.krav)) og mørk, klar himmel.")
                        .font(S.sora(15)).foregroundStyle(T.dempet)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(20)
            .kort(radius: 28)
        }
    }

    private func ukasVaer(_ v: Vaer) -> some View {
        let dager = Array((v.dager ?? []).prefix(7))
        let snitt = dager.compactMap { d -> Double? in
            guard let a = d.tmin, let b = d.tmaks else { return nil }
            return (a + b) / 2
        }
        let middel = snitt.isEmpty ? nil : snitt.reduce(0, +) / Double(snitt.count)
        let vate = dager.filter { ($0.nedbor ?? 0) >= 1 }
        let fin = dager.min { a, b in
            let pa = (a.nedbor ?? 0) * 3 - (a.tmaks ?? 0), pb = (b.nedbor ?? 0) * 3 - (b.tmaks ?? 0)
            return pa < pb
        }
        var tekst = "Snittet de neste sju dagene ligger rundt \(F.grad(middel))."
        if vate.isEmpty { tekst += " Det ser stort sett tørt ut." }
        else if vate.count >= 5 { tekst += " Nedbør de fleste dagene." }
        else { tekst += " Nedbør " + vate.map { F.dagNavn($0.dato, tz: store.tz).lowercased() }.joined(separator: ", ") + "." }
        if let fin { tekst += " \(F.dagNavn(fin.dato, tz: store.tz)) ser finest ut." }
        return VStack(alignment: .leading, spacing: 10) {
            KortEtikett(symbol: "sparkle", tekst: "Ukas vær")
            Text(tekst).font(S.sora(18)).foregroundStyle(T.tekst).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .kort(radius: 28)
    }
}

/// Lufttrykket som en måler med streker fra lavt (970) til høyt (1050).
struct TrykkMaler: View {
    let trykk: Double

    var body: some View {
        ZStack {
            Canvas { c, str in
                let r = min(str.width, str.height * 1.6) / 2 - 4
                let m = CGPoint(x: str.width / 2, y: str.height * 0.58)
                let andel = min(max((trykk - 970) / 80, 0), 1)
                for i in 0...30 {
                    let f = Double(i) / 30
                    let a = Angle.degrees(150 + f * 240).radians
                    let lang = abs(f - andel) < 0.02
                    var p = Path()
                    p.move(to: CGPoint(x: m.x + cos(a) * (r - (lang ? 14 : 8)), y: m.y + sin(a) * (r - (lang ? 14 : 8))))
                    p.addLine(to: CGPoint(x: m.x + cos(a) * r, y: m.y + sin(a) * r))
                    c.stroke(p, with: .color(lang ? .white : .white.opacity(0.4)), style: StrokeStyle(lineWidth: lang ? 3 : 1.6, lineCap: .round))
                }
            }
            VStack(spacing: 0) {
                Text(F.heltall(trykk)).font(S.tall(26)).foregroundStyle(T.tekst)
                Text("hPa").font(S.sora(12)).foregroundStyle(T.dempet)
            }
            .offset(y: 6)
            HStack {
                Text("Lavt"); Spacer(); Text("Høyt")
            }
            .font(S.sora(11)).foregroundStyle(T.dempet)
            .padding(.horizontal, 22)
            .frame(maxHeight: .infinity, alignment: .bottom)
        }
        .accessibilityLabel("Lufttrykk \(F.heltall(trykk)) hektopascal")
    }
}

/// Kompasset: ring med streker, N Ø S V og pilen dit vinden blåser.
struct Kompass: View {
    let vind: Double?
    let retning: Double?

    var body: some View {
        ZStack {
            Canvas { c, str in
                let r = min(str.width, str.height) / 2 - 2
                let m = CGPoint(x: str.width / 2, y: str.height / 2)
                for i in 0..<72 {
                    let a = Angle.degrees(Double(i) * 5 - 90).radians
                    let l: CGFloat = i % 18 == 0 ? 9 : i % 2 == 0 ? 6 : 4
                    var p = Path()
                    p.move(to: CGPoint(x: m.x + cos(a) * (r - l), y: m.y + sin(a) * (r - l)))
                    p.addLine(to: CGPoint(x: m.x + cos(a) * r, y: m.y + sin(a) * r))
                    c.stroke(p, with: .color(.white.opacity(i % 18 == 0 ? 0.8 : 0.35)), lineWidth: 1.2)
                }
            }
            ForEach(Array(["N", "Ø", "S", "V"].enumerated()), id: \.offset) { i, b in
                Text(b).font(S.sora(13, .semibold)).foregroundStyle(T.tekst)
                    .offset(x: [0, 52, 0, -52][i], y: [-52, 0, 52, 0][i])
            }
            if let r = retning {
                Image(systemName: "arrow.down")
                    .font(.system(size: 34, weight: .light))
                    .foregroundStyle(T.tekst)
                    .offset(y: 30)
                    .rotationEffect(.degrees(r))
                Capsule().fill(T.tekst).frame(width: 2.5, height: 24).offset(y: -34).rotationEffect(.degrees(r))
            }
            VStack(spacing: 0) {
                Text(F.komma(vind)).font(S.sora(20, .semibold)).foregroundStyle(T.tekst)
                Text("m/s").font(S.sora(10)).foregroundStyle(T.dempet)
            }
            .frame(width: 58, height: 58)
            .background(Color.white.opacity(0.12), in: Circle())
        }
        .accessibilityHidden(true)
    }
}

/// UV-skalaen: grønt til lilla med en prikk der verdien er.
struct UVSkala: View {
    let verdi: Double
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(LinearGradient(colors: [Color(hex: 0x4FC58A), Color(hex: 0xF2CF4B), Color(hex: 0xF2954B), Color(hex: 0xFF6B5E), Color(hex: 0xA88CFF)],
                                         startPoint: .leading, endPoint: .trailing))
                    .frame(height: 6)
                Circle().fill(.white).frame(width: 14, height: 14)
                    .overlay(Circle().stroke(T.bunn, lineWidth: 2))
                    .offset(x: min(max(0, verdi / 11), 1) * (g.size.width - 14))
            }
            .frame(maxHeight: .infinity)
        }
    }
}

/// Sola over horisonten: en bue fra soloppgang til solnedgang, med prikken der sola er nå.
struct SolBue: View {
    let sol: Sol?
    var body: some View {
        Canvas { c, str in
            let w = str.width, h = str.height
            let horisont = h * 0.72
            var linje = Path()
            linje.move(to: CGPoint(x: 0, y: horisont)); linje.addLine(to: CGPoint(x: w, y: horisont))
            c.stroke(linje, with: .color(.white.opacity(0.25)), lineWidth: 1)
            var bue = Path()
            for i in 0...60 {
                let f = Double(i) / 60
                let y = horisont - sin(f * .pi) * (h * 0.66) + (1 - sin(f * .pi)) * h * 0.18
                let p = CGPoint(x: f * w, y: y)
                if i == 0 { bue.move(to: p) } else { bue.addLine(to: p) }
            }
            c.stroke(bue, with: .color(.white.opacity(0.85)), lineWidth: 2)
            if let opp = sol?.opp, let ned = sol?.ned, ned > opp {
                let naa = Date().timeIntervalSince1970 * 1000
                let f = min(max((naa - opp) / (ned - opp), 0), 1)
                let y = horisont - sin(f * .pi) * (h * 0.66) + (1 - sin(f * .pi)) * h * 0.18
                c.fill(Path(ellipseIn: CGRect(x: f * w - 6, y: y - 6, width: 12, height: 12)), with: .color(.white))
            }
        }
        .accessibilityHidden(true)
    }
}
