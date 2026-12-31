#if os(macOS)
  import AppKit
  import AuthenticationServices

  extension Data {
    fileprivate init(web64: String) throws {
      let raw = web64.replacingOccurrences(of: "-", with: "+").replacingOccurrences(
        of: "_", with: "/")
      guard
        let data = Data(
          base64Encoded: raw + String(repeating: "=", count: (4 - raw.count % 4) % 4)),
        !data.isEmpty
      else { throw APIError.invalidURL }
      self = data
    }
    fileprivate var web64: String {
      base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(
        of: "/", with: "_"
      ).replacingOccurrences(of: "=", with: "")
    }
  }

  @MainActor
  final class MacPasskey: NSObject, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding
  {
    static let domain = Bundle.main.object(forInfoDictionaryKey: "MediaPasskeyDomain") as? String
    private struct Registration: Decodable {
      struct RP: Decodable { let id: String }
      struct User: Decodable { let id, name: String }
      struct Exclusion: Decodable { let id: String }
      let challenge: String
      let user: User
      let rp: RP
      let excludeCredentials: [Exclusion]?
    }
    private struct Login: Decodable {
      struct Options: Decodable { let challenge, rpId: String }
      let options: Options
      let challengeId: String
    }
    private struct Credential: Encodable {
      let id, rawId: String
      let type = "public-key"
      let clientExtensionResults: [String: String] = [:]
      let response: [String: String]
      init(_ key: Data, _ fields: [String: String]) {
        id = key.web64
        rawId = id
        response = fields
      }
    }
    private struct Body: Encodable {
      let response: Credential
      var name: String?
      var challengeId: String?
      var deviceName: String?
      var deviceType: String?
    }
    private var pending: CheckedContinuation<ASAuthorization, Error>?
    private var controller: ASAuthorizationController?
    private var window: NSWindow?
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
      window ?? ASPresentationAnchor()
    }
    func authorizationController(
      controller: ASAuthorizationController,
      didCompleteWithAuthorization authorization: ASAuthorization
    ) {
      pending?.resume(returning: authorization)
      pending = nil
    }
    func authorizationController(
      controller: ASAuthorizationController, didCompleteWithError error: Error
    ) {
      if (error as? ASAuthorizationError)?.code == .canceled {
        pending?.resume(throwing: CancellationError())
      } else {
        pending?.resume(throwing: error)
      }
      pending = nil
    }
    private func authorize(_ request: ASAuthorizationRequest) async throws -> ASAuthorization {
      guard let anchor = NSApp.keyWindow ?? NSApp.mainWindow else { throw CancellationError() }
      window = anchor
      let c = ASAuthorizationController(authorizationRequests: [request])
      controller = c
      c.delegate = self
      c.presentationContextProvider = self
      defer {
        controller = nil
        window = nil
      }
      return try await withCheckedThrowingContinuation {
        pending = $0
        c.performRequests()
      }
    }
    private func provider(_ api: APIClient, _ domain: String) throws
      -> ASAuthorizationPlatformPublicKeyCredentialProvider
    {
      guard api.baseURL.scheme == "https", domain == api.baseURL.host,
        domain == Self.domain
      else {
        throw APIError.server(
          status: 0, message: "Bruk serverens tilknyttede HTTPS-domene for passkeys på Mac.")
      }
      return ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: domain)
    }
    func register(_ client: APIClient) async throws {
      var api = client
      api.allowsFailover = false
      let opts: Registration = try await api.send(
        "POST", "/api/auth/passkey/register/options", body: [String: String]())
      let request = try provider(api, opts.rp.id).createCredentialRegistrationRequest(
        challenge: Data(web64: opts.challenge), name: opts.user.name,
        userID: Data(web64: opts.user.id))
      if #available(macOS 14.0, *) {
        request.excludedCredentials = try (opts.excludeCredentials ?? []).map {
          try ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: Data(web64: $0.id))
        }
      }
      guard
        let result = try await authorize(request).credential
          as? ASAuthorizationPlatformPublicKeyCredentialRegistration,
        let object = result.rawAttestationObject
      else { throw CancellationError() }
      let response = Credential(
        result.credentialID,
        ["clientDataJSON": result.rawClientDataJSON.web64, "attestationObject": object.web64])
      try await api.perform(
        "POST", "/api/auth/passkey/register/verify", body: Body(response: response, name: "Mac"))
    }
    func login(_ client: APIClient) async throws -> AuthResponse {
      var api = client
      api.allowsFailover = false
      let data: Login = try await api.send(
        "POST", "/api/auth/passkey/login/options", body: [String: String]())
      let request = try provider(api, data.options.rpId).createCredentialAssertionRequest(
        challenge: Data(web64: data.options.challenge))
      guard
        let key = try await authorize(request).credential
          as? ASAuthorizationPlatformPublicKeyCredentialAssertion
      else { throw CancellationError() }
      let response = Credential(
        key.credentialID,
        [
          "clientDataJSON": key.rawClientDataJSON.web64,
          "authenticatorData": key.rawAuthenticatorData.web64, "signature": key.signature.web64,
          "userHandle": key.userID.web64,
        ])
      return try await api.send(
        "POST", "/api/auth/passkey/login/verify",
        body: Body(
          response: response, challengeId: data.challengeId, deviceName: AppModel.deviceName,
          deviceType: AppModel.deviceType))
    }
  }
#endif
