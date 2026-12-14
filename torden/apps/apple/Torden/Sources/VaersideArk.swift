import SwiftUI

/* ---------------- Skjold Torden: arkene på værsiden ---------------- */
// «Forhold» (temperaturen gjennom dagen, faktisk eller føles som, og sjansen for nedbør), detaljarkene for kortene
// (graf, tall og en kort forklaring for én dag om gangen) og «MET mot ECMWF» (duell, enighet, forklaring, dag for dag,
// de neste 24 timene og nedbøren per dag). Samme innhold og rekkefølge som i Skjoldlab-appen.

/// Felles ramme for arkene: tittel i midten, lukkeknapp til høyre og rullbart innhold.
struct VsArkRamme<Innhold: View>: View {
    let tittel: String
    @ViewBuilder var innhold: () -> Innhold
    @Environment(\.dismiss) private var lukk

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ZStack {
                    Text(tittel).font(S.sora(17, .semibold)).frame(maxWidth: .infinity)
                    HStack {
                        Spacer()
                        Button { lukk() } label: {
                            Image(systemName: "xmark").font(.system(size: 14, weight: .bold))
                                .frame(width: 36, height: 36)
                                .background(Circle().fill(Color.white.opacity(0.14)))
                        }
                        .buttonStyle(.plain)
                        .keyboardShortcut(.cancelAction)
                        .accessibilityLabel("Lukk")
                    }
                }
                innhold()
            }
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 16)
            .padding(.top, 16)
            .padding(.bottom, 30)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .presentationDragIndicator(.visible)
        .presentationBackground(Color(hex: 0x17191E))
        .preferredColorScheme(.dark)
        #if os(macOS)
        .frame(minWidth: 520, minHeight: 640)
        #endif
    }
}

/// Ukedagene øverst i arkene: forbokstaven og datoen, valgt dag i en blå sirkel.
struct VsDagVelger: View {
    let dager: [VsDag]
    @Binding var valgt: Int

    var body: some View {
        HStack(spacing: 4) {
            ForEach(Array(dager.enumerated()), id: \.element.id) { i, d in
                Button { withAnimation(.snappy) { valgt = i } } label: {
                    VStack(spacing: 4) {
                        Text(F.forbokstav(d.dato)).font(S.sora(12, .semibold)).opacity(0.7)
                        Text(F.dagNr(d.dato)).font(S.sora(16, .semibold))
                            .frame(width: 36, height: 36)
                            .background(Circle().fill(i == valgt ? Color(hex: 0x2F7CF6) : Color.clear))
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(F.langDato(d.dato))
                .accessibilityAddTraits(i == valgt ? .isSelected : [])
            }
        }
    }
}

/// «Mandag 14. desember 2026».
func vsLangDato(_ d: String) -> String { F.stor(F.formater("EEEE d. MMMM yyyy", tz: "UTC").string(from: F.fraIso(d))) }

// ── Forhold ──────────────────────────────────────────────────────────────────

struct VsForholdArk: View {
    let v: Vaerside
    @State private var dag: Int
    @State private var foles = false

    init(v: Vaerside, start: Int) {
        self.v = v
        _dag = State(initialValue: start)
    }

    var body: some View {
        let dager = Array((v.dager ?? []).prefix(7))
        VsArkRamme(tittel: "Forhold") {
            if dager.isEmpty {
                Text("Ingen timeverdier for denne dagen.").font(S.sora(14))
            } else {
                let i = min(dag, dager.count - 1)
                let d = dager[i]
                let timer = d.timer ?? []
                let iDag = i == 0
                let naaTime = v.timer?.first?.time ?? 0
                VsDagVelger(dager: dager, valgt: $dag)
                Text(vsLangDato(d.dato)).font(S.sora(14, .semibold)).opacity(0.85).frame(maxWidth: .infinity)
                HStack(alignment: .bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 8) {
                            Text(F.grad(iDag ? v.na?.temp : d.tmaks)).font(S.sora(34, .semibold))
                            VaerSymbol(kode: iDag ? v.na?.symbol : dagKode(d.symbol), storrelse: 34)
                        }
                        Text("H:\(F.grad(d.tmaks)) L:\(F.grad(d.tmin))").font(S.sora(14)).opacity(0.8)
                    }
                    Spacer()
                    Text((iDag ? v.na?.tekst : d.tekst) ?? "").font(S.sora(13))
                }
                HStack(spacing: 0) {
                    ForEach(0..<12, id: \.self) { k in
                        VaerSymbol(kode: k * 2 < timer.count ? timer[k * 2].symbol : d.symbol, storrelse: 20).frame(maxWidth: .infinity)
                    }
                    Color.clear.frame(width: 34)
                }
                VsDognGraf(verdier: timer.map { foles ? ($0.folesSom ?? $0.temp) : $0.temp },
                           naaTime: iDag ? naaTime : nil, stipleFor: iDag, visHL: true,
                           etikett: { "\(Int($0.rounded()))°" })
                    .accessibilityLabel("Temperatur gjennom dagen")
                Segmentvalg(tittel: "Vis", valg: $foles, alternativer: [(false, "Faktisk"), (true, "Føles som")])
                Text("Sjanse for nedbør").font(S.sora(15, .semibold))
                let pp = timer.map { $0.sjanse ?? 0 }
                HStack(alignment: .bottom, spacing: 3) {
                    ForEach(Array(pp.enumerated()), id: \.offset) { _, p in
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 3).fill(Color.white.opacity(0.05))
                            RoundedRectangle(cornerRadius: 3).fill(Color(hex: 0x5EC8F2)).frame(height: max(2, 80 * CGFloat(p) / 100))
                        }
                    }
                }
                .frame(height: 80)
                HStack { Text("00"); Spacer(); Text("06"); Spacer(); Text("12"); Spacer(); Text("18") }.font(S.sora(12)).opacity(0.6)
                Text("Høyeste sjanse \(iDag ? "i dag" : "denne dagen"): \(F.heltall(pp.max() ?? 0)) %.").font(S.sora(13)).opacity(0.75)
            }
        }
    }
}

