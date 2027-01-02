import SwiftUI

// Building blocks for the setup flow (connect → sign in / create admin).
// Layout: ambient glow at the top, brand top-left, title + form anchored to the bottom.

enum OnboardingPalette {
    static let errorRed = Color(red: 1.0, green: 0.40, blue: 0.36)
    static let fieldFill = Color.white.opacity(0.06)
    static let fieldStroke = Color.white.opacity(0.13)
    static let secondary = Color.white.opacity(0.62)
    static let tertiary = Color.white.opacity(0.45)
}

// MARK: - Background

/// Black canvas with a slow, breathing glow: deep indigo from the left, Skjold amber from the right.
/// `warm` shifts the glow towards ember red (sign-in screen).
struct OnboardingBackground: View {
    var warm = false
    @State private var breathe = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            ZStack {
                Color.black
                RadialGradient(colors: [Color(red: 0.11, green: 0.20, blue: 0.62).opacity(0.95), .clear],
                               center: UnitPoint(x: -0.05, y: 0.08),
                               startRadius: 0, endRadius: max(w, h) * (breathe ? 0.62 : 0.55))
                RadialGradient(colors: [Color(red: 0.86, green: 0.48, blue: 0.05).opacity(warm ? 0.55 : 0.42), .clear],
                               center: UnitPoint(x: 1.05, y: 0.0),
                               startRadius: 0, endRadius: max(w, h) * (breathe ? 0.48 : 0.55))
                if warm {
                    RadialGradient(colors: [Color(red: 0.55, green: 0.05, blue: 0.12).opacity(0.55), .clear],
                                   center: UnitPoint(x: 0.5, y: 0.14),
                                   startRadius: 0, endRadius: max(w, h) * 0.38)
                }
                LinearGradient(stops: [
                    .init(color: .clear, location: 0.0),
                    .init(color: .clear, location: 0.22),
                    .init(color: .black, location: 0.58),
                ], startPoint: .top, endPoint: .bottom)
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 7).repeatForever(autoreverses: true)) { breathe = true }
        }
    }
}

// MARK: - Brand

/// The Skjold shield with a play triangle (same artwork as the web favicon, 48×48 design grid).
struct SkjoldShieldShape: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 48
        let o = CGPoint(x: rect.midX - 24 * s, y: rect.midY - 24 * s)
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: o.x + x * s, y: o.y + y * s) }
        var path = Path()
        path.move(to: p(24, 3))
        path.addLine(to: p(6, 9))
        path.addLine(to: p(6, 22))
        path.addCurve(to: p(24, 45), control1: p(6, 33.6), control2: p(13.6, 42.6))
        path.addCurve(to: p(42, 22), control1: p(34.4, 42.6), control2: p(42, 33.6))
        path.addLine(to: p(42, 9))
        path.closeSubpath()
        return path
    }
}

struct SkjoldPlayShape: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 48
        let o = CGPoint(x: rect.midX - 24 * s, y: rect.midY - 24 * s)
        var path = Path()
        path.move(to: CGPoint(x: o.x + 20 * s, y: o.y + 16.5 * s))
        path.addLine(to: CGPoint(x: o.x + 20 * s, y: o.y + 31.5 * s))
        path.addLine(to: CGPoint(x: o.x + 32 * s, y: o.y + 24 * s))
        path.closeSubpath()
        return path
    }
}

