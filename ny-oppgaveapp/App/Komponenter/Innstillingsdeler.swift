import SwiftUI

struct Gruppe<Rader: View>: View {
    let navn: String
    let rader: Rader

    init(_ navn: String, @ViewBuilder innhold: () -> Rader) {
        self.navn = navn
        rader = innhold()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Overskrift(navn)
            Kort { rader }
        }
    }
}

struct Innstillingsramme<Innhold: View>: View {
    let tittel: String
    @ViewBuilder let innhold: Innhold

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Sidetittel(tekst: tittel).padding(.bottom, 4)
                innhold
            }
            .padding(.horizontal, 18).padding(.bottom, 24)
        }
        .underside()
    }
}

struct Hint: View {
    let tekst: String
    init(_ t: String) { tekst = t }
    var body: some View { Text(tekst).font(.under).foregroundStyle(Farge.dempet).padding(.horizontal, 4) }
}
