import SwiftData
import SwiftUI

struct IntroSkjerm: View {
    let ferdig: () -> Void
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }) private var lister: [Liste]
    @State private var side = 0
    @State private var valgte: Set<String> = []

    private let forslag = [("Hjem", "house"), ("Familie", "person.2"), ("Ærend", "bag"), ("Jobb", "briefcase"), ("Trening", "figure.run"), ("Reise", "airplane"), ("Bilen", "car")]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                ForEach(0..<3) { i in Capsule().fill(i == side ? Farge.tekst : Farge.felt).frame(width: i == side ? 40 : 18, height: 6) }
            }
            .accessibilityElement(children: .ignore).accessibilityLabel("Side \(side + 1) av 3")
            .padding(.bottom, 28)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(["Skriv det ned, så er det ute av hodet", "Få beskjed når det gjelder", "Velg listene dine"][side])
                        .font(.snart(38, .fet, .largeTitle)).tracking(-1.2).accessibilityAddTraits(.isHeader)
                    Text(["Skriv som du snakker. Appen finner dato og tid selv.", "Du kan fullføre eller utsette uten å åpne appen.", "Du kan endre dem når du vil."][side])
                        .font(.snart(17)).foregroundStyle(Farge.dempet).padding(.bottom, 10)
                    innhold
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .id(side)
                .transition(.opacity)
            }
            .scrollBounceBehavior(.basedOnSize)
            VStack(spacing: 4) {
                Button(side == 2 ? "Kom i gang" : "Fortsett") { if side == 2 { avslutt() } else { neste() } }
                    .buttonStyle(Hovedknapp()).accessibilityIdentifier("introfram")
                Button("Hopp over", action: ferdig).font(.snart(16, .halvfet)).foregroundStyle(Farge.dempet)
                    .frame(maxWidth: .infinity, minHeight: 48).buttonStyle(Trykkstil())
            }
            .padding(.top, 12)
        }
        .padding(.horizontal, 24).padding(.top, 28).padding(.bottom, 8)
        .foregroundStyle(Farge.tekst)
        .background(Farge.bakgrunn.ignoresSafeArea())
    }

    @ViewBuilder private var innhold: some View {
        switch side {
        case 0:
            VStack(alignment: .leading, spacing: 10) {
                Text("ring mamma i morgen kl. 18").font(.snart(20, .halvfet))
                Image(systemName: "arrow.down").foregroundStyle(Farge.dempet)
                Text("Ring mamma").font(.rad)
                Text("I morgen, kl. 18.00").font(.under).foregroundStyle(Farge.dempet)
            }
            .padding(18).frame(maxWidth: .infinity, alignment: .leading).background(Farge.kort, in: .rect(cornerRadius: 24))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Eksempel: Skriver du «ring mamma i morgen kl. 18», blir det Ring mamma, i morgen klokka 18.")
        case 1:
            switch Varsler.delt.status {
            case .authorized, .provisional: Label("Varsler er på", systemImage: "checkmark").font(.rad)
            case .denied: Text("Varsler er slått av på telefonen. Du kan slå dem på i Innstillinger.").font(.snart(16)).foregroundStyle(Farge.dempet)
            default: Button("Slå på varsler") { Task { await Varsler.delt.spoer() } }.buttonStyle(Hovedknapp(slag: .sterk))
            }
        default:
            Flyt {
                ForEach(forslag.filter { f in !lister.contains { $0.navn == f.0 } }, id: \.0) { f in
                    Pille(tekst: f.0, ikon: f.1, valgt: valgte.contains(f.0)) {
                        Haptikk.spill(.valg)
                        withAnimation(.snappy(duration: 0.2)) { _ = valgte.formSymmetricDifference([f.0]) }
                    }
                }
            }
        }
    }

    private func neste() { withAnimation(.smooth(duration: 0.3)) { side += 1 } }

    private func avslutt() {
        for (i, f) in forslag.enumerated() where valgte.contains(f.0) {
            let l = Liste(navn: f.0, ikon: f.1)
            l.rekkefoelge += Double(i)
            handlinger.kontekst.insert(l)
        }
        handlinger.lagre()
        ferdig()
    }
}
