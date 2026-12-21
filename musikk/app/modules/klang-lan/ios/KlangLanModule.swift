import NetworkExtension
import ExpoModulesCore
import Network

/// Finn Skjold-enhetene og Lyrion på nettet appen er på (som Cast og Spotify Connect), ikke bare på serverens nett.
/// Bonjour med NWBrowser: Skjold-enhetene annonserer _kipultamp._tcp (port 8765, TXT name/product/id),
/// Lyrion annonserer _slimhttp._tcp når den har mDNS. Krever NSBonjourServices og NSLocalNetworkUsageDescription.
/// Lyrions UDP-kringkasting (port 3483) krever et eget tillegg fra Apple (multicast) og brukes ikke på iOS.
public class KlangLanModule: Module {
  private var oppsett: String?

  public func definition() -> ModuleDefinition {
    Name("KlangLan")

    AsyncFunction("bliMed") { (ssid: String, passord: String, promise: Promise) in
      guard ssid.hasPrefix("Skjold-oppsett-"), ssid.utf8.count <= 32 else {
        promise.reject("NETT", "Ugyldig oppsettnett.")
        return
      }
      let config = ssid == "Skjold-oppsett-"
        ? NEHotspotConfiguration(ssidPrefix: ssid, passphrase: passord, isWEP: false)
        : NEHotspotConfiguration(ssid: ssid, passphrase: passord, isWEP: false)
      config.joinOnce = true
      self.oppsett = ssid
      NEHotspotConfigurationManager.shared.apply(config) { feil in
        DispatchQueue.main.async {
          guard self.oppsett == ssid else {
            NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: ssid)
            promise.reject("AVBRUTT", "Oppsettet ble avbrutt.")
            return
          }
          if let e = feil as NSError?, !(e.domain == NEHotspotConfigurationErrorDomain &&
            e.code == NEHotspotConfigurationError.alreadyAssociated.rawValue) {
            self.oppsett = nil
            promise.reject("NETT", "Kunne ikke koble til oppsettnettet.")
          } else {
            promise.resolve(true)
          }
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("forlat") {
      if let ssid = self.oppsett {
        NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: ssid)
        self.oppsett = nil
      }
    }.runOnQueue(.main)

    /// Søk i `ms` millisekunder. Gir [{type, name, host, port, txt}] for tjenestene som ble funnet og slått opp.
    AsyncFunction("browse") { (types: [String], ms: Int, promise: Promise) in
      LanSok(types: types, ms: ms) { promise.resolve($0) }.start()
    }

    AsyncFunction("ssdp") { (ms: Int, promise: Promise) in
      DispatchQueue.global(qos: .utility).async {
        promise.resolve(Ssdp.spillere(ms: ms))
      }
    }

    /// Ikke på iOS (krever multicast-tillegget fra Apple): alltid tom liste.
    AsyncFunction("udpLyrion") { (_: Int) -> [[String: Any]] in
      return []
    }
  }
}

/// Ett søk: nettleser per tjenestetype, og et oppslag (NWConnection) per tjeneste for å få IP og port.
final class LanSok {
  private let q = DispatchQueue(label: "no.kristo.skjold.lan")
  private let types: [String]
  private let ms: Int
  private let ferdig: ([[String: Any]]) -> Void
  private var browsers: [NWBrowser] = []
  private var oppslag: [String: NWConnection] = [:]
  private var funnet: [String: [String: Any]] = [:]
  private var slutt = false

  init(types: [String], ms: Int, ferdig: @escaping ([[String: Any]]) -> Void) {
    self.types = types
    self.ms = max(500, min(ms, 10_000))
    self.ferdig = ferdig
  }

  func start() {
    q.async { [self] in
      // asyncAfter holder søket i live frem til avslutt, også ved samtidige søk.
      for t in self.types {
        let b = NWBrowser(for: .bonjourWithTXTRecord(type: t, domain: "local."), using: .tcp)
        b.browseResultsChangedHandler = { [weak self] results, _ in
          guard let self = self else { return }
          for r in results { self.slåOpp(r, type: t) }
        }
        b.stateUpdateHandler = { _ in }
        b.start(queue: self.q)
        self.browsers.append(b)
      }
      self.q.asyncAfter(deadline: .now() + .milliseconds(self.ms)) { self.avslutt() }
    }
  }

  private func slåOpp(_ r: NWBrowser.Result, type: String) {
    guard !slutt, case let .service(name, _, _, _) = r.endpoint else { return }
    // Unngå å åpne forbindelser til andre webtjenester på lokalnettet.
    if type == "_http._tcp" && name.range(of: "lyrion|squeezebox|logitech media server|slimserver", options: [.regularExpression, .caseInsensitive]) == nil { return }
    let key = "\(type)|\(name)"
    if oppslag[key] != nil || funnet[key] != nil { return }
    var txt: [String: String] = [:]
    if case let .bonjour(record) = r.metadata { txt = record.dictionary }
    // Bare IPv4: enklere adresser for http://<ip>:<port>.
    let params = NWParameters.tcp
    if let ip = params.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options { ip.version = .v4 }
    let c = NWConnection(to: r.endpoint, using: params)
    oppslag[key] = c
    c.stateUpdateHandler = { [weak self, weak c] state in
      guard let self = self, let c = c else { return }
      switch state {
      case .ready:
        if let ep = c.currentPath?.remoteEndpoint, case let .hostPort(host, port) = ep {
          var h: String
          switch host {
          case let .ipv4(a): h = "\(a)"
          case let .ipv6(a): h = "\(a)"
          case let .name(n, _): h = n
          @unknown default: h = "\(host)"
          }
          if let i = h.firstIndex(of: "%") { h = String(h[..<i]) }
          self.funnet[key] = ["type": type, "name": name, "host": h, "port": Int(port.rawValue), "txt": txt]
        }
        c.cancel()
      case .failed, .cancelled:
        self.oppslag[key] = nil
      default:
        break
      }
    }
    c.start(queue: q)
  }

  private func avslutt() {
    guard !slutt else { return }
    slutt = true
    browsers.forEach { $0.cancel() }
    oppslag.values.forEach { $0.cancel() }
    ferdig(Array(funnet.values))
  }
}
