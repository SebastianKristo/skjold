import SwiftUI

// Oppsettveiviseren for serveren (modellen og API-et i SetupWizardModel.swift). Skjolds egen vri, samme som /oppsett
// på web (web/src/pages/ServerSetupWizard.tsx og styles/setupwizard.css, 12.12.2026):
// - øverst en «vifte» av åtte skrå blader, ett per steg, i fargene fra Vifte-merket, og «03 / 08» i mono
// - ett tema per steg med stort stegnummer, stor tung tittel og store valgkort
// - «Serverkortet» som fylles ut mens du svarer (fast til høyre på iPad og Mac, stort på Ferdig)
// - knappene i en flytende kapsel nederst på midten
// Bakgrunnen er den samme som oppsett og innlogging (CLAUDE.md regel 3). iPhone og iPad har Liquid Glass via
// hjelperne i Theme.swift (regel 2); Mac har webens flater, fyll + 1 px kant (Mac/MacSetupWizard.swift). Ikke på Apple TV.

#if os(iOS) || os(macOS)

// MARK: - Delt med Mac: farger og flater

/// Fargene i veiviseren (setupwizard.css).
enum SetupPalette {
    /// Bladene i viften, fra gull til blågrønt (`BLADES` på web, fargene fra Vifte-merket).
    static let blades: [Color] = [
        SetupPalette.hex(0xF0C46A), SetupPalette.hex(0xE9975E), SetupPalette.hex(0xE0705A), SetupPalette.hex(0xC85A84),
        SetupPalette.hex(0xB04A9A), SetupPalette.hex(0x8E6BD8), SetupPalette.hex(0x7A8CFF), SetupPalette.hex(0x5FB3A1),
    ]
    /// Kortene (`--swz-card`).
    static let card = SetupPalette.hex(0x16161A, 0.72)
    /// De sammenfoldbare delene (`.sdisc`).
    static let soft = SetupPalette.hex(0x18181C, 0.6)
    /// Kanten rundt kortene (`--swz-line`).
    static let line = Color.white.opacity(0.09)
    static let green = SetupPalette.hex(0x4ADE80)
    /// Mørk tekst på hvite knapper og valgte brikker.
    static let ink = Color(white: 0.07)

    static func hex(_ value: UInt32, _ opacity: Double = 1) -> Color {
        Color(.sRGB,
              red: Double((value >> 16) & 0xFF) / 255,
              green: Double((value >> 8) & 0xFF) / 255,
              blue: Double(value & 0xFF) / 255,
              opacity: opacity)
    }

    /// Gull glød øverst til venstre som går over i kortfargen (valgte kort og funksjoner som er på).
    static func glow(_ strength: Double) -> LinearGradient {
        LinearGradient(stops: [
            .init(color: Brand.goldLight.opacity(strength), location: 0),
            .init(color: SetupPalette.hex(0x18181C, 0.78), location: 0.6),
        ], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}

extension SetupStep {
    /// Bladfargen til steget i viften.
    var blade: Color { SetupPalette.blades[min(index, SetupPalette.blades.count - 1)] }
}

extension View {
    /// Flaten til kortene i veiviseren: fyll og 1 px kant. iPhone og iPad legger Liquid Glass under fyllet (CLAUDE.md
    /// regel 2); Mac har bare fyll og kant, som webklienten.
    func setupSurface<Fill: ShapeStyle>(_ fill: Fill, cornerRadius: CGFloat = 20, stroke: Color = SetupPalette.line,
                                        dash: [CGFloat] = [], interactive: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        #if os(macOS)
        return self
            .background(shape.fill(fill))
            .overlay(shape.strokeBorder(stroke, style: StrokeStyle(lineWidth: 1, dash: dash)).allowsHitTesting(false))
        #else
        return self
            .background(shape.fill(fill))
            .skjoldGlass(.clear, in: shape, interactive: interactive)
            .overlay(shape.strokeBorder(stroke, style: StrokeStyle(lineWidth: 1, dash: dash)).allowsHitTesting(false))
        #endif
    }

    /// Brikkene (`.swz__chip`): hvit når den er valgt, ellers en mørk kapsel med tynn kant (glass på iPhone og iPad).
    @ViewBuilder
    func setupChipSurface(on: Bool) -> some View {
        if on {
            self.background(Capsule().fill(Color.white))
        } else {
            #if os(macOS)
            self
                .background(Capsule().fill(Color.white.opacity(0.05)))
                .overlay(Capsule().strokeBorder(SetupPalette.line, lineWidth: 1).allowsHitTesting(false))
            #else
            self
                .background(Capsule().fill(Color.white.opacity(0.05)))
                .skjoldGlass(.clear, in: Capsule(), interactive: true)
                .overlay(Capsule().strokeBorder(SetupPalette.line, lineWidth: 1).allowsHitTesting(false))
            #endif
        }
    }
}

// MARK: - Delt med Mac: toppen

/// Et skrått blad med avrundede hjørner (`skewX(-24deg)` rundt midten, som på web).
struct SetupBladeShape: Shape {
    func path(in rect: CGRect) -> Path {
        let skew: CGFloat = tan(24 * CGFloat.pi / 180)
        let base = Path(roundedRect: rect, cornerRadius: min(3, rect.height / 2), style: .continuous)
        // x' = x − tan(24°) · (y − midtY): toppen lener mot høyre og bunnen mot venstre
        return base.applying(CGAffineTransform(a: 1, b: 0, c: -skew, d: 1, tx: skew * rect.midY, ty: 0))
    }
}

/// Fremdriften: åtte blader, ett per steg. Ferdige blader er farget (75 %), det aktive er høyere og gløder, resten er
/// grå. Trykk på et blad du har vært på for å gå dit.
struct SetupFan: View {
    let wizard: SetupWizardModel

    var body: some View {
        HStack(spacing: 6) {
            ForEach(SetupStep.allCases) { step in
                SetupBlade(step: step,
                           current: step == wizard.step,
                           done: step != wizard.step && wizard.visited.contains(step),
                           enabled: wizard.canJump(to: step)) {
                    wizard.jump(to: step)
                }
            }
        }
        .frame(maxWidth: 520)
        .animation(.easeInOut(duration: 0.35), value: wizard.step)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Steg \(wizard.index + 1) av \(SetupStep.allCases.count): \(wizard.step.label)")
    }
}

private struct SetupBlade: View {
    let step: SetupStep
    let current: Bool
    let done: Bool
    let enabled: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            SetupBladeShape()
                .fill(current || done ? step.blade : Color.white.opacity(0.1))
                .opacity(done && !hovering ? 0.75 : 1)
                .frame(height: current ? 14 : 10)
                .shadow(color: current ? step.blade.opacity(0.6) : .clear, radius: 9)
                .frame(maxWidth: .infinity, minHeight: 30)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .allowsHitTesting(enabled)
        .onHover { hovering = $0 && enabled }
        .help(step.label)
        .accessibilityLabel(step.label)
        .accessibilityAddTraits(current ? .isSelected : [])
    }
}

/// «03 / 08» øverst til høyre.
struct SetupCount: View {
    let step: SetupStep

