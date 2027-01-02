#if !os(tvOS)
import SwiftUI

// iPhone-oppsettet: Plex-mobil-struktur (Hjem / Biblioteker / Nedlastinger / Kalender, rader med ›) med Silo-stil
// (svart flate, store avrundede plakater med kvalitetspiller, flytende glasskapsel over fanelinjen) i Skjold-merkevaren.

enum PhoneMetrics {
    static var isMobile: Bool {
        #if os(iOS)
        true
        #else
        false
        #endif
    }

    @MainActor static var isPhone: Bool {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .phone && !isFoldable
        #else
        false
        #endif
    }
    #if os(iOS)
    // iPhone Duo bruker telefon-ID også når den er brettet sammen. Modell-ID fra Xcodes enhetsprofil.
    private static let isFoldable: Bool = {
        #if targetEnvironment(simulator)
        let model = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"]
        #else
        var info = utsname()
        uname(&info)
        let model = withUnsafeBytes(of: &info.machine) {
            String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self)
        }
        #endif
        return model == "iPhone19,4"
    }()
    #endif

    /// iPad (regular width) uses the same screens with larger artwork and margins (Plex-like iPad layout).
    /// Set by PhoneMainView before the screens are built; a size-class change rebuilds them.
    static var regular = false
    // iPad-målene er målt med PIL på eierens skjermbilder av Plex på samme iPad (2420 × 1668 px = 1210 × 834 pt,
    // 1.12.2026): marg 48, plakat 157 × 236, 16 mellom plakatene på Hjem
    // iPhone: marg 16 som Plex på iPhone (PhonePlex.swift)
    static var gutter: CGFloat { regular ? 48 : 16 }
    static var spacing: CGFloat { regular ? 22 : 14 }
    static var posterWidth: CGFloat { regular ? 157 : 150 }
    static var continueWidth: CGFloat { regular ? 400 : 290 }
    static var posterRadius: CGFloat { regular ? 16 : 14 }
}

enum PhoneFormat {
    /// «S2 · E7»
    static func code(_ item: ItemSummary) -> String? {
        guard let season = item.seasonNumber, let episode = item.episodeNumber else { return nil }
        return "S\(season) · E\(episode)"
    }

    /// «S2 · E7 · Episodetittel»
    static func episodeLine(_ item: ItemSummary) -> String {
        [code(item), item.title.isEmpty ? nil : item.title].compactMap { $0 }.joined(separator: " · ")
    }

    static func dedupe(_ items: [ItemSummary]) -> [ItemSummary] {
        var seen = Set<String>()
        return items.filter { seen.insert($0.id).inserted }
    }
}

// MARK: - Building blocks

/// Stacked quality pills in the top-left corner of artwork («1080P», «ATMOS» …).
struct QualityPills: View {
    let badges: [String]
    var leading: String?
    var size: CGFloat = 10

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let leading { pill(leading, prominent: true) }
            ForEach(Array(badges.prefix(3).enumerated()), id: \.offset) { _, badge in
                pill(badge, prominent: false)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(([leading].compactMap { $0 } + badges).joined(separator: ", "))
    }

    private func pill(_ text: String, prominent: Bool) -> some View {
        Text(text.uppercased())
            .font(.plexMono(size, medium: true))
            .tracking(0.6)
            .lineLimit(1)
            .foregroundStyle(prominent ? Color.black : Color.white)
            .padding(.horizontal, 7)
            .padding(.vertical, 2.5)
            .background(prominent ? AnyShapeStyle(Color.white.opacity(0.92)) : AnyShapeStyle(Color.black.opacity(0.62)), in: Capsule())
            .overlay(Capsule().strokeBorder(Color.white.opacity(prominent ? 0 : 0.14), lineWidth: 0.5))
    }
}

/// Large rounded poster with quality pills, bold title (2 lines) and a muted line below.
struct SiloPosterCard: View {
    @Environment(AppModel.self) private var model
    let item: ItemSummary
    var width: CGFloat? = PhoneMetrics.posterWidth
    var subtitle: String?
    var leadingPill: String?

    var body: some View {
        if item.hasCardTextLinks {
            // Episoder: plakaten er kortet (åpner episoden som før); serienavnet og episodelinjen under er egne lenker.
            VStack(alignment: .leading, spacing: 8) {
                MediaRouteLink(value: Route.item(item.id)) { artwork.contentShape(Rectangle()) }
                    .skjoldCardPress()
                    .accessibilityLabel(accessibilityText)
                captionLines(links: true)
            }
            .frame(width: width, alignment: .leading)
            .fixedSize(horizontal: false, vertical: width != nil)
            .itemContextMenu(item)
        } else {
            MediaRouteLink(value: Route.item(item.id)) {
                VStack(alignment: .leading, spacing: 8) {
                    artwork
                    captionLines(links: false)
                }
                .frame(width: width, alignment: .leading)
                .fixedSize(horizontal: false, vertical: width != nil)
                .contentShape(Rectangle())
            }
            .skjoldCardPress()
            .itemContextMenu(item)
            .accessibilityLabel(accessibilityText)
        }
    }

    private var artwork: some View {
        ArtworkView(url: model.api.imageURL(item.posterUrl, width: ImageWidth.poster), aspectRatio: 2.0 / 3.0,
                    cornerRadius: PhoneMetrics.posterRadius, placeholderSymbol: item.type == .movie ? "film" : "tv")
            // Fixed height in rows: otherwise a card with a two-line title got less height from the row and its
            // poster shrank (TestFlight 30.11.2026 – «to forskjellige størrelser»)
            .frame(width: width, height: width.map { $0 * 1.5 })
            .overlay(alignment: .topLeading) {
                QualityPills(badges: item.badges, leading: leadingPill).padding(8)
            }
            .overlay(alignment: .topTrailing) {
                PlayedBadge(item: item).padding(6)
            }
            .overlay(alignment: .bottom) {
                if item.userData.isResumable {
                    ProgressBar(value: item.userData.progress).padding(8)
                }
            }
            .overlay {
                RoundedRectangle(cornerRadius: PhoneMetrics.posterRadius, style: .continuous)
                    .strokeBorder(Color.white.opacity(0.06), lineWidth: 0.5)
            }
            .skjoldZoomSource(item.id, cornerRadius: PhoneMetrics.posterRadius)
    }

    /// Tittelen og linjen under. Med `links` (episoder) åpner serienavnet serien og linjen episoden (CardTextLink).
    private func captionLines(links: Bool) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Group {
                if links { CardTextLink(show: item) } else { Text(item.cardTitle) }
            }
            .font(.sora(16, .semibold, relativeTo: .headline))
            .foregroundStyle(.primary)
            .lineLimit(2, reservesSpace: width != nil)
            .multilineTextAlignment(.leading)
            if let line = subtitle ?? defaultSubtitle {
                Group {
                    if links { CardTextLink(episode: item, text: line) } else { Text(line) }
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
        }
    }

    private var accessibilityText: String {
        [item.cardTitle, subtitle ?? defaultSubtitle].compactMap { $0 }.joined(separator: ", ")
    }

    private var defaultSubtitle: String? {
        item.type == .episode ? PhoneFormat.episodeLine(item) : item.posterCaption
    }
}

/// iPad home card (Plex-like layout): plain 2:3 poster with small corners, the progress bar inside the poster,
/// played check / unplayed count in the corner, title in regular weight and «S1 • E10» below. No quality pills.
struct PadPosterCard: View {
    @Environment(AppModel.self) private var model
    let item: ItemSummary
    var width: CGFloat? = PhoneMetrics.posterWidth
    var subtitle: String?
    /// Tredje linje («Se alle»-arket: episodetittelen under «S2 • E8»).
    var detail: String?
    var showsStatus = true

    /// Mål (pt) fra eierens skjermbilder av Plex på samme iPad (PIL, 1210 pt bred skjerm): hjørner 7, fremdrift 6 høy
    /// med 5 inn fra kantene, 8,5 ned til tittelen (13,5 pt), 1,5 mellom linjene, undertekstene 12 pt medium grå.
    static let radius: CGFloat = 7

    var body: some View {
        if item.hasCardTextLinks {
            // Episoder: plakaten er kortet (åpner episoden som før); serienavnet og «S1 • E10» under er egne lenker.
            VStack(alignment: .leading, spacing: 8.5) {
                MediaRouteLink(value: Route.item(item.id)) { artwork.contentShape(Rectangle()) }
                    .skjoldCardPress()
                    .accessibilityLabel(accessibilityText)
                captionLines(links: true)
            }
            .frame(width: width, alignment: .leading)
            .itemContextMenu(item)
        } else {
            MediaRouteLink(value: Route.item(item.id)) {
                VStack(alignment: .leading, spacing: 8.5) {
                    artwork
                    captionLines(links: false)
                }
                .frame(width: width, alignment: .leading)
                .contentShape(Rectangle())
            }
            .skjoldCardPress()
            .itemContextMenu(item)
            .accessibilityLabel(accessibilityText)
        }
    }

    private var artwork: some View {
        ArtworkView(url: model.api.imageURL(item.posterUrl, width: ImageWidth.poster), aspectRatio: 2.0 / 3.0,
                    cornerRadius: Self.radius, placeholderSymbol: item.type == .movie ? "film" : "tv")
            .frame(width: width, height: width.map { $0 * 1.5 })
            .overlay(alignment: .topTrailing) { if showsStatus { badge } }
            .overlay(alignment: .bottom) {
                if showsStatus && item.userData.isResumable {
                    PadProgress(value: item.userData.progress)
                        .padding(.horizontal, 5)
                        .padding(.bottom, 5)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: Self.radius, style: .continuous))
            .skjoldZoomSource(item.id, cornerRadius: Self.radius)
    }

    /// Tittelen og linjene under. Med `links` (episoder) åpner serienavnet serien og resten episoden (CardTextLink).
    private func captionLines(links: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1.5) {
            Group {
                if links { CardTextLink(show: item) } else { Text(item.cardTitle) }
            }
            .font(.system(size: 13.5, weight: .regular))
            .foregroundStyle(.primary)
            .lineLimit(1)
            let lines = [subtitle ?? defaultSubtitle, detail].compactMap { $0 }.filter { !$0.isEmpty }
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Group {
                    if links { CardTextLink(episode: item, text: line) } else { Text(line) }
                }
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.white.opacity(0.62))
                .lineLimit(1)
            }
        }
    }

    private var accessibilityText: String {
        [item.cardTitle, subtitle ?? defaultSubtitle, detail].compactMap { $0 }.joined(separator: ", ")
    }

    /// Plex: en mørk firkant i hjørnet (31 pt, avrundet nede til venstre) med antallet usette, eller en hvit hake når
    /// alt er sett.
    @ViewBuilder
    private var badge: some View {
        if !item.userData.played, let count = item.unplayedCount, count > 0, item.type == .show || item.type == .season {
            cornerBox {
                Text("\(count)")
                    .font(.system(size: 14, weight: .semibold))
                    .monospacedDigit()
            }
            .accessibilityLabel("\(count) usette")
        } else if item.userData.played {
            cornerBox {
                Image(systemName: "checkmark")
                    .font(.system(size: 14, weight: .bold))
            }
            .accessibilityLabel("Sett")
        }
    }

    private func cornerBox<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .foregroundStyle(.white)
            .padding(.horizontal, 7)
            .frame(minWidth: 31, minHeight: 31)
            .background(
                UnevenRoundedRectangle(cornerRadii: .init(bottomLeading: Self.radius), style: .continuous)
                    .fill(Color.black.opacity(0.72))
            )
    }

    /// «S1 • E10» for episodes, «Sesong 1» for seasons, the year otherwise.
    private var defaultSubtitle: String? {
        if let season = item.seasonNumber, let episode = item.episodeNumber { return "S\(season) • E\(episode)" }
        if item.type == .season { return item.title }
        return item.year.map(String.init)
    }
}

/// iPad: fremdriften inne i plakaten – én 6 pt høy kapsel, mørkt spor og Plex-gult (229, 160, 13).
struct PadProgress: View {
    let value: Double

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.black.opacity(0.75))
                Capsule()
                    .fill(PadPlexColor.yellow)
                    .frame(width: max(6, geo.size.width * min(max(value, 0), 1)))
            }
        }
        .frame(height: 6)
        .accessibilityElement()
        .accessibilityLabel("Fremdrift")
        .accessibilityValue("\(Int(value * 100)) prosent")
    }
}

/// iPad section header: bold title with › and an optional muted line below (newest title in the row).
struct PadSectionHeader: View {
    let title: String
    var subtitle: String?
    var route: Route?
    /// Trykk på overskriften gjør noe annet enn å åpne en side (for eksempel hele rollelisten i et ark).
    var action: (() -> Void)?

    var body: some View {
        Group {
            if let route {
                MediaRouteLink(value: route) { label }.skjoldPlainButton()
            } else if let action {
                Button(action: action) { label }.skjoldPlainButton()
            } else {
                label
            }
        }
        .padding(.horizontal, PhoneMetrics.gutter)
        .accessibilityAddTraits(.isHeader)
    }

    /// Plex-målene: tittelen har versalhøyde 14,5–15 pt (systemskriften, `Font.padHeading`), › 15 til høyre (11,5 pt høy), og
    /// undertekstlinjen (11,5 pt halvfet, grå) 4,5 under.
    private var label: some View {
        VStack(alignment: .leading, spacing: 4.5) {
            HStack(spacing: 15) {
                Text(title)
                    .font(.padHeading)
                    .lineLimit(1)
                if route != nil || action != nil {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                }
            }
            .foregroundStyle(.primary)
            if let subtitle {
                Text(subtitle)
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.62))
                    .lineLimit(1)
            }
        }
        .contentShape(Rectangle())
    }
}