// ── detaljarkene ─────────────────────────────────────────────────────────────

private struct VsMaalOppsett {
    var tittel: String
    var liste = false
    var soyler = false
    var verdi: (VsTime) -> Double? = { _ in nil }
    var sammenlign: ((VsTime) -> Double?)? = nil
    var sammenlignNavn = ""
    var forrigeDag = false
    var fmt: (Double) -> String = { F.komma($0) }
    var nivaa: ((Double) -> String)? = nil
    var farge: (Double) -> Color = { _ in Color(hex: 0x5EC8F2) }
    var min: Double? = nil
    var maks: Double? = nil
    var minSpenn: Double = 1
    var sjanse = false
    var skala = false
    var om: String

    static func for_(_ m: VsMaal) -> VsMaalOppsett {
        switch m {
        case .uv:
            return VsMaalOppsett(tittel: "UV-indeks", soyler: true, verdi: { $0.uv }, fmt: { F.heltall($0) }, nivaa: vsUvNivaa, farge: vsUvFarge, min: 0, minSpenn: 11, skala: true,
                                 om: "UV-indeksen måler styrken på solens ultrafiolette stråling. Fra 3 og oppover bør du bruke solkrem, solbriller og skygge midt på dagen. Verdien er beregnet for skyfri himmel.")
        case .foles:
            return VsMaalOppsett(tittel: "Føles som", verdi: { $0.folesSom }, sammenlign: { $0.temp }, sammenlignNavn: "Faktisk", fmt: { F.grad($0) },
                                 om: "«Føles som» tar med vindens nedkjølende effekt (vindavkjøling) og luftfuktighet. Kald vind gjør at det føles kaldere enn termometeret viser.")
        case .igaar:
            return VsMaalOppsett(tittel: "Mot i går", verdi: { $0.temp }, sammenlignNavn: "Dagen før", forrigeDag: true, fmt: { F.grad($0) },
                                 om: "Sammenligner temperaturen time for time med dagen før. Den stiplede linjen er dagen før.")
        case .nedbor:
            return VsMaalOppsett(tittel: "Nedbør", soyler: true, verdi: { $0.nedbor ?? 0 }, fmt: { "\(F.komma($0)) mm" }, min: 0, minSpenn: 2, sjanse: true,
                                 om: "Viser forventet nedbørsmengde per time i millimeter. Under 0,5 mm per time er lett regn, over 4 mm er kraftig regn. Prosenten er sannsynligheten for nedbør.")
        case .sikt:
            return VsMaalOppsett(tittel: "Sikt", verdi: { $0.sikt }, fmt: { $0 >= 10 ? "\(F.heltall($0)) km" : "\(F.komma($0)) km" }, min: 0,
                                 om: "Sikt er hvor langt du kan se tydelig. Tåke, dis, nedbør og forurensning reduserer sikten. Over 10 km regnes som god sikt.")
        case .fukt:
            return VsMaalOppsett(tittel: "Luftfuktighet", verdi: { $0.fukt }, fmt: { "\(F.heltall($0)) %" }, min: 0, maks: 100,
                                 om: "Relativ luftfuktighet er hvor mye vanndamp luften inneholder, sammenlignet med det maksimale ved samme temperatur. Duggpunktet er temperaturen der dugg eller tåke dannes.")
        case .trykk:
            return VsMaalOppsett(tittel: "Lufttrykk", verdi: { $0.trykk }, fmt: { "\(F.heltall($0)) hPa" },
                                 om: "Lufttrykket er redusert til havnivå. Stigende trykk betyr ofte bedre vær, synkende trykk kan bety at lavtrykk og nedbør er på vei. Normalt er cirka 1013 hPa.")
        case .vind:
            return VsMaalOppsett(tittel: "Vind", verdi: { $0.vind }, sammenlign: { $0.kast }, sammenlignNavn: "Vindkast", fmt: { "\(F.komma($0)) m/s" }, min: 0,
                                 om: "Gjennomsnittlig vind i 10 meters høyde. Vindkast er de sterkeste kortvarige vindstøtene. Over 10,8 m/s er liten kuling, over 20,8 m/s er sterk kuling.")
        case .sol:
            return VsMaalOppsett(tittel: "Sol", liste: true, om: "Soloppgang og solnedgang for valgt sted. Dagslengden er tiden mellom soloppgang og solnedgang.")
        case .mane:
            return VsMaalOppsett(tittel: "Månen", liste: true, om: "Månefasen gjentas hver 29,5 dag. Belyst andel er hvor stor del av månen som er opplyst sett fra jorda.")
        }
    }
}