    var body: some View {
        Text(verbatim: "\(step.number) / \(String(format: "%02d", SetupStep.allCases.count))")
            .font(.plexMono(13, medium: true))
            .tracking(1)
            .foregroundStyle(OnboardingPalette.secondary)
            .fixedSize()
            .accessibilityHidden(true)
    }
}

/// Stort stegnummer i mono og gull, stor tung tittel og én forklarende setning.
struct SetupStepHead: View {
    let step: SetupStep
    let text: String
    var large = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: step.number)
                .font(.plexMono(14, medium: true))
                .tracking(2)
                .foregroundStyle(Brand.goldLight)
                .accessibilityHidden(true)
            Text(step.title)
                .font(.system(size: large ? 48 : 34, weight: .heavy))
                .tracking(large ? -1.4 : -0.9)
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            if !text.isEmpty {
                Text(text)
                    .font(.system(size: large ? 17 : 15, weight: .medium))
                    .foregroundStyle(OnboardingPalette.secondary)
                    .lineSpacing(3)
                    .frame(maxWidth: 560, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.bottom, 10)
    }
}

// MARK: - Delt med Mac: Serverkortet

/// En stiplet strek (linjer i Serverkortet som ikke er fylt ut, og skillet under hodet).
struct SetupDashLine: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.midY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        return path
    }
}

/// «Serverkortet»: et ID-kort for serveren som fylles ut steg for steg. Linjene for steg du ikke har vært på ennå er
/// stiplet; trykk på en utfylt linje (eller navnet) for å gå til steget. `done` = det store kortet på Ferdig med
/// «KLAR»-stempel.
struct SetupServerCard: View {
    let wizard: SetupWizardModel
    let username: String?
    var done = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            // Fargestripen øverst: viftens blader side om side
            LinearGradient(colors: SetupPalette.blades, startPoint: .leading, endPoint: .trailing)
                .frame(height: 5)
            head
            SetupDashLine()
                .stroke(Color.white.opacity(0.12), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
                .frame(height: 1)
            VStack(spacing: 0) {
                ForEach(SetupCardLine.all) { line in
                    row(line)
                }
            }
            .padding(.horizontal, 10)
            .padding(.top, 8)
            .padding(.bottom, 12)
        }
        .background(shape.fill(LinearGradient(colors: [SetupPalette.hex(0x222028, Self.fillOpacity),
                                                         SetupPalette.hex(0x121216, Self.fillOpacity + 0.04)],
                                              startPoint: .top, endPoint: .bottom)))
        .clipShape(shape)
        .setupSurface(Color.clear, cornerRadius: 24, stroke: Color.white.opacity(0.1))
        .shadow(color: .black.opacity(0.45), radius: 30, y: 24)
        .animation(.easeInOut(duration: 0.3), value: wizard.step)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Serverkortet")
    }

    #if os(macOS)
    private static let fillOpacity = 0.86
    #else
    // Litt mer gjennomsiktig, så glasset under synes
    private static let fillOpacity = 0.72
    #endif

    private var head: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: "SERVERKORT")
                .font(.plexMono(11, medium: true))
                .tracking(1.8)
                .foregroundStyle(OnboardingPalette.tertiary)
            Button {
                wizard.jump(to: .server)
            } label: {
                Text(wizard.cardName)
                    .font(.system(size: done ? 32 : 26, weight: .bold))
                    .tracking(-0.5)
                    .foregroundStyle(wizard.step == .server ? Brand.goldLight : Color.white)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .allowsHitTesting(wizard.canJump(to: .server))
            .accessibilityLabel("Servernavn: \(wizard.cardName)")
            Text(wizard.cardAddress)
                .font(.plexMono(12))
                .foregroundStyle(OnboardingPalette.secondary)
                .lineLimit(1)
                .truncationMode(.middle)
        }
        .padding(.trailing, done ? 84 : 0)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 22)
        .padding(.top, 20)
        .padding(.bottom, 18)
        .overlay(alignment: .topTrailing) {
            if done {
                SetupStamp().padding(18)
            }
        }
    }

    private func row(_ line: SetupCardLine) -> some View {
        let known = wizard.isKnown(line.step)
        let current = line.step == wizard.step
        let value = wizard.cardValue(line.step, username: username)
        return Button {
            wizard.jump(to: line.step)
        } label: {
            HStack(spacing: 10) {
                Image(systemName: line.systemImage)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(known ? Brand.goldLight : OnboardingPalette.tertiary)
                    .frame(width: 18)
                Text(line.label)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(current ? Color.white : OnboardingPalette.tertiary)
                    .lineLimit(1)
                    .fixedSize()
                Spacer(minLength: 8)
                lineValue(line, known: known, value: value)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .frame(minHeight: 42)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(current ? Brand.goldLight.opacity(0.1) : Color.clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .allowsHitTesting(line.step != .konto && known && wizard.canJump(to: line.step))
        .accessibilityLabel("\(line.label): \(known ? value : "ikke satt ennå")")
        .accessibilityAddTraits(current ? .isSelected : [])
    }

    @ViewBuilder
    private func lineValue(_ line: SetupCardLine, known: Bool, value: String) -> some View {
        if !known {
            SetupDashLine()
                .stroke(Color.white.opacity(0.2), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                .frame(width: 70, height: 1)
        } else if line.step == .biblioteker, let first = wizard.libraries.first {
            // Bibliotekene som brikker; blir det for trangt, det første og «+n», og til slutt bare antallet
            let count = wizard.libraries.count
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 4) {
                    ForEach(wizard.libraries) { library in
                        tag(library.name)
                    }
                }
                HStack(spacing: 4) {
                    tag(first.name)
                    tag("+\(count - 1)")
                }
                tag(count == 1 ? "1 bibliotek" : "\(count) biblioteker")
            }
        } else {
            Text(value)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
                .multilineTextAlignment(.trailing)
                .lineLimit(done ? 2 : 1)
                .truncationMode(.tail)
        }
    }

    private func tag(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 12, weight: .medium))
            .foregroundStyle(.white)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 8)
            .padding(.vertical, 1)
            .background(Capsule().fill(Color.white.opacity(0.1)))
    }
}

/// Det grønne, skrå «KLAR»-stempelet som spretter inn på Ferdig.
struct SetupStamp: View {
    @State private var landed = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Text(verbatim: "KLAR")
            .font(.plexMono(13, medium: true))
            .tracking(2.3)
            .foregroundStyle(SetupPalette.green)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(SetupPalette.green, lineWidth: 2))
            .scaleEffect(landed ? 1 : (reduceMotion ? 1 : 1.8))
            .opacity(landed ? 1 : 0)
            .rotationEffect(.degrees(-8))
            .onAppear {
                let animation: Animation = reduceMotion
                    ? .easeOut(duration: 0.2)
                    : .spring(response: 0.42, dampingFraction: 0.5).delay(0.2)
                withAnimation(animation) { landed = true }
            }
            .accessibilityLabel("Klar")
    }
}

// MARK: - Delt med Mac: byggeklosser

/// Ikonet i en liten gull rute foran valgkort, funksjoner og veier inn (`.swz__choiceIcon`).
struct SetupIconTile: View {
    let systemImage: String
    var on = true
    var size: CGFloat = 38

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: size * 0.45, weight: .medium))
            .foregroundStyle(on ? Brand.goldLight : OnboardingPalette.secondary)
            .frame(width: size, height: size)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(on ? Brand.goldLight.opacity(0.1) : Color.white.opacity(0.06)))
            .accessibilityHidden(true)
    }
}

/// Liten etikett i mono med store bokstaver («HVILKEN BRIKKE?», «KVALITET», «TYPE»).
struct SetupMonoLabel: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text.uppercased())
            .font(.plexMono(12, medium: true))
            .tracking(1.2)
            .foregroundStyle(OnboardingPalette.tertiary)
    }
}

