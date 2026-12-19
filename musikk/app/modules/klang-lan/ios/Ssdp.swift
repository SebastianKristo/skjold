import Darwin
import Foundation

enum Ssdp {
  // Bare lokale svar med beskrivelse på samme IPv4-adresse som avsenderen.
  static func beskrivelse(_ svar: String, fra ip: String) -> String? {
    let felt = ip.split(separator: ".").compactMap { UInt8($0) }
    guard felt.count == 4, felt[0] == 10 ||
      (felt[0] == 172 && (16...31).contains(felt[1])) ||
      (felt[0] == 192 && felt[1] == 168) ||
      (felt[0] == 169 && felt[1] == 254) else { return nil }
    let linjer = svar.components(separatedBy: "\r\n")
    guard linjer.first?.hasPrefix("HTTP/1.1 200 ") == true else { return nil }
    for linje in linjer.dropFirst() {
      if linje.isEmpty { break }
      let par = linje.split(separator: ":", maxSplits: 1)
      guard par.count == 2, par[0].lowercased() == "location" else { continue }
      let adresse = par[1].trimmingCharacters(in: .whitespaces)
      guard let url = URLComponents(string: adresse), url.scheme?.lowercased() == "http",
            url.host == ip, url.user == nil, url.password == nil, url.fragment == nil,
            (1...65535).contains(url.port ?? 80) else { return nil }
      return adresse
    }
    return nil
  }

  // SSDP M-SEARCH, med svar til samme midlertidige port. Ingen bakgrunnslytter.
  static func spillere(ms: Int) -> [String] {
    var wifi = if_nametoindex("en0")
    guard wifi != 0 else { return [] }
    let fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
    guard fd >= 0 else { return [] }
    defer { close(fd) }
    guard setsockopt(fd, IPPROTO_IP, IP_BOUND_IF, &wifi, socklen_t(MemoryLayout<UInt32>.size)) == 0 else { return [] }
    var gruppe = sockaddr_in()
    gruppe.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    gruppe.sin_family = sa_family_t(AF_INET)
    gruppe.sin_port = UInt16(1900).bigEndian
    gruppe.sin_addr.s_addr = inet_addr("239.255.255.250")
    let lengde = socklen_t(gruppe.sin_len)
    func sendSok() -> Bool {
      var sendt = false
      for type in ["device:MediaRenderer:1", "service:AVTransport:1", "device:MediaRenderer:2", "service:AVTransport:2"] {
        let melding = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: urn:schemas-upnp-org:\(type)\r\n\r\n"
        let antall = withUnsafePointer(to: &gruppe) { p in
          p.withMemoryRebound(to: sockaddr.self, capacity: 1) { dest in
            melding.withCString { sendto(fd, $0, melding.utf8.count, 0, dest, lengde) }
          }
        }
        if antall > 0 { sendt = true }
      }
      return sendt
    }
    guard sendSok() else { return [] }
    let start = DispatchTime.now().uptimeNanoseconds
    let frist = min(5000, max(500, ms))
    var gjentatt = false
    var buffer = [UInt8](repeating: 0, count: 8192)
    var funnet = Set<String>()
    while funnet.count < 48 {
      let tid = Int((DispatchTime.now().uptimeNanoseconds - start) / 1_000_000)
      if tid >= frist { break }
      if !gjentatt && tid >= 550 {
        gjentatt = true
        _ = sendSok()
      }
      let vent = (gjentatt ? frist : min(frist, 550)) - tid
      var poller = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
      let klar = poll(&poller, 1, Int32(vent))
      if klar == 0 { continue }
      guard klar > 0, poller.revents & Int16(POLLIN) != 0 else { break }
      var kilde = sockaddr_in()
      var storrelse = lengde
      let n = withUnsafeMutablePointer(to: &kilde) { p in
        p.withMemoryRebound(to: sockaddr.self, capacity: 1) { fra in
          buffer.withUnsafeMutableBytes { recvfrom(fd, $0.baseAddress, $0.count, MSG_DONTWAIT, fra, &storrelse) }
        }
      }
      guard n > 0, n < buffer.count else { continue }
      var ip = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      guard inet_ntop(AF_INET, &kilde.sin_addr, &ip, socklen_t(INET_ADDRSTRLEN)) != nil else { continue }
      if let adresse = beskrivelse(String(decoding: buffer.prefix(n), as: UTF8.self), fra: String(cString: ip)) {
        funnet.insert(adresse)
      }
    }
    return funnet.sorted()
  }
}
