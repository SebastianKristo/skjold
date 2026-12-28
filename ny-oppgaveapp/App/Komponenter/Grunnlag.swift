import SwiftUI

/// Trykk som svarer med en myk forminsking.
struct Trykkstil: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var ro
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(.rect)
            .scaleEffect(configuration.isPressed && !ro ? 0.96 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Rad i et kort. Mørkner ved trykk uten å endre størrelse.
struct Radstil: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(.rect)
            .background(configuration.isPressed ? Farge.felt : .clear)
    }
}

struct Hovedknapp: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var ro
    enum Slag { case gul, sterk, rolig }
    var slag: Slag = .gul
    @Environment(\.isEnabled) private var paa

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.snart(17, .fet))
            .multilineTextAlignment(.center)
            .padding(.horizontal, 20).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 56)
            .foregroundStyle(slag == .gul ? Farge.paaGul : slag == .sterk ? Farge.bakgrunn : Farge.tekst)
            .background(slag == .gul ? Farge.gul : slag == .sterk ? Farge.tekst : Farge.kort, in: .rect(cornerRadius: 28))
            .opacity(paa ? 1 : 0.4)
            .scaleEffect(configuration.isPressed && !ro ? 0.97 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct Plussknapp: View {
    let trykk: () -> Void

    var body: some View {
        Button(action: trykk) {
            Image(systemName: "plus")
                .font(.system(size: 25, weight: .medium))
                .foregroundStyle(Farge.paaGul)
                .frame(width: 62, height: 62)
                .contentShape(.circle)
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.tint(Farge.gul).interactive(), in: .circle)
        .accessibilityLabel("Ny oppgave")
        .accessibilityIdentifier("pluss")
        .transition(.scale(scale: 0.8).combined(with: .opacity))
    }
}

struct Meldingslinje: View {
    let melding: Melding
    let angre: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Text(melding.tekst).font(.snart(16, .halvfet)).frame(maxWidth: .infinity, alignment: .leading)
            if melding.angre != nil {
                Button("Angre", action: angre)
                    .font(.snart(16, .fet)).underline()
                    .frame(minWidth: 60, minHeight: 44)
                    .accessibilityIdentifier("angre")
            }
        }
        .padding(.leading, 20).padding(.trailing, 8).padding(.vertical, 4)
        .frame(minHeight: 52)
        .foregroundStyle(.white)
        .background(Color(lys: 0x101114, mork: 0x33343A), in: .rect(cornerRadius: 26))
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}

/// Samler rader på ett kort med tynne linjer mellom.
struct Kort<Innhold: View>: View {
    var linje: CGFloat = 52
    @ViewBuilder let innhold: Innhold

    var body: some View {
        VStack(spacing: 0) {
            Group(subviews: innhold) { rader in
                ForEach(rader) { rad in
                    if rad.id != rader.first?.id { Farge.linje.frame(height: 1).padding(.leading, linje) }
                    rad
                }
            }
        }
        .background(Farge.kort)
        .clipShape(.rect(cornerRadius: 24))
    }
}

struct Ikon: View {
    let navn: String
    @Environment(\.dynamicTypeSize) private var tekst
    init(_ navn: String) { self.navn = navn }
    var body: some View {
        Image(systemName: navn).font(.system(.body, weight: .medium)).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .frame(width: tekst > .xLarge ? 32 : 24).accessibilityHidden(true)
    }
}

/// Innholdet i en rad: ikon, tittel, eventuell undertekst, verdi og pil.
struct Radinnhold: View {
    let ikon: String?
    /// Ikonet på en grå flis.
    var flis = false
    var profil = false
    let tittel: String
    var under: String?
    var verdi: String?
    var pil = true
    @Environment(\.dynamicTypeSize) private var tekst