struct VsMaalArk: View {
    let v: Vaerside
    let maal: VsMaal
    @State private var dag = 0

    private var tz: String { v.tz ?? "Europe/Oslo" }

    var body: some View {
        let o = VsMaalOppsett.for_(maal)
        let dager = Array((v.dager ?? []).prefix(7))
        VsArkRamme(tittel: o.tittel) {
            if !dager.isEmpty {
                let i = min(dag, dager.count - 1)
                let d = dager[i]
                VsDagVelger(dager: dager, valgt: $dag)
                Text(vsLangDato(d.dato)).font(S.sora(14, .semibold)).opacity(0.85).frame(maxWidth: .infinity)
                if o.liste {
                    liste(dager, i: i, d: d)
                } else {
                    graf(o, dager: dager, i: i, d: d)
                }
                if o.skala { skala }
                VStack(alignment: .leading, spacing: 6) {
                    Text("Om \(o.tittel.lowercased())").font(S.sora(14, .semibold))
                    Text(o.om).font(S.sora(14)).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .seksjon(radius: 16)
            }
        }
    }

    private func stort(_ a: String, _ b: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(a).font(S.sora(32, .semibold))
            Text(b).font(S.sora(13.5)).opacity(0.8)
        }
    }

    private func dagslengde(_ m: Double?) -> String { F.varighet(minutter: m) }