struct SkjoldMark: View {
    var size: CGFloat = 44
    var body: some View {
        ZStack {
            SkjoldShieldShape()
                .fill(LinearGradient(colors: [Color(red: 1.0, green: 0.78, blue: 0.36), Theme.accent, Color(red: 0.93, green: 0.48, blue: 0.0)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
            SkjoldPlayShape().fill(Color.black.opacity(0.88))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Large brand lockup used top-left on the connect screen.
struct SkjoldWordmark: View {
    var body: some View {
        HStack(spacing: 10) {
            SkjoldMark(size: 50)
            Text("Skjold")
                .font(.system(size: 46, weight: .bold, design: .default))
                .tracking(-1.2)
                .foregroundStyle(.white)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Skjold")
    }
}

/// Small rounded app icon used in the server chip: the Skjold Media icon «Vifte» (Appikon-Vifte in the asset catalogs).
struct SkjoldAppIcon: View {
    var size: CGFloat = 28
    var body: some View {
        Image("Appikon-Vifte")
            .resizable()
            .interpolation(.high)
            .scaledToFill()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.26, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: size * 0.26, style: .continuous)
                    .stroke(Color.white.opacity(0.18), lineWidth: 0.5)
            }
            .accessibilityHidden(true)
    }
}

// MARK: - Scaffold

/// Brand / top bar at the top, everything else pinned to the bottom; scrolls when the keyboard needs room.
struct OnboardingScaffold<Top: View, Bottom: View>: View {
    var warm = false
    @ViewBuilder var top: Top
    @ViewBuilder var bottom: Bottom

    private func kompakt(_ geo: GeometryProxy) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            top
            Spacer(minLength: 24)
            bottom
            // Lifts the form a little off the bottom edge so it does not start so low.
            Spacer(minLength: 0)
                .frame(maxHeight: geo.size.height * 0.08)
        }
        .frame(maxWidth: 520, alignment: .leading)
        .padding(.horizontal, 28)
        .padding(.top, 12)
        .padding(.bottom, 20)
        .frame(maxWidth: .infinity, minHeight: geo.size.height, alignment: .top)
    }

    var body: some View {
        ZStack {
            #if os(macOS)
            MacMediaBackdrop(warm: warm)
            #elseif os(tvOS)
            OnboardingBackground(warm: warm)
            #else
            Color.black.overlay {
                Image("FjordInnlogging").resizable().scaledToFill()
                    .overlay(LinearGradient(colors: [.black.opacity(0.25), .black.opacity(0.9)], startPoint: .top, endPoint: .bottom))
            }.ignoresSafeArea().allowsHitTesting(false)
            #endif
            GeometryReader { geo in
                ScrollView {
                    #if os(macOS)
                    VStack(alignment: .leading, spacing: 28) {
                        top
                        bottom
                    }
                    .frame(maxWidth: 464, alignment: .leading)
                    .padding(.horizontal, 28).padding(.vertical, 24)
                    .frame(maxWidth: .infinity, minHeight: geo.size.height, alignment: .center)
                    #elseif os(iOS)
                    if UIDevice.current.userInterfaceIdiom == .pad && geo.size.width >= 800 {
                        HStack(spacing: 44) {
                            VStack(alignment: .leading, spacing: 32) {
                                top
                                Text("Skjold Media").font(.largeTitle.bold()).foregroundStyle(.white)
                            }.frame(maxWidth: .infinity, alignment: .leading)
                            bottom.padding(22).frame(maxWidth: .infinity).background { FjordGlass() }
                        }
                        .frame(maxWidth: 1100)
                        .padding(32)
                        .frame(maxWidth: .infinity, minHeight: geo.size.height)
                    } else {
                        kompakt(geo)
                    }
                    #else
                    kompakt(geo)
                    #endif
                }
                .scrollBounceBehavior(.basedOnSize)
                #if os(iOS)
                .scrollDismissesKeyboard(.interactively)
                #endif
            }
        }
        .environment(\.colorScheme, .dark)
        #if os(iOS)
        .toolbar(.hidden, for: .navigationBar)
        #endif
    }
}

/// Heavy two-line title + secondary subtitle (compact: 34 pt title, 15 pt subtitle).
struct OnboardingTitle: View {
    let title: String
    let subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.system(size: 34, weight: .heavy))
                .tracking(-0.9)
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Text(subtitle)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(OnboardingPalette.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: - Fields

/// Rounded field container: glass on 26, red outline + red-tinted fill when `isError`.
struct OnboardingFieldBox<Content: View>: View {
    var isError = false
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) { content }
            .background {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .fill(isError ? OnboardingPalette.errorRed.opacity(0.07) : OnboardingPalette.fieldFill)
            }
            .skjoldGlass(.clear, cornerRadius: 22)
            .overlay {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .stroke(isError ? OnboardingPalette.errorRed.opacity(0.65) : OnboardingPalette.fieldStroke, lineWidth: 1)
            }
            .animation(.easeInOut(duration: 0.2), value: isError)
    }
}

/// One row inside a field box: leading SF Symbol, the input, optional trailing accessory.
struct OnboardingFieldRow<Field: View, Trailing: View>: View {
    let systemImage: String
    @ViewBuilder var field: Field
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: systemImage)
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(OnboardingPalette.tertiary)
                .frame(width: 24)
                .accessibilityHidden(true)
            field
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(.white)
                #if !os(tvOS)
                .textFieldStyle(.plain)
                #endif
            trailing
        }
        .padding(.horizontal, 18)
        .frame(minHeight: 48)
    }
}