/// iPad row: PadSectionHeader + posters. Plex: 15 fra overskriften til plakatene (13 under en undertekstlinje),
/// 16 mellom plakatene.
struct PadRow: View {
    let title: String
    var subtitle: String?
    var route: Route?
    /// Trykk på overskriften åpner noe annet enn en side («Se alle»-arket på Hjem).
    var action: (() -> Void)?
    let items: [ItemSummary]
    /// Egen undertekst per kort (sesongene: «22 episoder»). nil bruker kortets egen.
    var cardSubtitle: ((ItemSummary) -> String?)?
    /// Fra overskriften til plakatene når den ikke har undertekstlinje (biblioteksidene: 18).
    var headerSpacing: CGFloat = 15

    var body: some View {
        VStack(alignment: .leading, spacing: subtitle == nil ? headerSpacing : 13) {
            PadSectionHeader(title: title, subtitle: subtitle, route: route, action: action)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 16) {
                    StaggeredForEach(items) { PadPosterCard(item: $0, subtitle: cardSubtitle?($0)) }
                }
                .padding(.horizontal, PhoneMetrics.gutter)
            }
            .scrollClipDisabled()
        }
    }
}

/// iPad: rundt portrett i «Rolleliste og stab» (mål fra eierens skjermbilder av Plex på samme iPad): 135 pt i
/// diameter, navnet 14 pt hvitt og rollen 12 pt grått, begge sentrert under.
struct PadPersonCircle: View {
    @Environment(AppModel.self) private var model
    let personId: String
    let name: String
    let role: String?
    let profileUrl: String?
    var size: CGFloat = 135

    var body: some View {
        NavigationLink(value: Route.person(personId)) {
            VStack(spacing: 9.5) {
                RemoteImage(url: model.api.imageURL(profileUrl, width: ImageWidth.profile), placeholderSymbol: "person.fill")
                    .frame(width: size, height: size)
                    .background(Color.white.opacity(0.06))
                    .clipShape(Circle())
                VStack(spacing: 1.5) {
                    Text(name)
                        .font(.system(size: 14, weight: .regular))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if let role, !role.isEmpty {
                        Text(role)
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(.white.opacity(0.6))
                            .lineLimit(1)
                    }
                }
                .multilineTextAlignment(.center)
                .frame(width: size)
            }
            .contentShape(Rectangle())
        }
        .skjoldCardPress()
        .accessibilityElement(children: .combine)
    }
}

/// «Fortsett å se»: wide 16:9 card with pills, a glass play button and progress. Tapping plays.
struct SiloContinueCard: View {
    @Environment(AppModel.self) private var model
    let item: ItemSummary
    var width: CGFloat = PhoneMetrics.continueWidth

    var body: some View {
        if item.hasCardTextLinks {
            // Episoder: bildet spiller av som før; serienavnet og episodelinjene under er egne lenker (CardTextLink).
            VStack(alignment: .leading, spacing: 8) {
                Button { model.play(item.id) } label: { artwork.contentShape(Rectangle()) }
                    .skjoldCardPress()
                    .accessibilityLabel("Spill av \(item.cardTitle)")
                captionLines(links: true)
            }
            .frame(width: width, alignment: .leading)
            .itemContextMenu(item)
        } else {
            Button { model.play(item.id) } label: {
                VStack(alignment: .leading, spacing: 8) {
                    artwork
                    captionLines(links: false)
                }
                .frame(width: width, alignment: .leading)
                .contentShape(Rectangle())
            }
            .skjoldCardPress()
            .itemContextMenu(item)
            .accessibilityLabel("Spill av \(item.cardTitle)")
        }
    }

    private var artwork: some View {
        ArtworkView(url: model.api.imageURL(item.landscapeImagePath, width: ImageWidth.thumb), aspectRatio: 16.0 / 9.0,
                    cornerRadius: 18, placeholderSymbol: "play.rectangle")
            .overlay(alignment: .topLeading) {
                QualityPills(badges: item.badges, size: 11).padding(10)
            }
            .overlay {
                Image(systemName: "play.fill")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 54, height: 54)
                    .skjoldGlass(.clear, in: Circle())
            }
            .overlay(alignment: .bottom) {
                if item.userData.isResumable {
                    ProgressBar(value: item.userData.progress)
                        .padding(.horizontal, 14)
                        .padding(.bottom, 12)
                }
            }
    }

    /// Tittelen og linjene under. Med `links` (episoder) åpner serienavnet serien og resten episoden.
    private func captionLines(links: Bool) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Group {
                if links { CardTextLink(show: item) } else { Text(item.cardTitle) }
            }
            .font(.sora(17, .semibold, relativeTo: .headline))
            .lineLimit(1)
            if let line {
                Group {
                    if links { CardTextLink(episode: item, text: line) } else { Text(line) }
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
            if item.type == .episode, let facts = item.episodeFacts {
                Group {
                    if links { CardTextLink(episode: item, text: facts) } else { Text(facts) }
                }
                .font(.footnote)
                .foregroundStyle(.tertiary)
                .lineLimit(1)
            }
        }
    }

    private var line: String? {
        if item.type == .episode { return PhoneFormat.episodeLine(item) }
        return Format.remaining(position: item.userData.position, runtime: item.runtime) ?? item.year.map(String.init)
    }
}

/// Section title in Sora, optional leading symbol and a › that opens the full list.
struct PhoneSectionHeader: View {
    let title: String
    var symbol: String?
    var route: Route?

    var body: some View {
        Group {
            if let route {
                MediaRouteLink(value: route) { label }
                    .skjoldPlainButton()
            } else {
                label
            }
        }
        .padding(.horizontal, PhoneMetrics.gutter)
        .accessibilityAddTraits(.isHeader)
    }

    private var label: some View {
        HStack(spacing: 8) {
            if let symbol {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(.secondary)
            }
            Text(title)
                .font(.sora(22, .semibold, relativeTo: .title2))
                .foregroundStyle(.primary)
                .lineLimit(1)
            if route != nil {
                Image(systemName: "chevron.right")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(.secondary)
            }
        }
        .contentShape(Rectangle())
    }
}

/// Header + horizontal row of cards.
struct PhoneRow<Content: View>: View {
    let title: String
    let symbol: String?
    let route: Route?
    let content: Content

    init(_ title: String, symbol: String? = nil, route: Route? = nil, @ViewBuilder content: () -> Content) {
        self.title = title
        self.symbol = symbol
        self.route = route
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            PhoneSectionHeader(title: title, symbol: symbol, route: route)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: PhoneMetrics.spacing) {
                    content
                }
                .padding(.horizontal, PhoneMetrics.gutter)
            }
            .scrollClipDisabled()
        }
    }
}

/// White-capsule segmented picker on glass (Silo «Recommended / Browse / Collections»).
struct PillPicker<Option: Hashable>: View {
    let options: [Option]
    @Binding var selection: Option
    let title: (Option) -> String
    @Namespace private var namespace
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options, id: \.self) { option in
                let isOn = option == selection
                Button {
                    withAnimation(Motion.respecting(Motion.standard, reduceMotion: reduceMotion)) { selection = option }
                } label: {
                    Text(title(option))
                        .font(.system(size: 15, weight: .semibold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .foregroundStyle(isOn ? Color.black : Color.white.opacity(0.85))
                        // 12 pt: three labels plus the library button fit a 375 pt iPhone without «Bla gjen…»
                        .padding(.horizontal, 12)
                        .frame(height: 38)
                        .background {
                            if isOn {
                                Capsule().fill(Color.white).matchedGeometryEffect(id: "pill", in: namespace)
                            }
                        }
                        .contentShape(Capsule())
                }
                .skjoldPlainButton(hover: .capsule)
                .accessibilityAddTraits(isOn ? .isSelected : [])
            }
        }
    }
}

/// Floating glass capsule above the tab bar: a leading control | divider | pill picker.
struct FloatingSegmentBar<Option: Hashable, Leading: View>: View {
    let options: [Option]
    @Binding var selection: Option
    let title: (Option) -> String
    let leading: Leading

    init(options: [Option], selection: Binding<Option>, title: @escaping (Option) -> String, @ViewBuilder leading: () -> Leading) {
        self.options = options
        self._selection = selection
        self.title = title
        self.leading = leading()
    }

    var body: some View {
        HStack(spacing: 6) {
            leading
                .frame(width: 50, height: 38)
            Rectangle()
                .fill(Color.white.opacity(0.18))
                .frame(width: 1, height: 24)
            PillPicker(options: options, selection: $selection, title: title)
        }
        .padding(5)
        // Not interactive glass: on iOS 26 the interactive effect on the whole capsule took the taps, so the
        // «Anbefalt / Bla gjennom / Kategorier» buttons inside never switched (TestFlight 30.11.2026)
        .skjoldGlass(in: Capsule())
        .frame(maxWidth: .infinity)
        .padding(.horizontal, PhoneMetrics.gutter)
        .padding(.bottom, 6)
    }
}

// MARK: - Header + sheets

enum PhoneSheet: String, Identifiable {
    case search, downloads, settings, favorites
    var id: String { rawValue }
}

/// Title (or the Skjold wordmark) on the left; search, AirPlay and the profile avatar on the right.
struct PhoneHeader<Leading: View>: View {
    @Binding var sheet: PhoneSheet?
    let leading: Leading
    let showsFavorites: Bool

    init(sheet: Binding<PhoneSheet?>, showsFavorites: Bool = true, @ViewBuilder leading: () -> Leading) {
        self.showsFavorites = showsFavorites
        self._sheet = sheet
        self.leading = leading()
    }

    var body: some View {
        // iPhone: ingen ekstra mellomrom rundt Spacer – med DEMO-pillen ble raden ellers 9 pt for bred (profilbildet utenfor)
        HStack(alignment: .center, spacing: PhoneMetrics.regular ? 10 : 0) {
            leading
            Spacer(minLength: 8)
            // iPad: the actions sit in the top row next to the floating tab bar (padTopRow)
            if !PhoneMetrics.regular {
                PhoneHeaderActions(sheet: $sheet, showsFavorites: showsFavorites)
            }
        }
        .foregroundStyle(.primary)
        .padding(.horizontal, PhoneMetrics.gutter)
        .padding(.top, PhoneMetrics.regular ? 14 : 0)
        // iPhone (Plex): logoen og ikonene står med midten 19 under den sikre sonen
        .frame(minHeight: PhoneMetrics.regular ? nil : 38)
    }
}

/// Search, AirPlay, Cast, favoritter and the profile picture with the Skjold ring. iPhone: the whole row in the header.
/// iPad: two parts of the row next to the system tab bar (PadTopRowBar) – the icons (`.icons`, without search: search is
/// a tab there) and the profile picture (`.avatar`, with Se sammen, Nedlastinger and Innstillinger in its menu).
struct PhoneHeaderActions: View {
    /// `.padRow`: hele raden på iPad der fanelinjen er skjult (biblioteksiden åpnet fra en sjanger), med søk.
    enum Part { case all, icons, avatar, padRow }

    @Environment(AppModel.self) private var model
    #if os(iOS)
    @Environment(\.padNarrowBar) private var narrowBar
    #else
    private let narrowBar = false
    #endif
    @Binding var sheet: PhoneSheet?
    var part: Part = .all
    var showsFavorites = true

