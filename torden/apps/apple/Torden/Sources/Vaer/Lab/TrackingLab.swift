// Kopiert fra Skjoldlab: lab/apps/ios/FinansHub/Sources/Tracking.swift (utdrag, linje 1–86), commit f4a9c62e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import SwiftUI
import UIKit

/* ---------------- Romslig JSON (Sporing, vær, abonnement, aksjer) ---------------- */

/// Leser felt fra JSONSerialization uten å feile på uventede typer: tall kan komme som tekst og omvendt.
enum JS {
    static func obj(_ d: Data) -> [String: Any] { ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:] }
    static func str(_ o: [String: Any]?, _ k: String) -> String? {
        switch o?[k] {
        case let s as String: return s.isEmpty ? nil : s
        case let n as NSNumber: return n.stringValue
        default: return nil
        }
    }
    static func num(_ o: [String: Any]?, _ k: String) -> Double? {
        switch o?[k] {
        case let n as NSNumber: return n.doubleValue
        case let s as String: return Double(s.replacingOccurrences(of: ",", with: ".").replacingOccurrences(of: " ", with: ""))
        default: return nil
        }
    }
    static func int(_ o: [String: Any]?, _ k: String) -> Int? { num(o, k).map { Int($0) } }
    static func bool(_ o: [String: Any]?, _ k: String) -> Bool? {
        switch o?[k] {
        case let b as Bool: return b
        case let n as NSNumber: return n.intValue != 0
        case let s as String: return ["1", "true", "on", "yes", "ja"].contains(s.lowercased())
        default: return nil
        }
    }
    static func dict(_ o: [String: Any]?, _ k: String) -> [String: Any]? { o?[k] as? [String: Any] }
    static func list(_ o: [String: Any]?, _ k: String) -> [[String: Any]] { (o?[k] as? [Any])?.compactMap { $0 as? [String: Any] } ?? [] }
    static func strings(_ o: [String: Any]?, _ k: String) -> [String] {
        (o?[k] as? [Any])?.compactMap { v -> String? in
            if let s = v as? String { return s }
            if let n = v as? NSNumber { return n.stringValue }
            if let d = v as? [String: Any] { return str(d, "text") ?? str(d, "name") ?? str(d, "label") }
            return nil
        } ?? []
    }
    /// Tidspunkt som millisekunder, sekunder eller ISO-tekst.
    static func date(_ v: Any?) -> Date? {
        if let n = v as? NSNumber {
            let x = n.doubleValue
            return x > 1e11 ? Date(timeIntervalSince1970: x / 1000) : x > 1e8 ? Date(timeIntervalSince1970: x) : nil
        }
        guard let s = v as? String, !s.isEmpty else { return nil }
        if let x = Double(s) { return date(NSNumber(value: x)) }
        if let d = isoFrac.date(from: s) { return d }
        if let d = isoPlain.date(from: s) { return d }
        if s.count >= 10 { return parseDay(s) }
        return nil
    }
    static func fmt(_ d: Date?, _ pattern: String) -> String {
        guard let d else { return "" }
        return formatter(pattern).string(from: d)
    }

    // Fase 4 (ytelse): formaterne lages én gang i stedet for ved hvert kall (JS.fmt og JS.date brukes i `body` og for hvert
    // JSON-felt). Formaterne er trådsikre å lese fra; bufferen per mønster er beskyttet av en lås.
    static let isoFrac: ISO8601DateFormatter = {
        let f: ISO8601DateFormatter = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    static let isoPlain: ISO8601DateFormatter = {
        let f: ISO8601DateFormatter = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()
    private static let fmtLock: NSLock = NSLock()
    nonisolated(unsafe) private static var fmtCache: [String: DateFormatter] = [:]

    /// En norsk DateFormatter for mønsteret (bufret).
    static func formatter(_ pattern: String) -> DateFormatter {
        fmtLock.lock()
        defer { fmtLock.unlock() }
        if let f = fmtCache[pattern] { return f }
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = pattern
        fmtCache[pattern] = f
        return f
    }
}