/// Brikker som brytes over flere linjer når det ikke er plass (`flex-wrap`).
struct SetupFlow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0
        var widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0, x + size.width > maxWidth {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width
            widest = max(widest, x)
            x += spacing
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: maxWidth.isFinite ? maxWidth : widest, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX, x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}

/// En brikke (`.swz__chip`): tittel og en liten tekst i mono. Valgt = hvit.
struct SetupChip: View {
    let title: String
    var detail: String? = nil
    /// Den lille teksten i grønt («funnet»).
    var detailFound = false
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Text(title)
                    .font(.system(size: 14, weight: .semibold))
                if let detail {
                    Text(detail)
                        .font(.plexMono(11.5))
                        .foregroundStyle(on ? Color.black.opacity(0.55) : (detailFound ? SetupPalette.green : OnboardingPalette.tertiary))
                }
            }
            .foregroundStyle(on ? SetupPalette.ink : Color.white)
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(height: 40)
            .setupChipSurface(on: on)
            .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .animation(.easeOut(duration: 0.2), value: on)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// «Annet språk …» bak språkbrikkene: en meny med resten av språkene. Viser språket når det er valgt herfra.
struct SetupLanguageMenuChip: View {
    @Binding var selection: String

    var body: some View {
        let other = !SetupOptions.quickLanguages.contains(selection)
        let label = HStack(spacing: 6) {
            Text(other ? SetupOptions.languageName(selection) : "Annet språk …")
            Image(systemName: "chevron.down")
                .font(.system(size: 11, weight: .bold))
        }
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(other ? SetupPalette.ink : Color.white)
        .lineLimit(1)
        .padding(.horizontal, 16)
        .frame(height: 40)
        .setupChipSurface(on: other)
        .contentShape(Capsule())
        #if os(macOS)
        MacWebMenu {
            for option in SetupOptions.otherLanguages(including: selection) {
                MacMenuItem(option.label, checked: option.value == selection) { selection = option.value }
            }
        } label: {
            label
        }
        .accessibilityLabel("Annet språk")
        #else
        Menu {
            ForEach(SetupOptions.otherLanguages(including: selection), id: \.value) { option in
                Button {
                    selection = option.value
                } label: {
                    if option.value == selection {
                        Label(option.label, systemImage: "checkmark")
                    } else {
                        Text(option.label)
                    }
                }
            }
        } label: {
            label
        }
        .accessibilityLabel("Annet språk")
        #endif
    }
}

/// Stort valgkort (radio) på Avspilling: ikon, tittel, tekst og en grønn pille. `vertical` = tre kort side om side;
/// ellers en rad med ikonet til venstre (smal skjerm).
struct SetupChoiceCard: View {
    let on: Bool
    let systemImage: String
    let title: String
    let text: String
    var badge: String? = nil
    var vertical = true
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Group {
                if vertical {
                    VStack(alignment: .leading, spacing: 6) {
                        SetupIconTile(systemImage: systemImage)
                            .padding(.bottom, 8)
                        texts
                    }
                } else {
                    HStack(alignment: .top, spacing: 14) {
                        SetupIconTile(systemImage: systemImage)
                        VStack(alignment: .leading, spacing: 6) { texts }
                    }
                }
            }
            .padding(18)
            .padding(.trailing, 12)
            .frame(maxWidth: .infinity, minHeight: vertical ? 150 : nil, maxHeight: .infinity, alignment: .topLeading)
            .overlay(alignment: .topTrailing) {
                if on {
                    Circle()
                        .fill(Brand.goldLight)
                        .frame(width: 10, height: 10)
                        .background(Circle().fill(Brand.goldLight.opacity(0.22)).frame(width: 18, height: 18))
                        .padding(16)
                        .transition(.scale.combined(with: .opacity))
                }
            }
            .setupSurface(on ? AnyShapeStyle(SetupPalette.glow(0.16)) : AnyShapeStyle(SetupPalette.card),
                          stroke: on ? Brand.goldLight : (hovering ? Color.white.opacity(0.22) : SetupPalette.line),
                          interactive: true)
            .offset(y: hovering && !on ? -2 : 0)
            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
        .buttonStyle(PressScaleStyle())
        .onHover { hovering = $0 }
        .animation(.easeOut(duration: 0.2), value: hovering)
        .animation(.easeOut(duration: 0.2), value: on)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    @ViewBuilder
    private var texts: some View {
        Text(title)
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(.white)
        Text(text)
            .font(.system(size: 13.5))
            .foregroundStyle(OnboardingPalette.secondary)
            .lineSpacing(1.5)
            .fixedSize(horizontal: false, vertical: true)
        if let badge {
            HStack(spacing: 5) {
                Image(systemName: "checkmark")
                    .font(.system(size: 10, weight: .bold))
                Text(badge)
                    .lineLimit(2)
            }
            .font(.plexMono(11.5, medium: true))
            .foregroundStyle(SetupPalette.green)
            .padding(.horizontal, 9)
            .padding(.vertical, 3)
            .background(Capsule().fill(SetupPalette.green.opacity(0.12)))
            .padding(.top, 6)
        }
    }
}

/// Bryteren: systemets bryter i gull på iPhone og iPad, webens bryter (`.aswitch`) på Mac.
struct SetupToggle: View {
    let title: String
    @Binding var isOn: Bool

    var body: some View {
        #if os(macOS)
        WebSwitch(isOn: $isOn, label: title)
        #else
        Toggle(title, isOn: $isOn)
            .labelsHidden()
            .tint(Brand.gold)
        #endif
    }
}

/// Funksjonskort (`.swz__feature`): ikon, tittel, tekst og bryter. Gullkant når det er på; hele kortet kan trykkes.
struct SetupFeatureCard: View {
    let systemImage: String
    let title: String
    let text: String
    @Binding var isOn: Bool
    var disabled = false

    var body: some View {
        let on = isOn && !disabled
        HStack(alignment: .top, spacing: 14) {
            SetupIconTile(systemImage: systemImage, on: on)
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                Text(text)
                    .font(.system(size: 13))
                    .foregroundStyle(OnboardingPalette.secondary)
                    .lineSpacing(1.5)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
            SetupToggle(title: title, isOn: $isOn)
                .disabled(disabled)
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .setupSurface(on ? AnyShapeStyle(SetupPalette.glow(0.1)) : AnyShapeStyle(SetupPalette.card),
                      stroke: on ? Brand.goldLight.opacity(0.55) : SetupPalette.line)
        .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .onTapGesture {
            guard !disabled else { return }
            withAnimation(.easeOut(duration: 0.2)) { isOn.toggle() }
        }
        .opacity(disabled ? 0.5 : 1)
        .animation(.easeOut(duration: 0.2), value: on)
    }
}

/// Én vei inn på Tilgang (`.swz__route`): ikon, tittel, tekst og en adresse eller knapp nederst.
struct SetupRouteCard<Footer: View>: View {
    let systemImage: String
    let title: String
    let text: String
    @ViewBuilder var footer: Footer

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            SetupIconTile(systemImage: systemImage)
            Text(title)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white)
                .padding(.top, 6)
            Text(text)
                .font(.system(size: 13.5))
                .foregroundStyle(OnboardingPalette.secondary)
                .lineSpacing(1.5)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            footer
                .padding(.top, 6)
        }
        .padding(18)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .setupSurface(SetupPalette.card)
    }
}

