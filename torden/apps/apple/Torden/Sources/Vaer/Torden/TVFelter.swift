import SwiftUI

/* ---------------- Skjold Torden: feltene i rutenettet på værsiden ----------------
   Vind (kompass), Måne (tegnet fase), Solnedgang (solbue), UV (fargestolpe), Føles som, Gjennomsnitt, Nedbør (siste og
   neste 24 t), Sikt, Fuktighet (duggpunkt) og Trykk (måler og trend). Hvert felt åpner sitt detaljark. */

struct TVFelter: View {
    let w: WeatherFull
    let apne: (String) -> Void

    var body: some View {
        let kolonner: [GridItem] = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
        VStack(spacing: 12) {
            knapp("vind") { TVVindFelt(w: w) }
            knapp("maane") { TVMaaneFelt(w: w) }
            LazyVGrid(columns: kolonner, spacing: 12) {
                knapp("sol") { TVSolFelt(w: w) }
                knapp("uv") { TVUvFelt(w: w) }
                knapp("foles") { TVFolesFelt(w: w) }
                knapp("snitt") { TVSnittFelt(w: w) }
                knapp("nedbor") { TVNedborFelt(w: w) }
                knapp("sikt") { TVSiktFelt(w: w) }
                knapp("fukt") { TVFuktFelt(w: w) }
                knapp("trykk") { TVTrykkFelt(w: w) }
            }
        }
    }

    private func knapp<Innhold: View>(_ nokkel: String, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        Button { apne(nokkel) } label: { innhold() }
            .buttonStyle(.plain)
    }
}

/// Et halvt felt (kvadratisk): tittel øverst, innhold under.
struct TVFelt<Innhold: View>: View {
    let ikon: String
    let tittel: String
    @ViewBuilder let innhold: () -> Innhold

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            TVKortTittel(ikon: ikon, tekst: tittel)
            innhold()
        }
        .padding(16)
        .frame(maxWidth: .infinity, minHeight: 168, maxHeight: .infinity, alignment: .topLeading)
        .tvKort()
        .contentShape(Rectangle())
    }
}

/// Stor verdi i et felt.
struct TVStorVerdi: View {
    let tekst: String
    var enhet: String? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(tekst).font(.system(size: 34, weight: .medium))
            if let enhet { Text(enhet).font(.system(size: 22, weight: .medium)) }
        }
        .lineLimit(1).minimumScaleFactor(0.6)
    }
}

/// Teksten nederst i et felt.
struct TVFeltTekst: View {
    let tekst: String

    var body: some View {
        Text(tekst).font(.system(size: 15, weight: .medium)).fixedSize(horizontal: false, vertical: true)
    }
}

/* ---------- Vind ---------- */

struct TVVindFelt: View {
    let w: WeatherFull

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            TVKortTittel(ikon: "wind", tekst: "Vind")
            HStack(spacing: 16) {
                VStack(spacing: 0) {
                    rad("Vind", TVF.vind(w.wind) + " " + TVF.vindEnhet)
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Vindkast", TVF.vind(w.gust) + " " + TVF.vindEnhet)
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Retning", w.windDir.map { "\(Int($0.rounded()))° " + TVF.retning($0) } ?? "–")
                }
                TVKompass(retning: w.windDir, fart: w.wind)
                    .frame(width: 128, height: 128)
            }
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }

    private func rad(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).font(.system(size: 17, weight: .semibold))
            Spacer(minLength: 6)
            Text(b).font(.system(size: 17)).foregroundStyle(Color.white.opacity(0.6)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(minHeight: 40)
    }
}

/// Kompasset: streker rundt, N Ø S V, pil der vinden blåser (fra retningen) og farten i midten.
struct TVKompass: View {
    let retning: Double?
    let fart: Double

