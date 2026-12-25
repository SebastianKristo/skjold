import UIKit

@MainActor
enum Haptikk {
    case fullfoert, lett, valg, advarsel

    static func spill(_ h: Haptikk) {
        guard UserDefaults.felles.bool(forKey: Nokkel.haptikk) else { return }
        switch h {
        case .fullfoert: UINotificationFeedbackGenerator().notificationOccurred(.success)
        case .advarsel: UINotificationFeedbackGenerator().notificationOccurred(.warning)
        case .lett: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case .valg: UISelectionFeedbackGenerator().selectionChanged()
        }
    }
}