    var body: some View {
        switch part {
        case .all: phoneBody
        case .icons: padIcons
        case .avatar: avatar
        case .padRow:
            HStack(alignment: .center, spacing: 4) {
                Button { sheet = .search } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 19, weight: .regular))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .skjoldPlainButton()
                .accessibilityLabel("Søk")
                padIcons
                avatar.padding(.leading, 6)
            }
            .foregroundStyle(.white)
        }
    }

    /// iPhone (Plex, målt i eierens skjermbilde): søk, Cast og favoritter som tynne ikoner (20 pt) med 44 mellom midtene,
    /// og profilbildet (40 pt) 52 til høyre for favorittene, 16 fra kanten. Uten Chromecast står AirPlay der Cast står.
    private var phoneBody: some View {
        HStack(alignment: .center, spacing: 0) {
            if model.isDemo {
                DemoPill().padding(.trailing, 4)
            }
            #if os(iOS)
            // Aktivitetsringen (administratorer): fremdrift for skanning og andre oppgaver (Shared/Activity)
            ActivityRingButton()
            #endif
            Button { sheet = .search } label: {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 20, weight: .regular))
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .skjoldPlainButton()
            .accessibilityLabel("Søk")
            #if os(iOS)
            Group {
                if CastManager.shared.isSupported {
                    CastButton(tint: .white)
                } else {
                    AirPlayButton().accessibilityLabel("AirPlay")
                }
            }
            .frame(width: 44, height: 44)
            #endif
            if showsFavorites { favoritesButton(size: 20) }
            avatar.padding(.leading, 10)
        }
        .foregroundStyle(.white)
    }

    /// iPad: aktivitet, Cast (eller AirPlay) og favoritter i én glasskapsel til høyre for systemets fanelinje (glasset
    /// legges i PadTopRowBar). Søk er en egen fane (forstørrelsesglasset i fanelinjen), så det står ikke her.
    private var padIcons: some View {
        HStack(alignment: .center, spacing: 2) {
            if model.isDemo, !compactRow {
                DemoPill().padding(.horizontal, 6)
            }
            #if os(iOS)
            ActivityRingButton()
                .frame(width: compactRow ? 36 : nil)
            Group {
                if CastManager.shared.isSupported {
                    CastButton(tint: .white)
                } else {
                    AirPlayButton().accessibilityLabel("AirPlay")
                }
            }
            .frame(width: compactRow ? 36 : 40, height: 40)
            #endif
            // Stående iPad: favorittene ligger i profilmenyen, så raden ikke når inn i fanelinjen
            if !compactRow && model.selectedTab != .home {
                favoritesButton(size: 18)
            }
        }
        .foregroundStyle(.white)
    }

    /// iPad stående (smal skjerm): raden ved siden av fanelinjen er mindre (ikke biblioteksiden med egen rad, `.padRow`).
    private var compactRow: Bool { narrowBar && part != .padRow }

    private func openFavorites() {
        sheet = .favorites
    }

    private func favoritesButton(size: CGFloat) -> some View {
        Button { openFavorites() } label: {
            Image(systemName: "bookmark.fill")
                .font(.system(size: size, weight: .regular))
                .frame(width: PhoneMetrics.regular ? 40 : 44, height: PhoneMetrics.regular ? 40 : 44)
                .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .accessibilityLabel("Favoritter")
    }

    private var avatar: some View {
        Menu {
            if let name = model.user?.displayName {
                Text(name)
            }
            if model.profilesEnabled {
                Button { model.showProfilePicker = true } label: { Label("Bytt profil", systemImage: "person.2.circle") }
            }
            // iPhone: fanelinjen er full (fem faner), så Direkte-TV ligger her og åpnes som et ark. iPad har egen fane.
            if model.liveTVEnabled, !PhoneMetrics.regular {
                Button { model.showLiveTV = true } label: {
                    Label("Direkte-TV", systemImage: AppTab.livetv.symbol)
                }
            }
            if compactRow {
                Button { openFavorites() } label: { Label("Favoritter", systemImage: "bookmark") }
            }
            Button { PartySession.shared.show() } label: { Label("Se sammen", systemImage: "person.2") }
            if !PhoneMetrics.isMobile {
                Button { sheet = .downloads } label: { Label("Nedlastinger", systemImage: "arrow.down.circle") }
            }
            Button { sheet = .settings } label: { Label("Innstillinger", systemImage: "gearshape") }
        } label: {
            CurrentProfileAvatar(size: compactRow ? 36 : 40)
                .overlay(alignment: .topTrailing) {
                    if !model.network.isConnected {
                        Circle().fill(Theme.accent).frame(width: 9, height: 9)
                    }
                }
        }
        .skjoldPlainButton()
        .accessibilityLabel("Profil")
    }
}

/// Large Sora title with an optional count below («Serier / 339 serier»).
struct PhoneTitle: View {
    let title: String
    var subtitle: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title)
                .font(.sora(30, .semibold, relativeTo: .largeTitle))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            if let subtitle {
                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }
}

/// Arkene bak knappene i toppfeltet (søk, nedlastinger, innstillinger). Også brukt av iPad-bibliotekssiden (PadLibrary.swift).
struct PhoneSheetHost: ViewModifier {
    @Environment(AppModel.self) private var model
    @Binding var sheet: PhoneSheet?

    func body(content: Content) -> some View {
        #if os(iOS)
        let fullScreen = (PhoneMetrics.regular && sheet == .search) || (UIDevice.current.userInterfaceIdiom == .pad && sheet == .favorites)
        content
            .modifier(PhoneSheetList(sheet: Binding(
                get: { fullScreen ? nil : sheet },
                set: { if !fullScreen { sheet = $0 } }
            )))
            .fullScreenCover(item: Binding<PhoneSheet?>(
                get: { fullScreen ? sheet : nil },
                set: { if fullScreen { sheet = $0 } }
            )) { which in
                if which == .favorites {
                    TabRoot {
                        DiscoverView()
                            .toolbar {
                                ToolbarItem(placement: .topBarLeading) { PadCloseButton { sheet = nil } }
                            }
                    }
                    .environment(model)
                    .environment(\.colorScheme, .dark)
                } else {
                    PadSearchSheet().environment(model)
                }
            }
        #else
        content.modifier(PhoneSheetList(sheet: $sheet))
        #endif
    }
}

private struct PhoneSheetList: ViewModifier {
    @Environment(AppModel.self) private var model

    private var historyKey: String {
        let server = model.serverInfo?.serverId ?? model.serverURL?.host ?? "demo"
        return ["search.recent", server, model.user?.id ?? "", model.activeProfile?.id ?? ""].joined(separator: ".")
    }

    @Binding var sheet: PhoneSheet?

    func body(content: Content) -> some View {
        content.sheet(item: $sheet) { which in
            TabRoot {
                Group {
                    switch which {
                    case .search:
                        #if os(iOS)
                        PadSearchContent(historyKey: historyKey)
                            .navigationTitle("Søk")
                            .navigationBarTitleDisplayMode(.inline)
                            .toolbar {
                                ToolbarItem(placement: .topBarLeading) { PadCloseButton { sheet = nil } }
                            }
                        #else
                        SearchView()
                        #endif
                    case .favorites: DiscoverView()
                    case .downloads: DemoGate(title: "Nedlastinger", systemImage: "arrow.down.circle") { DownloadsView() }
                    case .settings: SettingsView()
                    }
                }
                .toolbar {
                    #if os(iOS)
                    if which == .favorites {
                        ToolbarItem(placement: .topBarLeading) { PadCloseButton { sheet = nil } }
                    }
                    #endif
                    if which != .search && which != .favorites {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Ferdig") { sheet = nil }
                        }
                    }
                }
            }
        }
    }
}

extension View {
    /// Black Skjold background, no navigation bar (the header is part of the content), sheets for the header buttons.
    fileprivate func phoneRoot(sheet: Binding<PhoneSheet?>) -> some View {
        self
            #if os(iOS)
            .background { PhoneCanvas() }
            // iPad også (PadTopRow): ellers legger iPadOS 26 navigasjonslinjen som en egen rad under fanelinjen
            .toolbar(.hidden, for: .navigationBar)
            .padTopRow(PhoneMetrics.regular, sheet: sheet)
            #else
            .background(Theme.background.ignoresSafeArea())
            #endif
            .modifier(PhoneSheetHost(sheet: sheet))
    }
}

#if os(iOS)
extension View {
    /// iPad (eierens ønske 3.12.2026: «helt lik som før, bare med den nye navbaren»): alt på én rad. Systemets
    /// fanelinje står i midten (PadTabs.swift); Skjold-logoen står til venstre, og til høyre aktivitet, Cast og
    /// favoritter i én glasskapsel og profilbildet for seg, på fanelinjens høyde. Navigasjonslinjen er skjult, ellers
    /// legger iPadOS 26 den som en egen rad under fanelinjen og flytter innholdet ned (TestFlight 3.12.2026).
    /// Stående (smal skjerm) er bare merket igjen av logoen, og DEMO-merket er borte, så raden ikke når inn i fanelinjen.
    @ViewBuilder
    fileprivate func padTopRow(_ show: Bool, sheet: Binding<PhoneSheet?>) -> some View {
        if show {
            modifier(PadTopRow(sheet: sheet))
        } else {
            self
        }
    }
}

private struct PadTopRow: ViewModifier {
    @Environment(\.navigationDepth) private var navigationDepth
    @Binding var sheet: PhoneSheet?

    func body(content: Content) -> some View {
        // Fanelinjen følger stakken også når fullskjermspilleren dekker den under navigering.
        let page = content.toolbar(navigationDepth == 0 ? .visible : .hidden, for: .tabBar)
        if #available(iOS 18, *) {
            // Fanelinjen øverst gir selv innholdet plass under seg, så raden ligger over innholdet på dens høyde
            page
                .toolbar(.hidden, for: .navigationBar)
                .overlay { PadTopRowBar(sheet: $sheet) }
        } else {
            // iPadOS 17: fanelinjen står nederst, så innholdet får plass under raden selv
            page
                .toolbar(.hidden, for: .navigationBar)
                .safeAreaInset(edge: .top, spacing: 0) { Color.clear.frame(height: PadTopRowBar.height + 8) }
                .overlay { PadTopRowBar(sheet: $sheet) }
        }
    }
}

/// Raden ved siden av systemets fanelinje: logoen til venstre, ikonkapselen i Liquid Glass og profilbildet til høyre.
/// Den ligger over innholdet (utenfor safe area øverst), med midten på samme høyde som fanelinjens kapsel (44 pt høy,
/// rett under vinduets safe area øverst, målt i simulatoren 3.12.2026). En myk mørk overgang bak raden holder logoen og
/// ikonene lesbare når innholdet rulles under dem. Stående (smal skjerm) er raden mindre og favorittene ligger i
/// profilmenyen, ellers når den inn i fanelinjen (fanelinjen tar da 156–678 av 834 pt).
struct PadTopRowBar: View {
    @Environment(\.padNarrowBar) private var narrow
    @Binding var sheet: PhoneSheet?

    static let height: CGFloat = 44

    var body: some View {
        let top = PadTopRowBar.statusBarHeight
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 0) {
                logo
                Spacer(minLength: 8)
                PhoneHeaderActions(sheet: $sheet, part: .icons)
                    .padding(.horizontal, 4)
                    .frame(height: PadTopRowBar.height)
                    .skjoldGlass(.regular, in: Capsule(), interactive: true)
                PhoneHeaderActions(sheet: $sheet, part: .avatar)
                    .padding(.leading, narrow ? 8 : 12)
            }
            .frame(height: PadTopRowBar.height)
            .padding(.leading, PhoneMetrics.gutter - 6)
            .padding(.trailing, narrow ? 16 : 24)
            .padding(.top, top)
            .background(alignment: .top) {
                LinearGradient(colors: [.black.opacity(0.7), .black.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: top + PadTopRowBar.height + 18)
                    .allowsHitTesting(false)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .ignoresSafeArea(.container, edges: .top)
    }

    /// Logoen står på linje med overskriftene («Fortsett å se»). Smal skjerm: bare merket, uten ordet SKJOLD.
    @ViewBuilder
    private var logo: some View {
        if narrow {
            MediaLogo(height: 24)
                .accessibilityLabel("Skjold Media")
        } else {
            BrandWordmark(height: 20)
                .accessibilityLabel("Skjold Media")
        }
    }

    /// Vinduets safe area øverst (statuslinjen). Fanelinjens kapsel starter der (32 pt på iPad Pro 11 tommer).
    @MainActor
    static var statusBarHeight: CGFloat {
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
        let inset = (windows.first(where: \.isKeyWindow) ?? windows.first)?.safeAreaInsets.top ?? 0
        return inset > 0 ? inset : 24
    }
}

/// iPad tabs that are not phone screens (Filmer, Serier, Direkte-TV, søk): the charcoal canvas and the same top row as
/// Hjem (padTopRow), with their own sheets for search and the profile.
struct PadTabChrome: ViewModifier {
    @State private var sheet: PhoneSheet?

    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background { PhoneCanvas() }
            .padTopRow(true, sheet: $sheet)
            .modifier(PhoneSheetHost(sheet: $sheet))
    }
}

/// iPhone: fanene Filmer og Serier (LibraryView) med den samme flaten og de samme knappene oppe til høyre som Hjem
/// (søk, Cast, favoritter og profilen), og egne ark for dem.
struct PhoneTabChrome: ViewModifier {
    @State private var sheet: PhoneSheet?

    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background { PhoneCanvas() }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { PhoneHeaderActions(sheet: $sheet) }
            }
            .modifier(PhoneSheetHost(sheet: $sheet))
    }
}
#endif

// MARK: - Hjem

