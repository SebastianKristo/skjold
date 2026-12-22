import Foundation
import Security

// Egen, lokal nøkkelringgruppe for Notater og WidgetKit. Ingen konto eller tokens.
enum WidgetLager {
    private static var query: [String:Any]? {
        guard let group = Bundle.main.object(forInfoDictionaryKey:"NotatWidgetGruppe") as? String,
              !group.isEmpty else { return nil }
        return [kSecClass as String:kSecClassGenericPassword,
                kSecAttrAccessGroup as String:group,
                kSecAttrService as String:"Notater.Widget",
                kSecAttrAccount as String:"visning"]
    }

    static func les() -> Data? {
        guard var q = query else { return nil }
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result) == errSecSuccess else { return nil }
        return result as? Data
    }

    static func skriv(_ data: Data) -> Bool {
        guard let q = query else { return false }
        let attributes: [String:Any] = [kSecValueData as String:data,
            kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(q as CFDictionary,attributes as CFDictionary)
        if status == errSecItemNotFound {
            return SecItemAdd(q.merging(attributes) { _,new in new } as CFDictionary,nil) == errSecSuccess
        }
        return status == errSecSuccess
    }
}