extension OnboardingFieldRow where Trailing == EmptyView {
    init(systemImage: String, @ViewBuilder field: () -> Field) {
        self.systemImage = systemImage
        self.field = field()
        self.trailing = EmptyView()
    }
}

struct FieldDivider: View {
    var body: some View {
        Rectangle().fill(Color.white.opacity(0.10)).frame(height: 0.5)
    }
}

/// Red error line with a circled exclamation mark.
struct OnboardingErrorRow: View {
    let message: String
    var body: some View {
        Label {
            Text(message)
        } icon: {
            Image(systemName: "exclamationmark.circle")
        }
        .font(.system(size: 15, weight: .medium))
        .foregroundStyle(OnboardingPalette.errorRed)
        .padding(.horizontal, 6)
        .transition(.opacity.combined(with: .move(edge: .top)))
        .accessibilityAddTraits(.isStaticText)
        // Feil-dunk når feilen dukker opp eller endres
        .onAppear { Haptikk.feil() }
        .onChange(of: message) { Haptikk.feil() }
    }
}

// MARK: - Buttons

/// Full-width white capsule call-to-action.
struct OnboardingPrimaryButton: View {
    let title: String
    var isLoading = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Text(title).opacity(isLoading ? 0 : 1)
                if isLoading { ProgressView().tint(.black) }
            }
            .font(.system(size: 17, weight: .bold))
            .foregroundStyle(.black)
            .frame(maxWidth: .infinity, minHeight: 50)
            #if os(macOS)
            .background(Capsule().fill(Brand.goldLight))
            #else
            .background(Capsule().fill(Color.white))
            #endif
            .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .disabled(isLoading)
    }
}

// PressScaleStyle ligger i Design/Motion.swift (felles bevegelsesspråk).

/// Full-width Liquid Glass capsule for alternative actions («Logg inn med kode», «Logg inn med passkey» …).
struct OnboardingSecondaryButton: View {
    let title: String
    var systemImage: String?
    var isLoading = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                HStack(spacing: 10) {
                    if let systemImage {
                        Image(systemName: systemImage)
                            .font(.system(size: 16, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    Text(title)
                }
                .opacity(isLoading ? 0 : 1)
                if isLoading { ProgressView().tint(.white) }
            }
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 46)
            .skjoldGlass(.clear, in: Capsule(), tint: Color.white.opacity(0.08), interactive: true)
            .overlay { Capsule().stroke(OnboardingPalette.fieldStroke, lineWidth: 1) }
            .contentShape(Capsule())
        }
        .buttonStyle(PressScaleStyle(hover: .capsule))
        .disabled(isLoading)
    }
}

// MARK: - «Logg inn med Skjold»

/// Skjold-kontomerket på «Logg inn med Skjold» (docs/logg-inn-med-skjold.md): fem stolper som henger fra en felles topp.
/// Det er kontomerket, ikke Media-logoen. `color` på stolpene, `middle` på den midterste.
struct SkjoldAccountMark: View {
    var height: CGFloat = 16
    var color: Color = Brand.light
    var middle: Color = Brand.goldLight