struct PhoneHomeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.navigate) private var navigate
    @State private var home: HomeResponse?
    @State private var errorMessage: String?
    @State private var sheet: PhoneSheet?
    /// Når Hjem sist ble lastet (LoadStamp): ingen ny lasting når man kommer tilbake fra en underside.
    @State private var stamp = LoadStamp()
    #if os(iOS)
    /// iPad og iPhone: «Nylig lagt til i Serier» som hos Plex – de nyeste episodene samlet per sesong («S2 • E8» / «Sesong 3»).
    @State private var recentShowEntries: [RecentEntry] = []
    /// iPad: «Se alle»-arket som åpnes fra radoverskriftene «Nylig lagt til i … ›».
    @State private var seeAll: PadSeeAllKind?
    /// iPad: «Se alle»-arket for «Nylig utgitte episoder ›» og «Nylig utgitte filmer ›».
    @State private var seeAllRow: PadRowSheetContent?
    #endif

    var body: some View {
        ScrollView {
            // iPad: 37 mellom radene og 12 ekstra øverst, som Plex på samme iPad
            // iPhone (Plex): 27 fra toppraden til «Fortsett å se», 34 mellom radene
            LazyVStack(alignment: .leading, spacing: PhoneMetrics.regular ? 37 : PhonePlex.section) {
                if !PhoneMetrics.regular {
                    PhoneHeader(sheet: $sheet, showsFavorites: false) {
                        // Plex-logoen er 65 × 30 pt med venstrekant 16 og midten 19 under den sikre sonen. I demoen er
                        // DEMO-pillen med, og merket litt mindre så profilbildet får plass
                        BrandWordmark(height: model.isDemo ? 18 : 22)
                    }
                    // Simulatorbildene mot Plex (1.12.2026): raden 3 pt høyere, «Fortsett å se» 6 pt høyere
                    .padding(.top, -3)
                    .padding(.bottom, 24 - PhonePlex.section)
                }
                if let home {
                    sections(home)
                } else if let errorMessage {
                    ErrorStateView(message: errorMessage) { Task { await load() } }
                } else {
                    LoadingView().frame(height: 320)
                }
            }
            // iPad: rett under raden med fanelinjen (systemet gir innholdet plass ned til 94), så «Fortsett å se» står
            // omtrent 105 ned som før (Plex, målt i simulatoren)
            .padding(.top, 0)
            .padding(.bottom, 24)
        }
        .phoneRoot(sheet: $sheet)
        #if os(iOS)
        .fullScreenCover(item: $seeAll) { kind in
            PadSeeAllSheet(kind: kind).environment(model)
        }
        .fullScreenCover(item: $seeAllRow) { content in
            PadRowSheet(content: content).environment(model)
        }
        #endif
        .task(id: model.libraryVersion) {
            guard home == nil || !stamp.isFresh(model.libraryVersion) else { return }
            await load()
        }
        .task { await openLaunchRoute() }
        .skjoldRefreshable { await load() }
    }

    /// Testkrok (`-SkjoldOpen`, LaunchHook.swift): åpner siden skjermbildet i CI skal vise.
    private func openLaunchRoute() async {
        guard let route = model.takeLaunchRoute() else { return }
        try? await Task.sleep(for: .milliseconds(800))
        switch route {
        case .home: break
        case .item(let id): navigate(.item(id))
        case .person(let id): navigate(.person(id))
        case .search:
            // iPad: søk er en fane i systemets fanelinje; iPhone: arket fra forstørrelsesglasset
            if PhoneMetrics.regular { model.selectedTab = .search } else { sheet = .search }
        case .downloads:
            if PhoneMetrics.isMobile { model.selectedTab = .downloads }
            else { sheet = .downloads }
        case .settings: sheet = .settings
        case .seeAll(let shows):
            #if os(iOS)
            seeAll = shows ? .shows : .movies
            #else
            navigate(.library(shows ? .shows : .movies, genre: nil))
            #endif
        case .library(let shows, let tab, let row):
            #if os(iOS)
            PadLibraryLaunch.pending = (shows, tab, row)
            #endif
            if PhoneMetrics.regular || PhoneMetrics.isPhone {
                model.selectedTab = shows ? .shows : .movies
            } else {
                UserDefaults.standard.set(shows ? LibraryKind.shows.rawValue : LibraryKind.movies.rawValue, forKey: "phone.libraryKind")
                model.selectedTab = .libraries
            }
        }
    }

    @ViewBuilder
    private func sections(_ home: HomeResponse) -> some View {
        if PhoneMetrics.regular {
            padSections(home)
        } else {
            phoneSections(home)
        }
    }

    /// iPad: «Fortsett å se», «Nylig lagt til i Serier ›», «Nylig lagt til i Filmer ›», the rest. Som hos Plex står
    /// servernavnet under «Nylig lagt til»-overskriftene, og overskriften åpner «Se alle»-arket (rutenett med 6 kolonner).
    @ViewBuilder
    private func padSections(_ home: HomeResponse) -> some View {
        let resume = PhoneFormat.dedupe(home.continueWatching + home.nextUp)
        let server = model.serverInfo?.name
        if !resume.isEmpty {
            PadRow(title: "Fortsett å se", items: resume)
                .environment(\.itemRowKey, "continue")
        }
        AnyView(padReleased(home))
        #if os(iOS)
        if !recentShowEntries.isEmpty {
            let lines = Dictionary(recentShowEntries.map { ($0.item.id, $0.line1) }, uniquingKeysWith: { first, _ in first })
            PadRow(title: "Nylig lagt til i Serier", subtitle: server, action: { seeAll = .shows },
                   items: recentShowEntries.prefix(24).map(\.item), cardSubtitle: { lines[$0.id] ?? nil })
        } else if !home.recentShows.isEmpty {
            PadRow(title: "Nylig lagt til i Serier", subtitle: server, action: { seeAll = .shows }, items: home.recentShows)
        }
        if !home.recentMovies.isEmpty {
            PadRow(title: "Nylig lagt til i Filmer", subtitle: server, action: { seeAll = .movies }, items: home.recentMovies)
        }
        #else
        if !home.recentShows.isEmpty {
            PadRow(title: "Nylig lagt til i Serier", subtitle: server, route: .library(.shows, genre: nil), items: home.recentShows)
        }
        if !home.recentMovies.isEmpty {
            PadRow(title: "Nylig lagt til i Filmer", subtitle: server, route: .library(.movies, genre: nil), items: home.recentMovies)
        }
        #endif
        ForEach(home.rows, id: \.title) { row in
            if !row.items.isEmpty { PadRow(title: row.title, items: row.items) }
        }
        if resume.isEmpty && home.recentShows.isEmpty && home.recentMovies.isEmpty && home.rows.isEmpty && !Self.hasReleased(home) {
            ContentUnavailableView("Ingenting her ennå", systemImage: "film.stack",
                                   description: Text("Legg til et bibliotek på serveren, så dukker filmer og serier opp her."))
                .padding(.top, 60)
        }
    }

    private static func hasReleased(_ home: HomeResponse) -> Bool {
        !home.recentlyReleasedEpisodes.isEmpty || !home.recentlyReleasedMovies.isEmpty
    }

    /// iPad: «Nylig utgitte episoder ›» og «Nylig utgitte filmer ›» rett etter «Fortsett å se» (Plex). Episodene har
    /// serieplakaten, serienavnet og «S1 • E3», og haken når de er sett. Overskriften åpner «Se alle»-arket.
    @ViewBuilder
    private func padReleased(_ home: HomeResponse) -> some View {
        let episodes = home.recentlyReleasedEpisodes
        let movies = home.recentlyReleasedMovies
        #if os(iOS)
        if !episodes.isEmpty {
            PadRow(title: "Nylig utgitte episoder", action: {
                seeAllRow = PadRowSheetContent(title: "Nylig utgitte episoder", kind: .shows, query: nil, items: episodes)
            }, items: episodes)
        }
        if !movies.isEmpty {
            PadRow(title: "Nylig utgitte filmer", action: {
                seeAllRow = PadRowSheetContent(title: "Nylig utgitte filmer", kind: .movies,
                                               query: LibrarySeeAll.query("?tab=library&sort=premiere&order=desc", kind: .movies), items: movies)
            }, items: movies)
        }
        #else
        if !episodes.isEmpty { PadRow(title: "Nylig utgitte episoder", items: episodes) }
        if !movies.isEmpty { PadRow(title: "Nylig utgitte filmer", items: movies) }
        #endif
    }

    /// iPhone (Plex): «Fortsett å se», «Nylig lagt til i Serier ›» og «Nylig lagt til i Filmer ›» med servernavnet under,
    /// så de andre radene – alle med de samme plakatkortene (118 × 177, 8 mellom).
    @ViewBuilder
    private func phoneSections(_ home: HomeResponse) -> some View {
        let resume = PhoneFormat.dedupe(home.continueWatching + home.nextUp)
        #if os(iOS)
        let server = model.serverInfo?.name
        if !resume.isEmpty {
            PhonePlexRow(title: "Fortsett å se", items: resume)
                .environment(\.itemRowKey, "continue")
        }
        // «Nylig utgitte episoder» og «… filmer» rett etter «Fortsett å se» (Plex), med de samme plakatkortene
        if !home.recentlyReleasedEpisodes.isEmpty {
            PhonePlexRow(title: "Nylig utgitte episoder", items: home.recentlyReleasedEpisodes)
        }
        if !home.recentlyReleasedMovies.isEmpty {
            PhonePlexRow(title: "Nylig utgitte filmer", items: home.recentlyReleasedMovies)
        }
        if !recentShowEntries.isEmpty {
            let lines = Dictionary(recentShowEntries.map { ($0.item.id, $0.line1) }, uniquingKeysWith: { first, _ in first })
            PhonePlexRow(title: "Nylig lagt til i Serier", subtitle: server, route: .library(.shows, genre: nil),
                         items: recentShowEntries.prefix(24).map(\.item), cardSubtitle: { lines[$0.id] ?? nil })
        } else if !home.recentShows.isEmpty {
            PhonePlexRow(title: "Nylig lagt til i Serier", subtitle: server, route: .library(.shows, genre: nil), items: home.recentShows)
        }
        if !home.recentMovies.isEmpty {
            PhonePlexRow(title: "Nylig lagt til i Filmer", subtitle: server, route: .library(.movies, genre: nil), items: home.recentMovies)
        }
        ForEach(home.rows, id: \.title) { row in
            if !row.items.isEmpty { PhonePlexRow(title: row.title, items: row.items) }
        }
        #endif
        if resume.isEmpty && home.recentShows.isEmpty && home.recentMovies.isEmpty && home.rows.isEmpty && !Self.hasReleased(home) {
            ContentUnavailableView("Ingenting her ennå", systemImage: "film.stack",
                                   description: Text("Legg til et bibliotek på serveren, så dukker filmer og serier opp her."))
                .padding(.top, 60)
        }
    }

    private func load() async {
        let api = model.api
        let version = model.libraryVersion
        #if os(iOS)
        // iPad og iPhone: seriene som hos Plex – de nyeste episodene samlet per sesong. Hentes samtidig med Hjem.
        async let recentShows = fetchIf(true) { try await RecentlyAdded.shows(api, episodes: 150) }
        #endif
        do {
            home = try await api.home()
            errorMessage = nil
            #if os(iOS)
            recentShowEntries = (await recentShows) ?? []
            #endif
            stamp.mark(version)
        } catch is CancellationError {
        } catch {
            if home == nil { errorMessage = error.localizedDescription }
        }
    }
}

// MARK: - Biblioteker

struct LibrariesView: View {
    enum Mode: String, CaseIterable {
        case recommended, browse, categories

        var title: String {
            switch self {
            case .recommended: "Anbefalt"
            case .browse: "Bla gjennom"
            case .categories: "Kategorier"
            }
        }
    }

    @Environment(AppModel.self) private var model
    @AppStorage("phone.libraryKind") private var kindRaw = LibraryKind.shows.rawValue
    @State private var mode: Mode = .recommended
    @State private var sheet: PhoneSheet?
    @State private var total: Int?

    private var kind: LibraryKind { LibraryKind(rawValue: kindRaw) ?? .shows }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 28) {
                PhoneHeader(sheet: $sheet) {
                    PhoneTitle(title: kind.title, subtitle: total.map { "\($0) \(kind == .movies ? "filmer" : "serier")" })
                }
                // Egen id per visning: LazyVStack kjenner radene på id-en, og med samme id (bare `kind`) for alle tre
                // trodde den at det var samme rad – «Bla gjennom» og «Kategorier» ble aldri vist (TestFlight 30.11.2026).
                switch mode {
                case .recommended: LibraryRecommendedSection(kind: kind).id("\(kind.rawValue)-anbefalt")
                case .browse: LibraryBrowseSection(kind: kind).id("\(kind.rawValue)-bla")
                case .categories: LibraryCategoriesSection(kind: kind).id("\(kind.rawValue)-kategorier")
                }
            }
            .padding(.bottom, 24)
        }
        .phoneRoot(sheet: $sheet)
        .safeAreaInset(edge: .bottom) {
            FloatingSegmentBar(options: Mode.allCases, selection: $mode, title: \.title) {
                libraryMenu
            }
        }
        .task(id: "\(kindRaw)-\(model.libraryVersion)") {
            var query = ItemQuery()
            query.types = [kind.itemType]
            query.limit = 1
            total = try? await model.api.items(query).total
        }
    }

    private var libraryMenu: some View {
        Menu {
            Picker("Bibliotek", selection: $kindRaw) {
                Label("Filmer", systemImage: "film").tag(LibraryKind.movies.rawValue)
                Label("Serier", systemImage: "tv").tag(LibraryKind.shows.rawValue)
            }
            #if os(iOS)
            LibraryScanMenuItems(kind: kind)
            #endif
        } label: {
            Image(systemName: kind == .movies ? "film" : "tv")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 50, height: 38)
                .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .accessibilityLabel("Bytt bibliotek, nå \(kind.title)")
    }
}

private func itemQuery(_ kind: LibraryKind, sort: ItemSort, ascending: Bool = false, unplayed: Bool = false,
                       favorites: Bool = false, genre: String? = nil, limit: Int = 20) -> ItemQuery {
    var query = ItemQuery()
    query.types = [kind.itemType]
    query.sort = sort
    query.ascending = ascending
    query.unplayedOnly = unplayed
    query.favoritesOnly = favorites
    query.genre = genre
    query.limit = limit
    return query
}

private func isoDay(_ date: Date) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    let c = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year ?? 2000, c.month ?? 1, c.day ?? 1)
}

/// «Anbefalt»: de samme radene som på iPad (GET /api/recommended?layout=extended) – «Fortsett å se» som brede kort,
/// resten som plakater. En sjangerrad («Mer i Komedie ›») åpner biblioteket filtrert på sjangeren.
private struct LibraryRecommendedSection: View {
    let kind: LibraryKind
    @Environment(AppModel.self) private var model
    @State private var rows: [LibraryRow] = []
    @State private var loaded = false
    /// Når radene sist ble lastet (LoadStamp): ingen ny lasting når man kommer tilbake fra en underside.
    @State private var stamp = LoadStamp()