/// Stort feltkort (`.swz__field`): ikon foran etiketten, feltet og en hjelpetekst. `bare` = uten kort rundt (inne i en
/// sammenfoldbar del).
struct SetupBigField<Content: View>: View {
    var systemImage: String? = nil
    let label: String
    var help: String? = nil
    var bare = false
    @ViewBuilder var content: Content

    var body: some View {
        let inner = VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(Brand.goldLight)
                        .accessibilityHidden(true)
                }
                Text(label)
                    .font(.system(size: 14.5, weight: .semibold))
                    .foregroundStyle(.white)
            }
            content
            if let help {
                Text(help)
                    .font(.system(size: 13))
                    .foregroundStyle(OnboardingPalette.tertiary)
                    .lineSpacing(1.5)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        if bare {
            inner
        } else {
            inner
                .padding(.horizontal, 20)
                .padding(.vertical, 18)
                .setupSurface(SetupPalette.card)
        }
    }
}

/// Tekstfelt: egen boks med glasskortet rundt på iPhone og iPad, webens felt (`.afield`) på Mac. Hemmelige felt har et øye.
struct SetupTextInput: View {
    let label: String
    @Binding var text: String
    var prompt: String = ""
    var secure = false
    var mono = false
    /// Vanlig tekst med stor forbokstav (navn); ellers som adresser og nøkler.
    var plainText = false
    /// Tastatur for adresser (iPhone og iPad).
    var url = false
    @State private var reveal = false

    var body: some View {
        #if os(macOS)
        WebTextField(label: label, text: $text, prompt: prompt.isEmpty ? nil : prompt, secure: secure, width: nil, mono: mono)
        #else
        HStack(spacing: 10) {
            Group {
                if secure && !reveal {
                    SecureField(label, text: $text, prompt: promptText)
                } else {
                    TextField(label, text: $text, prompt: promptText)
                        .keyboardType(url ? .URL : .default)
                        .autocorrectionDisabled(!plainText)
                        .textInputAutocapitalization(plainText ? TextInputAutocapitalization.sentences : TextInputAutocapitalization.never)
                }
            }
            .font(mono ? .plexMono(15) : .system(size: 16))
            .foregroundStyle(.white)
            .textFieldStyle(.plain)
            if secure {
                Button {
                    reveal.toggle()
                } label: {
                    Image(systemName: reveal ? "eye.slash" : "eye")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(OnboardingPalette.secondary)
                        .frame(width: 34, height: 34)
                        .contentShape(Rectangle())
                }
                .skjoldPlainButton()
                .accessibilityLabel(reveal ? "Skjul" : "Vis")
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 46)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.white.opacity(0.06)))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(OnboardingPalette.fieldStroke, lineWidth: 1))
        #endif
    }

    #if !os(macOS)
    private var promptText: Text {
        Text(prompt).foregroundStyle(OnboardingPalette.tertiary)
    }
    #endif
}

/// Valgfrie innstillinger som kan foldes ut («Bak en omvendt proxy eller VPN?», «Egen TMDB-nøkkel»).
struct SetupDisclosure<Content: View>: View {
    let title: String
    let description: String
    @ViewBuilder var content: Content
    @State private var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.spring(duration: 0.3)) { open.toggle() }
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(OnboardingPalette.secondary)
                        .rotationEffect(.degrees(open ? 90 : 0))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title)
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(.white)
                        Text(description)
                            .font(.system(size: 13.5))
                            .foregroundStyle(OnboardingPalette.secondary)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 16)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(open ? .isSelected : [])
            if open {
                content
                    .padding(.horizontal, 20)
                    .padding(.bottom, 18)
                    .transition(.opacity)
            }
        }
        .setupSurface(SetupPalette.soft)
    }
}

/// Lenkeknapp (`.swz__link`): «Bla gjennom», «Sett opp ↗», «Koble til en enhet ↗», «+ Legg til mappe».
struct SetupLinkButton: View {
    let title: String
    var systemImage: String? = nil
    /// Ikonet etter teksten (↗) eller foran (+).
    var iconAfter = true
    let action: () -> Void
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let systemImage, !iconAfter {
                    Image(systemName: systemImage).font(.system(size: 12, weight: .bold))
                }
                Text(title)
                if let systemImage, iconAfter {
                    Image(systemName: systemImage).font(.system(size: 12, weight: .bold))
                }
            }
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(.white)
            .lineLimit(1)
            .padding(.horizontal, 12)
            .frame(height: 36)
            .setupSurface(Color.white.opacity(hovering ? 0.12 : 0.06), cornerRadius: 10, stroke: .clear, interactive: true)
            .contentShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
        .buttonStyle(PressScaleStyle())
        .onHover { hovering = $0 && isEnabled }
        .opacity(isEnabled ? 1 : 0.5)
        .fixedSize()
    }
}

/// Liten rund ikonknapp (fjern mappen).
struct SetupIconButton: View {
    let systemImage: String
    let label: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 36, height: 36)
                .setupSurface(Color.white.opacity(hovering ? 0.12 : 0.06), cornerRadius: 18, stroke: .clear, interactive: true)
                .contentShape(Circle())
        }
        .buttonStyle(PressScaleStyle(hover: .circle))
        .onHover { hovering = $0 }
        .help(label)
        .accessibilityLabel(label)
    }
}

/// Hvit kapselknapp i skjemaene («Legg til bibliotek»).
struct SetupWhiteButton: View {
    let title: String
    var busy = false
    let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy {
                    ProgressView().controlSize(.small).tint(SetupPalette.ink)
                }
                Text(title)
            }
            .font(.system(size: 14.5, weight: .semibold))
            .foregroundStyle(SetupPalette.ink)
            .lineLimit(1)
            .padding(.horizontal, 18)
            .frame(height: 40)
            .background(Capsule().fill(Color.white))
            .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .opacity(isEnabled ? 1 : 0.5)
        .fixedSize()
    }
}

/// Typen i «Nytt bibliotek» (`.swz__types`): to store brikker, den valgte er hvit.
struct SetupTypeButton: View {
    let title: String
    let systemImage: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: systemImage).font(.system(size: 20))
                Text(title).font(.system(size: 15, weight: .semibold))
            }
            .foregroundStyle(on ? SetupPalette.ink : OnboardingPalette.secondary)
            .frame(maxWidth: .infinity)
            .frame(height: 64)
            .setupSurface(on ? AnyShapeStyle(Color.white) : AnyShapeStyle(Color.white.opacity(0.04)), cornerRadius: 16,
                          stroke: on ? Color.white : Color.white.opacity(0.07), interactive: true)
            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(PressScaleStyle())
        .animation(.easeOut(duration: 0.2), value: on)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Et bibliotek i hylla (`.swz__spine`): rødlig gradient for filmer, blålig for serier.
