#if os(macOS)
import SwiftUI

/// Samme handlinger som i høyreklikkmenyen, vist inne i kortet eller sidepanelet.
struct MacInlineMenu: View {
    let nodes: [MacMenuNode]
    let close: () -> Void
    @State private var path: [Int] = []
    @State private var hover: Int?
    private var current: [MacMenuNode] {
        path.reduce(nodes) { list, index in
            guard list.indices.contains(index), case .submenu(_, _, let children) = list[index] else { return list }
            return children
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                if !path.isEmpty {
                    Button { path.removeLast() } label: { Image(systemName: "chevron.left") }.help("Tilbake")
                }
                Text("Valg").font(.web(14, .semibold))
                Spacer()
                Button(action: close) { Image(systemName: "xmark").frame(width: 26, height: 30) }.help("Lukk")
            }.padding(.horizontal, 10).padding(.vertical, 4)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(current.enumerated()), id: \.offset) { index, node in
                        switch node {
                        case .item(let item):
                            row(index, item.title, item.systemImage, item.checked ? "checkmark" : nil) {
                                close()
                                item.action()
                            }.foregroundStyle(item.danger ? Color.red : WebUI.text).disabled(item.disabled)
                        case .submenu(let title, let icon, _):
                            row(index, title, icon, "chevron.right") { path.append(index) }
                        case .heading(let text), .section(let text):
                            Text(text.uppercased()).font(.webMono(11)).foregroundStyle(WebUI.text2).padding(10)
                        case .separator: Divider().padding(.vertical, 4)
                        }
                    }
                }
            }.id(path)
        }
        .buttonStyle(.plain)
        .foregroundStyle(WebUI.text)
        .background(WebUI.surfacePop)
        .clipShape(RoundedRectangle(cornerRadius: WebUI.rSM))
        .onExitCommand(perform: close)
    }

    private func row(_ index: Int, _ title: String, _ symbol: String?, _ accessory: String?, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 9) {
                if let symbol { Image(systemName: symbol).font(.system(size: 16)).frame(width: 19) }
                Text(title).font(.web(14)).lineLimit(2).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if let accessory { Image(systemName: accessory) }
            }
            .padding(.horizontal, 10).padding(.vertical, 8).frame(minHeight: 38)
            .background(hover == index ? WebUI.fill : .clear).contentShape(Rectangle())
        }.onHover { hover = $0 ? index : nil }
    }
}
#endif