    var body: some View {
        VStack(alignment: .leading, spacing: 30) {
            ForEach(rows) { row in
                if row.key == "continue" {
                    PhoneRow(row.title, symbol: "play.circle.fill") {
                        StaggeredForEach(row.items) { SiloContinueCard(item: $0) }
                    }
                    .environment(\.itemRowKey, row.key)
                } else {
                    PhoneRow(row.title, route: route(for: row)) {
                        StaggeredForEach(row.items) { SiloPosterCard(item: $0, subtitle: LibraryCardText.subtitle($0)) }
                    }
                    .environment(\.itemRowKey, row.key)
                }
            }
            if !loaded {
                LoadingView().frame(height: 300)
            } else if rows.isEmpty {
                ContentUnavailableView(kind == .movies ? "Ingen filmer ennå" : "Ingen serier ennå",
                                       systemImage: kind == .movies ? "film" : "tv")
                    .frame(maxWidth: .infinity)
            }
        }
        .task(id: model.libraryVersion) {
            let version = model.libraryVersion
            guard !stamp.isFresh(version) else { return }
            if let list = try? await model.api.libraryRows(type: kind.itemType) {
                rows = list
                stamp.mark(version)
            } else if !Task.isCancelled {
                rows = []
            }
            loaded = true
        }
    }

    private func route(for row: LibraryRow) -> Route? {
        if row.key == "added" { return .library(kind, genre: nil) }
        if row.key.hasPrefix("genre-") { return .library(kind, genre: String(row.key.dropFirst("genre-".count))) }
        return nil
    }
}

/// «Bla gjennom»: everything in a three-column grid with sorting and an «Usett» filter.
private struct LibraryBrowseSection: View {
    let kind: LibraryKind
    @Environment(AppModel.self) private var model
    @State private var items: [ItemSummary] = []
    @State private var total = 0
    @State private var sort: ItemSort = .title
    @State private var ascending = true
    @State private var missingText = false
    @State private var unplayedOnly = false
    @State private var isLoading = false
    /// Når rutenettet sist ble lastet, og for hvilket filter (LoadStamp): tilbake fra en underside beholder listen
    /// (og alle sidene som alt er hentet) i stedet for å starte på side 1 igjen.
    @State private var stamp = LoadStamp()

    private var loadKey: String { "\(sort.rawValue)-\(ascending)-\(unplayedOnly)-\(missingText)" }

    private let columns = [GridItem(.flexible(), spacing: 12, alignment: .top),
                           GridItem(.flexible(), spacing: 12, alignment: .top),
                           GridItem(.flexible(), spacing: 12, alignment: .top)]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                Menu {
                    Picker("Sorter etter", selection: $sort) {
                        ForEach(ItemSort.allCases) { Text($0.label).tag($0) }
                    }
                    Picker("Rekkefølge", selection: $ascending) {
                        Text("Stigende").tag(true)
                        Text("Synkende").tag(false)
                    }
                } label: {
                    chip(sort.label, systemImage: "arrow.up.arrow.down", isOn: false)
                }
                .skjoldPlainButton()
                Button { missingText.toggle() } label: {
                    chip("Mangler tekst", systemImage: "captions.bubble", isOn: missingText)
                }
                .accessibilityLabel("Mangler norsk tekst")
                .skjoldPlainButton()
                Button { unplayedOnly.toggle() } label: {
                    chip("Usett", systemImage: "eye.slash", isOn: unplayedOnly)
                }
                .skjoldPlainButton()
                Spacer()
            }
            .padding(.horizontal, PhoneMetrics.gutter)

            LazyVGrid(columns: columns, spacing: 22) {
                StaggeredForEach(items) { item in
                    SiloPosterCard(item: item, width: nil)
                        .onAppear {
                            if GridPaging.isNearEnd(item, in: items) { Task { await loadMore() } }
                            GridPaging.prefetchPosters(after: item, in: items, api: model.api)
                        }
                }
            }
            .padding(.horizontal, PhoneMetrics.gutter)

            if isLoading && items.isEmpty {
                LoadingView().frame(height: 300)
            }
        }
        .onChange(of: sort) { _, value in ascending = value.defaultAscending }
        .task(id: "\(loadKey)-\(model.libraryVersion)") {
            guard !stamp.isFresh(model.libraryVersion, key: loadKey) else { return }
            await reload()
        }
    }

    private func chip(_ title: String, systemImage: String, isOn: Bool) -> some View {
        Label(title, systemImage: systemImage)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(isOn ? Color.black : Color.white)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background(isOn ? AnyShapeStyle(Color.white) : AnyShapeStyle(Color.white.opacity(0.1)), in: Capsule())
    }

    private func query(offset: Int) -> ItemQuery {
        var q = itemQuery(kind, sort: sort, ascending: ascending, unplayed: unplayedOnly, limit: 60)
        q.missingText = missingText
        q.offset = offset
        return q
    }

    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        let version = model.libraryVersion
        let key = loadKey
        if let page = try? await model.api.items(query(offset: 0)) {
            items = page.items
            total = page.total
            stamp.mark(version, key: key)
        }
    }

    private func loadMore() async {
        guard !isLoading, items.count < total else { return }
        isLoading = true
        defer { isLoading = false }
        if let page = try? await model.api.items(query(offset: items.count)) {
            let known = Set(items.map(\.id))
            items.append(contentsOf: page.items.filter { !known.contains($0.id) })
            total = page.total
        }
    }
}

/// «Kategorier»: de samme fargede sjangerflisene som på iPad (GenreTile), to kolonner.
private struct LibraryCategoriesSection: View {
    let kind: LibraryKind
    @Environment(AppModel.self) private var model
    @State private var genres: [Genre] = []
    /// Når sjangrene sist ble hentet (LoadStamp): ingen ny lasting når man kommer tilbake fra et rutenett.
    @State private var stamp = LoadStamp()

    private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 10) {
            StaggeredForEach(genres) { genre in
                NavigationLink(value: Route.library(kind, genre: genre.name)) {
                    GenreTile(genre: genre, height: 84, radius: 10, fontSize: 15)
                }
                .skjoldCardPress()
            }
        }
        .padding(.horizontal, PhoneMetrics.gutter)
        .task(id: model.libraryVersion) {
            let version = model.libraryVersion
            guard !stamp.isFresh(version) else { return }
            if let list = try? await model.api.genres(type: kind.itemType) {
                genres = GenreTile.sorted(list)
                stamp.mark(version)
            } else if !Task.isCancelled {
                genres = []
            }
        }
    }
}

// MARK: - Mine lister

struct LibrarySectionLabel: View {
    let title: String
    let selected: Bool

    var body: some View {
        Text(title)
            .font(.headline)
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .foregroundStyle(selected ? Color.primary : Color.secondary)
            .frame(minHeight: 44)
            .overlay(alignment: .bottom) {
                if selected { Capsule().fill(Theme.accent).frame(height: 3) }
            }
            .contentShape(Rectangle())
    }
}

private struct SavedMediaRow: View {
    let item: ItemSummary
    @Environment(AppModel.self) private var model

    var body: some View {
        MediaRouteLink(value: Route.item(item.id)) {
            HStack(spacing: 16) {
                ArtworkView(url: model.api.imageURL(item.posterUrl, width: ImageWidth.poster),
                            aspectRatio: 2.0 / 3.0, cornerRadius: 10, placeholderSymbol: item.type == .movie ? "film" : "tv")
                    .frame(width: 76, height: 114)
                    .overlay(alignment: .topTrailing) { PlayedBadge(item: item).padding(5) }
                    .overlay(alignment: .bottom) {
                        if item.userData.isResumable { ProgressBar(value: item.userData.progress).padding(6) }
                    }
                    .skjoldZoomSource(item.id, cornerRadius: 10)
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.type == .movie ? "Film" : "Serie")
                        .font(.caption.weight(.semibold)).foregroundStyle(Theme.accent)
                    Text(item.title).font(.headline).lineLimit(3)
                    if let caption = item.posterCaption {
                        Text(caption).font(.subheadline).foregroundStyle(.secondary)
                    }
                    if !item.badges.isEmpty {
                        QualityPills(badges: item.badges, leading: nil)
                    }
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
            }
            .padding(.trailing, 14)
            .background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 13))
            .contentShape(Rectangle())
        }
        .skjoldCardPress()
        .itemContextMenu(item)
    }
}

private struct DiscoverView: View {
    enum Mode: String, CaseIterable {
        case favorites = "Favoritter", lists = "Lister", recommended = "Anbefalt"
    }

    @Environment(AppModel.self) private var model
    @State private var mode: Mode = .favorites
    @State private var kind = "Filmer og serier"
    @State private var status = "Alle"
    @State private var sort = ItemSort.added
    @State private var grid: [ItemSummary] = []
    @State private var loading = true
    @State private var failed = false
    @State private var retry = 0

    private var storageKey: String {
        let server = model.serverInfo?.serverId ?? model.serverURL?.absoluteString ?? "demo"
        return ["lists", server, model.user?.id ?? "", model.activeProfile?.id ?? ""].joined(separator: ".")
    }

    private var visible: [ItemSummary] {
        grid.filter { item in
            (kind == "Filmer og serier" || (kind == "Filmer" ? item.type == .movie : item.type == .show))
                && (status == "Alle" || item.userData.played == (status == "Sett"))
        }.sorted { a, b in
            switch sort {
            case .added: return (a.addedAt ?? "") > (b.addedAt ?? "")
            case .year: return (a.year ?? 0) > (b.year ?? 0)
            case .rating: return (a.rating ?? 0) > (b.rating ?? 0)
            default: return a.title.localizedStandardCompare(b.title) == .orderedAscending
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 22) {
                ForEach(Mode.allCases, id: \.self) { tab in
                    Button { mode = tab } label: {
                        LibrarySectionLabel(title: tab.rawValue, selected: mode == tab)
                    }
                    .skjoldPlainButton(hover: .capsule)
                    .accessibilityAddTraits(mode == tab ? .isSelected : [])
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, PhoneMetrics.regular ? 32 : 0)
            .padding(.bottom, 14)
            if mode == .lists {
                PersonalLists(key: storageKey).id(storageKey)
            } else {
                let items = visible
                filters(items.count)
                ScrollView {
                    if loading {
                        LoadingView().frame(height: 220)
                    } else if failed {
                        Button("Kunne ikke hente titlene. Prøv igjen") { retry += 1 }.padding(.top, 40)
                    } else if items.isEmpty {
                        let empty = mode == .favorites && grid.isEmpty
                        ContentUnavailableView(empty ? "Ingen favoritter" : "Ingen treff", systemImage: "bookmark",
                            description: Text(empty ? "Trykk på bokmerket på en film eller serie for å legge den til." : "Prøv et annet filter."))
                    } else {
                        if PhoneMetrics.isPhone && mode == .favorites {
                            LazyVStack(spacing: 12) {
                                ForEach(items) { item in SavedMediaRow(item: item) }
                            }
                            .padding(.bottom, 24)
                        } else {
                            ListPosterGrid(items: items)
                        }
                    }
                }
                .id(mode)
                .task(id: "\(mode)-\(model.libraryVersion)-\(retry)") { await load() }
            }
        }
        .padding(.horizontal, PhoneMetrics.regular ? 20 : 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background {
            LinearGradient(colors: [Color(white: 0.19), Color(white: 0.05), Color(white: 0.025)],
                           startPoint: .topLeading, endPoint: .bottomTrailing).ignoresSafeArea()
        }
        .environment(\.colorScheme, .dark)
        .navigationTitle("Mine lister")
        .inlineNavigationTitle()
    }

    private func filters(_ count: Int) -> some View {
        let changed = kind != "Filmer og serier" || status != "Alle" || sort != .added
        return HStack(spacing: 12) {
            Text(loading ? "Henter titler …" : count == 1 ? "1 tittel" : "\(count) titler")
                .font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            Spacer(minLength: 0)
            Menu {
                Picker("Type", selection: $kind) {
                    ForEach(["Filmer og serier", "Filmer", "Serier"], id: \.self) { Text($0) }
                }
                Picker("Status", selection: $status) {
                    ForEach(["Alle", "Usett", "Sett"], id: \.self) { Text($0) }
                }
                Picker("Sorter etter", selection: $sort) {
                    ForEach([ItemSort.added, .title, .year, .rating]) { Text($0.label).tag($0) }
                }
                if changed {
                    Button("Nullstill valg", systemImage: "arrow.counterclockwise") {
                        kind = "Filmer og serier"
                        status = "Alle"
                        sort = .added
                    }
                }
            } label: {
                Label("Filtrer og sorter", systemImage: "slider.horizontal.3")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(changed ? Theme.accent : Color.primary)
                    .frame(minHeight: 44)
            }
            .accessibilityValue("\(kind), \(status), \(sort.label)")
        }
        .padding(.bottom, 8)
    }

    private func load() async {
        loading = true
        failed = false
        do {
            var items: [ItemSummary] = []
            if mode == .favorites {
                var query = ItemQuery()
                query.types = ["movie", "show"]
                query.favoritesOnly = true
                repeat {
                    let page = try await model.api.items(query)
                    try Task.checkCancellation()
                    items += page.items
                    query.offset += page.items.count
                    if page.items.isEmpty || query.offset >= page.total { break }
                } while true
            } else {
                for type in ["movie", "show"] {
                    let rows = try await model.api.libraryRows(type: type)
                    items += rows.flatMap(\.items).filter { $0.type == .movie || $0.type == .show }
                }
            }
            try Task.checkCancellation()
            var seen = Set<String>()
            grid = items.filter { seen.insert($0.id).inserted }
        } catch {
            guard !Task.isCancelled else { return }
            failed = true
            grid = []
        }
        loading = false
    }
}

private struct ListPosterGrid: View {
    let items: [ItemSummary]
    var body: some View {
        let columns = PhoneMetrics.regular
            ? [GridItem(.adaptive(minimum: 118), spacing: 30, alignment: .top)]
            : Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .top), count: 3)
        LazyVGrid(columns: columns, spacing: PhoneMetrics.regular ? 20 : 14) {
            ForEach(items) { item in
                let seasons = item.type == .show ? item.childCount : nil
                let subtitle = seasons.map { $0 == 1 ? "1 sesong" : "\($0) sesonger" }
                if PhoneMetrics.regular {
                    PadPosterCard(item: item, width: nil, subtitle: subtitle, showsStatus: false)
                } else {
                    SiloPosterCard(item: item, width: nil, subtitle: subtitle)
                }
            }
        }.padding(.bottom, 24)
    }
}

