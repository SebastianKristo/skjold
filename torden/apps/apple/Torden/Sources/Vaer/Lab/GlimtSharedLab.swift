// Kopiert fra Skjoldlab: lab/apps/ios/Shared/GlimtShared.swift (utdrag, linje 1–2, 11–77), commit f4a9c62e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import SwiftUI
import Foundation

// …

/// En figur i familien. who = navnet i boblen, nameColor = fargen på navnet.
struct Glimt35Char: Identifiable, Hashable {
    let id: String
    let name: String
    let full: String
    let who: String
    let nameColor: UInt32
    /// ring (Glimt-familien) | venn
    let family: String

    static let all: [Glimt35Char] = [
        Glimt35Char(id: "glimt", name: "Glimt", full: "Glimt", who: "GLIMT", nameColor: 0xffc7b8, family: "ring"),
        Glimt35Char(id: "halo", name: "Halo", full: "Glimt Halo", who: "GLIMT", nameColor: 0xffc7b8, family: "ring"),
        Glimt35Char(id: "boble", name: "Boble", full: "Glimt Boble", who: "GLIMT", nameColor: 0xffc7b8, family: "ring"),
        Glimt35Char(id: "antenne", name: "Antenne", full: "Glimt Antenne", who: "GLIMT", nameColor: 0xffc7b8, family: "ring"),
        Glimt35Char(id: "bane", name: "Bane", full: "Glimt Bane", who: "GLIMT", nameColor: 0xffc7b8, family: "ring"),
        Glimt35Char(id: "pastell", name: "Pastell", full: "Glimt Pastell", who: "GLIMT", nameColor: 0xf4a6a0, family: "ring"),
        Glimt35Char(id: "natt", name: "Natt", full: "Glimt Natt", who: "GLIMT", nameColor: 0xffe7a8, family: "ring"),
        Glimt35Char(id: "sky", name: "Sky", full: "Sky", who: "SKY", nameColor: 0xbcd7ef, family: "venn"),
        Glimt35Char(id: "drape", name: "Dråpe", full: "Dråpe", who: "DRÅPE", nameColor: 0x9fd0f2, family: "venn"),
        Glimt35Char(id: "ugle", name: "Ugle", full: "Ugle", who: "UGLE", nameColor: 0xe8c49a, family: "venn"),
        Glimt35Char(id: "stjerne", name: "Stjerne", full: "Stjerne", who: "STJERNE", nameColor: 0xffb38a, family: "venn"),
        Glimt35Char(id: "spire", name: "Spire", full: "Spire", who: "SPIRE", nameColor: 0x9fd8a8, family: "venn"),
        Glimt35Char(id: "gris", name: "Gris", full: "Gris", who: "GRIS", nameColor: 0xf6b3c1, family: "venn"),
        // Prompt 52: Blekksprut (Runes figur), GlimtInk.swift.
        Glimt35Char(id: "blekk", name: "Blekksprut", full: "Blekksprut", who: "BLEKKSPRUT", nameColor: 0xf1a3ad, family: "venn"),
    ]

    static func get(_ id: String) -> Glimt35Char {
        all.first { $0.id == id } ?? all[0]
    }

    static func valid(_ id: String) -> Bool { all.contains { $0.id == id } }

    /// Verten: brukerens figur. Er «Glimt» valgt, blir verten Glimt Natt mellom 21 og 06.
    static func host(_ sel: String, _ d: Date = Date()) -> String {
        let h: Int = Calendar.current.component(.hour, from: d)
        let s: String = valid(sel) ? sel : "glimt"
        if s == "glimt" && (h >= 21 || h < 6) { return "natt" }
        return s
    }

    /// Figuren sover mellom 23 og 06.
    static func sleeping(_ d: Date = Date()) -> Bool {
        let h: Int = Calendar.current.component(.hour, from: d)
        return h >= 23 || h < 6
    }

    /// Hilsenen når figuren velges.
    static func hello(_ id: String) -> String {
        if id == "blekk" { return "Hei! Seks armer klare. Nå er jeg din Glimt." }
        return id == "gris" ? "Nøff! Nå er jeg din Glimt." : "Hei! Nå er jeg din Glimt."
    }

    /// Tonehøyde og tempo for nettleser-/systemstemmen (CHV i fasiten).
    static func pitch(_ id: String) -> (Double, Double) {
        switch id {
        case "natt": return (0.92, 0.95)
        case "sky": return (1.12, 1.02)
        case "drape": return (1.25, 1.06)
        case "ugle": return (0.8, 0.94)
        case "gris": return (1.1, 1.04)
        case "blekk": return (1.06, 1.02)
        default: return (1, 1)
        }
    }
}
