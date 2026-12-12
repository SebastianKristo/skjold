import Foundation
#if canImport(Security)
import Security
#endif

/// Det appen og File Provider-utvidelsen deler: app-gruppen (innstillinger og filer), kontoen og tokenet i nøkkelringen.
public enum Felles {
    /// Domenet i Finder. Bare ett (én konto om gangen).
    public static let domeneId = "skjold-drive"
    public static let domeneNavn = "Skjold Drive"

    /// App-gruppen (`<team>.no.kristo.skjold.drive`), fra `SkjoldAppGruppe` i Info.plist (satt av project.yml).
    public static var appGruppe: String {
        (Bundle.main.object(forInfoDictionaryKey: "SkjoldAppGruppe") as? String) ?? ""
    }

    public static var innstillinger: UserDefaults {
        let g = appGruppe
        return (g.isEmpty ? nil : UserDefaults(suiteName: g)) ?? .standard
    }

    /// Mappa i app-gruppen (katalogen og cursoren til utvidelsen). Reserve: Application Support i egen sandkasse.
    public static var mappe: URL {
        let fm = FileManager.default
        if !appGruppe.isEmpty, let u = fm.containerURL(forSecurityApplicationGroupIdentifier: appGruppe) {
            return u
        }
        let u = (fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? fm.temporaryDirectory)
            .appendingPathComponent("Skjold Drive", isDirectory: true)
        try? fm.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }

    /// Navnet på denne Macen (vises i «Påloggede enheter» og i navnet på konfliktkopier).
    public static var enhetsnavn: String {
        let n = Host.current().localizedName ?? "Mac"
        return n.isEmpty ? "Mac" : n
    }
}

/// Kontoen som er logget inn (uten tokenet, som ligger i nøkkelringen).
public struct Konto: Codable, Equatable, Sendable {
    public var server: String
    public var brukernavn: String
    public var navn: String

    public init(server: String, brukernavn: String, navn: String) {
        self.server = server
        self.brukernavn = brukernavn
        self.navn = navn
    }
}

public enum Kontolager {
    static let nokkel = "konto"
    static let tjeneste = "no.kristo.skjold.drive.mac"

    public static func les() -> Konto? {
        guard let d = Felles.innstillinger.data(forKey: nokkel) else { return nil }
        return try? JSONDecoder().decode(Konto.self, from: d)
    }

    public static func lagre(_ k: Konto, token: String) throws {
        try Nokkelring.lagre(token, konto: tjeneste)
        Felles.innstillinger.set(try JSONEncoder().encode(k), forKey: nokkel)
    }

    public static func token() -> String? {
        Nokkelring.les(konto: tjeneste)
    }

    public static func glem() {
        Nokkelring.slett(konto: tjeneste)
        Felles.innstillinger.removeObject(forKey: nokkel)
    }

    /// API-klienten for kontoen som er logget inn.
    public static func api() -> DriveApi? {
        guard let k = les(), let t = token(), !t.isEmpty else { return nil }
        return DriveApi(base: k.server, token: t, enhet: Felles.enhetsnavn)
    }
}

/// Tokenet i nøkkelringen (data protection-nøkkelringen, delt med utvidelsen gjennom app-gruppen).
public enum Nokkelring {
    public enum Feil: Error, LocalizedError {
        case status(Int32)
        public var errorDescription: String? {
            if case .status(let s) = self { return "Fikk ikke lagret i nøkkelringen (\(s))." }
            return nil
        }
    }