    var body: some View {
        // Med svært stor tekst får verdien sin egen linje under tittelen.
        let stabel = tekst.isAccessibilitySize
        HStack(spacing: 12) {
            if profil { Skjoldmerke(storrelse: 40) }
            else if let ikon {
                if flis { Ikon(ikon).frame(minWidth: 38, minHeight: 38).background(Farge.felt, in: .rect(cornerRadius: 11)) } else { Ikon(ikon) }
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(tittel).font(.snart(16, .halvfet))
                if let under { Text(under).font(.under).foregroundStyle(Farge.dempet) }
                if stabel, let verdi { Text(verdi).font(.snart(16)).foregroundStyle(Farge.dempet).monospacedDigit() }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            if !stabel, let verdi {
                Text(verdi).font(.snart(16)).foregroundStyle(Farge.dempet).monospacedDigit().multilineTextAlignment(.trailing)
            }
            if pil {
                Image(systemName: "chevron.right").font(.system(.footnote, weight: .semibold))
                    .foregroundStyle(Farge.dempet).accessibilityHidden(true)
            }
        }
        .foregroundStyle(Farge.tekst)
        .padding(.horizontal, 16).padding(.vertical, 9)
        .frame(minHeight: 56)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

struct Knapperad: View {
    let ikon: String?
    var flis = false
    let tittel: String
    var under: String?
    var verdi: String?
    var pil = true
    let trykk: () -> Void

    var body: some View {
        Button(action: trykk) { Radinnhold(ikon: ikon, flis: flis, tittel: tittel, under: under, verdi: verdi, pil: pil) }
            .buttonStyle(Radstil())
    }
}

struct Bryterrad: View {
    let ikon: String?
    let tittel: String
    var under: String?
    @Binding var paa: Bool

    var body: some View {
        Toggle(isOn: $paa) {
            HStack(spacing: 12) {
                if let ikon { Ikon(ikon) }
                VStack(alignment: .leading, spacing: 1) {
                    Text(tittel).font(.snart(16, .halvfet))
                    if let under { Text(under).font(.under).foregroundStyle(Farge.dempet) }
                }
            }
        }
        .tint(Farge.hake)
        .padding(.horizontal, 16).padding(.vertical, 9)
        .frame(minHeight: 56)
    }
}

struct Overskrift<Hoyre: View>: View {
    @Environment(\.dynamicTypeSize) private var storrelse
    let tekst: String
    @ViewBuilder var hoyre: Hoyre

    var body: some View {
        // Med svært stor tekst får knappen sin egen linje.
        let stor = storrelse.isAccessibilitySize
        let oppsett = stor ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout())
        oppsett {
            Text(tekst).font(.snart(17, .fet, .headline)).accessibilityAddTraits(.isHeader)
            if !stor { Spacer() }
            hoyre.font(.snart(15, .halvfet, .subheadline)).foregroundStyle(Farge.dempet)
        }
        .padding(.horizontal, 2)
        .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
    }
}

/// «+ Ny liste» ved siden av en overskrift. `Label` får bred luft etter ikonet i en liste.
struct Plusstekst: View {
    let tekst: String
    init(_ tekst: String) { self.tekst = tekst }
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "plus").accessibilityHidden(true)
            Text(tekst).fixedSize(horizontal: false, vertical: true)
        }
        .frame(minHeight: 44).contentShape(.rect)
    }
}

extension Overskrift where Hoyre == EmptyView {
    init(_ tekst: String) { self.init(tekst: tekst) { EmptyView() } }
}

struct TomSide<Handling: View>: View {
    let ikon: String
    let tittel: String
    let tekst: String
    @ViewBuilder var handling: Handling

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: ikon).font(.system(size: 40, weight: .regular)).padding(.bottom, 8).accessibilityHidden(true)
            Text(tittel).font(.snart(20, .fet, .title3))
            Text(tekst).font(.snart(16)).foregroundStyle(Farge.dempet).multilineTextAlignment(.center)
            handling.padding(.top, 14)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24).padding(.vertical, 40)
    }
}

extension TomSide where Handling == EmptyView {
    init(ikon: String, tittel: String, tekst: String) {
        self.init(ikon: ikon, tittel: tittel, tekst: tekst) { EmptyView() }
    }
}

