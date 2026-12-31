#if os(macOS)
import SwiftUI

/// Hilsenen står i ro. Bare bildet og handlingene skifter når neste tittel vises.
struct MacFeatured: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var phase
    let items: [ItemDetail]
    let header: AnyView
    @State private var selected: String?
    @State private var paused = false
    @State private var hovering = false
    @FocusState private var focused: Bool

    private var slides: [ItemDetail] {
        let a = items.filter { $0.type == items.first?.type }
        let b = items.filter { $0.type != items.first?.type }
        var result: [ItemDetail] = []
        for i in 0..<max(a.count, b.count) {
            if i < a.count { result.append(a[i]) }
            if i < b.count { result.append(b[i]) }
        }
        return result
    }

    var body: some View {
        feature
            .padding(.horizontal, WebUI.gutter)
            .padding(.top, WebUI.shellGap)
    }

    @ViewBuilder private var feature: some View {
        let heading = header.padding(.top, 18)
        let all = slides
        let detail = all.first { $0.id == selected } ?? all.first
        if let detail {
            let running = all.count > 1 && !paused && !hovering && !focused && !reduceMotion && phase == .active
            VStack(alignment: .leading, spacing: 0) {
                heading
                ZStack(alignment: .leading) {
                    ForEach(all) { entry in
                        let active = entry.id == detail.id
                        slide(entry)
                            .opacity(active ? 1 : 0)
                            .offset(y: active || reduceMotion ? 0 : 8)
                            .allowsHitTesting(active)
                            .accessibilityHidden(!active)
                            .disabled(!active)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 350, alignment: .leading)
                .padding(.horizontal, WebUI.gutter)
                .padding(.vertical, 25)
                .focused($focused)
            }
            .background {
                ZStack {
                    MacArtwork(url: model.api.imageURL(detail.backdropUrl ?? detail.nextUp?.thumbUrl ?? detail.posterUrl, width: 1920),
                               cornerRadius: 0, showsTitle: false)
                        .id(detail.id)
                        .transition(.opacity)
                    LinearGradient(colors: [.black.opacity(0.92), .black.opacity(0.64), .clear], startPoint: .leading, endPoint: .trailing)
                    LinearGradient(stops: [.init(color: .black.opacity(0.45), location: 0),
                                           .init(color: .clear, location: 0.34),
                                           .init(color: .clear, location: 0.71),
                                           .init(color: WebUI.bg, location: 1)], startPoint: .top, endPoint: .bottom)
                }.clipped()
            }
            .overlay(alignment: .bottomTrailing) {
                if all.count > 1 {
                    HStack(spacing: 0) {
                        if !reduceMotion {
                            Button { paused.toggle() } label: {
                                Image(systemName: paused ? "play.fill" : "pause.fill").frame(width: 32, height: 32)
                            }.help(paused ? "Start automatisk bytte" : "Stans automatisk bytte")
                        }
                        ForEach(all) { entry in
                            Button { selected = entry.id } label: {
                                Capsule().fill(entry.id == detail.id ? WebUI.accentLight : Color.white.opacity(0.6))
                                    .frame(width: entry.id == detail.id ? 23 : 7, height: 7)
                                    .frame(width: 30, height: 32).contentShape(Rectangle())
                            }.help(entry.title).accessibilityLabel(entry.title)
                        }
                    }.buttonStyle(.plain).padding(.trailing, WebUI.gutter).padding(.bottom, 12)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 15))
            .padding(.bottom, 20)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.8), value: detail.id)
            .onHover { hovering = $0 }
            .task(id: running ? detail.id : nil) {
                guard running else { return }
                do { try await Task.sleep(for: .seconds(8)) } catch { return }
                if let index = all.firstIndex(where: { $0.id == detail.id }) {
                    selected = all[(index + 1) % all.count].id
                }
            }
        } else {
            heading
        }
    }

    private func slide(_ detail: ItemDetail) -> some View {
        let item = detail.summary
        let target = detail.nextUp ?? item
        let resume = target.userData.position > 0 && !target.userData.played
        return VStack(alignment: .leading, spacing: 16) {
            Text([detail.studios.first ?? (item.type == .show ? "Serie" : "Film"), item.genres.first].compactMap { $0 }.joined(separator: "   /   ").uppercased())
                .font(.web(12, .semibold)).tracking(1.6).foregroundStyle(WebUI.accentLight).lineLimit(1)
            Button { router.open(item: item.id) } label: {
                Text(item.title).font(.custom("Sora-SemiBold", fixedSize: 64)).tracking(-2)
                    .multilineTextAlignment(.leading).lineLimit(2).minimumScaleFactor(0.6)
            }
            HStack(spacing: 12) {
                if let s = target.seasonNumber, let e = target.episodeNumber {
                    Text("Sesong \(s) · Episode \(e)")
                } else if let year = item.year { Text(String(year)) }
                if let runtime = Format.runtime(target.runtime) { Text(runtime) }
                ForEach(Array(target.badges.prefix(2)), id: \.self) { badge in
                    Text(badge).font(.webMono(11)).padding(.horizontal, 5).padding(.vertical, 3)
                        .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(.white.opacity(0.4)))
                }
            }.font(.web(14, .medium))
            Text(target.overview ?? item.overview ?? detail.tagline ?? "")
                .font(.web(15)).lineSpacing(4).lineLimit(3).frame(maxWidth: 470, alignment: .leading)
            HStack(spacing: 10) {
                Button { MacPlayback.play(target, model: model) } label: {
                    Label(resume ? "Fortsett" : "Spill av", systemImage: "play.fill")
                        .font(.web(15, .semibold)).foregroundStyle(.black).padding(.horizontal, 26)
                        .frame(height: 46).background(WebUI.accentLight, in: Capsule())
                }
                tool(item.userData.favorite ? "bookmark.fill" : "bookmark", item.userData.favorite ? "Fjern fra favoritter" : "Legg til i favoritter") {
                    Task { await model.toggleFavorite(item) }
                }
                if target.type != .show {
                    tool(target.userData.played ? "checkmark.circle.fill" : "checkmark.circle", target.userData.played ? "Merk som usett" : "Merk som sett") {
                        Task {
                            do {
                                _ = try await model.api.setPlayed(target.id, !target.userData.played)
                                model.libraryVersion += 1
                            } catch { router.show("Kunne ikke endre sett-status", tone: .error) }
                        }
                    }
                    tool("arrow.down.to.line", "Last ned") { router.open(item: target.id, action: .download) }
                }
                tool("info.circle", "Mer info") { router.open(item: item.id) }
            }
        }
        .frame(maxWidth: 620, alignment: .leading)
        .buttonStyle(.plain).foregroundStyle(.white)
    }

    private func tool(_ symbol: String, _ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 18)).frame(width: 44, height: 44)
                .background(.white.opacity(0.1), in: Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.2)))
        }.help(title).accessibilityLabel(title)
    }
}
#endif