    var body: some View {
        ZStack {
            Canvas { ctx, size in
                let c: CGPoint = CGPoint(x: size.width / 2, y: size.height / 2)
                let r: CGFloat = Swift.min(size.width, size.height) / 2
                for i in 0..<180 {
                    let v: Double = Double(i) * 2 * Double.pi / 180
                    let lang: Bool = i % 15 == 0
                    let r0: CGFloat = r - (lang ? 9 : 6)
                    var p: Path = Path()
                    p.move(to: CGPoint(x: c.x + CGFloat(sin(v)) * r0, y: c.y - CGFloat(cos(v)) * r0))
                    p.addLine(to: CGPoint(x: c.x + CGFloat(sin(v)) * r, y: c.y - CGFloat(cos(v)) * r))
                    ctx.stroke(p, with: .color(Color.white.opacity(lang ? 0.6 : 0.25)), lineWidth: lang ? 1.4 : 0.8)
                }
            }
            ForEach(Array(["N", "Ø", "S", "V"].enumerated()), id: \.offset) { par in
                Text(par.element).font(.system(size: 12, weight: .bold)).foregroundStyle(Color.white.opacity(0.75))
                    .offset(x: CGFloat(sin(Double(par.offset) * Double.pi / 2)) * 45,
                            y: -CGFloat(cos(Double(par.offset) * Double.pi / 2)) * 45)
            }
            if let retning {
                TVKompassPil()
                    .stroke(Color.white, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                    .frame(width: 18, height: 112)
                    .rotationEffect(.degrees(retning + 180))
            }
            VStack(spacing: -2) {
                Text(TVF.vind(fart)).font(.system(size: 22, weight: .semibold))
                Text(TVF.vindEnhet).font(.system(size: 12, weight: .semibold))
            }
            .padding(10)
            .background(Circle().fill(Color.black.opacity(0.35)))
        }
        .accessibilityElement()
        .accessibilityLabel("Vind \(TVF.vind(fart)) \(TVF.vindEnhet)" + (retning.map { " fra " + TVF.retningOrd($0) } ?? ""))
    }
}

/// Pila i kompasset (peker opp): hale med prikk nederst, spiss øverst.
struct TVKompassPil: Shape {
    func path(in r: CGRect) -> Path {
        var p: Path = Path()
        p.move(to: CGPoint(x: r.midX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY - r.height * 0.32))
        p.move(to: CGPoint(x: r.midX, y: r.minY + r.height * 0.32))
        p.addLine(to: CGPoint(x: r.midX, y: r.minY))
        p.move(to: CGPoint(x: r.minX, y: r.minY + 9))
        p.addLine(to: CGPoint(x: r.midX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY + 9))
        p.addEllipse(in: CGRect(x: r.midX - 3, y: r.maxY - 6, width: 6, height: 6))
        return p
    }
}

/* ---------- Måne ---------- */

struct TVMaaneFelt: View {
    let w: WeatherFull

    var body: some View {
        let naa: Date = Date()
        let fase = TVAstro.maaneFase(naa)
        let lat: Double = w.lat ?? 59.91
        let lon: Double = w.lon ?? 10.75
        let dag: Date = TVTid.kalender.startOfDay(for: naa)
        let mo = TVAstro.maane(dag: dag, lat: lat, lon: lon)
        let visOpp: Bool = mo.opp.map { $0 > naa } ?? false
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                TVMaaneIkon(fase: fase.fase).frame(width: 14, height: 14).opacity(0.7)
                Text(TVAstro.faseNavn(fase.fase).uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.4)
                    .foregroundStyle(Color.white.opacity(0.6))
            }
            HStack(spacing: 16) {
                VStack(spacing: 0) {
                    rad("Belysning", "\(Int((fase.belyst * 100).rounded())) %")
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad(visOpp ? "Måneoppgang" : "Månenedgang", TVTid.klokke(visOpp ? mo.opp : (mo.ned ?? mo.opp)))
                    Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1)
                    rad("Neste fullmåne", "\(TVAstro.dagerTilFullmaane(fra: naa)) dager")
                }
                TVMaane(fase: fase.fase, dempet: true)
                    .frame(width: 120, height: 120)
            }
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }

    private func rad(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).font(.system(size: 17, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 6)
            Text(b).font(.system(size: 17)).foregroundStyle(Color.white.opacity(0.6)).lineLimit(1)
        }
        .frame(minHeight: 40)
    }
}

/* ---------- Sol ---------- */

struct TVSolFelt: View {
    let w: WeatherFull

