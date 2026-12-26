import Foundation
import CryptoKit
import Security

enum LabError: String, Error { case invalid, cancelled, forbidden, expired, denied, confirm, offline, unsupported, storage, issuer }

struct LabAttempt {
  static let client = "skjoldfinans"
  static let redirect = "com.skjold.finans:/skjold-login"
  let origin: String
  let state: String
  let verifier: String
  private var consumed = false

  static func server(_ value: String) throws -> String {
    guard let c = URLComponents(string: value), c.scheme == "https",
          let host = c.host, !host.isEmpty, c.user == nil, c.password == nil,
          c.query == nil, c.fragment == nil, ["", "/"].contains(c.path),
          !value.contains("\\"), !value.contains("%"), let url = c.url,
          url.host == host, (1...65535).contains(c.port ?? 443) else { throw LabError.invalid }
    return String(url.absoluteString.dropLast(value.hasSuffix("/") ? 1 : 0))
  }
  private static func encode(_ bytes: Data) -> String {
    bytes.base64EncodedString().replacingOccurrences(of:"+", with:"-")
      .replacingOccurrences(of:"/", with:"_").replacingOccurrences(of:"=", with:"")
  }
  private static func random() throws -> String {
    var bytes = [UInt8](repeating: 0, count: 32)
    guard SecRandomCopyBytes(kSecRandomDefault, 32, &bytes) == errSecSuccess else { throw LabError.invalid }
    return encode(Data(bytes))
  }
  init(_ value: String) throws {
    origin = try Self.server(value)
    state = try Self.random()
    verifier = try Self.random()
  }
  var start: URL {
    var c = URLComponents(string: origin + "/api/auth/skjold/start")!
    let cc = Self.encode(Data(SHA256.hash(data: Data(verifier.utf8))))
    c.queryItems = ["client":Self.client,"redirect":Self.redirect,"state":state,"cc":cc,"cc_method":"S256"]
      .map { URLQueryItem(name:$0.key, value:$0.value) }
    return c.url!
  }
  mutating func exchange(_ url: URL) throws -> [String:String] {
    guard !consumed else { throw LabError.invalid }
    consumed = true
    guard var c = URLComponents(url:url, resolvingAgainstBaseURL:false) else { throw LabError.invalid }
    let fields = c.queryItems ?? []
    c.query = nil
    guard c.string == Self.redirect, Set(fields.map(\.name)).count == fields.count,
          fields.first(where:{$0.name == "state"})?.value == state else { throw LabError.invalid }
    if let error = fields.first(where:{$0.name == "error"}) {
      throw error.value == "access_denied" ? LabError.cancelled : LabError.denied
    }
    guard let code = fields.first(where:{$0.name == "code"})?.value, !code.isEmpty else { throw LabError.invalid }
    return ["client":Self.client,"redirect":Self.redirect,"code":code,"code_verifier":verifier,"device":"Skjold Finans iOS"]
  }
}

struct LabSession: Codable {
  let token: String
  let refresh: String?
  let expires: Double?
  let scopes: [String]
  struct User: Codable { let id: String }
  let user: User
  var origin: String?
  // Utstederen en lokal installasjon er låst til. Mangler på offentlig adresse.
  var pin: String?
  var der: String?
}

// Kjennemerket regnes ut på nytt hver gang, så et sertifikat som ikke hører til det aldri blir brukt.
func labIssuer(_ der: String, _ pin: String) throws -> SecCertificate {
  guard let data = Data(base64Encoded:der) else { throw LabError.invalid }
  let mark = SHA256.hash(data:data).map { String(format:"%02x",$0) }.joined()
  guard "sha256:" + mark == pin else { throw LabError.issuer }
  guard let certificate = SecCertificateCreateWithData(nil,data as CFData) else { throw LabError.invalid }
  return certificate
}