private struct PersonalList: Codable, Identifiable {
    var id = UUID()
    var name: String
    var ids: [String] = []
}

private struct PersonalLists: View {
    @AppStorage private var data: Data
    @State private var creating = false
    @State private var name = ""

    init(key: String) {
        _data = AppStorage(wrappedValue: Data(), key)
    }

    private var lists: [PersonalList] {
        (try? JSONDecoder().decode([PersonalList].self, from: data)) ?? []
    }

    private func save(_ updated: [PersonalList]) {
        if let encoded = try? JSONEncoder().encode(updated) { data = encoded }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                if lists.isEmpty {
                    Text("Mine lister").font(.headline.bold()).padding(.top, 36)
                    Text("Du har ingen lister ennå. Lag en liste med filmer og serier du vil se.")
                        .foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.bottom, 14)
                }
                ForEach(lists) { list in
                    NavigationLink {
                        PersonalListDetail(list: list) { changed in
                            save(lists.map { $0.id == changed.id ? changed : $0 })
                        }
                    } label: {
                        HStack {
                            Image(systemName: "list.bullet")
                            Text(list.name).font(.headline)
                            Spacer()
                            Text(String(list.ids.count)).foregroundStyle(.secondary)
                            Image(systemName: "chevron.right")
                        }.padding().background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 15))
                    }
                    .buttonStyle(.plain)
                    .contextMenu {
                        Button("Slett listen", role: .destructive) { save(lists.filter { $0.id != list.id }) }
                    }
                }
                Button { name = ""; creating = true } label: {
                    Label("Opprett ny liste", systemImage: "plus")
                        .font(.headline).foregroundStyle(.black).padding(.horizontal, 20)
                        .frame(minHeight: 42).background(.white, in: Capsule())
                }.buttonStyle(.plain)
                Text("Listene lagres på denne enheten.").font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
        }
        .alert("Ny liste", isPresented: $creating) {
            TextField("Navn på listen", text: $name)
            Button("Avbryt", role: .cancel) {}
            Button("Opprett") {
                save(lists + [PersonalList(name: name.trimmingCharacters(in: .whitespacesAndNewlines))])
            }.disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }
}

private struct PersonalListDetail: View {
    @Environment(AppModel.self) private var model
    @State var list: PersonalList
    let save: (PersonalList) -> Void
    @State private var items: [ItemSummary] = []
    @State private var search = ""
    @State private var results: [ItemSummary] = []
    @State private var editing = false
    @State private var failed = false

    var body: some View {
        ScrollView {
            if editing {
                ForEach(results) { item in
                    Button {
                        if list.ids.contains(item.id) {
                            list.ids.removeAll { $0 == item.id }
                            items.removeAll { $0.id == item.id }
                        } else {
                            list.ids.append(item.id)
                            items.append(item)
                        }
                        save(list)
                    } label: {
                        HStack {
                            Text(item.title)
                            Spacer()
                            Text(item.year.map(String.init) ?? "")
                            Image(systemName: list.ids.contains(item.id) ? "checkmark.circle.fill" : "plus.circle")
                        }.padding(.vertical, 10).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
                if failed { Text("Kunne ikke hente titlene.") }
            } else {
                ListPosterGrid(items: items)
                if items.count < list.ids.count { Text("Noen titler er ikke tilgjengelige.") }
            }
        }
        .safeAreaInset(edge: .top) {
            VStack {
                Button(editing ? "Ferdig med redigering" : "Legg til eller fjern titler") { editing.toggle() }
                if editing { TextField("Søk etter filmer og serier", text: $search).textFieldStyle(.roundedBorder) }
            }.padding(.vertical, 10)
        }
        .padding(.horizontal, 16)
        .navigationTitle(list.name)
        .task {
            for id in list.ids {
                if let detail = try? await model.api.item(id), !Task.isCancelled,
                   list.ids.contains(id), !items.contains(where: { $0.id == id }) { items.append(detail.summary) }
                if Task.isCancelled { return }
            }
        }
        .task(id: "\(editing)-\(search)") {
            guard editing else { return }
            failed = false
            results = []
            do {
                try await Task.sleep(for: .milliseconds(200))
                var query = ItemQuery()
                query.types = ["movie", "show"]
                query.search = search.isEmpty ? nil : search
                let page = try await model.api.items(query)
                guard !Task.isCancelled else { return }
                results = items.filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) }
                    + page.items.filter { !list.ids.contains($0.id) }
            } catch { if !Task.isCancelled { failed = true } }
        }
    }
}

// MARK: - Kalenderkort

private struct CalendarSeriesTitle: PreferenceKey {
    static var defaultValue: Anchor<CGRect>? { nil }
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = nextValue() ?? value
    }
}

/// Calendar card: poster with a time pill («21:00»), PREMIERE and a status dot / «Kommer». Library entries open the
/// detail page. On iOS upcoming episodes also open details before any download request.
struct CalendarEntryCard: View {
    @Environment(AppModel.self) private var model
    let entry: CalendarEntry
    var width: CGFloat? = PhoneMetrics.posterWidth
    enum Layout { case poster, featured(String), row }
    var layout: Layout = .poster
    let onRequest: (CalendarEntry) -> Void

