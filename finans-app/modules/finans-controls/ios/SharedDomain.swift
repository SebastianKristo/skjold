import Foundation
import Security

// Skjold-domenet i nøkkelringgruppen Skjold-appene på enheten deler. Bare domenet ligger her,
// aldri økt eller tilgang. Formatet er det samme som i mobil-start/scripts/testflight/SkjoldDomene.swift.
enum SharedDomain {
  private static let id = Data("skjold.installasjon.v1".utf8)
  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrAccessGroup as String: "23A28PYU2U.no.kristo.skjold.installasjon",
     kSecAttrService as String: "app:no-auth",
     kSecAttrAccount as String: id,
     kSecAttrGeneric as String: id]
  }
  static func valid(_ domain: String) -> Bool {
    domain.count <= 248 && domain.range(
      of: #"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"#, options: .regularExpression) != nil
  }
  // Tom tekst når ingen app har lagret noe. En annen feil betyr ukjent, og da skrives det ikke.
  static func read() throws -> String {
    var request = query
    request[kSecReturnData as String] = true
    var found: CFTypeRef?
    let status = SecItemCopyMatching(request as CFDictionary, &found)
    if status == errSecItemNotFound { return "" }
    guard status == errSecSuccess, let data = found as? Data else { throw LabError.storage }
    let domain = String(data: data, encoding: .utf8) ?? ""
    return valid(domain) ? domain : ""
  }
  static func save(_ text: String) -> Bool {
    let domain = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    guard valid(domain) else { return false }
    let value: [String: Any] = [kSecValueData as String: Data(domain.utf8)]
    var status = SecItemUpdate(query as CFDictionary, value as CFDictionary)
    if status == errSecItemNotFound {
      var item = query.merging(value) { _, new in new }
      item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
      status = SecItemAdd(item as CFDictionary, nil)
    }
    return status == errSecSuccess
  }
}
