import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif
#if canImport(Security)
import Security
#endif

/// «Logg inn med Skjold»: PKCE (S256), innloggingsadressen og svaret tilbake. Samme flyt som synkprogrammet
/// (`synk/src/pkce.rs`) og samme redirect-adresse, som serveren allerede sender til Skjold Cloud.
public struct Pkce: Equatable, Sendable {
    public static let redirectUri = "skjolddrive-desktop://auth"
    public static let skjema = "skjolddrive-desktop"

    public var verifier: String
    public var challenge: String
    public var state: String

    public init(verifier: String, challenge: String, state: String) {
        self.verifier = verifier
        self.challenge = challenge
        self.state = state
    }

    public static func ny() -> Pkce {
        let v = tilfeldig(32)
        return Pkce(verifier: v, challenge: challenge(for: v), state: tilfeldig(16))
    }

    public static func challenge(for verifier: String) -> String {
        #if canImport(CryptoKit)
        return base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        #else
        return verifier
        #endif
    }

    static func tilfeldig(_ n: Int) -> String {
        var b = [UInt8](repeating: 0, count: n)
        #if canImport(Security)
        if SecRandomCopyBytes(kSecRandomDefault, n, &b) != errSecSuccess {
            b = (0..<n).map { _ in UInt8.random(in: 0...255) }
        }
        #else
        b = (0..<n).map { _ in UInt8.random(in: 0...255) }
        #endif
        return base64url(Data(b))
    }

    static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// Innloggingsadressen hos Skjold-ID ut fra serverens oppsett.
    public func adresse(_ o: SkjoldOppsett) -> URL? {
        let deler: [(String, String)] = [
            ("response_type", "code"),
            ("client_id", o.clientId),
            ("redirect_uri", Pkce.redirectUri),
            ("scope", o.scope.isEmpty ? "openid profile email" : o.scope),
            ("state", state),
            ("code_challenge", challenge),
            ("code_challenge_method", "S256"),
        ]
        let qs = deler.map { "\($0.0)=\(prosentkod($0.1))" }.joined(separator: "&")
        let skille = o.authorizationEndpoint.contains("?") ? "&" : "?"
        return URL(string: o.authorizationEndpoint + skille + qs)
    }

    public enum Tilbake: Equatable {
        case kode(String)
        case feil(String)
    }

    /// Leser `skjolddrive-desktop://auth?code=…&state=…` og sjekker at state stemmer.
    public func lesTilbake(_ url: URL) -> Tilbake {
        guard url.scheme == Pkce.skjema, let k = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return .feil("Uventet svar fra innloggingen.")
        }
        let q = Dictionary((k.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        if let f = q["error_description"] ?? q["error"] { return .feil(f) }
        guard q["state"] == state else { return .feil("Innloggingen ble avbrutt (feil state). Prøv igjen.") }
        guard let kode = q["code"], !kode.isEmpty else { return .feil("Fikk ingen kode fra Skjold-ID.") }
        return .kode(kode)
    }
}