struct LabStream {
  private var bytes = Data()
  mutating func push(_ byte: UInt8) throws -> (String,String)? {
    if byte == 13 { return nil }
    if byte != 10 {
      guard bytes.count < 2_000_000 else { throw LabError.invalid }
      bytes.append(byte)
      return nil
    }
    defer { bytes.removeAll(keepingCapacity:true) }
    guard let text = String(data:bytes,encoding:.utf8) else { throw LabError.invalid }
    return line(text)
  }
  var event = ""
  var data = [String]()
  mutating func line(_ value: String) -> (String,String)? {
    if value.isEmpty {
      defer { event = ""; data.removeAll() }
      return data.isEmpty ? nil : (event, data.joined(separator:"\n"))
    }
    if value.hasPrefix("event:") { event = value.dropFirst(6).trimmingCharacters(in:.whitespaces) }
    if value.hasPrefix("data:") { data.append(String(value.dropFirst(5))) }
    return nil
  }
}

#if os(iOS)
import UIKit
import Security

// Godtar bare en server med sertifikat fra den låste utstederen. Systemets vanlige kontroll av kjede,
// gyldighet og vertsnavn gjelder fortsatt. Ved avvik brytes håndtrykket før noe er sendt.
private final class LockedAPI: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  private let issuer: SecCertificate
  private let guarding = NSLock()
  private var refused = false
  var rejected: Bool { guarding.lock(); defer { guarding.unlock() }; return refused }
  init(_ issuer: SecCertificate) { self.issuer = issuer }

  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                  completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust else {
      return completionHandler(.performDefaultHandling,nil)
    }
    if let trust = challenge.protectionSpace.serverTrust,
       SecTrustSetAnchorCertificates(trust,[issuer] as CFArray) == errSecSuccess,
       SecTrustSetAnchorCertificatesOnly(trust,true) == errSecSuccess,
       SecTrustEvaluateWithError(trust,nil) {
      return completionHandler(.useCredential,URLCredential(trust:trust))
    }
    guarding.lock(); refused = true; guarding.unlock()
    completionHandler(.cancelAuthenticationChallenge,nil)
  }
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                  completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
private struct LabLock {
  let origin: String
  let pin: String
  let delegate: LockedAPI
  let session: URLSession
  init(_ origin: String, _ der: String, _ pin: String) throws {
    self.origin = origin
    self.pin = pin
    delegate = LockedAPI(try labIssuer(der,pin))
    session = URLSession(configuration:FinanceAPI.config(),delegate:delegate,delegateQueue:nil)
  }
}