    var body: some View {
        let naa: Date = Date()
        let opp: Date? = w.oppgang
        let ned: Date? = w.nedgang
        let visNed: Bool = opp.map { naa >= $0 } ?? true
        TVFelt(ikon: visNed ? "sunset.fill" : "sunrise.fill", tittel: visNed ? "Solnedgang" : "Soloppgang") {
            Text(TVTid.klokke(visNed ? ned : opp)).font(.system(size: 34, weight: .medium))
            TVSolBue(lat: w.lat ?? 59.91, lon: w.lon ?? 10.75, dag: TVTid.kalender.startOfDay(for: naa), naa: naa, liten: true)
                .frame(height: 52)
                .padding(.horizontal, -16)
            TVFeltTekst(tekst: (visNed ? "Soloppgang: " : "Solnedgang: ") + TVTid.klokke(visNed ? opp : ned))
        }
    }
}

/// Solbuen gjennom døgnet: lys del over horisonten, mørk under, og sola der den er nå.
struct TVSolBue: View {
    let lat: Double
    let lon: Double
    let dag: Date
    let naa: Date
    var liten: Bool = false

    var body: some View {
        Canvas { ctx, size in
            var hoyder: [Double] = []
            for i in 0...96 { hoyder.append(TVAstro.solHoyde(dag.addingTimeInterval(Double(i) * 900), lat: lat, lon: lon)) }
            let maks: Double = Swift.max(10, hoyder.max() ?? 10)
            let mini: Double = Swift.min(-10, hoyder.min() ?? -10)
            let spenn: Double = maks - mini
            func y(_ h: Double) -> CGFloat { CGFloat((maks - h) / spenn) * (size.height - 8) + 4 }
            let horisont: CGFloat = y(0)
            if !liten {
                ctx.fill(Path(CGRect(x: 0, y: 0, width: size.width, height: horisont)), with: .color(Color(red: 0.45, green: 0.52, blue: 0.62).opacity(0.5)))
            }
            var linje: Path = Path()
            linje.move(to: CGPoint(x: 0, y: horisont))
            linje.addLine(to: CGPoint(x: size.width, y: horisont))
            ctx.stroke(linje, with: .color(Color.white.opacity(0.45)), lineWidth: 1)
            var bue: Path = Path()
            for (i, h) in hoyder.enumerated() {
                let p: CGPoint = CGPoint(x: size.width * CGFloat(i) / 96, y: y(h))
                if i == 0 { bue.move(to: p) } else { bue.addLine(to: p) }
            }
            var over = ctx
            over.clip(to: Path(CGRect(x: 0, y: 0, width: size.width, height: horisont)))
            over.stroke(bue, with: .color(Color.white.opacity(0.85)), lineWidth: liten ? 2.5 : 3)
            var under = ctx
            under.clip(to: Path(CGRect(x: 0, y: horisont, width: size.width, height: size.height - horisont)))
            under.stroke(bue, with: .color(Color.white.opacity(0.25)), lineWidth: liten ? 2.5 : 3)
            let andel: Double = Swift.min(1, Swift.max(0, naa.timeIntervalSince(dag) / 86400))
            let hn: Double = TVAstro.solHoyde(naa, lat: lat, lon: lon)
            let pn: CGPoint = CGPoint(x: size.width * CGFloat(andel), y: y(hn))
            let r: CGFloat = liten ? 6 : 11
            // Gløden: en radial gradient i stedet for et blur-filter (samme myke kant, men uten et ekstra lag som må
            // regnes ut hver gang kortet tegnes).
            let glodRekt: CGRect = CGRect(x: pn.x - r * 2.6, y: pn.y - r * 2.6, width: r * 5.2, height: r * 5.2)
            ctx.fill(Path(ellipseIn: glodRekt), with: TVMyk.fyll(glodRekt, Color.white.opacity(hn > 0 ? 0.7 : 0.2)))
            ctx.fill(Path(ellipseIn: CGRect(x: pn.x - r, y: pn.y - r, width: r * 2, height: r * 2)), with: .color(hn > 0 ? Color.white : Color.white.opacity(0.5)))
        }
        .accessibilityHidden(true)
    }
}

/* ---------- UV ---------- */

struct TVUvFelt: View {
    let w: WeatherFull

