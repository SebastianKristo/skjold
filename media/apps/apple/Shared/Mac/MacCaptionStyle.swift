#if os(macOS)
import SwiftUI

struct MacCaptionStyle: Codable, Equatable {
    static let key = "media.mac.captionStyle.v1"
    var ink = "Hvit"
    var size = "Normal"
    var background = "Halvgjennomsiktig"
    var shadow = true

    static let presets: [(name: String, style: Self)] = [
        ("Standard", Self()),
        ("Kinotekst", Self(ink: "Gul", background: "Ingen")),
        ("Høy kontrast", Self(size: "Stor", background: "Svart"))
    ]

    static var saved: Self {
        guard let data = UserDefaults.standard.data(forKey: key),
              let style = try? JSONDecoder().decode(Self.self, from: data) else { return Self() }
        return style
    }

    func caption(_ text: String, base: CGFloat) -> some View {
        let scale: CGFloat = size == "Liten" ? 0.8 : size == "Stor" ? 1.3 : size == "Ekstra stor" ? 1.65 : 1
        let font = base * scale
        return Text(text)
            .font(.system(size: font, weight: .medium))
            .foregroundStyle(ink == "Gul" ? Color.yellow : ink == "Lyseblå" ? Color.cyan : Color.white)
            .multilineTextAlignment(.center)
            .lineSpacing(2)
            .padding(.horizontal, font * 0.45)
            .padding(.vertical, font * 0.18)
            .background(Color.black.opacity(background == "Svart" ? 1 : background == "Ingen" ? 0 : 0.62),
                        in: RoundedRectangle(cornerRadius: 6))
            .shadow(color: shadow ? .black.opacity(0.8) : .clear, radius: 2)
    }
}

struct MacCaptionStudio: View {
    @Binding var style: MacCaptionStyle
    var language: String?
    private var sample: String {
        switch language {
        case "en", "eng": "We made it before sunset."
        case "sv", "swe": "Vi hann fram före solnedgången."
        case "de", "deu": "Wir waren vor Sonnenuntergang da."
        default: "Vi rakk det før sola gikk ned."
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            MacSettingsGroup(title: "Forhåndsvisning", plain: true) {
                Image("CaptionScene").resizable().aspectRatio(660.0 / 412, contentMode: .fit)
                    .overlay {
                        GeometryReader { geo in
                            VStack {
                                Text("Kysten  ·  S1 E3").font(.headline).foregroundStyle(.white)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                Spacer()
                                style.caption(sample, base: max(12, geo.size.width * 0.038))
                                    .frame(maxWidth: geo.size.width * 0.86)
                                Spacer().frame(height: geo.size.height * 0.09)
                                HStack {
                                    Image(systemName: "pause.fill")
                                    Text("09:45")
                                    ProgressView(value: 0.39).tint(WebUI.accent)
                                    Text("25:00")
                                    Image(systemName: "captions.bubble")
                                }.font(.caption).foregroundStyle(.white).accessibilityHidden(true)
                            }.padding(16)
                        }
                    }.clipShape(RoundedRectangle(cornerRadius: WebUI.rLG))
            }
            MacSettingsGroup(title: "Tekststil", plain: true) {
                HStack(spacing: 10) {
                    ForEach(MacCaptionStyle.presets, id: \.name) { option in
                        Button { style = option.style } label: {
                            VStack(spacing: 8) {
                                option.style.caption("Aa", base: 18).frame(height: 34)
                                Text(option.name).font(.web(WebUI.fsSmall))
                            }
                            .frame(maxWidth: .infinity, minHeight: 88)
                            .background(style == option.style ? WebUI.accent.opacity(0.1) : WebUI.surface2)
                            .clipShape(RoundedRectangle(cornerRadius: WebUI.rMD))
                            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD).strokeBorder(style == option.style ? WebUI.accent : WebUI.line))
                        }.skjoldPlainButton().accessibilityAddTraits(style == option.style ? .isSelected : [])
                    }
                }
            }
        }
    }
}
#endif