    #if canImport(Security)
    static func sporring(_ konto: String) -> [String: Any] {
        var q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "Skjold Drive",
            kSecAttrAccount as String: konto,
            kSecUseDataProtectionKeychain as String: true,
        ]
        if !Felles.appGruppe.isEmpty { q[kSecAttrAccessGroup as String] = Felles.appGruppe }
        return q
    }
    #endif

    public static func lagre(_ verdi: String, konto: String) throws {
        #if canImport(Security)
        slett(konto: konto)
        var q = sporring(konto)
        q[kSecValueData as String] = Data(verdi.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        var s = SecItemAdd(q as CFDictionary, nil)
        if s == errSecMissingEntitlement, q[kSecAttrAccessGroup as String] != nil {
            // Usignert bygg (uten app-gruppe): lagre uten gruppe, så appen virker for seg selv.
            q[kSecAttrAccessGroup as String] = nil
            s = SecItemAdd(q as CFDictionary, nil)
        }
        guard s == errSecSuccess else { throw Feil.status(s) }
        #endif
    }

    public static func les(konto: String) -> String? {
        #if canImport(Security)
        var q = sporring(konto)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var ut: CFTypeRef?
        var s = SecItemCopyMatching(q as CFDictionary, &ut)
        if s == errSecMissingEntitlement {
            q[kSecAttrAccessGroup as String] = nil
            s = SecItemCopyMatching(q as CFDictionary, &ut)
        }
        guard s == errSecSuccess, let d = ut as? Data else { return nil }
        return String(data: d, encoding: .utf8)
        #else
        return nil
        #endif
    }

    public static func slett(konto: String) {
        #if canImport(Security)
        var q = sporring(konto)
        if SecItemDelete(q as CFDictionary) == errSecMissingEntitlement {
            q[kSecAttrAccessGroup as String] = nil
            _ = SecItemDelete(q as CFDictionary)
        }
        #endif
    }
}

/// Utvidelsens hukommelse mellom kjøringer: katalogen (sti ↔ id) og siste cursor fra `/api/changes`.
/// Lagres som JSON i app-gruppen. Trådsikker.
public final class Synktilstand: @unchecked Sendable {
    struct Lagret: Codable {
        var cursor: Int64?
        var katalog: Katalog
        var server: String?
    }

    private let fil: URL
    private let laas = NSLock()
    private var data: Lagret

    public init(fil: URL = Felles.mappe.appendingPathComponent("synktilstand.json")) {
        self.fil = fil
        if let d = try? Data(contentsOf: fil), let l = try? JSONDecoder().decode(Lagret.self, from: d) {
            data = l
        } else {
            data = Lagret(cursor: nil, katalog: Katalog(), server: nil)
        }
    }

    public var cursor: Int64? {
        laas.lock(); defer { laas.unlock() }
        return data.cursor
    }

    public var katalog: Katalog {
        laas.lock(); defer { laas.unlock() }
        return data.katalog
    }

    private var planlagt = false
    private let ko = DispatchQueue(label: "no.kristo.skjold.drive.synktilstand", qos: .utility)

    /// Endrer katalogen (og eventuelt cursoren). Lagres et halvt sekund etter (mange endringer på rad blir én skriving).
    public func endre<T>(_ blokk: (inout Katalog, inout Int64?) -> T) -> T {
        laas.lock()
        // Kopier ut og inn igjen: to inout-tilganger til `data` samtidig er ikke lov.
        var k = data.katalog
        var c = data.cursor
        let ut = blokk(&k, &c)
        data.katalog = k
        data.cursor = c
        let skal = !planlagt
        planlagt = true
        laas.unlock()
        if skal {
            ko.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.lagreNa(bareOmPlanlagt: true) }
        }
        return ut
    }

    /// Skriver til disk nå.
    public func lagreNa(bareOmPlanlagt: Bool = false) {
        laas.lock()
        if bareOmPlanlagt, !planlagt {
            laas.unlock()
            return
        }
        planlagt = false
        let kopi = data
        laas.unlock()
        lagre(kopi)
    }

    /// Ny konto eller ny server: begynn på nytt.
    public func nullstill(server: String?) {
        laas.lock()
        planlagt = false
        data = Lagret(cursor: nil, katalog: Katalog(), server: server)
        let kopi = data
        laas.unlock()
        lagre(kopi)
    }

    public var server: String? {
        laas.lock(); defer { laas.unlock() }
        return data.server
    }

    private func lagre(_ l: Lagret) {
        guard let d = try? JSONEncoder().encode(l) else { return }
        try? d.write(to: fil, options: .atomic)
    }
}
