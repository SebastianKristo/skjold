import SwiftUI

@MainActor
enum Synkstatus {
    static func tekst(_ s: Synk?, utloept: Bool) -> String {
        if utloept { return "Logg inn på nytt for å synke" }
        guard let s else { return "Lagret på telefonen" }
        let venter = s.ventende == 0 ? "" : ". \(Norsk.antall(s.ventende, "endring", "endringer")) venter"
        return switch s.tilstand {
        case .venter, .synker: "Synker" + venter
        case .oppdatert: s.ventende == 0 ? "Alt er lagret" : "Synker" + venter
        case .frakoblet: "Uten kontakt med serveren" + venter
        case .opptatt: "Serveren er opptatt. Prøver igjen om litt" + venter
        case .utloept: "Logg inn på nytt for å synke"
        case .mangler: "Serveren støtter ikke synk ennå"
        case .nektet: "Ingen tilgang til synk"
        }
    }
}

/// Kontoen, synken og det brukeren må ta stilling til.
struct KontoSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    private let konto = Konto.delt
    @Environment(\.skjoldprofil) private var profil

    var body: some View {
        Innstillingsramme(tittel: "Konto") {
            Kort {
                Radinnhold(ikon: nil, profil: true, tittel: profil?.navn ?? konto.tilgang?.navn ?? "Ikke logget inn", under: konto.tilgang?.domene, pil: false)
                Radinnhold(ikon: "arrow.triangle.2.circlepath", tittel: "Synk", under: Synkstatus.tekst(handlinger.synk, utloept: konto.utloept), pil: false)
            }
            if konto.utloept {
                Button("Logg inn på nytt") { nav.gaa(.innlogging) }.buttonStyle(Hovedknapp())
                Hint("Oppgavene og det som ikke er sendt, ligger trygt på telefonen.")
            } else {
                Button("Synk nå") { handlinger.synk?.provIgjen() }.buttonStyle(Hovedknapp(slag: .rolig))
            }
            if let synk = handlinger.synk {
                let saker = synk.saker.compactMap(Slag.del)
                if !saker.isEmpty {
                    Overskrift("Trenger et valg")
                    ForEach(saker, id: \.id) { s in
                        if let n = navn(s.slag, s.id) { Text(n).font(.rad).padding(.horizontal, 4) }
                        Sakvisning(slag: s.slag, id: s.id)
                    }
                }
            }
        }
    }

    private func navn(_ slag: Slag, _ id: String) -> String? {
        guard let kart = try? Kart(handlinger.kontekst) else { return nil }
        return switch slag {
        case .folder: kart.mapper[id]?.navn
        case .list: kart.lister[id]?.navn
        case .task: kart.oppgaver[id]?.tittel
        case .comment: kart.kommentarer[id]?.tekst
        case .file: kart.bilder[id]?.navn
        case .smart: kart.smarte[id]?.navn
        }
    }
}
