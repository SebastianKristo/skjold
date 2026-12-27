import Foundation

/// Alle adresser og ruter mot Skjold OS, Skjold Cloud og Huske-serveren. De står bare her.
nonisolated enum Plassholder {
    static let app = "huske"

    // Skjold OS, på domenet brukeren skrev, eller på «sky.» foran det.
    static let kjennemerke = "/api/trust"
    static let parStart = "/api/pair-start"
    static let parHent = "/api/pair-claim"
    static let godkjenn = "/mobil/Huske#pair-"
    static let okt = "/session/huske"
    /// Brukes bare når serveren ikke oppgir adressen til tjenesten.
    static let reserveport = 18383

    // Skjold Cloud, når domenet ikke har Skjold OS.
    static let finn = "/finn-tjeneste"
    static let finnRetur = "skjoldhuskemobil://finn"
    /// Innlogging og utlogging på Huske-serveren Skjold Cloud viser til.
    static let oppdag = "/api/discovery"
    static let start = "/api/auth/skjold/start"
    static let startRetur = "huske://auth"
    static let bytte = "/api/auth/token"
    static let loggUt = "/finans/api/auth/logout"

    // Domenet Skjold-appene på telefonen deler i nøkkelringen.
    static let delt = "skjold.installasjon.v1"
    static let deltTjeneste = "app:no-auth"
    static let deltGruppe = "no.kristo.skjold.installasjon"

    // Huske-tjenesten.
    static let meg = "/api/me"
    static let sanntid = "/api/ws"
    static let synk = "/api/huske/v6/sync"
    static let filer = "/api/huske/v6/files/"
    static let glimt = "/api/huske/v6/glimt"
    static let klienthode = "Huske-Klient"
    static let klientversjon = "6"

    static func os(_ domene: String) -> String { "https://" + domene }
    static func cloud(_ domene: String) -> String { "https://hjem." + domene }
}