    var body: some View {
        Canvas { context, size in
            let scale = size.height / 117.65
            let bars: [(x: CGFloat, h: CGFloat)] = [(0, 58.82), (36.76, 88.24), (73.53, 117.65), (110.29, 88.24), (147.06, 58.82)]
            for (i, bar) in bars.enumerated() {
                let rect = CGRect(x: bar.x * scale, y: 0, width: 22.06 * scale, height: bar.h * scale)
                context.fill(Path(roundedRect: rect, cornerRadius: 11.03 * scale), with: .color(i == 2 ? middle : color))
            }
        }
        .frame(width: height * 169.12 / 117.65, height: height)
        .accessibilityHidden(true)
    }
}

/// «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md).
/// Kapsel 52 høy (44 på Mac), full bredde, Sora SemiBold. Primær: gull med mørk tekst. Sekundær: mørk Liquid Glass med
/// gull kant, når en annen knapp er hovedknappen. Trykk krymper, tastaturfokus gir gull ring, `isLoading` viser en spinner.
struct SkjoldLoginButton: View {
    enum Variant { case primary, secondary }

    var title = "Logg inn med Skjold"
    var variant: Variant = .primary
    var isLoading = false
    let action: () -> Void

    #if os(macOS)
    private let height: CGFloat = 44, markHeight: CGFloat = 14, fontSize: CGFloat = 15, gap: CGFloat = 8
    #else
    private let height: CGFloat = 52, markHeight: CGFloat = 16, fontSize: CGFloat = 16, gap: CGFloat = 10
    #endif

    private var ink: Color { variant == .primary ? Brand.background : Brand.light }

    var body: some View {
        Button(action: action) {
            HStack(spacing: gap) {
                if isLoading {
                    ProgressView().tint(ink).scaleEffect(0.8).frame(width: markHeight * 169.12 / 117.65, height: markHeight)
                } else {
                    SkjoldAccountMark(height: markHeight, color: ink, middle: variant == .primary ? Brand.background : Brand.goldLight)
                }
                Text(title).lineLimit(1)
            }
            .font(.sora(fontSize, .semibold))
            .foregroundStyle(ink)
            .padding(.horizontal, 22)
            .frame(maxWidth: .infinity, minHeight: height)
            .background { background }
            .contentShape(Capsule())
        }
        .buttonStyle(SkjoldLoginButtonStyle(variant: variant))
        .disabled(isLoading)
        .accessibilityLabel(title)
        .accessibilityAddTraits(isLoading ? .updatesFrequently : [])
    }

    @ViewBuilder private var background: some View {
        switch variant {
        case .primary:
            Capsule().fill(LinearGradient(colors: [Brand.goldLight, Brand.gold], startPoint: .topLeading, endPoint: .bottomTrailing))
        case .secondary:
            Color.clear
                .skjoldGlass(.regular, in: Capsule(), tint: Brand.background.opacity(0.85), interactive: true)
                .overlay { Capsule().strokeBorder(Brand.gold, lineWidth: 1.5) }
        }
    }
}

/// Trykk (98 % og litt mørkere), gull fokusring 3 utenfor kanten og 45 % synlighet når knappen er av.
private struct SkjoldLoginButtonStyle: ButtonStyle {
    let variant: SkjoldLoginButton.Variant

    func makeBody(configuration: Configuration) -> some View {
        StyleBody(configuration: configuration, variant: variant)
    }

    private struct StyleBody: View {
        let configuration: ButtonStyleConfiguration
        let variant: SkjoldLoginButton.Variant
        @Environment(\.isEnabled) private var isEnabled
        @Environment(\.isFocused) private var isFocused
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            configuration.label
                .overlay {
                    if configuration.isPressed {
                        Capsule().fill(variant == .primary ? Color.black.opacity(0.10) : Brand.gold.opacity(0.08)).allowsHitTesting(false)
                    }
                }
                .overlay {
                    if isFocused {
                        Capsule().inset(by: -5).stroke(Brand.goldLight, lineWidth: 2).allowsHitTesting(false)
                    }
                }
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.98 : 1)
                .opacity(isEnabled ? 1 : 0.45)
                .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
        }
    }
}

