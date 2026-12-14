import SwiftUI

/* ---------------- Skjold Torden: felles byggeklosser ---------------- */

/// Rund glassknapp med et symbol.
struct GlassRund: View {
    let symbol: String
    var storrelse: CGFloat = 52
    var farge: Color = T.tekst
    var etikett: String
    let handling: () -> Void

    var body: some View {
        Button(action: handling) {
            Image(systemName: symbol)
                .font(.system(size: storrelse * 0.38, weight: .semibold))
                .foregroundStyle(farge)
                .frame(width: storrelse, height: storrelse)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .glass(Circle(), interaktiv: true)
        .accessibilityLabel(etikett)
    }
}

/// Markeringen bak det valgte i segmenter, fanelinja og dagstripa. iOS/macOS 26: en glasslinse som flyter over til det
/// nye valget (glassEffectID i en GlassGruppe). Eldre systemer: en lys kapsel som glir (matchedGeometryEffect).
struct ValgtMarkering<Form: Shape>: View {
    let form: Form
    let navnerom: Namespace.ID
    var id: String = "valgt"
    var tone: Color = Color.white.opacity(0.16)

    var body: some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            form.fill(Color.clear)
                .glassEffect(Glass.regular.tint(tone).interactive(), in: form)
                .glassEffectID(id, in: navnerom)
        } else {
            form.fill(tone)
                .overlay(form.stroke(Color.white.opacity(0.18), lineWidth: 0.6))
                .matchedGeometryEffect(id: id, in: navnerom)
        }
    }
}

/// Segmentvelger som en glasskapsel (Nå / 10 dager / 21 dager, Faktisk / Føles som). Markeringen morpher mellom valgene.
struct Segment<V: Hashable>: View {
    @Binding var valg: V
    let alternativer: [(V, String)]
    var hoyde: CGFloat = 50
    @Namespace private var ns

    var body: some View {
        GlassGruppe(avstand: 0) {
            HStack(spacing: 0) {
                ForEach(alternativer.indices, id: \.self) { i in
                    let v = alternativer[i].0, navn = alternativer[i].1
                    Button {
                        withAnimation(.spring(response: 0.38, dampingFraction: 0.82)) { valg = v }
                    } label: {
                        Text(navn)
                            .font(S.sora(16, valg == v ? .semibold : .regular))
                            .foregroundStyle(valg == v ? T.tekst : T.dempet)
                            .frame(maxWidth: .infinity, minHeight: hoyde - 10)
                            .background { if valg == v { ValgtMarkering(form: Capsule(), navnerom: ns) } }
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(valg == v ? .isSelected : [])
                }
            }
        }
        .padding(5)
        .frame(height: hoyde)
        .glass(Capsule(), tonet: Color(hex: 0x2B3CA8).opacity(0.18))
    }
}

/// Små glasskapsler som velger (Tabell / Graf). Den valgte er tonet i gull og flyter over når du bytter.
struct Brikker<V: Hashable>: View {
    @Binding var valg: V
    let alternativer: [(V, String)]
    @Namespace private var ns

    var body: some View {
        HStack(spacing: 0) {
            GlassGruppe(avstand: 10) {
                HStack(spacing: 10) {
                    ForEach(alternativer.indices, id: \.self) { i in
                        let v = alternativer[i].0, navn = alternativer[i].1
                        Button { withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { valg = v } } label: {
                            Text(navn)
                                .font(S.sora(15, valg == v ? .semibold : .regular))
                                .foregroundStyle(valg == v ? T.tekst : T.dempet)
                                .padding(.horizontal, 18)
                                .frame(height: 38)
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .glass(Capsule(), tonet: valg == v ? T.gull.opacity(0.30) : nil, interaktiv: true)
                        .glassID("brikke-\(i)", i: ns)
                        .accessibilityAddTraits(valg == v ? .isSelected : [])
                    }
                }
            }
            Spacer()
        }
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

/// Topp på undersidene: rund tilbakeknapp og tittel.
struct UndersideTopp: View {
    let tittel: String
    var undertittel: String? = nil
    let tilbake: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 16) {
            GlassRund(symbol: "chevron.left", storrelse: 48, etikett: "Tilbake", handling: tilbake)
                .keyboardShortcut(.escape, modifiers: [])
            VStack(alignment: .leading, spacing: 2) {
                Text(tittel).font(S.sora(28, .semibold, .title)).foregroundStyle(T.tekst).lineLimit(1).minimumScaleFactor(0.7)
                if let undertittel { Text(undertittel).font(S.sora(15)).foregroundStyle(T.dempet) }
            }
            Spacer()
        }
        .accessibilityElement(children: .contain)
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
