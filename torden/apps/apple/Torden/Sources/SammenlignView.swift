import SwiftUI

/* ---------------- Skjold Torden: sammenligning av modellene ---------------- */
// «MET mot modeller»: MET mot en annen modell (ECMWF, DWD ICON, NOAA GFS, eller en kommersiell kilde når serveren har
// en avtale; den er av ellers, og ingenting skrapes): været nå,
// hvor mange dager de er enige, den største uenigheten og dag for dag med avviket som stolpe.

private enum SFelt: Hashable { case temp, nedbor }

private struct DagSammen: Identifiable {
    let dato: String
    let met: Double?
    let annen: Double?
    let metMm: Double
    let annenMm: Double
    var id: String { dato }
    var avvik: Double { (met ?? 0) - (annen ?? 0) }
    var enige: Bool { abs(avvik) < 1.5 && abs(metMm - annenMm) < 2 }
}

struct SammenlignView: View {
    @Environment(TordenStore.self) private var store
    @State private var kilde = ""
    @State private var felt: SFelt = .temp

    // Våre egne merker: MET i Skjold-gull, modellen i kald blå.
    private let metFarge = T.gullLys
    private let annenFarge = T.kald

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("\(store.sted.navn) · MET mot \(kildeNavn)").font(S.sora(15)).foregroundStyle(T.dempet)
            if let s = store.sammenligning {
                let andre = (s.kilder ?? []).filter { $0.referanse != true }
                if !andre.isEmpty {
                    Segmentvalg(tittel: "Modell", valg: Binding(get: { valgtKilde(s) }, set: { kilde = $0 }), alternativer: andre.map { ($0.id, kortNavn($0)) })
                }
                let i = (s.kilder ?? []).firstIndex { $0.id == valgtKilde(s) } ?? 1
                let dager = sammendrag(s, i)
                naKort(s, i, dager.first)
                enighet(dager)
                if let tekst = uenighetTekst(dager) {
                    HStack(alignment: .top, spacing: 14) {
                        Image(systemName: "sparkle").font(.system(size: 22)).foregroundStyle(T.lilla)
                        Text(tekst).font(S.sora(17)).foregroundStyle(T.tekst).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(22).kort()
                }
                Segmentvalg(tittel: "Verdi", valg: $felt, alternativer: [(.temp, "Temperatur"), (.nedbor, "Nedbør")])
                tabell(dager)
                if let e = s.enighet {
                    Text("Alle kildene samlet: enighet \(F.heltall(e)) av 100 (\(s.enighetTekst ?? "")) de neste 48 timene.")
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                }
                ForEach(s.utilgjengelige ?? []) { u in
                    Text(u.id == "storm"
                         ? "Kommersiell varselkilde: av til det finnes en avtale. Torden henter aldri noe fra nettsidene til andre værtjenester."
                         : "\(u.navn ?? u.id): \(u.tekst ?? "ikke tilgjengelig").")
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                }
                KrediteringLinje(kilder: ["met", "openmeteo"])
            } else {
                LasterVisning(tekst: "Henter modellene …")
            }
        }
        .task(id: store.sted.id) { await store.hentSammenligning() }
    }

    private var kildeNavn: String {
        guard let s = store.sammenligning, let k = s.kilder?.first(where: { $0.id == valgtKilde(s) }) else { return "modellene" }
        return kortNavn(k)
    }

    private func valgtKilde(_ s: Sammenligning) -> String {
        if !kilde.isEmpty { return kilde }
        return (s.kilder ?? []).first { $0.referanse != true }?.id ?? ""
    }

    private func kortNavn(_ k: Kilde) -> String {
        switch k.id { case "ecmwf": return "ECMWF"; case "icon": return "ICON"; case "gfs": return "GFS"; case "storm": return "Avtalekilde"; default: return k.navn ?? k.id }
    }

    private func sammendrag(_ s: Sammenligning, _ i: Int) -> [DagSammen] {
        let perioder = s.perioder ?? []
        var rekke: [String] = []
        for p in perioder where !rekke.contains(p.dato) { rekke.append(p.dato) }
        return rekke.prefix(7).map { d in
            let ps = perioder.filter { $0.dato == d }
            let met = ps.compactMap { $0.verdier?.first ?? nil }
            let annen = ps.compactMap { p -> KildeVerdi? in
                guard let v = p.verdier, v.indices.contains(i) else { return nil }
                return v[i]
            }
            return DagSammen(dato: d, met: met.compactMap(\.temp).max(), annen: annen.compactMap(\.temp).max(),
                             metMm: met.reduce(0) { $0 + ($1.nedbor ?? 0) }, annenMm: annen.reduce(0) { $0 + ($1.nedbor ?? 0) })
        }
    }

    private func naKort(_ s: Sammenligning, _ i: Int, _ iDag: DagSammen?) -> some View {
        let forste = s.timer?.first
        let metNa = forste?.verdier?.first??.temp
        let annenNa: Double? = {
            guard let v = forste?.verdier, v.indices.contains(i) else { return nil }
            return v[i]?.temp
        }()
        let diff = (metNa ?? 0) - (annenNa ?? 0)
        let dagTimer = (s.timer ?? []).filter { F.isoDato($0.tid, tz: store.tz) == iDag?.dato }
        let metMin = dagTimer.compactMap { $0.verdier?.first??.temp }.min()
        let annenMin = dagTimer.compactMap { t -> Double? in
            guard let v = t.verdier, v.indices.contains(i) else { return nil }
            return v[i]?.temp
        }.min()
        return HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                Text("MET").font(S.mono(14, .semibold)).tracking(1.5).foregroundStyle(metFarge)
                Text(F.grad(metNa)).font(S.tall(52)).foregroundStyle(T.tekst)
                Text("\(F.komma(iDag?.metMm ?? 0)) mm · min \(F.grad(metMin))").font(S.sora(14)).foregroundStyle(T.dempet)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(abs(diff) < 0.5 ? "likt" : (diff > 0 ? "+" : "−") + F.grad(abs(diff)))
                .font(S.sora(15, .semibold)).foregroundStyle(T.tekst)
                .padding(.horizontal, 14).frame(height: 36)
                .background(Color.white.opacity(0.12), in: Capsule())
            VStack(alignment: .trailing, spacing: 8) {
                Text(kildeNavn.uppercased()).font(S.mono(14, .semibold)).tracking(1.5).foregroundStyle(annenFarge)
                Text(F.grad(annenNa)).font(S.tall(52)).foregroundStyle(T.tekst)
                Text("\(F.komma(iDag?.annenMm ?? 0)) mm · min \(F.grad(annenMin))").font(S.sora(14)).foregroundStyle(T.dempet)
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .padding(22)
        .kort()
        .accessibilityElement(children: .combine)
    }

    private func enighet(_ dager: [DagSammen]) -> some View {
        let enige = dager.filter(\.enige).count
        return VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text("\(enige) av \(dager.count)").font(S.tall(48)).foregroundStyle(T.tekst)
                Text("dager der de er enige").font(S.sora(18)).foregroundStyle(T.dempet)
            }
            HStack(spacing: 0) {
                ForEach(dager) { d in
                    VStack(spacing: 8) {
                        ZStack {
                            if d.enige {
                                Circle().fill(.white)
                                Image(systemName: "checkmark").font(.system(size: 18, weight: .semibold)).foregroundStyle(T.bunn)
                            } else {
                                Circle().stroke(annenFarge, lineWidth: 2)
                                Text("≠").font(S.sora(22, .semibold)).foregroundStyle(annenFarge)
                            }
                        }
                        .frame(width: 40, height: 40)
                        Text(F.dagNavn(d.dato, tz: store.tz) == "I dag" ? "ID" : F.forbokstav(d.dato)).font(S.mono(13, .semibold)).foregroundStyle(T.tekst)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(F.dagNavn(d.dato, tz: store.tz)): \(d.enige ? "enige" : "uenige")")
                }
            }
        }
        .padding(22)
        .kort()
    }

    private func uenighetTekst(_ dager: [DagSammen]) -> String? {
        guard let verst = dager.max(by: { abs($0.avvik) < abs($1.avvik) }), abs(verst.avvik) >= 1.5 else {
            return dager.isEmpty ? nil : "Kildene er enige om temperaturen alle dagene."
        }
        let enige = dager.filter(\.enige).count
        let retning = verst.avvik > 0 ? "varmere" : "kaldere"
        return "Størst uenighet er \(F.dagNavn(verst.dato, tz: store.tz).lowercased()): MET er \(F.grad(abs(verst.avvik))) \(retning) (\(F.grad(verst.met)) mot \(F.grad(verst.annen))). Ellers er kildene enige om \(enige) av \(dager.count) dager."
    }

    private func tabell(_ dager: [DagSammen]) -> some View {
        let maksAvvik = max(1, dager.map { felt == .temp ? abs($0.avvik) : abs($0.metMm - $0.annenMm) }.max() ?? 1)
        return VStack(spacing: 0) {
            HStack {
                Spacer().frame(width: 64)
                Text("MET").foregroundStyle(metFarge)
                Text("← varmere").foregroundStyle(T.dempet)
                Spacer()
                Text("varmere →").foregroundStyle(T.dempet)
                Text(kildeNavn.uppercased()).foregroundStyle(annenFarge)
            }
            .font(S.sora(13, .semibold))
            .padding(.bottom, 12)
            ForEach(dager) { d in
                Divider().overlay(T.linje)
                let a: Double? = felt == .temp ? d.met : Optional(d.metMm)
                let b: Double? = felt == .temp ? d.annen : Optional(d.annenMm)
                let avvik = (a ?? 0) - (b ?? 0)
                HStack(spacing: 10) {
                    Text(F.dagNavn(d.dato, tz: store.tz) == "I dag" ? "I dag" : F.kortUkedag(d.dato))
                        .font(S.sora(17, .semibold)).foregroundStyle(T.tekst).frame(width: 54, alignment: .leading)
                    Text(felt == .temp ? F.grad(a) : F.komma(a)).font(S.sora(17)).foregroundStyle(T.tekst).frame(width: 44, alignment: .trailing)
                    AvvikStolpe(avvik: avvik, maks: maksAvvik, metFarge: metFarge, annenFarge: annenFarge, enhet: felt == .temp ? "°" : "")
                        .frame(height: 44)
                    Text(felt == .temp ? F.grad(b) : F.komma(b)).font(S.sora(17)).foregroundStyle(T.tekst).frame(width: 44, alignment: .leading)
                }
                .padding(.vertical, 10)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(20)
        .kort()
    }
}

/// Stolpen fra midten: mot venstre når MET har mest, mot høyre når den andre kilden har mest.
private struct AvvikStolpe: View {
    let avvik: Double
    let maks: Double
    let metFarge: Color
    let annenFarge: Color
    let enhet: String

    var body: some View {
        GeometryReader { g in
            let halv = g.size.width / 2
            let l = CGFloat(min(abs(avvik) / maks, 1)) * (halv - 6)
            ZStack {
                Capsule().fill(Color.white.opacity(0.10)).frame(height: 3)
                Rectangle().fill(Color.white.opacity(0.4)).frame(width: 1.5, height: 18)
                if abs(avvik) >= 0.5 {
                    Capsule()
                        .fill(avvik > 0 ? metFarge : annenFarge)
                        .frame(width: max(14, l), height: 14)
                        .offset(x: avvik > 0 ? -max(14, l) / 2 : max(14, l) / 2)
                    Text(F.komma(abs(avvik), enhet == "°" ? 0 : 1) + enhet)
                        .font(S.sora(12, .semibold))
                        .foregroundStyle(avvik > 0 ? metFarge : annenFarge)
                        .offset(y: -17)
                }
            }
            .frame(width: g.size.width, height: g.size.height)
        }
    }
}
