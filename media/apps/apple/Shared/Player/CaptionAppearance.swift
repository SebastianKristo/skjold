import SwiftUI

struct CaptionAppearance: View {
    @AppStorage("captionFace") var face = "standard"
    @AppStorage("captionScale") var scale = 100
    @AppStorage("captionTint") var tint = "white"
    @AppStorage("captionLevel") var level = 0
    var body: some View {
        Section("Tekst i spilleren") {
            Picker("Skrift", selection: $face) {
                Text("Standard").tag("standard")
                Text("Antikva").tag("serif")
                Text("Fast bredde").tag("mono")
            }
            Picker("Størrelse", selection: $scale) {
                Text("Liten").tag(80)
                Text("Normal").tag(100)
                Text("Stor").tag(125)
                Text("Ekstra stor").tag(150)
            }
            Picker("Farge", selection: $tint) {
                Text("Hvit").tag("white")
                Text("Gul").tag("yellow")
                Text("Lyseblå").tag("cyan")
            }
            Picker("Plassering", selection: $level) {
                Text("Nederst").tag(0)
                Text("Litt høyere").tag(1)
                Text("Øverst").tag(2)
            }
        }
    }
}