struct SetupSpine: View {
    let library: SetupWizardLibrary

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        let tint = library.isShows ? SetupPalette.hex(0x7A8CFF, 0.22) : SetupPalette.hex(0xE0705A, 0.24)
        // Navnet og mappene nederst, ikonet øverst
        VStack(alignment: .leading, spacing: 4) {
            Text(library.name)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(2)
            Text(library.paths.joined(separator: " · "))
                .font(.plexMono(11.5))
                .foregroundStyle(OnboardingPalette.secondary)
                .lineLimit(1)
                .truncationMode(.middle)
        }
        .padding(.top, 34)
        .frame(maxWidth: .infinity, minHeight: 92, alignment: .bottomLeading)
        .overlay(alignment: .topLeading) {
            Image(systemName: library.isShows ? "tv" : "film")
                .font(.system(size: 20))
                .foregroundStyle(Color.white.opacity(0.85))
                .accessibilityHidden(true)
        }
        .padding(14)
        .background(shape.fill(LinearGradient(stops: [
            .init(color: tint, location: 0),
            .init(color: SetupPalette.hex(0x18181C, 0.8), location: 0.7),
        ], startPoint: .topLeading, endPoint: .bottomTrailing)))
        .overlay(shape.strokeBorder(SetupPalette.line, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

/// En adresse i mono som kan kopieres (`.swz__addr`).
struct SetupAddress: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.plexMono(12.5))
            .foregroundStyle(.white)
            .lineLimit(1)
            .truncationMode(.middle)
            .textSelection(.enabled)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.white.opacity(0.06)))
    }
}

/// Rød feillinje med ⓘ: onboardingens feillinje på iPhone og iPad, webens på Mac.
struct SetupErrorLine: View {
    let text: String

    var body: some View {
        #if os(macOS)
        WebErrorLine(text: text)
        #else
        OnboardingErrorRow(message: text)
        #endif
    }
}

// MARK: - Delt med Mac: knappekapselen

/// Knappene i en flytende kapsel nederst (`.swz__dock`): rund ←, «Hopp over» og hvit «Fortsett ›»; på Ferdig
/// «Åpne innstillingene» og «Gå til Skjold». Liquid Glass på iPhone og iPad, webens flate på Mac. `expand` = kapselen
/// fyller bredden (iPhone).
struct SetupDock: View {
    let wizard: SetupWizardModel
    var expand = false
    let onSave: () -> Void
    let onOpenSettings: () -> Void
    let onFinish: () -> Void

    var body: some View {
        GlassGroup(spacing: 8) {
            HStack(spacing: 6) {
                if wizard.step == .ferdig {
                    SetupDockTextButton(title: "Åpne innstillingene", action: onOpenSettings)
                    SetupDockCTA(title: "Gå til Skjold", systemImage: "arrow.up.right", expand: expand, action: onFinish)
                } else {
                    SetupDockBackButton(enabled: wizard.canGoBack) { wizard.back() }
                    SetupDockTextButton(title: "Hopp over") { wizard.skip() }
                    SetupDockCTA(title: wizard.saving ? "Lagrer …" : "Fortsett",
                                 systemImage: wizard.saving ? nil : "chevron.right",
                                 busy: wizard.saving, expand: expand, action: onSave)
                        .disabled(wizard.saving || !wizard.isLoaded)
                }
            }
            .padding(6)
            .frame(maxWidth: expand ? .infinity : nil)
            .modifier(SetupDockSurface())
        }
        .shadow(color: .black.opacity(0.55), radius: 25, y: 18)
        .animation(.spring(duration: 0.35), value: wizard.step == .ferdig)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Veiviseren")
    }
}

private struct SetupDockSurface: ViewModifier {
    func body(content: Content) -> some View {
        #if os(macOS)
        content
            .background(Capsule().fill(SetupPalette.hex(0x141418, 0.82)))
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.12), lineWidth: 1).allowsHitTesting(false))
        #else
        content
            .background(Capsule().fill(Color.black.opacity(0.22)))
            .skjoldGlass(.regular, in: Capsule())
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.12), lineWidth: 1).allowsHitTesting(false))
        #endif
    }
}

private struct SetupDockBackButton: View {
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "chevron.left")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 46, height: 46)
                .background(Circle().fill(Color.white.opacity(0.08)))
                .contentShape(Circle())
        }
        .buttonStyle(PressScaleStyle(hover: .circle))
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.3)
        .help("Tilbake")
        .accessibilityLabel("Tilbake")
    }
}

private struct SetupDockTextButton: View {
    let title: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .padding(.horizontal, 16)
                .frame(height: 46)
                .background(Capsule().fill(Color.white.opacity(hovering ? 0.08 : 0)))
                .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .onHover { hovering = $0 }
        .fixedSize()
    }
}

private struct SetupDockCTA: View {
    let title: String
    var systemImage: String? = nil
    var busy = false
    var expand = false
    let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if busy {
                    ProgressView().controlSize(.small).tint(SetupPalette.ink)
                }
                Text(title)
                if let systemImage {
                    Image(systemName: systemImage).font(.system(size: 13, weight: .bold))
                }
            }
            .font(.system(size: 15.5, weight: .semibold))
            .foregroundStyle(SetupPalette.ink)
            .lineLimit(1)
            .padding(.leading, 26)
            .padding(.trailing, 24)
            .frame(maxWidth: expand ? .infinity : nil)
            .frame(height: 46)
            .background(Capsule().fill(Color.white))
            .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .opacity(isEnabled ? 1 : 0.6)
    }
}

// MARK: - Delt med Mac: innholdet i stegene

