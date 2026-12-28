import ImageIO
import SwiftUI

/// Kun i minnet. Bildet må tilhøre den aktive Huske-kontoen.
struct Skjoldprofil {
    let konto: String
    let navn: String
    let bilde: UIImage?

    static func initialer(_ navn: String) -> String {
        let tegn = navn.split(whereSeparator: { $0.isWhitespace }).prefix(2).compactMap(\.first)
        return String(String(tegn).uppercased().prefix(2))
    }

    /// Godta bare Cloud-bilder fra samme utsteder som i Android-klienten.
    static func adresse(_ verdi: String?, domene: String) -> URL? {
        guard let verdi, !domene.isEmpty else { return nil }
        let sky = Plassholder.cloud(domene)
        guard verdi.hasPrefix(sky + "/"),
              verdi.dropFirst(sky.count).wholeMatch(of: /\/oauth\/bilde\/[a-zA-Z0-9_%~-]+(?:\?v=[a-f0-9]{1,64})?/) != nil,
              let url = URL(string: verdi), url.user == nil, url.password == nil,
              url.host == URL(string: sky)?.host,
              let sti = url.path(percentEncoded: true).removingPercentEncoding,
              !sti.contains(".."), !sti.dropFirst("/oauth/bilde/".count).contains("/") else { return nil }
        return url
    }

    private static func bildedata(_ verdi: String?, tilgang: Tilgang, nett: Nett) async throws -> Data? {
        guard let verdi, !verdi.isEmpty else {
            // I Skjold OS kjenner ikke Huske bildet. Der svarer porten med bildet til den som er logget inn, eller 404.
            return tilgang.vei == .os ? try await tilgang.kall(nett).send("/api/me/avatar", frist: 10) : nil
        }
        // Bare Huske-serverens egen avatarsti kan bruke den innloggede økten.
        let sti = verdi.hasPrefix(tilgang.tjeneste + "/") ? String(verdi.dropFirst(tilgang.tjeneste.count)) : verdi
        if sti.wholeMatch(of: /\/api\/me\/avatar\?v=[a-f0-9]{1,32}/) != nil {
            return try await tilgang.kall(nett).send(sti, frist: 10)
        }
        // Cloud får aldri tilgangshodet fra Huske.
        guard let url = adresse(verdi, domene: tilgang.domene) else { return nil }
        let (bytes, status) = try await nett.send(URLRequest(url: url, timeoutInterval: 10))
        return status == 200 ? bytes : nil
    }

    static func hent(_ tilgang: Tilgang, nett: Nett) async throws -> Skjoldprofil? {
        struct Bruker: Decodable {
            let id: String
            let displayName, name, avatarUrl: String?
        }
        struct Svar: Decodable { let user, bruker: Bruker? }
        let data = try await tilgang.kall(nett).send(Plassholder.meg)
        let svar = try JSONDecoder().decode(Svar.self, from: data)
        guard let b = svar.user ?? svar.bruker, b.id == tilgang.brukerId else { return nil }
        let navn = [b.displayName, b.name, tilgang.navn].compactMap { $0?.trimmet }.first { !$0.isEmpty } ?? ""
        var bilde: UIImage?
        try Task.checkCancellation()
        if let bytes = try? await bildedata(b.avatarUrl, tilgang: tilgang, nett: nett),
           bytes.count <= 5_242_880,
           let kilde = CGImageSourceCreateWithData(bytes as CFData, nil),
           let miniatyr = CGImageSourceCreateThumbnailAtIndex(kilde, 0, [
               kCGImageSourceCreateThumbnailFromImageAlways: true,
               kCGImageSourceCreateThumbnailWithTransform: true,
               kCGImageSourceThumbnailMaxPixelSize: 192
           ] as CFDictionary) {
            bilde = UIImage(cgImage: miniatyr)
        }
        try Task.checkCancellation()
        return Skjoldprofil(konto: tilgang.konto, navn: navn, bilde: bilde)
    }
}

extension EnvironmentValues {
    @Entry var skjoldprofil: Skjoldprofil? = nil
}

struct Profilkilde: ViewModifier {
    @Environment(\.scenePhase) private var fase
    @State private var profil: Skjoldprofil?
    private let konto = Konto.delt

    private struct Oppdatering: Equatable {
        let tilgang: Tilgang?
        let aktiv: Bool
    }

    func body(content: Content) -> some View {
        let tilgang = konto.utloept ? nil : konto.tilgang
        content
            .environment(\.skjoldprofil, profil?.konto == tilgang?.konto ? profil : nil)
            .task(id: Oppdatering(tilgang: tilgang, aktiv: fase == .active)) {
                if fase == .active || tilgang == nil { await oppdater(tilgang) }
            }
    }

    private func oppdater(_ tilgang: Tilgang?) async {
        guard let tilgang, !tilgang.token.isEmpty else { profil = nil; return }
        if profil?.konto != tilgang.konto { profil = nil }
        do {
            let ny = try await Skjoldprofil.hent(tilgang, nett: konto.nett)
            guard !Task.isCancelled, konto.tilgang == tilgang, !konto.utloept else { return }
            profil = ny
        } catch {
            // Behold samme kontos bilde ved midlertidig nettutfall.
        }
    }
}

/// Fem buer med sju graders åpning, som SkjoldRing i Skjold for iOS.
struct Skjoldmerke: View {
    @Environment(\.skjoldprofil) private var profil
    let storrelse: CGFloat
    private let konto = Konto.delt
    private static let farger: [UInt32] = [0xf0c46a, 0xe0705a, 0xb04a9a, 0x7a8cff, 0x5fb3a1]

    var body: some View {
        if let tilgang = konto.tilgang, !konto.utloept {
            let tykk = max(2, (storrelse / 18).rounded())
            let luft = max(1.5, (storrelse / 28).rounded())
            let inni = storrelse - 2 * (tykk + luft)
            let initialer = Skjoldprofil.initialer(profil?.navn ?? tilgang.navn)
            ZStack {
                Circle().fill(Color(lys: 0x262428, mork: 0x262428)).padding(tykk)
                ForEach(Self.farger.indices, id: \.self) { i in
                    let farge = Self.farger[i]
                    Circle().trim(from: 3.5 / 360, to: 68.5 / 360)
                        .stroke(Color(lys: farge, mork: farge), lineWidth: tykk)
                        .padding(tykk / 2)
                        .rotationEffect(.degrees(-126 + Double(i) * 72))
                }
                if let bilde = profil?.bilde {
                    Image(uiImage: bilde).resizable().scaledToFill()
                        .frame(width: inni, height: inni).clipShape(.circle)
                } else if !initialer.isEmpty {
                    Text(initialer).font(.system(size: inni * 0.43, weight: .semibold))
                        .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6).frame(width: inni)
                } else {
                    Image(systemName: "person.fill").font(.system(size: inni * 0.55)).foregroundStyle(.white)
                }
            }
            .frame(width: storrelse, height: storrelse)
            .accessibilityHidden(true)
        } else {
            Image(systemName: "person").accessibilityHidden(true)
        }
    }
}