// Never send app credentials to a redirect target or mix them with web sessions.
private final class FinanceAPI: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest,
                  completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }

  static let session = URLSession(configuration: config(), delegate: FinanceAPI(), delegateQueue: nil)
  static func config() -> URLSessionConfiguration {
    let config = URLSessionConfiguration.ephemeral
    config.httpShouldSetCookies = false
    config.urlCache = nil
    config.timeoutIntervalForRequest = 15
    config.timeoutIntervalForResource = 180
    config.httpCookieStorage = nil
    config.urlCredentialStorage = nil
    return config
  }
  private static let service = "com.skjold.finans.session"
  private static let account = "finance-session"
  // Eldre versjoner la serverens vert inn i tjenestenavnet, etter denne forstavelsen.
  private static let earlierPrefix = "com.skjold.finans."
  private static func key(_ service: String) -> [String:Any] {
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrService as String: service,
     kSecAttrAccount as String: account]
  }
  private static func check(_ status: OSStatus) throws {
    if status != errSecSuccess { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
  }

  // Tjenestenavnene til økter som er lagret av eldre versjoner av appen.
  private static func earlier() throws -> [String] {
    let query: [String:Any] = [kSecClass as String: kSecClassGenericPassword,
      kSecAttrAccount as String: account,
      kSecMatchLimit as String: kSecMatchLimitAll,
      kSecReturnAttributes as String: true]
    var found: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &found)
    if status == errSecItemNotFound { return [] }
    try check(status)
    let items = found as? [[String:Any]] ?? []
    return items.compactMap { $0[kSecAttrService as String] as? String }
      .filter { $0 != service && $0.hasPrefix(earlierPrefix) }
  }
  private static func load(_ service: String) throws -> Data? {
    var query = key(service)
    query[kSecReturnData as String] = true
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecItemNotFound { return nil }
    try check(status)
    guard let data = item as? Data else { throw LabError.storage }
    return data
  }
  private static func remove(_ service: String) throws {
    let result = SecItemDelete(key(service) as CFDictionary)
    if result != errSecItemNotFound { try check(result) }
  }

  static func read() throws -> LabSession? {
    if let data = try load(service) { return try JSONDecoder().decode(LabSession.self,from:data) }
    // En økt fra en eldre versjon leses der den ligger. Neste lagring flytter den.
    guard let old = try earlier().first, let data = try load(old) else { return nil }
    if let token = String(data:data, encoding:.utf8), token.hasPrefix("fh_") {
      let origin = "https://" + String(old.dropFirst(earlierPrefix.count))
      return LabSession(token:token,refresh:nil,expires:nil,scopes:[],user:.init(id:""),origin:origin)
    }
    return try JSONDecoder().decode(LabSession.self,from:data)
  }
  static func save(_ value: LabSession?) throws {
    guard let value else {
      // Utlogging sletter også økter fra eldre versjoner.
      try remove(service)
      for old in try earlier() { try remove(old) }
      return
    }
    let changes: [String:Any] = [kSecValueData as String:try JSONEncoder().encode(value),
      kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
    let result = SecItemUpdate(key(service) as CFDictionary,changes as CFDictionary)
    if result == errSecItemNotFound {
      try check(SecItemAdd(key(service).merging(changes){ _,new in new } as CFDictionary,nil))
    } else { try check(result) }
    for old in (try? earlier()) ?? [] { try? remove(old) }
  }
}
import AuthenticationServices

@MainActor
private final class LabBrowser: NSObject, ASWebAuthenticationPresentationContextProviding {
  static let shared = LabBrowser()
  private var current: ASWebAuthenticationSession?
  private var anchor: UIWindow?
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor! }
  func open(_ url:URL) async throws -> URL {
    guard current == nil, let window = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .first(where:{$0.activationState == .foregroundActive})?.keyWindow else { throw LabError.invalid }
    anchor = window
    defer { current = nil; anchor = nil }
    return try await withCheckedThrowingContinuation { continuation in
      let auth = ASWebAuthenticationSession(url:url, callbackURLScheme:"com.skjold.finans") { result, error in
        if let result { continuation.resume(returning:result) }
        else { continuation.resume(throwing: (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin ? LabError.cancelled : LabError.denied) }
      }
      current = auth
      auth.presentationContextProvider = self
      if !auth.start() { continuation.resume(throwing:LabError.invalid) }
    }
  }
}