    var body: some View {
        let maks: Double = w.days.first?.uvMax ?? w.uv
        TVFelt(ikon: "sun.max.fill", tittel: "UV-indeks") {
            VStack(alignment: .leading, spacing: 0) {
                Text("\(Int(w.uv.rounded()))").font(.system(size: 34, weight: .medium))
                Text(TVF.uvNiva(w.uv)).font(.system(size: 22, weight: .semibold))
            }
            TVUvStolpe(verdi: w.uv).padding(.vertical, 6)
            TVFeltTekst(tekst: maks < 3 ? "Lavt hele dagen." : "Høyest \(Int(maks.rounded())) i dag.")
        }
    }
}

/// UV-stolpen fra grønn til lilla med en prikk for verdien.
struct TVUvStolpe: View {
    let verdi: Double

    static let farger: [Color] = [Color(hex: "#3dc173"), Color(hex: "#e0d23a"), Color(hex: "#efa23a"), Color(hex: "#e85a44"), Color(hex: "#b04bd0")]

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(LinearGradient(colors: TVUvStolpe.farger, startPoint: .leading, endPoint: .trailing))
                Circle().fill(Color.white).overlay(Circle().stroke(Color.black.opacity(0.4), lineWidth: 1.5))
                    .frame(width: 9, height: 9)
                    .offset(x: Swift.max(0, Swift.min(g.size.width - 9, g.size.width * CGFloat(verdi / 11) - 4.5)))
            }
        }
        .frame(height: 5)
        .accessibilityHidden(true)
    }
}

/* ---------- Føles som og Gjennomsnitt ---------- */

struct TVFolesFelt: View {
    let w: WeatherFull

    var body: some View {
        let d: Double = w.feels - w.temp
        TVFelt(ikon: "thermometer.medium", tittel: "Føles som") {
            TVStorVerdi(tekst: TVF.grad(w.feels))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: abs(d) < 1 ? "Omtrent som den faktiske temperaturen." : d < 0 ? "Vinden gjør at det føles kaldere." : "Det føles varmere enn det er.")
        }
    }
}

struct TVSnittFelt: View {
    let w: WeatherFull

    var body: some View {
        let hoy: Double = w.hi ?? w.temp
        let snitt: Double = w.snittHoy ?? hoy
        let d: Double = hoy - snitt
        TVFelt(ikon: "chart.line.uptrend.xyaxis", tittel: "Gjennomsnitt") {
            TVStorVerdi(tekst: TVF.gradForskjell(d))
            Text(abs(d) < 0.5 ? "som snittet" : d > 0 ? "over snittet for høyeste" : "under snittet for høyeste")
                .font(.system(size: 15, weight: .semibold))
            Spacer(minLength: 0)
            VStack(spacing: 2) {
                linje("I dag", "H:" + TVF.grad(hoy))
                linje("Snitt", "H:" + TVF.grad(snitt))
            }
        }
    }

    private func linje(_ a: String, _ b: String) -> some View {
        HStack {
            Text(a).foregroundStyle(Color.white.opacity(0.6))
            Spacer()
            Text(b).fontWeight(.semibold)
        }
        .font(.system(size: 14))
    }
}

/* ---------- Nedbør, sikt, fuktighet ---------- */

struct TVNedborFelt: View {
    let w: WeatherFull

    var body: some View {
        let s = w.sisteDogn
        let n = w.nesteDogn
        let sno: Bool = s.sno > s.regn
        TVFelt(ikon: sno ? "snowflake" : "drop.fill", tittel: "Nedbør") {
            TVStorVerdi(tekst: sno ? TVF.cm(s.sno) : TVF.mm(s.regn + s.sno))
            Text("siste 24 t").font(.system(size: 17, weight: .semibold))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: (n.regn + n.sno) < 0.1 ? "Ingen nedbør ventet neste 24 t." : (n.sno > n.regn ? TVF.cm(n.sno) : TVF.mm(n.regn + n.sno)) + " ventet neste 24 t.")
        }
    }
}

struct TVSiktFelt: View {
    let w: WeatherFull

    var body: some View {
        let km: Double = w.visibility ?? w.timeNaa?.visibility ?? 30
        TVFelt(ikon: "eye.fill", tittel: "Sikt") {
            TVStorVerdi(tekst: TVF.sikt(km))
            Spacer(minLength: 0)
            TVFeltTekst(tekst: TVF.siktTekst(km))
        }
    }
}