/// Innholdet i ett steg: hodet, valgene og hintet om hvor det finnes i Innstillinger. Det samme på iPhone, iPad og Mac;
/// flatene og kontrollene følger plattformen (se byggeklossene over). `width` er bredden innholdet har, og avgjør om
/// kortene står side om side.
struct SetupStepContent: View {
    @Bindable var wizard: SetupWizardModel
    let username: String?
    let width: CGFloat
    var large = false
    /// «… på web» i hintet (iPhone og iPad, der serverinnstillingene ligger i nettleseren).
    var hintOnWeb = false
    let onRetry: () -> Void
    let onBrowse: (SetupFolderRequest) -> Void
    let onAddLibrary: () -> Void
    let onLinkDevice: () -> Void
    let onOpenWeb: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if let loadError = wizard.loadError {
                SetupErrorLine(text: "Fikk ikke hentet innstillingene: \(loadError)")
                SetupLinkButton(title: "Prøv igjen", systemImage: "arrow.clockwise", iconAfter: false, action: onRetry)
            } else if !wizard.isLoaded {
                HStack(spacing: 10) {
                    ProgressView().controlSize(.small).tint(.white)
                    Text("Henter innstillingene …").foregroundStyle(OnboardingPalette.secondary)
                }
                .padding(.vertical, 24)
            } else {
                SetupStepHead(step: wizard.step,
                              text: wizard.step == .ferdig ? wizard.doneText : wizard.step.text,
                              large: large)
                stepBody
                if let hint = wizard.step.hint(onWeb: hintOnWeb) {
                    Text(hint)
                        .font(.system(size: 13))
                        .foregroundStyle(OnboardingPalette.tertiary)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 6)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var stepBody: some View {
        switch wizard.step {
        case .konto: EmptyView()
        case .server: serverStep
        case .avspilling: playbackStep
        case .biblioteker: librariesStep
        case .metadata: metadataStep
        case .tilgang: accessStep
        case .funksjoner: featuresStep
        case .ferdig: doneStep
        }
    }

    // MARK: Server

    private var serverStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            SetupBigField(systemImage: "server.rack", label: "Servernavn", help: "Vises på innloggingen og i appene.") {
                SetupTextInput(label: "Servernavn", text: $wizard.draft.serverName, prompt: "Skjold", plainText: true)
            }
            SetupBigField(systemImage: "globe", label: "Offentlig adresse",
                          help: "Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud.") {
                SetupTextInput(label: "Offentlig adresse", text: $wizard.draft.remoteUrl, prompt: "https://media.eksempel.no",
                               mono: true, url: true)
            }
            SetupDisclosure(title: "Bak en omvendt proxy eller VPN?", description: "Valgfritt") {
                SetupBigField(systemImage: "network", label: "Lokale nettverk",
                              help: "Adresser (CIDR) som alltid regnes som hjemme, i tillegg til private adresser. Tomt = bare private nett.",
                              bare: true) {
                    SetupTextInput(label: "Lokale nettverk", text: $wizard.draft.localNetworks,
                                   prompt: "192.168.1.0/24, 10.8.0.0/16", mono: true)
                }
            }
        }
    }

    // MARK: Avspilling

    private var playbackStep: some View {
        let mode = wizard.playbackMode
        return VStack(alignment: .leading, spacing: 18) {
            if width >= 560 {
                HStack(alignment: .top, spacing: 12) { choices(vertical: true) }
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                VStack(spacing: 10) { choices(vertical: false) }
            }
            if mode == .gpu {
                VStack(alignment: .leading, spacing: 10) {
                    SetupMonoLabel("Hvilken brikke?")
                    SetupFlow(spacing: 8) {
                        ForEach(SetupOptions.hardwareKinds, id: \.self) { kind in
                            let found = wizard.foundHardware.contains(kind)
                            SetupChip(title: SetupOptions.hardwareNames[kind] ?? kind,
                                      detail: found ? "funnet" : SetupOptions.hardwareHints[kind],
                                      detailFound: found,
                                      on: wizard.draft.hwAccel == kind) {
                                wizard.draft.hwAccel = kind
                                Haptikk.valg()
                            }
                        }
                    }
                    if wizard.foundNoHardware {
                        Label("Fant ingen grafikkbrikke ffmpeg kan bruke. Velg «Bare prosessoren» hvis du er usikker.",
                              systemImage: "exclamationmark.triangle")
                            .font(.system(size: 13.5, weight: .medium))
                            .foregroundStyle(Brand.goldLight)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .transition(.opacity)
            }
            if mode != .off {
                VStack(alignment: .leading, spacing: 10) {
                    SetupMonoLabel("Kvalitet")
                    CapsuleSegmented(options: SetupOptions.quality.map { ($0.value, $0.label) },
                                     selection: $wizard.draft.transcodeQuality)
                }
                .transition(.opacity)
            }
            SetupFeatureCard(systemImage: "eye", title: "HDR-tonemapping",
                             text: "Gjør HDR-video om til vanlig bilde for skjermer som ikke kan vise HDR, så fargene ikke blir bleke.",
                             isOn: $wizard.draft.hdrToneMapping, disabled: wizard.draft.disableVideoTranscoding)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private func choices(vertical: Bool) -> some View {
        let mode = wizard.playbackMode
        SetupChoiceCard(on: mode == .gpu, systemImage: "bolt.fill", title: "Grafikkbrikken",
                        text: "Raskest og sparer strøm. Anbefalt når serveren har en.",
                        badge: wizard.foundHardwareBadge, vertical: vertical) { pick(.gpu) }
        SetupChoiceCard(on: mode == .cpu, systemImage: "cpu", title: "Bare prosessoren",
                        text: "Virker overalt, men bruker mer kraft på 4K.", vertical: vertical) { pick(.cpu) }
        SetupChoiceCard(on: mode == .off, systemImage: "stop.circle", title: "Ikke gjør om video",
                        text: "Filene spilles som de er. Lyd og pakking gjøres fortsatt om.", vertical: vertical) { pick(.off) }
    }

    private func pick(_ mode: SetupPlaybackMode) {
        guard wizard.playbackMode != mode else { return }
        withAnimation(.spring(duration: 0.3)) { wizard.playbackMode = mode }
        Haptikk.valg()
    }

    // MARK: Biblioteker

    private var librariesStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            if !wizard.libraries.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 10)], alignment: .leading, spacing: 10) {
                    ForEach(wizard.libraries) { library in
                        SetupSpine(library: library)
                    }
                }
            }
            newLibrary
        }
    }

    private var newLibrary: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(wizard.libraries.isEmpty ? "Første bibliotek" : "Ett til?")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
            SetupMonoLabel("Type").padding(.top, 6)
            HStack(spacing: 10) {
                SetupTypeButton(title: "Filmer", systemImage: "film", on: wizard.newLibraryType == "movies") {
                    wizard.newLibraryType = "movies"
                }
                SetupTypeButton(title: "Serier", systemImage: "tv", on: wizard.newLibraryType == "shows") {
                    wizard.newLibraryType = "shows"
                }
            }
            SetupMonoLabel("Navn").padding(.top, 6)
            SetupTextInput(label: "Navn", text: $wizard.newLibraryName, prompt: wizard.fallbackLibraryName, plainText: true)
            SetupMonoLabel("Mapper").padding(.top, 6)
            ForEach(wizard.newLibraryPaths.indices, id: \.self) { index in
                pathRow(index)
            }
            if let error = wizard.libraryError {
                SetupErrorLine(text: error)
            }
            if let notice = wizard.libraryNotice {
                Label(notice, systemImage: "checkmark")
                    .font(.system(size: 13.5, weight: .medium))
                    .foregroundStyle(SetupPalette.green)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) {
                    addFolderButton
                    Spacer(minLength: 8)
                    addLibraryButton
                }
                VStack(alignment: .leading, spacing: 10) {
                    addFolderButton
                    addLibraryButton
                }
            }
            .padding(.top, 6)
        }
        .padding(.horizontal, 22)
        .padding(.top, 20)
        .padding(.bottom, 22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .setupSurface(SetupPalette.hex(0x141418, 0.6), stroke: Color.white.opacity(0.18), dash: [6, 5])
    }

    private func pathRow(_ index: Int) -> some View {
        let current = wizard.newLibraryPaths.indices.contains(index) ? wizard.newLibraryPaths[index] : ""
        return HStack(spacing: 8) {
            Image(systemName: "folder")
                .font(.system(size: 15))
                .foregroundStyle(OnboardingPalette.secondary)
                .frame(width: 20)
                .accessibilityHidden(true)
            SetupTextInput(label: "Mappe \(index + 1)", text: Binding(
                get: { wizard.newLibraryPaths.indices.contains(index) ? wizard.newLibraryPaths[index] : "" },
                set: { wizard.setPath($0, at: index) }
            ), prompt: wizard.pathPrompt, mono: true)
            SetupLinkButton(title: "Bla gjennom") {
                onBrowse(SetupFolderRequest(index: index, initial: current))
            }
            if wizard.newLibraryPaths.count > 1 {
                SetupIconButton(systemImage: "xmark", label: "Fjern mappen") {
                    wizard.removePath(at: index)
                }
            }
        }
    }

    private var addFolderButton: some View {
        SetupLinkButton(title: "Legg til mappe", systemImage: "plus", iconAfter: false) {
            wizard.addPath()
        }
    }

    private var addLibraryButton: some View {
        SetupWhiteButton(title: wizard.addingLibrary ? "Legger til …" : "Legg til bibliotek", busy: wizard.addingLibrary,
                         action: onAddLibrary)
            .disabled(wizard.addingLibrary || wizard.cleanLibraryPaths.isEmpty)
    }

    // MARK: Metadata

    private var metadataStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 10) {
                SetupMonoLabel("Titler og beskrivelser")
                SetupFlow(spacing: 8) {
                    ForEach(SetupOptions.quickLanguages, id: \.self) { code in
                        SetupChip(title: SetupOptions.languageName(code), on: wizard.draft.metadataLanguage == code) {
                            wizard.draft.metadataLanguage = code
                            Haptikk.valg()
                        }
                    }
                    SetupLanguageMenuChip(selection: $wizard.draft.metadataLanguage)
                }
            }
            SetupBigField(systemImage: "captions.bubble", label: "Undertekstspråk", help: "Språkkoder i rekkefølge, f.eks. nor,eng.") {
                SetupTextInput(label: "Undertekstspråk", text: $wizard.draft.subtitleLanguages, prompt: "nor,eng", mono: true)
            }
            openSubtitles
            SetupDisclosure(title: "Egen TMDB-nøkkel", description: "Valgfritt. Skjold virker uten.") {
                SetupBigField(systemImage: "key", label: "TMDB API-nøkkel",
                              help: "Gratis på themoviedb.org. Gir egne grenser for oppslag.", bare: true) {
                    SetupTextInput(label: "TMDB API-nøkkel", text: $wizard.draft.tmdbApiKey, prompt: "API-nøkkel",
                                   secure: true, mono: true)
                }
            }
        }
    }

    private var openSubtitles: some View {
        let on = wizard.openSubtitlesOn
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 14) {
                SetupIconTile(systemImage: "text.bubble", on: on)
                VStack(alignment: .leading, spacing: 4) {
                    Text("OpenSubtitles")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                    Text("Den største samlingen av undertekster. Krever en gratis konto.")
                        .font(.system(size: 13))
                        .foregroundStyle(OnboardingPalette.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                SetupToggle(title: "OpenSubtitles", isOn: $wizard.openSubtitlesOn.animation(.spring(duration: 0.3)))
            }
            .padding(16)
            if on {
                VStack(alignment: .leading, spacing: 14) {
                    SetupBigField(label: "Brukernavn", bare: true) {
                        SetupTextInput(label: "Brukernavn", text: $wizard.draft.openSubtitlesUsername, prompt: "Brukernavn")
                    }
                    SetupBigField(label: "Passord", bare: true) {
                        SetupTextInput(label: "Passord", text: $wizard.draft.openSubtitlesPassword, prompt: "Passord", secure: true)
                    }
                    SetupBigField(label: "API-nøkkel", help: "Valgfritt. Lag en under «API consumers» på kontoen din.", bare: true) {
                        SetupTextInput(label: "API-nøkkel", text: $wizard.draft.openSubtitlesApiKey, prompt: "API-nøkkel",
                                       secure: true, mono: true)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
                .transition(.opacity)
            }
        }
        .setupSurface(on ? AnyShapeStyle(SetupPalette.glow(0.1)) : AnyShapeStyle(SetupPalette.card),
                      stroke: on ? Brand.goldLight.opacity(0.55) : SetupPalette.line)
    }

    // MARK: Tilgang

    private var accessStep: some View {
        Group {
            if width >= 540 {
                HStack(alignment: .top, spacing: 12) { routes }
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                VStack(spacing: 12) { routes }
            }
        }
    }

    @ViewBuilder
    private var routes: some View {
        let draft = wizard.draft
        SetupRouteCard(systemImage: "house", title: "Hjemme", text: "Den lokale adressen. Brukes også til casting.") {
            SetupAddress(text: wizard.localAddress ?? (wizard.localAddressLoaded ? "Fant ikke adressen" : "Finner adressen …"))
        }
        SetupRouteCard(systemImage: "globe", title: "Utenfra",
                       text: !draft.remoteUrl.isEmpty ? "Den offentlige adressen du valgte."
                           : draft.cloudPairedAt != nil ? "Koblet til Skjold Cloud."
                           : "Ikke satt opp ennå. Skjold Cloud gir tilgang uten å åpne porter.") {
            if !draft.remoteUrl.isEmpty {
                SetupAddress(text: draft.remoteUrl)
            } else if draft.cloudPairedAt != nil {
                Label("Skjold Cloud", systemImage: "checkmark")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(SetupPalette.green)
            } else {
                SetupLinkButton(title: "Sett opp", systemImage: "arrow.up.right") {
                    onOpenWeb("/settings/server/fjerntilgang")
                }
            }
        }
        SetupRouteCard(systemImage: "tv", title: "TV eller ny enhet",
                       text: "Vis koden fra appen her, så slipper du å skrive passord på fjernkontrollen.") {
            SetupLinkButton(title: "Koble til en enhet", systemImage: "arrow.up.right", action: onLinkDevice)
        }
    }

    // MARK: Funksjoner

    private struct Feature: Identifiable {
        let systemImage: String
        let title: String
        let text: String
        let isOn: Binding<Bool>
        var id: String { title }
    }

    private var features: [Feature] {
        [
            Feature(systemImage: "forward.end", title: "Hopp over intro og rulletekst",
                    text: "Skjold finner introer og rulletekster. Bruker prosessoren når nye episoder kommer.",
                    isOn: $wizard.skipMarkers),
            Feature(systemImage: "rectangle.split.3x1", title: "Forhåndsbilder i tidslinjen",
                    text: "Små bilder når du spoler. Lages om natten og når nye filer kommer.", isOn: $wizard.trickplay),
            Feature(systemImage: "arrow.triangle.2.circlepath", title: "Skann automatisk",
                    text: "Nye filer dukker opp av seg selv når de legges i mappene.", isOn: $wizard.draft.libraryAutoScan),
            Feature(systemImage: "square.stack.3d.up", title: "Lag samlinger",
                    text: "Filmserier samles, f.eks. alle filmene i en trilogi.", isOn: $wizard.draft.autoCollections),
            Feature(systemImage: "music.note", title: "Temamusikk",
                    text: "Spiller seriens kjenningsmelodi lavt på detaljsiden.", isOn: $wizard.draft.themeMusicEnabled),
            Feature(systemImage: "checkmark.shield", title: "Sikkerhetskopi av databasen",
                    text: "Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke.", isOn: $wizard.draft.backupEnabled),
            Feature(systemImage: "trash", title: "Tillat sletting av media",
                    text: "Administratorer kan slette filer fra disken i appene og på web.", isOn: $wizard.draft.allowMediaDeletion),
        ]
    }

    private var featuresStep: some View {
        let columns = width >= 500 ? 2 : 1
        let items = features
        let rows = stride(from: 0, to: items.count, by: columns).map { Array(items[$0..<min($0 + columns, items.count)]) }
        return VStack(spacing: 12) {
            ForEach(rows.indices, id: \.self) { index in
                HStack(alignment: .top, spacing: 12) {
                    ForEach(rows[index]) { item in
                        SetupFeatureCard(systemImage: item.systemImage, title: item.title, text: item.text, isOn: item.isOn)
                    }
                    if rows[index].count < columns {
                        Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: Ferdig

    private var doneStep: some View {
        SetupServerCard(wizard: wizard, username: username, done: true)
            .frame(maxWidth: 520, alignment: .leading)
    }
}

#endif

#if os(iOS)

// MARK: - iPhone og iPad

struct ServerSetupWizard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var wizard = SetupWizardModel()
    @State private var browse: SetupFolderRequest?
    @State private var showLinkDevice = false

    var body: some View {
        ZStack {
            OnboardingBackground()
            GeometryReader { geo in
                // iPad (vanlig bredde): Serverkortet fast til høyre. iPhone og smale vinduer: bare på Ferdig.
                let wide = sizeClass == .regular && geo.size.width >= 700
                layout(width: geo.size.width, wide: wide)
            }
        }
        .environment(\.colorScheme, .dark)
        .task { await wizard.load(model.api) }
        .sheet(item: $browse) { request in
            SetupFolderSheet(initial: request.initial) { path in
                wizard.setPath(path, at: request.index)
            }
            .environment(model)
        }
        .sheet(isPresented: $showLinkDevice) {
            LinkDeviceSheet().environment(model)
        }
    }

    // MARK: Oppsett

    private func layout(width: CGFloat, wide: Bool) -> some View {
        let side: CGFloat = wide ? 40 : 20
        let final = wizard.step == .ferdig
        let showCard = wide && !final
        let cardWidth: CGFloat = width >= 1100 ? 340 : 300
        let gap: CGFloat = width >= 1100 ? 64 : 36
        let inner = min(1180, width) - side * 2
        let mainWidth = max(0, min(final ? 720 : 660, inner - (showCard ? cardWidth + gap : 0)))
        return VStack(spacing: 0) {
            topBar(wide: wide)
                .padding(.horizontal, side)
                .frame(maxWidth: 1180)
            HStack(alignment: .top, spacing: showCard ? gap : 0) {
                mainColumn(mainWidth: mainWidth, wide: wide, side: side, alone: !showCard)
                if showCard {
                    ScrollView {
                        SetupServerCard(wizard: wizard, username: model.user?.username)
                            .padding(.top, 36)
                            .padding(.bottom, 24)
                    }
                    .scrollIndicators(.hidden)
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(width: cardWidth)
                    .padding(.trailing, side)
                    .transition(.opacity)
                }
            }
            .frame(maxWidth: 1180)
            .animation(stepAnimation, value: showCard)
        }
        .frame(maxWidth: .infinity)
        .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar(wide: wide) }
    }

    @ViewBuilder
    private func topBar(wide: Bool) -> some View {
        if wide {
            HStack(spacing: 32) {
                BrandWordmark(height: 20)
                SetupFan(wizard: wizard)
                    .frame(maxWidth: .infinity)
                SetupCount(step: wizard.step)
            }
            .padding(.top, 18)
            .padding(.bottom, 10)
        } else {
            VStack(spacing: 10) {
                HStack {
                    BrandWordmark(height: 18)
                    Spacer(minLength: 12)
                    SetupCount(step: wizard.step)
                }
                SetupFan(wizard: wizard)
            }
            .padding(.top, 10)
            .padding(.bottom, 4)
        }
    }

    private func mainColumn(mainWidth: CGFloat, wide: Bool, side: CGFloat, alone: Bool) -> some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Color.clear.frame(height: 0).id("top")
                    ZStack(alignment: .topLeading) {
                        SetupStepContent(wizard: wizard, username: model.user?.username, width: mainWidth, large: wide,
                                         hintOnWeb: true,
                                         onRetry: { Task { await wizard.load(model.api) } },
                                         onBrowse: { browse = $0 },
                                         onAddLibrary: { Task { await wizard.addLibrary(model.api) } },
                                         onLinkDevice: { showLinkDevice = true },
                                         onOpenWeb: openWeb)
                            .id(wizard.step)
                            .transition(stepTransition)
                    }
                    .animation(stepAnimation, value: wizard.step)
                }
                .frame(maxWidth: mainWidth, alignment: .leading)
                .padding(.top, wide ? 32 : 14)
                .padding(.bottom, 28)
                .padding(.leading, side)
                .padding(.trailing, alone ? side : 0)
                .frame(maxWidth: .infinity, alignment: wide && wizard.step == .ferdig ? .center : .leading)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: wizard.step) { _, _ in
                withAnimation(.easeInOut(duration: 0.25)) { proxy.scrollTo("top", anchor: .top) }
            }
        }
    }

    private func bottomBar(wide: Bool) -> some View {
        VStack(spacing: 10) {
            if let error = wizard.saveError {
                SetupErrorLine(text: error)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .skjoldGlass(.regular, cornerRadius: 18)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
            }
            SetupDock(wizard: wizard, expand: !wide,
                      onSave: { Task { await wizard.saveAndNext(model.api) } },
                      onOpenSettings: { openWeb("/settings/server/generelt") },
                      onFinish: { model.finishSetupWizard() })
        }
        .padding(.horizontal, wide ? 20 : 12)
        .padding(.bottom, wide ? 16 : 6)
        .frame(maxWidth: .infinity)
        .animation(.spring(duration: 0.35), value: wizard.saveError)
    }

    /// Innholdet glir inn (opasitet + 14 pt opp) når du bytter steg.
    private var stepTransition: AnyTransition {
        .asymmetric(insertion: .opacity.combined(with: .offset(y: reduceMotion ? 0 : 14)),
                    removal: .opacity.animation(.easeOut(duration: 0.12)))
    }

    private var stepAnimation: Animation {
        reduceMotion ? .easeInOut(duration: 0.2) : .spring(response: 0.45, dampingFraction: 0.85)
    }

    private func openWeb(_ path: String) {
        if let url = model.api.url(path) { openURL(url) }
    }
}