struct Pille: View {
    let tekst: String
    var ikon: String?
    var antall: Int?
    var valgt = false
    var paaHode = false
    let trykk: () -> Void

    var body: some View {
        Button(action: trykk) {
            HStack(spacing: 6) {
                if let ikon { Image(systemName: ikon).accessibilityHidden(true) }
                Text(tekst)
                if let antall { Text("\(antall)").opacity(0.7).monospacedDigit() }
            }
            .font(.snart(15, .halvfet, .subheadline))
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .foregroundStyle(paaHode ? (valgt ? Color(lys: 0x1D3DF2, mork: 0x1B34D6) : Color.white) : (valgt ? Farge.bakgrunn : Farge.tekst))
            .background(paaHode ? Color.white.opacity(valgt ? 1 : 0.14) : (valgt ? Farge.tekst : Farge.felt), in: .capsule)
        }
        .buttonStyle(Trykkstil())
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }
}

/// Legger pillene på flere linjer når det trengs.
struct Flyt: Layout {
    var avstand: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let b = proposal.width ?? .infinity
        let r = plasser(subviews, bredde: b)
        return CGSize(width: b.isFinite ? b : r.bredde, height: r.hoyde)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (s, p) in zip(subviews, plasser(subviews, bredde: bounds.width).punkter) {
            s.place(at: CGPoint(x: bounds.minX + p.x, y: bounds.minY + p.y), proposal: ProposedViewSize(width: bounds.width, height: nil))
        }
    }

    private func plasser(_ s: Subviews, bredde: CGFloat) -> (punkter: [CGPoint], bredde: CGFloat, hoyde: CGFloat) {
        var x: CGFloat = 0, y: CGFloat = 0, linje: CGFloat = 0, storst: CGFloat = 0
        var p: [CGPoint] = []
        for v in s {
            let m = v.sizeThatFits(ProposedViewSize(width: bredde.isFinite ? bredde : nil, height: nil))
            if x > 0, x + m.width > bredde { x = 0; y += linje + avstand; linje = 0 }
            p.append(CGPoint(x: x, y: y))
            x += m.width + avstand
            linje = max(linje, m.height)
            storst = max(storst, x - avstand)
        }
        return (p, storst, y + linje)
    }
}

/// Haken tegnes når oppgaven krysses av.
struct Hake: View {
    @Environment(\.accessibilityReduceMotion) private var ro
    let paa: Bool
    var stoerrelse: CGFloat = 28

    var body: some View {
        ZStack {
            Circle().strokeBorder(paa ? Farge.hake : Farge.dempet, lineWidth: 2)
            Circle().fill(Farge.hake).scaleEffect(paa || ro ? 1 : 0.75).opacity(paa ? 1 : 0)
            Hakestrek().trim(from: 0, to: paa ? 1 : 0)
                .stroke(.white, style: StrokeStyle(lineWidth: 2.6, lineCap: .round, lineJoin: .round))
                .padding(stoerrelse * 0.28)
        }
        .frame(width: stoerrelse, height: stoerrelse)
        .animation(ro ? nil : .snappy(duration: 0.19), value: paa)
    }
}

struct Hakestrek: Shape {
    nonisolated func path(in r: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: r.minX, y: r.midY + r.height * 0.06))
            p.addLine(to: CGPoint(x: r.minX + r.width * 0.36, y: r.maxY - r.height * 0.12))
            p.addLine(to: CGPoint(x: r.maxX, y: r.minY + r.height * 0.14))
        }
    }
}

struct Fremdriftsring: View {
    @Environment(\.accessibilityReduceMotion) private var ro
    let andel: Double
    let bredde: CGFloat
    let spor: Color
    let farge: Color

    var body: some View {
        ZStack {
            Circle().stroke(spor, lineWidth: bredde)
            Circle().trim(from: 0, to: andel)
                .stroke(farge, style: StrokeStyle(lineWidth: bredde, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .opacity(andel > 0 ? 1 : 0)
        }
        .padding(bredde / 2)
        .animation(ro ? nil : .spring(duration: 0.34, bounce: 0.06), value: andel)
    }
}
