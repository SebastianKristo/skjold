import Foundation

// swiftc modules/klang-lan/ios/Ssdp.swift test/SsdpTest.swift -o /tmp/test-ssdp && /tmp/test-ssdp
@main
struct SsdpTest {
  static func main() {
    func les(_ adresse: String, fra ip: String = "192.168.1.35") -> String? {
      Ssdp.beskrivelse("HTTP/1.1 200 OK\r\nLoCaTiOn: \(adresse)\r\n\r\n", fra: ip)
    }
    let radio = "http://192.168.1.35:8080/description.xml"
    precondition(les(radio) == radio)
    precondition(les(radio, fra: "192.168.1.36") == nil)
    precondition(les("http://8.8.8.8/device", fra: "8.8.8.8") == nil)
    precondition(les("http://192.168.1.35:65536/device") == nil)
    precondition(les("http://user@192.168.1.35/device") == nil)
    precondition(les("https://192.168.1.35/device") == nil)
    precondition(Ssdp.beskrivelse("HTTP/1.1 404 Error\r\nLocation: \(radio)\r\n", fra: "192.168.1.35") == nil)
    print("SSDP OK")
  }
}
