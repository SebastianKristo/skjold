import SwiftUI

/* ---------------- Skjold Torden: felles byggeklosser ---------------- */

/// Rund knapp med et symbol. iOS/macOS 26: systemets glassknapp (`.buttonStyle(.glass)` med sirkelform).
/// Eldre systemer: materiale i en sirkel.
struct GlassRund: View {
    let symbol: String
    var storrelse: CGFloat = 52
    var farge: Color = T.tekst
    var etikett: String
    let handling: () -> Void

    var body: some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            Button(action: handling) {
                Image(systemName: symbol)
                    .font(.system(size: storrelse * 0.36, weight: .semibold))
                    .foregroundStyle(farge)
                    .frame(width: storrelse - 16, height: storrelse - 16)
            }
            .buttonStyle(.glass)
            .buttonBorderShape(.circle)
            .accessibilityLabel(etikett)
        } else {
            Button(action: handling) {
                Image(systemName: symbol)
                    .font(.system(size: storrelse * 0.36, weight: .semibold))
                    .foregroundStyle(farge)
                    .frame(width: storrelse, height: storrelse)
                    .background(.ultraThinMaterial, in: Circle())
                    .overlay { Circle().stroke(Color.white.opacity(0.14), lineWidth: 0.7) }
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(etikett)
        }
    }
}

/// Segmentvelger: systemets `Picker` med `.segmented` (Nå / 10 dager / 21 dager, Tabell / Graf, Faktisk / Føles som).
struct Segmentvalg<V: Hashable>: View {
    let tittel: String
    @Binding var valg: V
    let alternativer: [(V, String)]

    var body: some View {
        Picker(tittel, selection: Binding(get: { valg }, set: { ny in withAnimation(.snappy) { valg = ny } })) {
            ForEach(alternativer.indices, id: \.self) { i in
                Text(alternativer[i].1).tag(alternativer[i].0)
            }
        }
        .pickerStyle(.segmented)
        .labelsHidden()
    }
}

/// Overskriften på kortene i Detaljer: lite symbol og store bokstaver.
struct KortEtikett: View {
    let symbol: String
    let tekst: String
    var body: some View {
        HStack(spacing: 7) {
            Image(systemName: symbol).font(.system(size: 12, weight: .semibold))
            Text(tekst.uppercased()).font(S.mono(12, .semibold)).tracking(1.4)
        }
        .foregroundStyle(T.dempet)
        .accessibilityElement(children: .combine)
    }
}

/// Vindpil: peker dit vinden blåser (retningen er der den kommer fra).
struct VindPil: View {
    let retning: Double?
    var storrelse: CGFloat = 14
    var body: some View {
        if let r = retning {
            Image(systemName: "arrow.up")
                .font(.system(size: storrelse, weight: .semibold))
                .rotationEffect(.degrees(r + 180))
                .accessibilityLabel("fra " + F.retningOrd(r))
        }
    }
}

/// Vindskiva på «Nå»: ring med vindstyrken og en liten pil på kanten.
struct VindSkive: View {
    let vind: Double?
    let retning: Double?
    var storrelse: CGFloat = 76

    var body: some View {
        ZStack {
            Circle().stroke(T.tekst.opacity(0.9), lineWidth: 2.5)
            Text(F.heltall(vind)).font(S.tall(storrelse * 0.36)).foregroundStyle(T.tekst)
            if let r = retning {
                Image(systemName: "triangle.fill")
                    .font(.system(size: storrelse * 0.13))
                    .foregroundStyle(T.tekst)
                    .rotationEffect(.degrees(180))
                    .offset(y: -storrelse / 2 - 1)
                    .rotationEffect(.degrees(r))
            }
        }
        .frame(width: storrelse, height: storrelse)
        .accessibilityHidden(true)
    }
}

/// Temperatur farget etter kulde og varme.
struct TempTekst: View {
    let verdi: Double?
    var font: Font = S.sora(17, .semibold)
    var body: some View {
        Text(F.grad(verdi)).font(font).foregroundStyle(T.temp(verdi)).monospacedDigit()
    }
}

/// Melding nederst som forsvinner av seg selv.
struct Toast: View {
    let tekst: String
    var body: some View {
        Text(tekst)
            .font(S.sora(14, .semibold))
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 18).padding(.vertical, 12)
            .glass(Capsule())
            .transition(.move(edge: .top).combined(with: .opacity))
            .accessibilityAddTraits(.isStaticText)
    }
}

/// Krediteringen nederst på sidene (kravet i lisensen: «Data fra MET Norway»).
struct KrediteringLinje: View {
    @Environment(TordenStore.self) private var store
    var kilder: [String] = ["met"]

    var body: some View {
        let tekster = kilder.compactMap { id -> String? in
            guard let k = store.kreditering[id] ?? standard[id] else { return nil }
            return [k.tekst, k.lisens.map { "(\($0))" }].compactMap { $0 }.joined(separator: " ")
        }
        Text(tekster.joined(separator: " · "))
            .font(S.sora(12))
            .foregroundStyle(T.svak)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 8)
    }

    private var standard: [String: Kreditering] {
        ["met": Kreditering(tekst: "Data fra MET Norway", lisens: "CC BY 4.0", lenke: "https://api.met.no/"),
         "openmeteo": Kreditering(tekst: "Modelldata fra Open-Meteo", lisens: "CC BY 4.0", lenke: "https://open-meteo.com/"),
         "frost": Kreditering(tekst: "Observasjoner fra MET Norway (Frost)", lisens: "CC BY 4.0", lenke: "https://frost.met.no/"),
         "noaa": Kreditering(tekst: "Kp-varsel fra NOAA SWPC", lisens: nil, lenke: nil),
         "kartverket": Kreditering(tekst: "Stedsnavn og høyde fra Kartverket", lisens: "CC BY 4.0", lenke: nil),
         "osm": Kreditering(tekst: "© OpenStreetMap-bidragsytere", lisens: "ODbL", lenke: nil)]
    }
}

/// Lasting og feil i innholdet.
struct LasterVisning: View {
    var tekst = "Henter været …"
    var body: some View {
        VStack(spacing: 14) {
            ProgressView().tint(T.tekst).controlSize(.large)
            Text(tekst).font(S.sora(15)).foregroundStyle(T.dempet)
        }
        .frame(maxWidth: .infinity, minHeight: 320)
    }
}

struct FeilVisning: View {
    let tekst: String
    let prov: () -> Void
    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "cloud.bolt").font(.system(size: 36)).foregroundStyle(T.gullLys)
            Text(tekst).font(S.sora(15)).foregroundStyle(T.dempet).multilineTextAlignment(.center)
            Button(action: prov) {
                Text("Prøv igjen").font(S.sora(15, .semibold)).padding(.horizontal, 8)
            }
            .gullKnapp()
            .controlSize(.large)
        }
        .padding(30)
        .frame(maxWidth: .infinity, minHeight: 320)
    }
}

/// Bredden innholdet får på iPad og Mac.
let innholdBredde: CGFloat = 720
