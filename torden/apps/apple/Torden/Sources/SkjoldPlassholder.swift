import Foundation

/* ---------------- PLASSHOLDER: det som venter på servertråden ----------------
   Skjold-OS/Studio/INNLOGGING.md punkt 11. Tilkoblingen til Skjold Cloud og serverens ruter er ikke ferdig. Alt appen
   må anta om adresser, porter, ruter og tjenestenavn hos Skjold står i denne ene filen. Resten av innloggingen leser
   bare herfra, så en endring fra servertråden gjøres her uten å røre skjermene. En tom rute betyr at funksjonen mangler. */

enum SkjoldPlassholder {
    /// Navnet Skjold OS kjenner appen under.
    static let tjenestenavn = "torden"

    /// Porten til Torden-tjenesten på Skjold OS. Byttes med et svar fra serveren når den kan oppgi adressen.
    static let tjenesteport = 18282

    /// Skjold Cloud: «hjem.» foran domenet, slik appen gjør i dag. Står det der alt, brukes domenet.
    static func cloudAdresse(_ domene: String) -> String {
        domene.hasPrefix("hjem.") ? "https://" + domene : "https://hjem." + domene
    }

    // ── F1: paring med Skjold OS. Rutene står uten skråstrek foran ──
    static let parStart = "api/pair-start"
    static let parHent = "api/pair-claim"
    /// Siden i nettleseren der koden godkjennes. Referansen legges i fragmentet.
    static let parGodkjenn = "/mobil/Torden"
    static let parFragment = "pair-"
    /// Første kall mot appens tjeneste med tilgangen fra paringen.
    static let tjenesteMeg = "studio/me"

    // ── F2, F3, F4 og F7: Skjold Cloud finner serveren og viser valget i systemvindu. Tom = mangler ──
    static let ruteF2 = "/finn-tjeneste"
    static let ruteF3 = "/finn-tjeneste"
    static let ruteF4 = "/finn-tjeneste"
    static let ruteF7 = "/finn-tjeneste"
    /// F6, opprett konto hos Skjold: ingen rute ennå.
    static let ruteF6 = ""

    // ── F9: trekk tilgangen tilbake ──
    static let ruteF9 = "session/torden"
}
