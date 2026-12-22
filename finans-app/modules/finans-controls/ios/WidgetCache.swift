import Foundation
import Security

enum WidgetCache {
  private static var query: [String: Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrAccessGroup as String: "23A28PYU2U.com.skjold.finans.widgetdata",
     kSecAttrService as String: "FinansWidget", kSecAttrAccount as String: "summary"]
  }
  static func read() -> Data? {
    var request = query
    request[kSecReturnData as String] = true
    var value: CFTypeRef?
    guard SecItemCopyMatching(request as CFDictionary, &value) == errSecSuccess else { return nil }
    return value as? Data
  }
  static func write(_ text: String) -> Bool {
    let data = Data(text.utf8)
    if text.isEmpty {
      return SecItemDelete(query as CFDictionary) == errSecSuccess
    }
    if read() == data { return false }
    let changes: [String:Any] = [kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
    let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
    if status == errSecItemNotFound {
      return SecItemAdd(query.merging(changes) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }
    return status == errSecSuccess
  }
}