    var body: some View {
        // Egen lenke over serienavnet, uten å legge en knapp inni episodens lenke.
        entryAction.overlayPreferenceValue(CalendarSeriesTitle.self) { anchor in
            if let anchor, entry.type == .episode, let showID = entry.showId, !showID.isEmpty {
                GeometryReader { geo in
                    let bounds = geo[anchor]
                    MediaRouteLink(value: Route.item(showID)) {
                        Color.clear.contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .frame(width: bounds.width, height: bounds.height + 8)
                    .position(x: bounds.midX, y: bounds.midY)
                    .accessibilityLabel("Åpne serien \(title)")
                }
            }
        }
    }

    @ViewBuilder private var entryAction: some View {
        if entry.isInLibrary {
            MediaRouteLink(value: Route.item(entry.librarySummary.id)) { label }
                .skjoldCardPress()
                .itemContextMenu(entry.librarySummary)
                .accessibilityLabel(accessibilityText)
        } else {
            #if os(iOS)
            if entry.type == .episode {
                MediaRouteLink(value: Route.calendarEpisode(entry)) { label }
                    .skjoldCardPress()
                    .accessibilityLabel(accessibilityText)
            } else {
                requestButton
            }
            #else
            requestButton
            #endif
        }
    }

    private var requestButton: some View {
        Button { onRequest(entry) } label: { label }
            .skjoldCardPress()
            .accessibilityLabel(accessibilityText)
            .accessibilityHint(model.canRequestDownloads ? model.requestVerb : "")
    }

    @ViewBuilder private var label: some View {
        switch layout {
        case .poster: posterLabel
        case .featured(let date): featured(date)
        case .row: releaseRow
        }
    }

    private func poster(_ width: CGFloat) -> some View {
        ArtworkView(url: model.api.imageURL(entry.posterUrl ?? entry.thumbUrl, width: ImageWidth.poster),
                    aspectRatio: 2.0 / 3, cornerRadius: width * 0.13,
                    placeholderSymbol: entry.type == .movie ? "film" : "tv")
            .frame(width: width, height: width * 1.5)
            .skjoldZoomSource(entry.librarySummary.id, cornerRadius: width * 0.13)
    }

    private func featured(_ date: String) -> some View {
        HStack(alignment: .bottom, spacing: 12) {
            poster(84).shadow(color: .black.opacity(0.4), radius: 8, y: 4)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(entry.type == .movie ? "Film" : "Serie")
                        .padding(.horizontal, 9).padding(.vertical, 5)
                        .background(.white.opacity(0.17), in: Capsule())
                    Text(date).foregroundStyle(.black)
                        .padding(.horizontal, 9).padding(.vertical, 5)
                        .background(Theme.accent, in: Capsule())
                }.font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.8)
                Text(title).font(.headline.bold()).lineLimit(2)
                    .anchorPreference(key: CalendarSeriesTitle.self, value: .bounds) { $0 }
                if let line { Text(line).font(.subheadline).foregroundStyle(.white.opacity(0.8)).lineLimit(2) }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(.white)
        .multilineTextAlignment(.leading)
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 192, alignment: .bottomLeading)
        .background {
            Color.black
                .overlay {
                    RemoteImage(url: model.api.imageURL(entry.backdropUrl ?? entry.thumbUrl ?? entry.posterUrl,
                                                        width: ImageWidth.backdrop),
                                placeholderSymbol: nil, fadeDuration: 0)
                }
                .clipped()
                .overlay(LinearGradient(colors: [.black.opacity(0.25), .black.opacity(0.82)],
                                        startPoint: .top, endPoint: .bottom))
        }
        .overlay(alignment: .topTrailing) {
            HStack(spacing: 6) {
                if let time = entry.timeText { CalendarPill(text: time, size: 12) }
                statusView
            }.padding(12)
        }
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .contentShape(Rectangle())
    }

    private var releaseRow: some View {
        HStack(spacing: 10) {
            poster(44)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.subheadline.bold()).foregroundStyle(.white).lineLimit(2)
                    .anchorPreference(key: CalendarSeriesTitle.self, value: .bounds) { $0 }
                if let line { Text(line).font(.caption).foregroundStyle(.secondary).lineLimit(2) }
                if entry.isPremiere { Text("Premiere").font(.caption2.bold()).foregroundStyle(Theme.accent) }
            }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 6) {
                if let time = entry.timeText { Text(time).font(.caption.monospacedDigit()).foregroundStyle(.secondary) }
                statusView
            }
        }
        .padding(.vertical, 5)
        .overlay(alignment: .bottom) {
            if entry.status == .downloading, let progress = entry.progress { ProgressBar(value: progress).padding(.horizontal, 16) }
        }
        .contentShape(Rectangle())
    }

    private var posterLabel: some View {
        VStack(alignment: .leading, spacing: 8) {
            ArtworkView(url: model.api.imageURL(entry.posterUrl, width: ImageWidth.poster), aspectRatio: 2.0 / 3.0,
                        cornerRadius: PhoneMetrics.posterRadius, placeholderSymbol: entry.type == .movie ? "film" : "tv")
                .opacity(entry.isInLibrary ? 1 : 0.82)
                .overlay(alignment: .topLeading) {
                    VStack(alignment: .leading, spacing: 4) {
                        if let time = entry.timeText { CalendarPill(text: time, size: 11) }
                        if entry.isPremiere { CalendarPill(text: "Premiere", prominent: true) }
                        if let release = entry.releaseLabel { CalendarPill(text: release) }
                    }
                    .padding(8)
                }
                .overlay(alignment: .topTrailing) {
                    if entry.isInLibrary {
                        PlayedBadge(item: entry.librarySummary).padding(6)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    statusView.padding(8)
                }
                .overlay(alignment: .bottom) {
                    if entry.status == .downloading, let progress = entry.progress {
                        ProgressBar(value: progress).padding(.horizontal, 8).padding(.bottom, 4)
                    }
                }
                .overlay {
                    RoundedRectangle(cornerRadius: PhoneMetrics.posterRadius, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.06), lineWidth: 0.5)
                }
                .skjoldZoomSource(entry.librarySummary.id, cornerRadius: PhoneMetrics.posterRadius)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.sora(16, .semibold, relativeTo: .headline))
                    .foregroundStyle(.primary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .anchorPreference(key: CalendarSeriesTitle.self, value: .bounds) { $0 }
                if let line {
                    Text(line)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
        }
        .frame(width: width, alignment: .leading)
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var statusView: some View {
        if entry.isInLibrary {
            Circle()
                .fill(Theme.played)
                .frame(width: 9, height: 9)
                .overlay(Circle().stroke(Color.black.opacity(0.5), lineWidth: 1))
                .accessibilityLabel("I biblioteket")
        } else if entry.status == .upcoming {
            CalendarPill(text: "Kommer")
        } else {
            ArrStatusBadge(status: entry.status, progress: entry.progress)
        }
    }

    private var title: String {
        entry.type == .episode ? (entry.showTitle ?? entry.title) : entry.title
    }

    private var line: String? {
        if entry.type == .episode { return PhoneFormat.episodeLine(entry.summary) }
        let text = [entry.releaseLabel, entry.year.map(String.init)].compactMap { $0 }.joined(separator: " · ")
        return text.isEmpty ? nil : text
    }

    private var accessibilityText: String {
        [title, line, entry.timeText, entry.isPremiere ? "premiere" : nil, entry.status.label].compactMap { $0 }.joined(separator: ", ")
    }
}

// MARK: - Kalender

struct CalendarView: View {
    enum Scope: String, CaseIterable {
        case mine, all
        var title: String { self == .mine ? "Følger" : "Alle" }
    }

    @Environment(AppModel.self) private var model
    @State private var weekStart = CalendarView.monday(of: Date())
    @State private var selected = Calendar.current.startOfDay(for: Date())
    @State private var scope: Scope = .all
    @State private var days: [CalendarDay] = []
    @State private var loading = true
    @State private var loadFailed = false
    @State private var loadedThrough: Date?
    @State private var pageEmpty = false
    @State private var pageFailed = false
    @State private var fetchingMore = false
    @State private var expanded = false
    @State private var showDay = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var monthDates: [Date] {
        let c = Self.calendar
        guard let first = c.dateInterval(of: .month, for: selected)?.start,
              let range = c.range(of: .day, in: .month, for: selected) else { return [] }
        return range.compactMap { c.date(byAdding: .day, value: $0 - 1, to: first) }
    }

    // Uke og måned deler liste og data. Bare en ny dato skal kunne endre perioden.

    private var periodKey: String {
        let month = Self.calendar.component(.month, from: selected)
        return "\(isoDay(weekStart))-\(month)-\(scope.rawValue)-\(model.libraryVersion)"
    }
    @State private var sheet: PhoneSheet?
    /// A Sonarr/Radarr entry that is not in the library: «Last ned» / «Be om».
    @State private var requestEntry: CalendarEntry?

    private static var calendar: Calendar {
        var c = Calendar(identifier: .iso8601)
        c.timeZone = .current
        c.locale = Locale(identifier: "nb_NO")
        return c
    }

    static func monday(of date: Date) -> Date {
        let c = calendar
        return c.date(from: c.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)) ?? c.startOfDay(for: date)
    }

    private var weekDates: [Date] {
        (0..<7).compactMap { Self.calendar.date(byAdding: .day, value: $0, to: weekStart) }
    }

    var body: some View {
        ScrollViewReader { proxy in
            if PhoneMetrics.isMobile {
                let dates = monthDates
                let blanks = (Self.calendar.component(.weekday, from: dates.first ?? selected) + 5) % 7
                let rows = (blanks + dates.count + 6) / 7
                CollapsingCalendar(period: periodKey, expanded: expanded, setExpanded: setExpanded,
                                   shiftMonth: shiftMonth, header: calendarHeader, rows: rows,
                                   grid: { phoneGrid(proxy, dates: dates, blanks: blanks, rows: rows, progress: $0) },
                                   releases: releases)
                    .frame(maxWidth: PhoneMetrics.regular ? 860 : .infinity)
                    .frame(maxWidth: .infinity)
                    .padding(.top, PhoneMetrics.regular ? 12 : 0)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 26) {
                        weekCard(proxy)
                        releases
                    }.padding(.bottom, 24)
                }
            }
        }
        .phoneRoot(sheet: $sheet)
        .task(id: periodKey) { await load() }
        #if os(iOS)
        .onChange(of: model.widgetCalendarDay, initial: true) { _, day in
            guard let day else { return }
            selected = day
            weekStart = Self.monday(of: day)
            model.widgetCalendarDay = nil
            showDay = true
        }
        #endif
        .sheet(isPresented: $showDay) {
            CalendarDayWindow(title: Self.longDay(selected).capitalized,
                              items: items(on: selected), loading: loading, failed: loadFailed)
                .environment(model)
        }
        .sheet(item: $requestEntry) { entry in
            ArrCalendarRequestSheet(entry: entry)
                .environment(model)
        }
    }

    private var releases: some View {
        LazyVStack(alignment: .leading, spacing: 22) {
            if !PhoneMetrics.isMobile {
                PillPicker(options: Scope.allCases, selection: $scope, title: \.title)
                    .padding(4)
                    .skjoldGlass(in: Capsule(), interactive: true)
                    .padding(.horizontal, PhoneMetrics.gutter)
            }
            if loadFailed {
                Button("Kunne ikke hente kalenderen. Prøv igjen") { Task { await load() } }
                    .padding(.horizontal, PhoneMetrics.gutter)
            }
            if PhoneMetrics.isMobile {
                phoneAgenda
            } else {
                ForEach(weekDates, id: \.self) { date in
                    daySection(date).id(isoDay(date))
                }
            }
            if loading { LoadingView().frame(height: 100) }
        }
    }

    @ViewBuilder private var phoneAgenda: some View {
        let now = Date()
        let first = isoDay(weekStart)
        let groups = days.compactMap { day -> (date: Date, entries: [CalendarEntry])? in
            guard day.date >= first, !day.items.isEmpty, let date = Self.dayParser.date(from: day.date) else { return nil }
            return (date, day.items)
        }
        let featured = groups.lazy.compactMap { group -> (Date, CalendarEntry)? in
            let start = Self.calendar.startOfDay(for: now)
            guard group.date >= start else { return nil }
            guard let next = group.entries.first(where: { ($0.airDate ?? group.date) >= now || $0.timeText == nil }) else { return nil }
            return (group.date, next)
        }.first ?? groups.last.flatMap { group in group.entries.first.map { (group.date, $0) } }
        if let (date, entry) = featured {
            let tag = Self.calendar.isDateInToday(date) ? "I dag" : Self.calendar.isDateInTomorrow(date) ? "I morgen" :
                date.formatted(.dateTime.day().month(.abbreviated).locale(Locale(identifier: "nb_NO")))
            CalendarEntryCard(entry: entry, layout: .featured(tag)) { requestEntry = $0 }
                .padding(.horizontal, 12)
            ForEach(groups, id: \.date) { group in
                let rows = group.entries.filter { group.date != date || $0.id != entry.id }
                if !rows.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(Self.agendaDay(group.date))
                            .font(.subheadline.weight(.medium)).foregroundStyle(.secondary).padding(.leading, 5)
                        ForEach(rows) { row in
                            CalendarEntryCard(entry: row, layout: .row) { requestEntry = $0 }
                        }
                    }.padding(.horizontal, 12)
                }
            }
        } else if !loading && !loadFailed {
            Text("Ingen utgivelser i perioden.")
                .font(.subheadline).foregroundStyle(.secondary).padding(.horizontal, 16)
        }
        if let end = loadedThrough, !loading, !loadFailed {
            Button {
                Task { await loadMore(after: end) }
            } label: {
                if fetchingMore { ProgressView() }
                else if pageFailed { Text("Kunne ikke hente flere. Prøv igjen") }
                else { Text("Vis etter " + end.formatted(.dateTime.day().month(.abbreviated).year().locale(Locale(identifier: "nb_NO")))) }
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .disabled(fetchingMore)
            .task(id: end) {
                if !pageEmpty && !pageFailed { await loadMore(after: end) }
            }
        }
    }

    private static let dayParser: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private static func agendaDay(_ date: Date) -> String {
        let day = longDay(date).capitalized
        return calendar.isDate(date, equalTo: Date(), toGranularity: .year) ? day : day + " " + String(calendar.component(.year, from: date))
    }

    private func loadMore(after end: Date) async {
        guard !fetchingMore, end == loadedThrough, !loading,
              let from = Self.calendar.date(byAdding: .day, value: 1, to: end),
              let to = Self.calendar.date(byAdding: .day, value: 42, to: end) else { return }
        let key = periodKey
        fetchingMore = true
        let result = try? await model.api.calendar(from: isoDay(from), to: isoDay(to), mine: false)
        guard key == periodKey, end == loadedThrough else { return }
        fetchingMore = false
        guard !Task.isCancelled else { return }
        guard let result else { pageFailed = true; return }
        pageFailed = false
        let fresh = result.days.filter { $0.date > isoDay(end) && !$0.items.isEmpty }
        pageEmpty = fresh.isEmpty
        days.append(contentsOf: fresh)
        loadedThrough = to
    }

    // MARK: Week card

    private func weekCard(_ proxy: ScrollViewProxy) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            calendarHeader
            calendarDates(proxy)
        }
        .padding(.vertical, 16)
        .padding(.horizontal, 10)
        .skjoldGlass(cornerRadius: 30)
        .contentShape(Rectangle())
        .padding(.horizontal, 12)
    }

    private var calendarHeader: some View {
        HStack(alignment: .center, spacing: 8) {
            if PhoneMetrics.isMobile {
                Button { setExpanded(!expanded) } label: {
                    HStack(spacing: 5) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(selected.formatted(.dateTime.month(.wide).locale(Locale(identifier: "nb_NO"))).capitalized)
                                .font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                            Text(String(Self.calendar.component(.year, from: selected))).font(.caption).foregroundStyle(.secondary)
                        }
                        Image(systemName: expanded ? "chevron.up" : "chevron.down").font(.caption.bold())
                    }
                }
                .skjoldPlainButton()
                .accessibilityHint(expanded ? "Vis uke" : "Vis måned")
            } else {
                Text(monthTitle).font(.sora(21, .semibold, relativeTo: .title2))
                    .lineLimit(1).minimumScaleFactor(0.75).layoutPriority(1)
            }
            Spacer(minLength: 4)
            if !PhoneMetrics.regular {
                PhoneHeaderActions(sheet: $sheet)
            }
        }
        .padding(.horizontal, 8)
        .padding(.top, PhoneMetrics.regular ? 8 : 2)
    }

    private func calendarDates(_ proxy: ScrollViewProxy) -> some View {
        HStack(spacing: 2) {
            arrow("chevron.left", label: "Forrige uke") { shiftWeek(-1) }
            ForEach(weekDates, id: \.self) { date in dayButton(date, proxy: proxy) }
            arrow("chevron.right", label: "Neste uke") { shiftWeek(1) }
        }
    }

    // Samme ukedager og valgte uke hele veien. Bare de øvrige radene foldes ut.
    private func phoneGrid(_ proxy: ScrollViewProxy, dates: [Date], blanks: Int,
                           rows: Int, progress: CGFloat) -> some View {
        let active = (blanks + Self.calendar.component(.day, from: selected) - 1) / 7
        let inset = 32 * (1 - progress)
        return VStack(spacing: 0) {
            HStack {
                arrow("chevron.left", label: "Forrige måned") { shiftMonth(-1) }
                Spacer()
                Circle().fill(.orange).frame(width: 7, height: 7)
                Text("Episoder")
                Circle().fill(.blue).frame(width: 7, height: 7)
                Text("Filmer")
                Spacer()
                arrow("chevron.right", label: "Neste måned") { shiftMonth(1) }
            }
            .font(.caption)
            .frame(height: 38)
            .frame(height: 38 * progress)
            .contentShape(Rectangle())
            .opacity(progress)
            .allowsHitTesting(expanded).accessibilityHidden(!expanded)

            HStack(spacing: 2) {
                ForEach(Self.weekdaySymbols, id: \.self) {
                    Text($0).font(.caption.bold()).foregroundStyle(.secondary).frame(maxWidth: .infinity)
                }
            }
            .frame(height: 28)
            .padding(.horizontal, inset)

            ForEach(0..<rows, id: \.self) { row in
                if row == active {
                    CalendarWeekPager(start: weekStart, calendar: Self.calendar, shift: shiftWeek, enabled: !expanded) { date in
                        let inside = Self.calendar.isDate(date, equalTo: selected, toGranularity: .month)
                        return dayButton(date, proxy: proxy, month: true)
                            .opacity(inside ? 1 : 1 - progress)
                            .allowsHitTesting(inside || !expanded)
                            .accessibilityHidden(!inside && expanded)
                    }
                    .padding(.horizontal, inset)
                    .overlay {
                        HStack {
                            arrow("chevron.left", label: "Forrige uke") { shiftWeek(-1) }
                            Spacer()
                            arrow("chevron.right", label: "Neste uke") { shiftWeek(1) }
                        }
                        .opacity(1 - progress)
                        .allowsHitTesting(!expanded).accessibilityHidden(expanded)
                    }
                } else {
                    HStack(spacing: 2) {
                        ForEach(0..<7, id: \.self) { column in
                            let index = row * 7 + column - blanks
                            if dates.indices.contains(index) {
                                dayButton(dates[index], proxy: proxy, month: true)
                                    .scaleEffect(progress)
                            } else {
                                Color.clear.frame(maxWidth: .infinity)
                            }
                        }
                    }
                    .frame(height: 48)
                    .padding(.horizontal, inset)
                    .frame(height: 48 * progress)
                    .contentShape(Rectangle())
                    .opacity(progress)
                    .allowsHitTesting(expanded).accessibilityHidden(!expanded)
                }
            }
        }
    }

    private func setExpanded(_ value: Bool) {
        guard expanded != value else { return }
        expanded = value
    }

    private func shiftMonth(_ delta: Int) {
        guard let next = Self.calendar.date(byAdding: .month, value: delta, to: selected) else { return }
        selected = next
        weekStart = Self.monday(of: next)
    }

    private func items(on date: Date) -> [CalendarEntry] {
        let key = isoDay(date)
        return days.first { $0.date == key }?.items ?? []
    }

    private func arrow(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(.white)
                .frame(width: 30, height: 30)
                .background(Circle().fill(Color.white.opacity(0.1)))
        }
        .skjoldPlainButton()
        .accessibilityLabel(label)
    }

    private func dayButton(_ date: Date, proxy: ScrollViewProxy, month: Bool = false) -> some View {
        let isSelected = Self.calendar.isDate(date, inSameDayAs: selected)
        let entries = items(on: date)
        let count = entries.count
        let movies = entries.filter { $0.type == .movie }.count
        let weekday = Self.calendar.component(.weekday, from: date)
        return Button {
            selected = date
            if PhoneMetrics.isMobile {
                weekStart = Self.monday(of: date)
                showDay = true
            } else {
                withAnimation(.spring(duration: 0.4)) { proxy.scrollTo(isoDay(date), anchor: .top) }
            }
        } label: {
            VStack(spacing: month ? 2 : 6) {
                if !month {
                    Text(Self.weekdaySymbols[(weekday + 5) % 7])
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                Text("\(Self.calendar.component(.day, from: date))")
                    .font(.sora(18, .semibold, relativeTo: .headline))
                    .foregroundStyle(isSelected ? Color.black : Color.white)
                    .frame(maxWidth: 36, minHeight: month ? 35 : 38)
                    .background {
                        if isSelected { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white) }
                    }
                if PhoneMetrics.isMobile {
                    HStack(spacing: 4) {
                        if count > movies { Circle().fill(.orange).frame(width: 6, height: 6) }
                        if movies > 0 { Circle().fill(.blue).frame(width: 6, height: 6) }
                    }.frame(height: 7)
                } else {
                    Text(count > 0 ? "\(count)" : " ")
                        .font(.plexMono(10, medium: true))
                        .foregroundStyle(.white.opacity(0.85))
                        .frame(minWidth: 22, minHeight: 18)
                        .background(count > 0 ? AnyShapeStyle(Color.white.opacity(0.12)) : AnyShapeStyle(Color.clear), in: Capsule())
                }
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .accessibilityLabel("\(Self.longDay(date)), \(count - movies) episoder, \(movies) filmer")
    }

    // MARK: Day sections

    @ViewBuilder
    private func daySection(_ date: Date) -> some View {
        let items = items(on: date)
        if !items.isEmpty {
            PhoneRow(Self.longDay(date).capitalized(with: Locale(identifier: "nb_NO"))) {
                StaggeredForEach(items) { entry in
                    CalendarEntryCard(entry: entry) { requestEntry = $0 }
                }
            }
        } else if !loading && !loadFailed && Self.calendar.isDate(date, inSameDayAs: selected) {
            VStack(alignment: .leading, spacing: 6) {
                PhoneSectionHeader(title: Self.longDay(date).capitalized(with: Locale(identifier: "nb_NO")))
                Text(scope == .mine ? "Ingen nye episoder fra seriene du følger denne dagen." : "Ingen utgivelser denne dagen.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, PhoneMetrics.gutter)
            }
        }
    }

    // MARK: Helpers

    private static let weekdaySymbols = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"]

    // Formaterne lages én gang (longDay kalles for hver dag i uken på hver tegning).
    private static let longDayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "nb_NO")
        formatter.setLocalizedDateFormatFromTemplate("EEEEdMMMM")
        return formatter
    }()
    private static let monthFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "nb_NO")
        formatter.setLocalizedDateFormatFromTemplate("MMMMyyyy")
        return formatter
    }()

    private static func longDay(_ date: Date) -> String {
        longDayFormatter.string(from: date)
    }

    private var monthTitle: String {
        Self.monthFormatter.string(from: selected).capitalized(with: Locale(identifier: "nb_NO"))
    }

    private func shiftWeek(_ delta: Int) {
        guard let next = Self.calendar.date(byAdding: .weekOfYear, value: delta, to: weekStart) else { return }
        weekStart = next
        selected = Self.calendar.date(byAdding: .weekOfYear, value: delta, to: selected) ?? next
    }

    private func load() async {
        let key = periodKey
        let dates = weekDates
        guard var first = dates.first, var last = dates.last else { return }
        if PhoneMetrics.isMobile {
            let previous = Self.calendar.date(byAdding: .day, value: -7, to: weekStart) ?? weekStart
            last = Self.calendar.date(byAdding: .day, value: 41, to: first) ?? last
            first = min(previous, monthDates.first ?? first)
        }
        loadedThrough = nil
        pageFailed = false
        fetchingMore = false
        loading = true
        loadFailed = false
        let result = try? await model.api.calendar(from: isoDay(first), to: isoDay(last), mine: scope == .mine)
        guard !Task.isCancelled, key == periodKey else { return }
        days = result?.days ?? []
        loadedThrough = last
        pageEmpty = !days.contains { $0.date >= isoDay(dates.first ?? selected) && !$0.items.isEmpty }
        loadFailed = result == nil
        loading = false
    }
}

