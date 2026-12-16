import SwiftUI

/* ---------------- Skjold Torden: 21 dager ---------------- */
// Uke for uke: laveste og høyeste temperatur som en stolpe (spennet), og sannsynligheten for nedbør. Dag 11–21 er
// ensemble fra Open-Meteo og mer usikkert.

struct TjueEnView: View {
    @Environment(TordenStore.self) private var store

    var body: some View {
        let dager = store.langtid?.dager ?? []
        let lav = dager.compactMap(\.tmin).min() ?? -5
        let hoy = dager.compactMap(\.tmaks).max() ?? 5
        let uker = Dictionary(grouping: dager) { F.ukenr($0.dato) }
        let rekke = dager.map { F.ukenr($0.dato) }.reduce(into: [Int]()) { if !$0.contains($1) { $0.append($1) } }
        VStack(alignment: .leading, spacing: 14) {
            if dager.isEmpty {
                if store.langtid == nil { LasterVisning(tekst: "Henter 21 dager …") }
            }
            ForEach(rekke, id: \.self) { u in
                Text("Uke \(u)").font(S.sora(19, .semibold)).foregroundStyle(T.tekst).padding(.top, 6)
                VStack(spacing: 0) {
                    HStack {
                        Spacer().frame(width: 44)
                        Text("Temp. lav / høy").frame(maxWidth: .infinity)
                        Text("Nedbørsjanse").lineLimit(1).minimumScaleFactor(0.8).frame(width: 96, alignment: .trailing)
                    }
                    .font(S.sora(14, .semibold))
                    .foregroundStyle(T.dempet)
                    .padding(.bottom, 10)
                    ForEach(uker[u] ?? []) { d in
                        Divider().overlay(T.linje)
                        LangtidRad(dag: d, lav: lav, hoy: hoy, tz: store.tz)
                    }
                }
                .padding(.horizontal, 20).padding(.vertical, 18)
                .kort()
            }
            if !dager.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Varselet blir mer usikkert jo lenger fram i tid det gjelder. Stolpen viser spennet fra laveste til høyeste temperatur. De første \(store.langtid?.metDager ?? 10) dagene er fra MET Norway, resten er ensemble fra Open-Meteo (svakere tall).")
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                    Button { withAnimation { store.underside = .sammenlign } } label: {
                        Text("MET mot modeller").underline().font(S.sora(14, .semibold)).foregroundStyle(T.tekst)
                    }
                    .buttonStyle(.plain)
                }
                KrediteringLinje(kilder: ["met", "openmeteo"])
            }
        }
        .padding(.top, 4)
    }
}

private struct LangtidRad: View {
    let dag: Dag
    let lav: Double
    let hoy: Double
    let tz: String

    var body: some View {
        let usikker = dag.kilde == "ensemble"
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(F.dagNavn(dag.dato, tz: tz) == "I dag" ? "I dag" : F.kortUkedag(dag.dato)).font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                Text(F.dagNr(dag.dato)).font(S.sora(15)).foregroundStyle(T.dempet)
            }
            .frame(width: 44, alignment: .leading)

            TempTekst(verdi: dag.tmin, font: S.sora(17, .semibold)).frame(width: 38, alignment: .trailing)
            SpennStolpe(fra: dag.tmin ?? 0, til: dag.tmaks ?? 0, lav: lav, hoy: hoy)
                .frame(height: 10)
            TempTekst(verdi: dag.tmaks, font: S.sora(17, .semibold)).frame(width: 38, alignment: .leading)

            HStack(spacing: 6) {
                Text("\(F.heltall(dag.sjanse)) %").font(S.sora(15)).foregroundStyle(T.tekst).monospacedDigit().lineLimit(1).frame(width: 46, alignment: .trailing)
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.10))
                        Capsule().fill(T.regn).frame(width: max(8, g.size.width * min(1, (dag.sjanse ?? 0) / 100)))
                    }
                }
                .frame(width: 36, height: 10)
            }
        }
        .padding(.vertical, 13)
        // Ensembledagene er mer usikre og vises svakere.
        .opacity(usikker ? 0.6 : 1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(F.langDato(dag.dato)): \(F.grad(dag.tmin)) til \(F.grad(dag.tmaks)), \(F.heltall(dag.sjanse)) prosent sjanse for nedbør\(usikker ? ", usikkert" : "")")
    }
}

/// Stolpen med spennet fra laveste til høyeste temperatur, plassert mellom de laveste og høyeste i hele perioden.
struct SpennStolpe: View {
    let fra: Double
    let til: Double
    let lav: Double
    let hoy: Double

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, span = max(hoy - lav, 1)
            let x0 = (fra - lav) / span * w, x1 = (til - lav) / span * w
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.10))
                Capsule()
                    .fill(LinearGradient(colors: [T.temp(fra), T.temp(til)], startPoint: .leading, endPoint: .trailing))
                    .frame(width: max(6, x1 - x0))
                    .offset(x: min(max(0, x0), w - 6))
            }
        }
    }
}
