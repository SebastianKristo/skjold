import Foundation

/* ---------------- Innloggingskontrakten: feilene ----------------
   Skjold-OS/Studio/INNLOGGING.md punkt 7 og 8. Hver feil har sin egen melding. «Avbrutt» er ikke en feil. */

enum SkjoldKontrakt {
    /// Kontraktversjonen appen følger.
    static let versjon = "0.4"
    /// Paringen utløper etter 180 sekunder. Appen teller selv.
    static let paringSekunder: TimeInterval = 180
}

enum SkjoldFeil: Error, CaseIterable {
    case avslatt, utlopt, feilKode, ingenKontakt, ikkeTilgang, forMangeForsok, ugyldigAdresse, ugyldigSvar, lagringFeilet

    var melding: String {
        switch self {
        case .avslatt: return "Innloggingen ble avslått. Prøv igjen hvis det var en feil."
        case .utlopt: return "Koden gikk ut. Start på nytt for å få en ny kode."
        case .feilKode: return "Koden var feil. Prøv igjen."
        case .ingenKontakt: return "Fikk ikke kontakt. Sjekk nettet og domenet."
        case .ikkeTilgang: return "Torden har ikke tilgang hos dette Skjold-domenet. Be servereieren slå på appen."
        case .forMangeForsok: return "For mange forsøk. Vent litt og prøv igjen."
        case .ugyldigAdresse: return "Skriv et domene uten sti, for eksempel sky.eksempel.no."
        case .ugyldigSvar: return "Serveren svarte med noe appen ikke forstår. Sjekk at domenet er riktig."
        case .lagringFeilet: return "Tilgangen kunne ikke lagres sikkert. Prøv igjen."
        }
    }

    /// Svaret fra starten av paringen.
    static func fraStart(_ status: Int) -> SkjoldFeil {
        switch status {
        case 400, 403: return .ikkeTilgang
        case 429: return .forMangeForsok
        case 500...599: return .ingenKontakt
        default: return .ugyldigSvar
        }
    }

    /// Svaret når appen henter tilgangen, før fristen er ute.
    static func fraHenting(_ status: Int) -> SkjoldFeil {
        switch status {
        case 401: return .utlopt
        case 404: return .avslatt
        case 403: return .ikkeTilgang
        case 429: return .forMangeForsok
        case 500...599: return .ingenKontakt
        default: return .ugyldigSvar
        }
    }
}