struct TVFuktFelt: View {
    let w: WeatherFull

    var body: some View {
        let fukt: Double = w.humidity ?? w.timeNaa?.humidity ?? 80
        let dugg: Double = w.dew ?? TVF.duggpunkt(temp: w.temp, fukt: fukt)
        TVFelt(ikon: "humidity.fill", tittel: "Fuktighet") {
            TVStorVerdi(tekst: "\(Int(fukt.rounded())) %")
            Spacer(minLength: 0)
            TVFeltTekst(tekst: "Duggpunktet er \(TVF.grad(dugg)) nå.")
        }
    }
}

/* ---------- Trykk ---------- */

struct TVTrykkFelt: View {
    let w: WeatherFull

    var body: some View {
        TVFelt(ikon: "gauge.with.dots.needle.33percent", tittel: "Trykk") {
            TVTrykkMaaler(trykk: w.pressure ?? 1013, trend: w.pressureTrend)
                .frame(maxWidth: .infinity)
                .frame(height: 118)
        }
    }
}

/// Måleren: streker i en bue fra lavt til høyt, en markør for trykket nå, trendtegnet og tallet i midten.
struct TVTrykkMaaler: View {
    let trykk: Double
    let trend: String

    var body: some View {
        ZStack {
            Canvas { ctx, size in
                let c: CGPoint = CGPoint(x: size.width / 2, y: size.height * 0.52)
                let r: CGFloat = Swift.min(size.width, size.height * 1.6) / 2 - 2
                let start: Double = 135
                let spenn: Double = 270
                let andel: Double = Swift.min(1, Swift.max(0, (trykk - 970) / (1050 - 970)))
                for i in 0...50 {
                    let v: Double = (start + spenn * Double(i) / 50) * Double.pi / 180
                    var p: Path = Path()
                    p.move(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r - 9), y: c.y + CGFloat(sin(v)) * (r - 9)))
                    p.addLine(to: CGPoint(x: c.x + CGFloat(cos(v)) * r, y: c.y + CGFloat(sin(v)) * r))
                    let fylt: Bool = Double(i) / 50 <= andel
                    ctx.stroke(p, with: .color(Color.white.opacity(fylt ? 0.75 : 0.3)), lineWidth: 1.4)
                }
                let v: Double = (start + spenn * andel) * Double.pi / 180
                var m: Path = Path()
                m.move(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r - 14), y: c.y + CGFloat(sin(v)) * (r - 14)))
                m.addLine(to: CGPoint(x: c.x + CGFloat(cos(v)) * (r + 2), y: c.y + CGFloat(sin(v)) * (r + 2)))
                ctx.stroke(m, with: .color(.white), style: StrokeStyle(lineWidth: 4, lineCap: .round))
            }
            VStack(spacing: 0) {
                Image(systemName: trend == "rising" ? "arrow.up" : trend == "falling" ? "arrow.down" : "equal")
                    .font(.system(size: 15, weight: .bold))
                Text("\(Int(trykk.rounded()))").font(.system(size: 22, weight: .semibold))
                Text("hPa").font(.system(size: 13, weight: .semibold))
            }
            .offset(y: 4)
            HStack {
                Text("Lav")
                Spacer()
                Text("Høy")
            }
            .font(.system(size: 13, weight: .semibold))
            .frame(maxHeight: .infinity, alignment: .bottom)
            .padding(.horizontal, 22)
        }
        .accessibilityElement()
        .accessibilityLabel("Trykk \(Int(trykk.rounded())) hektopascal, " + (trend == "rising" ? "stigende" : trend == "falling" ? "synkende" : "stabilt"))
    }
}

/* ---------- Nedbørskartet ---------- */

struct TVRadarKort: View {
    let w: WeatherFull

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TVKortTittel(ikon: "umbrella.fill", tekst: "Nedbørskart")
            TordenVaerkart(lat: w.lat ?? 59.91, lon: w.lon ?? 10.75, lag: "rain", liten: true)
                .frame(height: 300)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .allowsHitTesting(false)
        }
        .padding(16)
        .tvKort()
        .contentShape(Rectangle())
    }
}
