// Lages av scripts/appvelger/lag-appvelger.mjs (tabellen APP_LENKER). Ikke endre for hånd.
// Skjold-appene: id i appvelgeren → skjemaene som åpner appen (det første som er installert, brukes).
// Appvelgeren åpner appen når den er installert, ellers nettadressen fra /api/apps.

enum SkjoldAppLenker {
    static let skjemaer: [String: [String]] = [
        "musikk": ["skjoldklang"],
        "media": ["skjoldmedia"],
        "bilder": ["skjoldbilder"],
        "drive": ["skjolddrive"],
        "kontor": ["skjoldkontor", "skjolddokument", "skjoldregneark", "skjoldpresentasjon"],
        "skriv": ["skjoldskriv"],
        "notat": ["skjoldnotat"],
        "lab": ["homelab"],
        "kalender": ["kalender"],
    ]
}