/// Thin «eller» separator between the primary form and the alternative sign-in buttons.
struct OnboardingOrDivider: View {
    var label = "eller"
    var body: some View {
        HStack(spacing: 14) {
            Rectangle().fill(Color.white.opacity(0.14)).frame(height: 0.5)
            Text(label)
                .font(.callout.weight(.medium))
                .foregroundStyle(OnboardingPalette.tertiary)
            Rectangle().fill(Color.white.opacity(0.14)).frame(height: 0.5)
        }
        .padding(.vertical, 4)
        .accessibilityHidden(true)
    }
}

/// Round glass back button.
struct OnboardingBackButton: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "chevron.left")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .skjoldGlass(in: Circle(), tint: Color(red: 0.30, green: 0.30, blue: 0.55).opacity(0.35), interactive: true)
                .contentShape(Circle())
        }
        .skjoldPlainButton(hover: .circle)
        .accessibilityLabel("Tilbake")
    }
}

// MARK: - Segmented capsule

/// Capsule segmented control with a sliding selection pill (Protokoll: Auto / HTTPS / HTTP).
struct CapsuleSegmented<Value: Hashable>: View {
    let options: [(Value, String)]
    @Binding var selection: Value
    @Namespace private var space

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options.indices, id: \.self) { index in
                let value = options[index].0
                let label = options[index].1
                Button {
                    withAnimation(.spring(duration: 0.3)) { selection = value }
                } label: {
                    Text(label)
                        .font(.body.weight(.semibold))
                        .foregroundStyle(selection == value ? Color.white : Color.white.opacity(0.85))
                        .padding(.horizontal, 15)
                        .padding(.vertical, 8)
                        .background {
                            if selection == value {
                                Capsule()
                                    .fill(Color.white.opacity(0.22))
                                    .matchedGeometryEffect(id: "selection", in: space)
                            }
                        }
                        .contentShape(Capsule())
                }
                .skjoldPlainButton(hover: .capsule)
                .accessibilityAddTraits(selection == value ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Capsule().fill(Color.white.opacity(0.08)))
    }
}

#if os(iOS)
private struct FjordGlass: View {
    var body: some View {
        let form = RoundedRectangle(cornerRadius: 32, style: .continuous)
        if #available(iOS 26.0, *) {
            Color.clear.glassEffect(.regular, in: form)
        } else {
            form.fill(.regularMaterial)
        }
    }
}
#endif

#if os(macOS)
private struct MacMediaBackdrop: View {
    @Environment(AppModel.self) private var model
    let warm: Bool
    @State private var image: NSImage?
    private struct Style: Decodable { var background: String }
    var body: some View {
        GeometryReader { g in
            ZStack {
                Color(red: 0.045, green: 0.043, blue: 0.065)
                if let image {
                    Image(nsImage: image).resizable().scaledToFill().frame(width:g.size.width,height:g.size.height).clipped()
                    Color.black.opacity(0.64)
                } else {
                    RadialGradient(colors: [Color.indigo.opacity(0.46), .clear], center: .topLeading, startRadius: 0, endRadius: g.size.width * 0.7)
                    RadialGradient(colors: [Brand.gold.opacity(warm ? 0.28 : 0.15), .clear], center: .topTrailing, startRadius: 0, endRadius: g.size.width * 0.54)
                }
                LinearGradient(colors: [.clear, .black.opacity(0.88)], startPoint: .top, endPoint: .bottom)
            }
        }.ignoresSafeArea().allowsHitTesting(false)
        .task(id: model.serverURL) {
            image = nil
            guard model.serverURL != nil, warm,
                  let style: Style = try? await model.api.get("/api/media-style"),
                  style.background.hasPrefix("data:image/"),style.background.utf8.count <= 550000,
                  let raw = style.background.split(separator:",").last,
                  let data = Data(base64Encoded:String(raw)), !Task.isCancelled else { return }
            image = NSImage(data:data)
        }
    }
}
#endif
