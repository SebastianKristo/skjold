#if os(macOS)
import SwiftUI

// Oppsettveiviseren på Mac: samme oppsett som /oppsett på web (ServerSetupWizard.tsx, setupwizard.css), Skjolds egen
// vri fra 12.12.2026: viften med blader øverst, ett tema per steg med store valgkort, «Serverkortet» fast til høyre
// (over 980 pt bredde, ellers bare på Ferdig) og knappene i en flytende kapsel nederst. Ingen Liquid Glass (CLAUDE.md
// regel 2, unntaket for Mac): kortene og kapselen er fyll + 1 px kant, og feltene, bryterne og menyene er webens.
// Innholdet i stegene og byggeklossene er felles med iPhone og iPad (Screens/ServerSetupWizard.swift), modellen og
// API-et i Screens/SetupWizardModel.swift.

struct MacSetupWizard: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var wizard = SetupWizardModel()
    @State private var browse: SetupFolderRequest?
    @State private var showLinkDevice = false

    var body: some View {
        ZStack {
            OnboardingBackground()
            GeometryReader { geo in
                layout(width: geo.size.width, height: geo.size.height)
            }
        }
        .environment(\.colorScheme, .dark)
        .task { await wizard.load(model.api) }
        .sheet(item: $browse) { request in
            MacSetupFolderDialog(initial: request.initial) { paths in
                guard let first = paths.first else { return }
                if !wizard.newLibraryPaths.enumerated().contains(where: { $0.offset != request.index && $0.element == first }) {
                    wizard.setPath(first, at: request.index)
                }
                for path in paths.dropFirst() where !wizard.cleanLibraryPaths.contains(path) {
                    wizard.newLibraryPaths.append(path)
                }
            }
            .environment(model)
        }
        .sheet(isPresented: $showLinkDevice) {
            MacLinkDeviceSheet().environment(model)
        }
    }

    // MARK: Oppsett (som setupwizard.css)

    private func layout(width: CGFloat, height: CGFloat) -> some View {
        // Over 980: kortet fast til høyre. Til og med 640: viften på egen linje under merket.
        let wide = width > 980
        let narrow = width <= 640
        let side: CGFloat = narrow ? 18 : 28
        let final = wizard.step == .ferdig
        let showCard = wide && !final
        let cardWidth: CGFloat = 340
        let gap = min(88, max(32, width * 0.06))
        let inner = min(1180, width) - side * 2
        let mainWidth = max(0, min(final ? 720 : 660, inner - (showCard ? cardWidth + gap : 0)))
        let top = min(56, max(16, height * 0.05))
        return VStack(spacing: 0) {
            topBar(narrow: narrow)
                .padding(.horizontal, side)
                .padding(.top, narrow ? 16 : 22)
                .padding(.bottom, narrow ? 12 : 18)
                .frame(maxWidth: 1180)
            HStack(alignment: .top, spacing: showCard ? gap : 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 0) {
                            Color.clear.frame(height: 0).id("top")
                            ZStack(alignment: .topLeading) {
                                SetupStepContent(wizard: wizard, username: model.user?.username, width: mainWidth,
                                                 large: true, hintOnWeb: false,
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
                        .padding(.top, narrow ? 12 : top)
                        .padding(.bottom, 28)
                        .padding(.leading, side)
                        .padding(.trailing, showCard ? 0 : side)
                        .frame(maxWidth: .infinity, alignment: final ? .center : .leading)
                    }
                    .onChange(of: wizard.step) { _, _ in
                        withAnimation(.easeInOut(duration: 0.25)) { proxy.scrollTo("top", anchor: .top) }
                    }
                }
                if showCard {
                    // `.swz__aside`: står fast til høyre mens innholdet ruller
                    ScrollView {
                        SetupServerCard(wizard: wizard, username: model.user?.username)
                            .padding(.top, top)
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
        .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar(narrow: narrow) }
    }

    /// Merket til venstre, viften i midten og «03 / 08» til høyre; smalt: viften på egen linje under.
    @ViewBuilder
    private func topBar(narrow: Bool) -> some View {
        if narrow {
            VStack(spacing: 12) {
                HStack {
                    BrandWordmark(height: 20)
                    Spacer(minLength: 12)
                    SetupCount(step: wizard.step)
                }
                SetupFan(wizard: wizard)
            }
        } else {
            HStack(spacing: 40) {
                BrandWordmark(height: 20)
                SetupFan(wizard: wizard)
                    .frame(maxWidth: .infinity)
                SetupCount(step: wizard.step)
            }
        }
    }

    /// Feilen fra lagringen og knappekapselen (`.swz__dock`), nederst på midten.
    private func bottomBar(narrow: Bool) -> some View {
        VStack(spacing: 10) {
            if let error = wizard.saveError {
                WebErrorLine(text: error)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surfacePop))
                    .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.lineStrong, lineWidth: 1))
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
            }
            SetupDock(wizard: wizard, expand: narrow,
                      onSave: { Task { await wizard.saveAndNext(model.api) } },
                      onOpenSettings: { openWeb("/settings/server/generelt") },
                      onFinish: { model.finishSetupWizard() })
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 22)
        .frame(maxWidth: .infinity)
        .animation(.easeOut(duration: 0.2), value: wizard.saveError)
    }

    /// Innholdet glir inn (opasitet + 14 pt opp) når du bytter steg (`swz-in`).
    private var stepTransition: AnyTransition {
        .asymmetric(insertion: .opacity.combined(with: .offset(y: reduceMotion ? 0 : 14)),
                    removal: .opacity.animation(.easeOut(duration: 0.12)))
    }

    private var stepAnimation: Animation {
        reduceMotion ? .easeInOut(duration: 0.2) : .timingCurve(0.2, 0.8, 0.2, 1, duration: 0.45)
    }

    private func openWeb(_ path: String) {
        model.macSettingsAfterSetup = path.contains("fjerntilgang") ? .fjerntilgang : .server
        model.finishSetupWizard()
    }
}