actor LabClient {
  static let shared = LabClient()
  typealias Emit = (String,String) -> Void
  private var busy = false
  private var renewal: Task<LabSession,Error>?
  private var stream: Task<String,Error>?
  private var generation = 0
  private var verified: String?
  private let api: URLSession
  private var locked: LabLock?
  private let open: (URL) async throws -> URL
  init(api:URLSession = FinanceAPI.session, open:@escaping (URL) async throws -> URL = { try await LabBrowser.shared.open($0) }) {
    self.api = api
    self.open = open
  }

  private func request(_ origin:String, _ path:String, _ token:String? = nil, _ body:Any? = nil) throws -> URLRequest {
    let base = try LabAttempt.server(origin)
    guard let url = URL(string:base + path), url.absoluteString.hasPrefix(base + "/") else { throw LabError.invalid }
    var req = URLRequest(url:url,timeoutInterval:60)
    if let token { req.setValue("Bearer " + token,forHTTPHeaderField:"Authorization") }
    if let body {
      req.httpMethod = "POST"
      req.httpBody = try JSONSerialization.data(withJSONObject:body)
      req.setValue("application/json",forHTTPHeaderField:"Content-Type")
    }
    return req
  }
  private func check(_ r:URLResponse) throws {
    switch (r as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200...299: return
    case 401: throw LabError.expired
    case 403: throw LabError.forbidden
    case 409: throw LabError.confirm
    case 400: throw LabError.denied
    default: throw LabError.offline
    }
  }
  // Økten som er låst til en utsteder bruker alltid den låste forbindelsen.
  private func lock(_ item:LabSession?) throws {
    guard let item, let origin = item.origin, let pin = item.pin else { return unlock() }
    if locked?.origin == origin && locked?.pin == pin { return }
    let next = try LabLock(origin,item.der ?? "",pin)
    unlock()
    locked = next
  }
  private func unlock() {
    locked?.session.finishTasksAndInvalidate()
    locked = nil
  }
  private func send(_ req:URLRequest, _ lock:LabLock? = nil) async throws -> (Data,URLResponse) {
    guard let lock = lock ?? locked else { return try await api.data(for:req) }
    do { return try await lock.session.data(for:req) }
    catch {
      if lock.delegate.rejected { throw LabError.issuer }
      throw error
    }
  }
  private func openStream(_ req:URLRequest) async throws -> (URLSession.AsyncBytes,URLResponse) {
    guard let lock = locked else { return try await api.bytes(for:req) }
    do { return try await lock.session.bytes(for:req) }
    catch {
      if lock.delegate.rejected { throw LabError.issuer }
      throw error
    }
  }
  // Paringen mot en lokal server. Gir statuskoden videre, så innloggingslaget kan tolke den.
  private func plain(_ origin:String,_ f:[String:String]) async throws -> String {
    guard let path = f["path"], path.hasPrefix("/") else { throw LabError.invalid }
    let lock = try LabLock(origin,f["der"] ?? "",f["pin"] ?? "")
    defer { lock.session.finishTasksAndInvalidate() }
    var req = try request(origin,path,f["token"])
    if let body = f["body"] {
      req.httpMethod = "POST"
      req.httpBody = Data(body.utf8)
      req.setValue("application/json",forHTTPHeaderField:"Content-Type")
    }
    let (data,r) = try await send(req,lock)
    let answer: [String:Any] = ["status":(r as? HTTPURLResponse)?.statusCode ?? 0,"body":String(decoding:data,as:UTF8.self)]
    return String(decoding:try JSONSerialization.data(withJSONObject:answer),as:UTF8.self)
  }
  private func load(_ req:URLRequest) async throws -> Data {
    let (data,r) = try await send(req)
    try check(r)
    return data
  }
  private func discover(_ origin:String) async throws -> String {
    let (data, response) = try await api.data(for: request(origin,"/api/discovery"))
    try check(response)
    guard let d = try JSONSerialization.jsonObject(with:data) as? [String:Any],
          d["app"] as? String == "homelab", d["api"] as? Int != nil else { throw LabError.invalid }
    guard d["skjoldInnlogging"] as? Bool == true else { return "disabled" }
    return (response as? HTTPURLResponse)?.value(forHTTPHeaderField:"X-Skjold-Finans") == "1" ? "ready" : "unsupported"
  }
  private func decode(_ data:Data, _ origin:String) throws -> LabSession {
    var item = try JSONDecoder().decode(LabSession.self,from:data)
    guard item.token.hasPrefix("fh_"), !item.user.id.isEmpty else { throw LabError.denied }
    item.origin = origin
    // Kjennemerket settes bare av appen, aldri av serverens svar.
    item.pin = nil
    item.der = nil
    return item
  }
  private func verify(_ item:LabSession) async throws -> LabSession {
    let data = try await load(request(item.origin!,"/api/me",item.token))
    let user = try JSONDecoder().decode(LabSession.User.self,from:data)
    guard !user.id.isEmpty, item.user.id.isEmpty || user.id == item.user.id else { throw LabError.expired }
    return LabSession(token:item.token,refresh:item.refresh,expires:item.expires,scopes:item.scopes,user:user,origin:item.origin,pin:item.pin,der:item.der)
  }
  private func rotate(_ old:LabSession, epoch:Int) async throws -> LabSession {
    guard generation == epoch else { throw LabError.cancelled }
    if let task = renewal { return try await task.value }
    if let newer = try FinanceAPI.read(), newer.token != old.token { return newer }
    guard let refresh = old.refresh, !refresh.isEmpty else { throw LabError.expired }
    let task = Task {
      let data:Data
      do { data = try await load(request(old.origin!,"/api/auth/refresh",nil,["refresh":refresh])) }
      catch LabError.denied { throw LabError.expired }
      var next = try decode(data,old.origin!)
      next.pin = old.pin
      next.der = old.der
      guard next.user.id == old.user.id, next.refresh != nil else { throw LabError.expired }
      guard generation == epoch else { throw LabError.cancelled }
      try FinanceAPI.save(next)
      verified = next.token
      return next
    }
    renewal = task
    defer { renewal = nil }
    return try await task.value
  }
  func run(_ action:String,_ fields:[String:String],emit:@escaping Emit) async throws -> String {
    if action == "cancel" { stream?.cancel(); return "cancelled" }
    if action == "uuid" { return UUID().uuidString }
    // Ingen innebygd serveradresse. Brukeren velger sin egen installasjon.
    let chosen = try fields["origin"].map { try LabAttempt.server($0) }
    if action == "discover" {
      guard let chosen else { throw LabError.invalid }
      return try await discover(chosen)
    }
    if action == "laast" {
      guard let chosen else { throw LabError.invalid }
      return try await plain(chosen,fields)
    }
    guard !busy else { throw LabError.cancelled }
    let stored = try FinanceAPI.read()
    // Uten lagret økt står låsen til neste innlogging, så kall som er i gang aldri mister den.
    if stored != nil { try lock(stored) }
    if action == "sessionStatus" { return stored == nil ? "none" : "stored" }
    if action == "origin" { return stored?.origin ?? chosen ?? "" }
    if action == "studio" {
      guard stored == nil, let origin = chosen, let token = fields["token"], let id = fields["id"], !id.isEmpty,
            token.count == 68, token.hasPrefix("skm_"), token.dropFirst(4).allSatisfy({ $0.isHexDigit }) else { throw LabError.invalid }
      busy = true
      defer { busy = false }
      let session = LabSession(token: token, refresh: nil, expires: nil, scopes: [], user: .init(id:id), origin: origin,
                               pin: fields["pin"], der: fields["der"])
      try lock(session)
      let checked = try await verify(session)
      try FinanceAPI.save(checked)
      generation += 1
      verified = token
      return "connected"
    }
    if action == "skjold" {
      guard stored == nil, let origin = chosen else { throw LabError.invalid }
      busy = true
      defer { busy = false }
      unlock()
      guard try await discover(origin) == "ready" else { throw LabError.unsupported }
      var attempt = try LabAttempt(origin)
      let callback = try await open(attempt.start)
      let data = try await load(request(origin,"/api/auth/token",nil,attempt.exchange(callback)))
      let item = try decode(data,origin)
      do { try FinanceAPI.save(try await verify(item)) }
      catch {
        _ = try? await load(request(origin,"/finans/api/auth/logout",item.token,[String:String]()))
        throw error
      }
      generation += 1
      verified = item.token
      return "connected"
    }
    guard var item = stored, let base = item.origin else { return "none" }
    if action == "logout" {
      busy = true
      defer { busy = false }
      generation += 1
      verified = nil
      stream?.cancel()
      try FinanceAPI.save(nil)
      do { _ = try await load(request(base,"/finans/api/auth/logout",item.token,[String:String]())) }
      catch { return "revocation" }
      return "none"
    }
    let epoch = generation
    do {
      if action == "session" {
        do { item = try await verify(item) }
        catch LabError.expired { item = try await verify(rotate(item,epoch:epoch)) }
        guard generation == epoch else { throw LabError.cancelled }
        verified = item.token
        return "connected"
      }
      guard verified == item.token else { throw LabError.denied }
      let result:String
      do { result = try await fetch(action,fields,item,emit) }
      catch LabError.expired where ["topics","changeTopic","homePhoto","setHomePhoto","editTransaction","deleteTransaction","deleteReceipt","receiptFile"].contains(action) {
        // Older Finans installations answer 401 for resources outside their mobile allowlist.
        // Ask the account route whether the login itself has ended before reporting missing access.
        do {
          _ = try await verify(item)
          return "forbidden"
        } catch LabError.expired {
          item = try await rotate(item,epoch:epoch)
          do { result = try await fetch(action,fields,item,emit) }
          catch LabError.expired { return "forbidden" }
        }
      }
      catch LabError.expired {
        item = try await rotate(item,epoch:epoch)
        result = try await fetch(action,fields,item,emit)
      }
      guard generation == epoch else { throw LabError.cancelled }
      return result
    } catch LabError.expired {
      if generation == epoch {
        generation += 1
        verified = nil
        stream?.cancel()
        try FinanceAPI.save(nil)
        emit("expired","{}")
      }
      throw LabError.expired
    }
  }
  private func fetch(_ action:String,_ f:[String:String],_ item:LabSession,_ emit:@escaping Emit) async throws -> String {
    var path:String
    var body:Any?
    switch action {
    case "profile":
      let me = try await load(request(item.origin!, "/api/me", item.token))
      guard let profile = try JSONSerialization.jsonObject(with: me) as? [String:Any],
            let id = profile["id"] as? String, item.user.id.isEmpty || id == item.user.id else { throw LabError.expired }
      var display = ["name": profile["displayName"] as? String ?? profile["name"] as? String ?? profile["username"] as? String ?? ""]
      // Kun den innloggedes bilde fra samme Lab. Aldri følg en ekstern bildeadresse.
      if let avatar = profile["avatarUrl"] as? String, avatar.hasPrefix("/api/me/avatar") {
        var req = try request(item.origin!, "/api/me/avatar", item.token)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if let (data,r) = try? await send(req),
           (r as? HTTPURLResponse)?.statusCode == 200,
           let type = r.mimeType, ["image/jpeg","image/png","image/webp"].contains(type),
           !data.isEmpty, data.count <= 2097152 {
          display["photo"] = "data:"+type+";base64,"+data.base64EncodedString()
        }
      }
      return String(decoding:try JSONEncoder().encode(display),as:UTF8.self)
    case "topics": path = "/finans/api/receipt-topics"
    case "changeTopic":
      path = "/finans/api/receipt-topics"
      body = f
    case "bootstrap","overview","folders": path = "/finans/api/" + action
    case "deleteHome", "leaveHome":
      guard let id = Int(f["folderId"] ?? ""), id > 0 else { throw LabError.invalid }
      var target = "/finans/api/folders/\(id)"
      if action == "leaveHome" {
        guard let member = Int(f["memberId"] ?? ""), member > 0 else { throw LabError.invalid }
        target += "/members/\(member)"
      }
      var deletion = try request(item.origin!, target, item.token)
      deletion.httpMethod = "DELETE"
      return String(decoding: try await load(deletion), as: UTF8.self)
    case "homePhoto", "setHomePhoto":
      guard let id = Int(f["folderId"] ?? ""), id > 0 else { throw LabError.invalid }
      let target = "/finans/api/folders/\(id)/bg"
      if action == "homePhoto" {
        let req = try request(item.origin!, target, item.token)
        let (data,response) = try await send(req)
        try check(response)
        guard let mime = response.mimeType, ["image/png","image/jpeg","image/webp"].contains(mime),
              !data.isEmpty, data.count <= 12*1024*1024 else { throw LabError.invalid }
        return "data:"+mime+";base64,"+data.base64EncodedString()
      }
      guard let image = f["image"] else { throw LabError.invalid }
      var upload = try request(item.origin!,target,item.token,["image":image])
      upload.httpMethod = "PUT"
      return String(decoding:try await load(upload),as:UTF8.self)
    case "editTransaction", "deleteTransaction":
      guard let id = Int(f["id"] ?? ""), id > 0 else { throw LabError.invalid }
      var change = try request(item.origin!, "/finans/api/transactions/\(id)", item.token)
      if action == "editTransaction" {
        guard let patch = f["patch"] else { throw LabError.invalid }
        change.httpMethod = "PATCH"
        change.httpBody = Data(patch.utf8)
        change.setValue("application/json",forHTTPHeaderField:"Content-Type")
      } else { change.httpMethod = "DELETE" }
      return String(decoding:try await load(change),as:UTF8.self)
    case "deleteReceipt", "receiptFile":
      guard let id = f["receiptId"], !id.isEmpty, id.count <= 128,
            id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") })
      else { throw LabError.invalid }
      if action == "deleteReceipt" {
        var deletion = try request(item.origin!, "/finans/api/receipts/\(id)", item.token)
        deletion.httpMethod = "DELETE"
        return String(decoding:try await load(deletion),as:UTF8.self)
      }
      let req = try request(item.origin!, "/finans/api/receipts/\(id)/file", item.token)
      let (data,response) = try await send(req)
      try check(response)
      guard let mime = response.mimeType, mime == "application/pdf" || mime.hasPrefix("image/"),
            !data.isEmpty, data.count <= 32 * 1024 * 1024 else { throw LabError.invalid }
      return data.base64EncodedString()
    case "transactions":
      var c = URLComponents()
      c.path = "/finans/api/transactions"
      c.queryItems = [.init(name:"limit",value:"500")]
      if let cursor = f["cursor"] { c.queryItems?.append(.init(name:"cursor",value:cursor)) }
      path = c.string!
    case "logo":
      guard let name = f["name"], !name.isEmpty, name.count <= 60,
            let country = f["country"], ["NO","SE"].contains(country) else { throw LabError.invalid }
      path = "/finans/api/merchants/logo/flash"
      body = ["name":name, "country":country]
    case "models": path = "/api/chat/models"
    case "calendars": path = "/api/kalender/calendars"
    case "receipt","calendar","chat":
      guard let raw = f["body"], let json = try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any] else { throw LabError.invalid }
      body = json
      path = action == "receipt" ? "/finans/api/search/ask" : action == "calendar" ? "/api/glimt/agent" : "/api/chat/send"
    default: throw LabError.invalid
    }
    var req = try request(item.origin!,path,item.token,body)
    if action != "chat" { return String(decoding:try await load(req),as:UTF8.self) }
    guard stream == nil else { throw LabError.cancelled }
    req.setValue("text/event-stream",forHTTPHeaderField:"Accept")
    let task = Task {
      let (bytes,r) = try await openStream(req)
      try check(r)
      guard r.mimeType == "text/event-stream" else { throw LabError.invalid }
      var parser = LabStream()
      for try await byte in bytes {
        try Task.checkCancellation()
        if let (event,data) = try parser.push(byte) {
          emit(event,data)
          if event == "done" { return data }
          if event == "error" { throw LabError.denied }
        }
      }
      throw LabError.offline
    }
    stream = task
    defer { stream = nil }
    return try await task.value
  }
}

#endif
