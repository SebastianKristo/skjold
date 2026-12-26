import Observation
import SwiftUI

enum Fane: String, CaseIterable, Hashable { case idag, planlagt, lister, sok }

enum Innstillingsside: Hashable { case utseende, varsler, sveip, widgeter, hjelp, om }

enum Rute: Hashable {
    case oppgave(UUID), liste(UUID), smart(UUID), fast(FastVisning), etikett(String)
    case innstillinger, innstilling(Innstillingsside)
}

enum Ark: Identifiable {
    case ny(Utkast)
    case liste(Liste?)
    case smart(Smartliste?)

    var id: String {
        switch self {
        case .ny: "ny"
        case .liste(let l): "liste-\(l?.id.uuidString ?? "")"
        case .smart(let s): "smart-\(s?.id.uuidString ?? "")"
        }
    }
}

@MainActor
@Observable
final class Navigasjon {
    var fane: Fane = .idag
    var stier: [Fane: [Rute]] = [:]
    var ark: Ark?
    var ventendeLenke: URL?
    var idag: Dag = .idag
    /// Dagen som er valgt i Planlagt.
    var valgtDag: Dag?
    var velgerFlere = false

    var sti: [Rute] {
        get { stier[fane] ?? [] }
        set { stier[fane] = newValue }
    }

    func gaa(_ r: Rute) { sti.append(r) }

    /// Ny oppgave arver liste, dato, flagg eller etikett fra siden du står på.
    func nyOppgave(dag: Dag? = nil) {
        var u = Utkast()
        u.dag = dag
        switch sti.last {
        case .liste(let id): u.listeId = id
        case .etikett(let e): u.etiketter = [e]
        case .fast(.flagget): u.flagget = true
        case .fast(.idag): u.dag = dag ?? idag
        default:
            if sti.isEmpty, dag == nil {
                if fane == .idag { u.dag = idag }
                if fane == .planlagt { u.dag = valgtDag }
            }
        }
        ark = .ny(u)
    }

    func aapne(_ url: URL) {
        guard url.scheme == "snart" else { return }
        guard ["ny", "oppgave", "idag"].contains(url.host() ?? "") else { return }
        if ark != nil {
            ventendeLenke = url
            return
        }
        fane = .idag
        switch url.host() {
        case "oppgave":
            sti = UUID(uuidString: url.lastPathComponent).map { [.oppgave($0)] } ?? []
        case "ny":
            sti = []
            nyOppgave()
        default: sti = []
        }
    }
}
