// swift-tools-version:5.9
// Kjernen i Skjold Drive for Mac: API-klienten, typene fra kontrakten og endringslogikken (DriveKjerne), og
// koblingen til Finder (DriveElement: Entry → NSFileProviderItem). Brukes av appen og File Provider-utvidelsen.
// Testene kjøres med `swift test` her (på en Mac), og i arbeidsflyten drive-mac.yml.
import PackageDescription

let package = Package(
    name: "SkjoldDriveKjerne",
    platforms: [.macOS(.v14)],
    products: [
        .library(name: "DriveKjerne", targets: ["DriveKjerne"]),
        .library(name: "DriveElement", targets: ["DriveElement"]),
    ],
    targets: [
        .target(name: "DriveKjerne"),
        .target(name: "DriveElement", dependencies: ["DriveKjerne"]),
        .testTarget(name: "DriveKjerneTests", dependencies: ["DriveKjerne"]),
        .testTarget(name: "DriveElementTests", dependencies: ["DriveElement", "DriveKjerne"]),
    ]
)