    @ViewBuilder
    private func liste(_ dager: [VsDag], i: Int, d: VsDag) -> some View {
        if maal == .sol {
            let t = d.soltilstand ?? "vanlig"
            stort(t == "vanlig" ? "\(F.klokke(d.opp, tz: tz)) – \(F.klokke(d.ned, tz: tz))" : t == "mørketid" ? "Mørketid" : "Midnattssol", "Dagslengde \(dagslengde(d.dagslengde))")
        } else {
            stort(d.mane?.navn ?? "–", "Belyst \(F.heltall(d.mane?.belyst)) %")
        }
        VStack(spacing: 0) {
            ForEach(Array(dager.enumerated()), id: \.element.id) { k, x in
                Button { dag = k } label: {
                    HStack(spacing: 8) {
                        Text(k == 0 ? "I dag" : F.kortUkedag(x.dato)).font(S.sora(14, .semibold)).frame(width: 54, alignment: .leading)
                        if maal == .sol {
                            let t = x.soltilstand ?? "vanlig"
                            Text(t == "mørketid" ? "Mørketid" : t == "midnattssol" ? "Midnattssol" : "↑ \(F.klokke(x.opp, tz: tz))")
                            Spacer()
                            Text(t == "vanlig" ? "↓ \(F.klokke(x.ned, tz: tz))" : "").foregroundStyle(Color(hex: 0xBFE6FF))
                            Text(dagslengde(x.dagslengde)).opacity(0.7).frame(width: 90, alignment: .trailing)
                        } else {
                            Text(x.mane?.navn ?? "–")
                            Spacer()
                            Text("\(F.heltall(x.mane?.belyst)) %").foregroundStyle(Color(hex: 0xBFE6FF))
                        }
                    }
                    .font(S.sora(14))
                    .padding(.vertical, 10).padding(.horizontal, 6)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(k == i ? 0.1 : 0)))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder
    private func graf(_ o: VsMaalOppsett, dager: [VsDag], i: Int, d: VsDag) -> some View {
        let timer = d.timer ?? []
        let verdier: [Double?] = timer.map { o.verdi($0) }
        let forrige: [VsTime] = i == 0 ? (v.iGaar?.timer ?? []) : (dager[i - 1].timer ?? [])
        let sammenlign: [Double?]? = o.forrigeDag ? forrige.map { $0.temp } : o.sammenlign.map { f in timer.map { f($0) } }
        let kjente = verdier.compactMap { $0 }
        let iDag = i == 0
        let naaTime = v.timer?.first?.time ?? 12
        if kjente.isEmpty {
            Text("Timedata for \(o.tittel.lowercased()) mangler for denne dagen.").font(S.sora(13)).opacity(0.7).frame(maxWidth: .infinity).padding(.vertical, 20)
        } else {
            let ref: Double = iDag ? (naaTime < verdier.count ? (verdier[naaTime] ?? kjente[0]) : kjente[0]) : (kjente.max() ?? 0)
            let imx = verdier.firstIndex { $0 == kjente.max() } ?? 0
            let toppTekst = "\(o.nivaa.map { "\($0(ref)) · " } ?? "")\(iDag ? "Nå" : "Høyest") · maks \(o.fmt(kjente.max() ?? 0)) kl. \(String(format: "%02d", imx))"
            let linjeTekst = o.soyler ? "" : " · min \(o.fmt(kjente.min() ?? 0))"
            let sjanseTekst = o.sjanse ? " · \(F.heltall(timer.compactMap(\.sjanse).max() ?? 0)) % sjanse" : ""
            stort(o.fmt(ref), toppTekst + linjeTekst + sjanseTekst)
            VsDognGraf(verdier: verdier, sammenlign: sammenlign, soyler: o.soyler, farge: o.farge, naaTime: iDag ? naaTime : nil,
                       minVerdi: o.min, maksVerdi: o.maks, minSpenn: o.minSpenn,
                       etikett: { o.fmt($0).replacingOccurrences(of: " hPa", with: "").replacingOccurrences(of: " mm", with: "").replacingOccurrences(of: " m/s", with: "").replacingOccurrences(of: " km", with: "").replacingOccurrences(of: " %", with: "") })
                .accessibilityLabel("\(o.tittel) gjennom dagen")
            if sammenlign != nil {
                HStack(spacing: 14) {
                    HStack(spacing: 6) { Capsule().fill(Color(hex: 0x5EC8F2)).frame(width: 14, height: 3); Text(o.tittel) }
                    HStack(spacing: 6) { Capsule().fill(Color(hex: 0x9AA0AA)).frame(width: 14, height: 3); Text(o.sammenlignNavn) }
                }
                .font(S.sora(12.5)).opacity(0.85)
            }
        }
    }

    private var skala: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Skala").font(S.sora(14, .semibold))
            HStack(spacing: 0) { ForEach(vsUvSkala.indices, id: \.self) { k in Rectangle().fill(vsUvSkala[k].2) } }
                .frame(height: 8).clipShape(Capsule())
            HStack {
                ForEach(vsUvSkala.indices, id: \.self) { k in
                    VStack(alignment: .leading, spacing: 0) { Text(vsUvSkala[k].0).font(S.sora(11.5, .semibold)); Text(vsUvSkala[k].1).font(S.sora(11.5)) }
                    if k < vsUvSkala.count - 1 { Spacer(minLength: 2) }
                }
            }
        }
        .padding(14)
        .seksjon(radius: 16)
    }
}