/// Fast innholdsmarg under rulling hindrer at kortet flytter listen når det krymper.
private struct CollapsingCalendar<Header: View, Grid: View, Releases: View>: View {
    let period: String
    let expanded: Bool
    let setExpanded: (Bool) -> Void
    let shiftMonth: (Int) -> Void
    let header: Header
    let rows: Int
    let grid: (CGFloat) -> Grid
    let releases: Releases
    @State private var headerHeight: CGFloat = 42
    @GestureState private var dragging = false
    @State private var progress: CGFloat = 0
    @State private var dragAxis: Axis?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var travel: CGFloat { 38 + CGFloat(rows - 1) * 48 }
    private var dateHeight: CGFloat { 96 + travel * progress }

    // Slipp fortsetter fra siste dragposisjon. Ingen nullstilling av en separat forskyvning.
    private func settle(_ target: Bool) {
        dragAxis = nil
        let end: CGFloat = target ? 1 : 0
        let remaining = abs(end - progress)
        guard remaining > 0 else { return }
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.22 * Double(remaining))) {
            progress = end
        }
    }

    private var dates: some View {
        grid(progress)
        .disabled(dragAxis == .vertical)
        .frame(height: dateHeight - 16, alignment: .top)
        .clipped()
        .contentShape(Rectangle())
        .simultaneousGesture(DragGesture(minimumDistance: 6, coordinateSpace: .global)
            .updating($dragging) { _, state, _ in state = true }
            .onChanged { value in
                let delta = value.translation
                if dragAxis == nil { dragAxis = calendarDragAxis(delta) }
                if dragAxis == .vertical {
                    var transaction = Transaction(animation: nil)
                    transaction.disablesAnimations = true
                    withTransaction(transaction) {
                        progress = min(1, max(0, (expanded ? 1 : 0) + delta.height / travel))
                    }
                }
            }
            .onEnded { value in
                let x = value.translation.width, y = value.translation.height
                if dragAxis == .horizontal && expanded && abs(x) > 28 {
                    settle(expanded)
                    shiftMonth(x < 0 ? 1 : -1)
                } else {
                    let projected = value.predictedEndTranslation.height
                    let change = dragAxis == .vertical && abs(y) > 12 && (abs(y) > travel * 0.35 || abs(projected) > travel * 0.5)
                    let target = change ? y > 0 : expanded
                    settle(target)
                    setExpanded(target)
                }
            })
        .onChange(of: dragging) { _, active in
            if !active && dragAxis != nil { settle(expanded) }
        }
        .onChange(of: expanded, initial: true) { _, value in
            settle(value)
        }
    }

    @State private var hiddenHeight: CGFloat = 0
    @State private var viewport: CGFloat = 0

    var body: some View {
        GeometryReader { geometry in
            // La både rulleflaten og toppmasken gå bak fanelinjen. Bare siste rad trenger bunnmargen.
            releaseList(bottomInset: geometry.safeAreaInsets.bottom)
                .ignoresSafeArea(.container, edges: .bottom)
        }
    }

    private func releaseList(bottomInset: CGFloat) -> some View {
        ScrollView {
            releases
                .padding(.horizontal, 4)
                // Også korte lister må kunne rulle hele datodelen bort.
                .frame(minHeight: max(0, viewport - bottomInset - 40), alignment: .top)
                .padding(.top, dateHeight + 16)
                .padding(.bottom, bottomInset + 24)
                .onGeometryChange(for: CGFloat.self) { geo in
                    min(dateHeight, max(0, -geo.frame(in: .named("calendarList")).minY))
                } action: { hiddenHeight = $0 }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { viewport = $0 }
        .mask {
            VStack(spacing: 0) {
                LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
                    .frame(height: 16)
                Color.black
            }
        }
        .coordinateSpace(name: "calendarList")
        .id(period)
        .onChange(of: period) { _, _ in hiddenHeight = 0 }
        .padding(.top, headerHeight + 32)
        .overlay(alignment: .top) {
            VStack(spacing: 0) {
                header.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight = $0 }
                dates
                    .padding(.top, 16)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(height: max(0, dateHeight - hiddenHeight), alignment: .bottom)
                    .clipped()
                    .contentShape(Rectangle())
                    .allowsHitTesting(hiddenHeight < dateHeight)
                    .accessibilityHidden(hiddenHeight >= dateHeight)
            }
            .padding(.vertical, 16)
            .padding(.horizontal, 10)
            .skjoldGlass(cornerRadius: 30)
            .padding(.horizontal, 12)
        }
    }
}

// Lås retningen fra første bevegelse så et skrått ukesveip ikke åpner måneden.
private func calendarDragAxis(_ delta: CGSize) -> Axis {
    abs(delta.width) > abs(delta.height) ? .horizontal : .vertical
}

private struct CalendarWeekPager<Day: View>: View {
    let start: Date
    let calendar: Calendar
    let shift: (Int) -> Void
    let enabled: Bool
    let day: (Date) -> Day

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width
            HStack(spacing: 0) {
                ForEach(-1...1, id: \.self) { page in
                    HStack(spacing: 2) {
                        ForEach(0..<7, id: \.self) { index in
                            if let date = calendar.date(byAdding: .day, value: page * 7 + index, to: start) {
                                day(date)
                            }
                        }
                    }
                    .frame(width: width)
                    .accessibilityHidden(page != 0)
                }
            }
            .modifier(WeekSwipe(width: width, start: start, enabled: enabled, shift: shift))
        }
        .frame(height: 52)
    }
}

/// Flytt hele raden uten å beregne datoer og utgivelser på nytt for hvert bilde.
private struct WeekSwipe: ViewModifier {
    let width: CGFloat
    let start: Date
    let enabled: Bool
    let shift: (Int) -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @GestureState private var dragging = false
    @State private var axis: Axis?
    @State private var offset: CGFloat = 0
    @State private var settlingFrom: Date?

    func body(content: Content) -> some View {
        content
            .disabled(axis == .horizontal || settlingFrom != nil)
            .offset(x: offset)
            .frame(width: width, height: 52)
            .clipped()
            .contentShape(Rectangle())
            .highPriorityGesture(DragGesture(minimumDistance: 6, coordinateSpace: .global)
                .updating($dragging) { _, active, _ in active = true }
                .onChanged { value in
                    guard settlingFrom == nil else { return }
                    if axis == nil { axis = calendarDragAxis(value.translation) }
                    guard axis == .horizontal else { return }
                    offset = min(width, max(-width, value.translation.width))
                }
                .onEnded { value in
                    guard axis == .horizontal else { axis = nil; return }
                    let x = value.translation.width
                    let projected = x + value.velocity.width * 0.12
                    let advance = abs(x) > 10 && abs(projected) > width * 0.22 && projected * x > 0
                    finish(advance ? (x < 0 ? 1 : -1) : 0)
                }, including: enabled ? .all : .subviews)
            .onChange(of: start) { _, _ in
                // Et trykk på ukepilen kan avbryte et pågående sveip.
                settlingFrom = nil
                offset = 0
            }
            .onChange(of: dragging) { _, active in
                if !active && axis != nil { finish(0) }
            }
    }

    private func finish(_ step: Int) {
        axis = nil
        let target = -CGFloat(step) * width
        let remaining = abs(target - offset) / max(1, width)
        settlingFrom = start
        withAnimation(reduceMotion ? nil : .smooth(duration: 0.12 + 0.16 * Double(remaining)),
                      completionCriteria: .removed) {
            offset = target
        } completion: {
            // Bytt uke først når nabosiden er på plass, uten en ekstra animert retur.
            var transaction = Transaction(animation: nil)
            transaction.disablesAnimations = true
            withTransaction(transaction) {
                offset = 0
                if step != 0 && settlingFrom == start { shift(step) }
                settlingFrom = nil
            }
        }
    }
}

private struct CalendarDayWindow: View {
    let title: String
    let items: [CalendarEntry]
    let loading: Bool
    let failed: Bool
    @State private var request: CalendarEntry?
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var model

    var body: some View {
        TabRoot {
            ScrollView {
                if loading {
                    ProgressView().padding()
                } else if items.isEmpty {
                    Text(failed ? "Kunne ikke hente utgivelsene." : "Ingen utgivelser denne dagen.")
                        .foregroundStyle(.secondary).padding()
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 125), spacing: 14)], spacing: 20) {
                        ForEach(items) { entry in
                            CalendarEntryCard(entry: entry, width: nil) { request = $0 }
                        }
                    }.padding(16)
                }
            }
            .navigationTitle(title)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Lukk", systemImage: "xmark") { dismiss() }
                }
            }
            .sheet(item: $request) { ArrCalendarRequestSheet(entry: $0).environment(model) }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}
#endif