// MARK: - Mappevelgeren (iPhone og iPad)

/// «Velg mappe»: bla i mappene på serveren (`GET /api/fs`) og velg én.
struct SetupFolderSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var browser: SetupFolderBrowserModel
    let onPick: (String) -> Void

    init(initial: String?, onPick: @escaping (String) -> Void) {
        _browser = State(initialValue: SetupFolderBrowserModel(initial: initial))
        self.onPick = onPick
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 10) {
                        Image(systemName: "folder")
                            .foregroundStyle(.secondary)
                            .accessibilityHidden(true)
                        TextField("Sti", text: $browser.manual)
                            .font(.plexMono(15))
                            .autocorrectionDisabled()
                            .textInputAutocapitalization(.never)
                            .submitLabel(.go)
                            .onSubmit { browser.go() }
                        Button("Gå") { browser.go() }
                            .skjoldSecondaryButton()
                    }
                }
                if let error = browser.error {
                    Section {
                        Label(error, systemImage: "exclamationmark.circle")
                            .foregroundStyle(OnboardingPalette.errorRed)
                        Button("Prøv igjen") { Task { await browser.load(model.api) } }
                    }
                }
                if let listing = browser.listing {
                    Section {
                        if let parent = listing.parent {
                            Button {
                                browser.open(parent)
                            } label: {
                                Label("..", systemImage: "arrow.turn.left.up")
                                    .foregroundStyle(.primary)
                            }
                        }
                        if listing.dirs.isEmpty {
                            Text("Ingen undermapper").foregroundStyle(.secondary)
                        }
                        ForEach(listing.dirs, id: \.self) { dir in
                            Button {
                                browser.openChild(dir)
                            } label: {
                                Label(SetupFolderListing.name(dir), systemImage: "folder")
                                    .foregroundStyle(.primary)
                            }
                        }
                    } header: {
                        Text(listing.path).font(.plexMono(12)).textCase(nil)
                    }
                } else if browser.loading {
                    Section {
                        HStack {
                            Spacer()
                            ProgressView()
                            Spacer()
                        }
                    }
                }
            }
            .navigationTitle("Velg mappe")
            .inlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Avbryt") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Velg denne mappen") {
                        if let listing = browser.listing {
                            onPick(listing.path)
                            dismiss()
                        }
                    }
                    .disabled(browser.listing == nil)
                }
            }
            .task(id: browser.path) { await browser.load(model.api) }
        }
        .tint(Theme.accent)
        .presentationDetents([.medium, .large])
    }
}

#endif