// ── MET mot ECMWF ────────────────────────────────────────────────────────────

struct VsSmlArk: View {
    @Environment(TordenStore.self) private var store
    @State private var fane = "t"
    @State private var apen: Int?

    private var tz: String { store.vaerside?.tz ?? store.tz }

    var body: some View {
        VsArkRamme(tittel: "MET mot ECMWF") {
            Text("\(store.sted.navn)\(store.ukeSml?.oppdatert.map { " · oppdatert \(F.klokke($0, tz: tz))" } ?? "")").font(S.sora(13)).opacity(0.75)
                .frame(maxWidth: .infinity)
            if let c = store.ukeSml, let dager = c.dager, let forste = dager.first {
                duell(forste)
                enighet(c, dager)
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "sparkle").font(.system(size: 13, weight: .bold)).foregroundStyle(T.gullLys)
                        .frame(width: 26, height: 26)
                        .background(Circle().strokeBorder(AngularGradient(colors: [T.gullLys, Color(hex: 0x7FD6F5), Color(hex: 0xB38CFF), T.gullLys], center: .center), lineWidth: 2))
                    Text(c.glimt ?? "").font(S.sora(14)).fixedSize(horizontal: false, vertical: true)
                }
                .padding(14).frame(maxWidth: .infinity, alignment: .leading).seksjon(radius: 18)
                let harVind = dager.contains { $0.met?.vind != nil && $0.ecmwf?.vind != nil }
                Segmentvalg(tittel: "Vis", valg: $fane, alternativer: harVind ? [("t", "Temp"), ("p", "Nedbør"), ("w", "Vind")] : [("t", "Temp"), ("p", "Nedbør")])
                liste(dager)
                timeGraf(c.timer ?? [])
                regnPerDag(dager)
                Text("MET: Locationforecast fra MET Norway. ECMWF: IFS 0,25° via Open-Meteo. Begge CC BY 4.0.").font(S.sora(12)).opacity(0.6)
            } else {
                Text(store.ukeSmlFeil ?? "Henter ECMWF …").font(S.sora(14)).padding(16).frame(maxWidth: .infinity, alignment: .leading).seksjon(radius: 18)
            }
        }
        .task { await store.hentUkeSml() }
    }

    private func navn(_ d: UkeSmlDag, _ i: Int) -> String { i == 0 ? "I dag" : F.kortUkedag(d.dato) }
    private func vaat(_ v: Double?) -> Bool { (v ?? 0) > 0.5 }
    private func ms(_ v: Double?) -> String { v.map { " · \(F.heltall($0)) m/s" } ?? "" }

    private func duell(_ d: UkeSmlDag) -> some View {
        let dd: Double? = (d.ecmwf?.tmaks != nil && d.met?.tmaks != nil) ? (d.ecmwf!.tmaks! - d.met!.tmaks!) : nil
        let midt = dd.map { Int($0.rounded()) == 0 ? "likt" : "Δ \(abs(Int($0.rounded())))°" } ?? "–"
        let farge: Color = dd.map { Int($0.rounded()) == 0 ? T.tekst : ($0 > 0 ? Color(hex: 0xFFC79E) : Color(hex: 0x9FE3FF)) } ?? T.tekst
        return HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 2) {
                merke("M", "MET", Color(hex: 0x7FD6F5), venstre: true)
                Text(F.grad(d.met?.tmaks)).font(S.sora(40))
                Text("\(F.komma(d.met?.nedbor ?? 0)) mm\(ms(d.met?.vind))").font(S.sora(13)).opacity(0.8)
            }
            Spacer()
            Text(midt).font(S.sora(13, .semibold)).foregroundStyle(farge).padding(.horizontal, 10).padding(.vertical, 4).background(Capsule().fill(Color.white.opacity(0.12)))
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                merke("E", "ECMWF", Color(hex: 0xFFB27A), venstre: false)
                Text(F.grad(d.ecmwf?.tmaks)).font(S.sora(40))
                Text("\(F.komma(d.ecmwf?.nedbor ?? 0)) mm\(ms(d.ecmwf?.vind))").font(S.sora(13)).opacity(0.8)
            }
        }
        .padding(14).seksjon(radius: 18)
    }

    private func merke(_ bokstav: String, _ navn: String, _ farge: Color, venstre: Bool) -> some View {
        let brikke = Text(bokstav).font(S.sora(11, .semibold)).foregroundStyle(Color(hex: 0x0E1830))
            .frame(width: 22, height: 22).background(RoundedRectangle(cornerRadius: 7).fill(farge))
        return HStack(spacing: 6) {
            if venstre { brikke }
            Text(navn).font(S.mono(11, .semibold)).foregroundStyle(farge)
            if !venstre { brikke }
        }
    }

    private func enighet(_ c: UkeSammenligning, _ dager: [UkeSmlDag]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Text("\(c.antallEnige ?? 0) av \(dager.count)").font(S.sora(18, .semibold))
                Text("dager der de er enige").font(S.sora(14)).opacity(0.8)
            }
            HStack {
                ForEach(Array(dager.enumerated()), id: \.element.id) { i, d in
                    VStack(spacing: 4) {
                        Text(d.enige == true ? "✓" : "≠").font(S.sora(14, .semibold))
                            .foregroundStyle(d.enige == true ? Color(hex: 0x8FF0B0) : Color(hex: 0xFFB3A6))
                            .frame(width: 28, height: 28)
                            .background(Circle().fill(d.enige == true ? Color(hex: 0x6FDC8C, alpha: 0.25) : Color(hex: 0xF26B5E, alpha: 0.25)))
                        Text(i == 0 ? "I D" : F.forbokstav(d.dato)).font(S.sora(11)).opacity(0.7)
                    }
                    if i < dager.count - 1 { Spacer(minLength: 0) }
                }
            }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading).seksjon(radius: 18)
    }

    /// Verdiene for fanen: MET, ECMWF, forskjellen (MET minus ECMWF), skala og enhet.
    private func tall(_ d: UkeSmlDag) -> (String, String, Double, Double, String) {
        switch fane {
        case "p":
            let a = d.met?.nedbor ?? 0, b = d.ecmwf?.nedbor ?? 0
            return (F.komma(a), F.komma(b), a - b, 4, " mm")
        case "w":
            let a = d.met?.vind ?? 0, b = d.ecmwf?.vind ?? 0
            return ("\(F.heltall(a)) m/s", "\(F.heltall(b)) m/s", a - b, 4, " m/s")
        default:
            return (F.grad(d.met?.tmaks), F.grad(d.ecmwf?.tmaks), d.avvikNoyaktig ?? 0, 4, "°")
        }
    }

    private func liste(_ dager: [UkeSmlDag]) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Text("").frame(width: 46)
                Text("MET").foregroundStyle(Color(hex: 0x7FD6F5)).frame(width: 58, alignment: .trailing)
                HStack {
                    Text("← MET \(fane == "t" ? "varmere" : "mer")")
                    Spacer()
                    Text("ECMWF \(fane == "t" ? "varmere" : "mer") →")
                }
                .font(S.sora(10)).opacity(0.6)
                Text("ECMWF").foregroundStyle(Color(hex: 0xFFB27A)).frame(width: 58, alignment: .leading)
                Text("").frame(width: 12)
            }
            .font(S.mono(10, .semibold))
            .padding(.vertical, 6)
            ForEach(Array(dager.enumerated()), id: \.element.id) { i, d in
                Divider().overlay(Color.white.opacity(0.08))
                rad(d, i: i)
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 6).seksjon(radius: 18)
    }

    @ViewBuilder
    private func rad(_ d: UkeSmlDag, i: Int) -> some View {
        let verdi = tall(d)
        let a = verdi.0, b = verdi.1, df = verdi.2, sk = verdi.3, u = verdi.4
        let metMer = df > 0
        let w = min(1, abs(df) / sk) * 0.5
        let avvik: String = abs(df) < 0.05 ? "" : (u == "°" ? (Int(abs(df).rounded()) == 0 ? "" : "\(Int(abs(df).rounded()))°") : (F.komma(abs(df)) == "0" ? "" : "\(F.komma(abs(df)))\(u)"))
        let erApen = apen == i
        Button { withAnimation(.snappy) { apen = erApen ? nil : i } } label: {
            HStack(spacing: 6) {
                Text(navn(d, i)).font(S.sora(14, .semibold)).frame(width: 46, alignment: .leading)
                Text(a).font(S.sora(14, .semibold)).lineLimit(1).minimumScaleFactor(0.7).frame(width: 58, alignment: .trailing)
                GeometryReader { g in
                    ZStack(alignment: .topLeading) {
                        Rectangle().fill(Color.white.opacity(0.1)).frame(height: 2).offset(y: 14)
                        Rectangle().fill(Color.white.opacity(0.35)).frame(width: 1, height: 14).offset(x: g.size.width / 2, y: 8)
                        Capsule().fill(metMer ? Color(hex: 0x7FD6F5) : Color(hex: 0xFFB27A))
                            .frame(width: max(df == 0 ? 0 : g.size.width * 0.015, g.size.width * w), height: 6)
                            .offset(x: metMer ? g.size.width * (0.5 - w) : g.size.width / 2, y: 12)
                        Text(avvik).font(S.sora(10.5, .semibold)).foregroundStyle(metMer ? Color(hex: 0x9FE3FF) : Color(hex: 0xFFC79E))
                            .frame(width: g.size.width)
                    }
                }
                .frame(height: 26)
                Text(b).font(S.sora(14, .semibold)).lineLimit(1).minimumScaleFactor(0.7).frame(width: 58, alignment: .leading)
                Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold)).opacity(0.6).rotationEffect(.degrees(erApen ? 90 : 0)).frame(width: 12)
            }
            .padding(.vertical, 8)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        if erApen { detaljer(d) }
    }

    private func detaljer(_ d: UkeSmlDag) -> some View {
        let tempUenig = abs(d.avvikNoyaktig ?? 0) >= 2
        let regnUenig = vaat(d.met?.nedbor) != vaat(d.ecmwf?.nedbor)
        let st = d.enige == true ? "Enige" : regnUenig && tempUenig ? "Uenige om nedbør og temperatur" : regnUenig ? "Uenige om nedbør" : "Uenige om temperatur"
        return VStack(alignment: .leading, spacing: 8) {
            Text(st).font(S.sora(13, .semibold)).foregroundStyle(d.enige == true ? Color(hex: 0x8FF0B0) : Color(hex: 0xFFB3A6))
            HStack(alignment: .top) {
                kilde("MET", Color(hex: 0x7FD6F5), d.met)
                kilde("ECMWF", Color(hex: 0xFFB27A), d.ecmwf)
            }
        }
        .padding(.leading, 52).padding(.bottom, 10)
    }

    private func kilde(_ navn: String, _ farge: Color, _ x: UkeSmlVerdi?) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(navn).font(S.mono(10, .semibold)).foregroundStyle(farge)
            Text("\(F.grad(x?.tmaks)) / \(F.grad(x?.tmin))").font(S.sora(15, .semibold))
            Text("\(F.komma(x?.nedbor ?? 0)) mm\(ms(x?.vind))").font(S.sora(12.5)).opacity(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func timeGraf(_ timer: [UkeSmlTime]) -> some View {
        let tt = Array(timer.filter { $0.met != nil && $0.ecmwf != nil }.prefix(24))
        if tt.count > 1 {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("NESTE 24 TIMER")
                    Spacer()
                    Capsule().fill(Color(hex: 0x7FD6F5)).frame(width: 10, height: 3); Text("MET")
                    Capsule().fill(Color(hex: 0xFFB27A)).frame(width: 10, height: 3); Text("ECMWF")
                    RoundedRectangle(cornerRadius: 2).fill(Color.white.opacity(0.3)).frame(width: 10, height: 8); Text("Avvik")
                }
                .font(S.mono(10, .semibold)).opacity(0.85)
                Canvas { c, str in
                    let alle = tt.flatMap { [$0.met!, $0.ecmwf!] }
                    let lo = (alle.min() ?? 0).rounded(.down) - 1, hi = (alle.max() ?? 1).rounded(.up) + 1
                    let n = CGFloat(tt.count - 1)
                    func x(_ k: Int) -> CGFloat { 24 + CGFloat(k) * (str.width - 24) / n }
                    func y(_ v: Double) -> CGFloat { 6 + CGFloat(1 - (v - lo) / max(1, hi - lo)) * (str.height - 26) }
                    var v = (lo / 2).rounded(.up) * 2
                    while v <= hi {
                        var g = Path(); g.move(to: CGPoint(x: 24, y: y(v))); g.addLine(to: CGPoint(x: str.width, y: y(v)))
                        c.stroke(g, with: .color(.white.opacity(0.08)), lineWidth: 1)
                        c.draw(Text("\(Int(v))°").font(S.sora(9, .semibold)).foregroundStyle(Color.white.opacity(0.55)), at: CGPoint(x: 0, y: y(v)), anchor: .leading)
                        v += 2
                    }
                    var met = Path(), ec = Path(), baand = Path()
                    for (k, t) in tt.enumerated() {
                        let a = CGPoint(x: x(k), y: y(t.met!)), b = CGPoint(x: x(k), y: y(t.ecmwf!))
                        if k == 0 { met.move(to: a); ec.move(to: b); baand.move(to: a) } else { met.addLine(to: a); ec.addLine(to: b); baand.addLine(to: a) }
                    }
                    for (k, t) in tt.enumerated().reversed() { baand.addLine(to: CGPoint(x: x(k), y: y(t.ecmwf!))) }
                    baand.closeSubpath()
                    c.fill(baand, with: .color(.white.opacity(0.16)))
                    let stil = StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round)
                    c.stroke(met, with: .color(Color(hex: 0x7FD6F5)), style: stil)
                    c.stroke(ec, with: .color(Color(hex: 0xFFB27A)), style: stil)
                    let p0 = CGPoint(x: x(0), y: y(tt[0].met!))
                    c.fill(Path(ellipseIn: CGRect(x: p0.x - 4, y: p0.y - 4, width: 8, height: 8)), with: .color(.white))
                    for (k, t) in tt.enumerated() where k % 4 == 0 {
                        c.draw(Text(F.time(t.tid, tz: tz)).font(S.sora(9, .semibold)).foregroundStyle(Color.white.opacity(0.55)), at: CGPoint(x: x(k), y: str.height - 6))
                    }
                }
                .frame(height: 150)
                .accessibilityLabel("Temperatur neste 24 timer, MET og ECMWF")
            }
            .padding(14).seksjon(radius: 18)
        }
    }

    private func regnPerDag(_ dager: [UkeSmlDag]) -> some View {
        let pMaks = max(0.1, dager.map { max($0.met?.nedbor ?? 0, $0.ecmwf?.nedbor ?? 0) }.max() ?? 0.1)
        return VStack(alignment: .leading, spacing: 8) {
            Text("NEDBØR · MM PER DAG").font(S.mono(10, .semibold)).opacity(0.85)
            HStack(alignment: .bottom) {
                ForEach(Array(dager.enumerated()), id: \.element.id) { i, d in
                    VStack(spacing: 4) {
                        HStack(alignment: .bottom, spacing: 2) {
                            RoundedRectangle(cornerRadius: 3).fill(Color(hex: 0x7FD6F5)).frame(width: 8, height: max(2, 64 * CGFloat((d.met?.nedbor ?? 0) / pMaks)))
                            RoundedRectangle(cornerRadius: 3).fill(Color(hex: 0xFFB27A)).frame(width: 8, height: max(2, 64 * CGFloat((d.ecmwf?.nedbor ?? 0) / pMaks)))
                        }
                        .frame(height: 66, alignment: .bottom)
                        Text(i == 0 ? "I d" : String(F.kortUkedag(d.dato).prefix(2))).font(S.sora(11)).opacity(0.7)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .padding(14).seksjon(radius: 18)
    }
}
