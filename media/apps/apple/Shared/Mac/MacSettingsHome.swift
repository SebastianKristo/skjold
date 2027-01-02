#if os(macOS)
import SwiftUI

extension Color {
    static let settingsTint = Color(nsColor: NSColor(name: nil) { appearance in
        appearance.bestMatch(from: [.darkAqua, .aqua]) == .aqua
            ? NSColor(srgbRed: 0.15, green: 0.38, blue: 0.31, alpha: 1)
            : NSColor(srgbRed: 0.63, green: 0.87, blue: 0.75, alpha: 1)
    })
}

struct SettingsTint: View {
    @Environment(\.colorScheme) private var scheme
    let page: MacSettingsPage
    private var tint: Color {
        switch page {
        case .avspilling: .orange
        case .undertekster: .purple
        case .generelt: .teal
        default: page.group == .user ? .pink : page.group == .server ? .blue : .green
        }
    }
    var body: some View {
        RoundedRectangle(cornerRadius: 18).fill(LinearGradient(
            colors: [tint.opacity(0.09),tint.opacity(scheme == .dark ? 0.42 : 0.26)],
            startPoint: .bottomLeading, endPoint: .topTrailing))
    }
}

struct SettingsGraphic: View {
    let page: MacSettingsPage
    var body: some View {
        Group {
            switch page {
            case .avspilling: Image("SettingsPlayback").resizable().scaledToFit()
            case .undertekster: Image("SettingsSubtitles").resizable().scaledToFit()
            case .generelt: Image("SettingsAppearance").resizable().scaledToFit()
            default:
                Image(systemName: page.symbol).font(.system(size: 36)).foregroundStyle(.white)
                    .frame(width: 76, height: 76)
                    .background(Color(macHex: page.tint).gradient, in: RoundedRectangle(cornerRadius: 21))
                    .rotationEffect(.degrees(-12))
            }
        }.accessibilityHidden(true)
    }
}

struct SettingsHome: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @AppStorage("settings.palette") private var palette = "dark"
    @State private var form: MacPlaybackForm?
    private let shortcuts: [MacSettingsPage] = [.avspilling, .undertekster, .generelt]

    var body: some View {
        VStack(alignment: .leading, spacing: 26) {
            Text("Innstillinger").font(.custom("Georgia", size: 46))
            MacSettingsGroup(title: "Denne Macen", plain: true) {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14), count: 3)) {
                    ForEach(shortcuts) { page in
                        Button { router.replace(.settings(page)) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                SettingsGraphic(page: page).frame(height: 102).frame(maxWidth: .infinity, alignment: .trailing)
                                Text(page.title).font(.web(18, .semibold))
                                Text(page == .generelt ? "Tema og plakater" : page == .undertekster ? "Språk og tekststil" : "Kvalitet og lyd")
                                    .font(.web(13)).foregroundStyle(WebUI.text2)
                            }.padding(16).background(SettingsTint(page: page)).contentShape(Rectangle())
                        }.skjoldPlainButton()
                    }
                }
            }
            if let form, form.loaded {
                MacSettingsGroup(title: "Hurtigvalg") {
                    MacSettingsRow(title: "Spill neste episode", detail: "Fortsett automatisk når episoden er ferdig.") {
                        WebSwitch(isOn: form.binding(\.autoPlayNext), label: "Spill neste episode")
                    }
                    MacSettingsRow(title: "Foretrukket språk", detail: "Velg undertekstspråk.") {
                        WebSelect(label: "Undertekstspråk", value: form.binding(\.subtitleLanguage),
                            options: [(value: String?.none, label: "Ingen")] + Lang.common.map { (value: Optional($0.code), label: $0.name) }, minWidth: 160)
                    }
                    MacSettingsRow(title: "Tema", detail: "Gjelder innstillingene på denne Macen med én gang.") {
                        WebSelect(label: "Tema", value: $palette, options: [(value:"dark",label:"Mørkt"),(value:"light",label:"Lyst"),(value:"system",label:"System")], minWidth: 160)
                    }
                }.macDraftForm(form)
            }
            if model.isAdmin && !model.isDemo {
                MacSettingsGroup(title: "Administrasjon") {
                    HStack {
                        ForEach([MacSettingsPage.biblioteker, .brukere, .dashbord]) { page in
                            Button { router.replace(.settings(page)) } label: {
                                Label(page.title, systemImage: page.symbol).frame(maxWidth: .infinity)
                            }.skjoldPlainButton()
                        }
                    }.padding(18)
                }
            }
        }.task {
            let draft = MacPlaybackForm(model: model, router: router)
            await draft.load()
            form = draft
        }
    }
}
#endif
