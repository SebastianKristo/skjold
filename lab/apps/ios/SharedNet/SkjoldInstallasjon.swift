import Foundation
#if canImport(Security)
import Security
#endif

/// Bare domenet deles. Eksisterende kontoer beholder serveren de er knyttet til.
enum SkjoldInstallasjon {
    static func gyldig(_ d: String) -> Bool {
        d.count <= 248 && d.range(of: #"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"#, options: .regularExpression) != nil
    }
    #if canImport(Security)
    private static var query: [String: Any]? {
        guard let gruppe = Bundle.main.object(forInfoDictionaryKey: "SkjoldDomeneGruppe") as? String, !gruppe.isEmpty else { return nil }
        let id = Data("skjold.installasjon.v1".utf8)
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: id,
                kSecAttrGeneric as String: id, kSecAttrService as String: "app:no-auth",
                kSecAttrAccessGroup as String: gruppe]
    }
    #endif
    static var domene: String {
        #if canImport(Security)
        guard var q = query else { return "" }
        q[kSecReturnData as String] = true
        var verdi: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &verdi) == errSecSuccess,
              let data = verdi as? Data, let d = String(data: data, encoding: .utf8), gyldig(d) else { return "" }
        return d
        #else
        return ""
        #endif
    }
    static var server: String {
        let d = domene
        return d.isEmpty ? "" : "https://os." + d
    }
    static func lagre(_ tekst: String) -> Bool {
        #if canImport(Security)
        let d = tekst.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard let q = query, gyldig(d) else { return false }
        let ny: [String: Any] = [kSecValueData as String: Data(d.utf8)]
        let status = SecItemUpdate(q as CFDictionary, ny as CFDictionary)
        if status != errSecItemNotFound { return status == errSecSuccess }
        var rad = q.merging(ny) { _, v in v }
        rad[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(rad as CFDictionary, nil) == errSecSuccess
        #else
        return false
        #endif
    }
}
