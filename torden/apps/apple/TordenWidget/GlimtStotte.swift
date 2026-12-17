import SwiftUI

/* ---------------- Det Glimt-figurene trenger i widgeten ----------------
   Figurene (Torden/Sources/Vaer/Lab/GlimtFiguresLab.swift m.fl.) bruker to ting fra LabStil.swift i appen. Hele LabStil
   tas ikke med i widgeten, så de to står her (samme innhold). */

enum Brief34C {
    static func rgb(_ v: UInt32, _ a: Double = 1) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255, opacity: a)
    }
}

/// Julepynten på Glimt-figuren. Torden har ingen julemodus, så det tegnes ingenting.
struct Glimt40DressAuto: View {
    let S: CGFloat
    let H: CGFloat
    var t: Double = 0
    var still: Bool = false
    var id: String = ""
    var body: some View { EmptyView() }
}