// MARK: - Mappevelgeren

/// «Velg mappe» som webdialogen (FolderBrowser.tsx): stien øverst, mappene under, «Velg denne mappen» nederst.
private struct MacSetupFolderDialog: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var browser: SetupFolderBrowserModel
    @State private var selected: [String] = []
    @State private var filter = ""
    @State private var back: [String] = []
    @State private var forward: [String] = []
    let onPick: ([String]) -> Void

    init(initial: String?, onPick: @escaping ([String]) -> Void) {
        _browser = State(initialValue: SetupFolderBrowserModel(initial: initial))
        self.onPick = onPick
    }

    var body: some View {
        WebDialog("Velg mappe", systemImage: "folder", width: 680, onClose: { dismiss() }) {
            HStack(spacing: 8) {
                Button {
                    if let path = back.popLast() {
                        if let current = browser.listing?.path { forward.append(current) }
                        browser.open(path)
                    }
                } label: { Image(systemName: "chevron.left") }.disabled(back.isEmpty).help("Tilbake")
                Button {
                    if let path = forward.popLast() {
                        if let current = browser.listing?.path { back.append(current) }
                        browser.open(path)
                    }
                } label: { Image(systemName: "chevron.right") }.disabled(forward.isEmpty).help("Frem")
                WebTextField(label: "Sti", text: $browser.manual, width: nil, mono: true, onSubmit: { go() })
                Button("Gå") { go() }.buttonStyle(.webSmall)
            }
            HStack {
                WebTextField(label: "Søk i mappen", text: $filter, width: nil)
                if !selected.isEmpty {
                    Button("Tøm valg (\(selected.count))") { selected.removeAll() }.buttonStyle(.webSmall)
                }
            }
            if let error = browser.error {
                WebErrorLine(text: error)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    if let listing = browser.listing {
                        if let parent = listing.parent {
                            MacSetupFolderRow(title: "Opp ett nivå", systemImage: "arrow.turn.left.up") { open(parent) }
                        }
                        let dirs = listing.dirs.filter { filter.isEmpty || SetupFolderListing.name($0).localizedCaseInsensitiveContains(filter) }
                        if dirs.isEmpty {
                            Text(filter.isEmpty ? "Ingen undermapper" : "Ingen treff")
                                .font(.web(WebUI.fsSmall))
                                .foregroundStyle(WebUI.text2)
                                .padding(12)
                        }
                        ForEach(dirs, id: \.self) { dir in
                            let path = SetupFolderListing.join(listing.path, dir)
                            HStack(spacing: 2) {
                                Toggle(SetupFolderListing.name(dir), isOn: Binding(get: { selected.contains(path) }, set: { checked in
                                    selected.removeAll { $0 == path }
                                    if checked { selected.append(path) }
                                })).toggleStyle(.checkbox).labelsHidden()
                                MacSetupFolderRow(title: SetupFolderListing.name(dir), systemImage: "folder") { open(path) }
                            }.padding(.leading, 12)
                        }
                    } else if browser.loading {
                        ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(20)
                    }
                }
            }
            .frame(height: 320)
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.web)
            Button(selected.isEmpty ? "Velg denne mappen" : "Legg til valgte mapper") {
                if let listing = browser.listing {
                    onPick(selected.isEmpty ? [listing.path] : selected)
                    dismiss()
                }
            }
            .buttonStyle(.webPrimary)
            .disabled(browser.listing == nil || browser.loading || browser.error != nil)
        }
        .environment(\.colorScheme, .dark)
        .task(id: browser.path) { filter = ""; await browser.load(model.api) }
    }

    private func go() {
        let path = browser.manual.trimmingCharacters(in: .whitespacesAndNewlines)
        open(path.isEmpty ? nil : path)
    }

    private func open(_ path: String?) {
        if let current = browser.listing?.path, path != current { back.append(current) }
        forward.removeAll()
        browser.open(path)
    }
}

private struct MacSetupFolderRow: View {
    let title: String
    let systemImage: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: systemImage).font(.system(size: 15)).foregroundStyle(WebUI.text2).frame(width: 20)
                Text(title).font(.web(WebUI.fsControl)).foregroundStyle(WebUI.text).lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .frame(height: 38)
            .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(hovering ? WebUI.fillHover : Color.clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}
#endif
