import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/* ---------------- Skjold Torden: arkene (stedsark, profil og appvelgeren) ---------------- */

/// Felles ramme for arkene: NavigationStack med tittel og systemets lukkeknapp (ToolbarItem .cancellationAction).
/// iOS/macOS 26: arket er systemets Liquid Glass, uten egen bakgrunn. Eldre: himmelen bak et gjennomsiktig ark.
struct ArkRamme<Innhold: View>: View {
    let tittel: String
    @ViewBuilder var innhold: () -> Innhold
    @Environment(\.dismiss) private var lukk

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) { innhold() }
                    .padding(.horizontal, 22)
                    .padding(.top, 6)
                    .padding(.bottom, 22)
            }
            .mykKant()
            .background { if !Systemet.harGlass { Himmel(valg: HimmelValg(scene: .natt)) } }
            .navigationTitle(tittel)
            .tittelInnebygd()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { lukk() } label: { Image(systemName: "xmark") }
                        .keyboardShortcut(.cancelAction)
                        .accessibilityLabel("Lukk")
                }
            }
        }
        .preferredColorScheme(.dark)
        #if os(macOS)
        .frame(minWidth: 440, minHeight: 560)
        #else
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .glassArk()
        #endif
    }
}

extension View {
    /// iOS 26: arket får systemets Liquid Glass. Eldre: gjennomsiktig, så himmelen i arket synes.
    @ViewBuilder
    func glassArk() -> some View {
        if Systemet.harGlass {
            self
        } else {
            self.presentationBackground(.clear)
        }
    }
}

private struct InfoRad: View {
    let a: String
    let b: String
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(a).font(S.sora(16)).foregroundStyle(T.dempet)
            Spacer()
            Text(b).font(S.sora(16, .semibold)).foregroundStyle(T.tekst).multilineTextAlignment(.trailing).textSelection(.enabled)
        }
        .padding(.vertical, 11)
    }
}

// ── stedsarket ──────────────────────────────────────────────────────────────

struct StedsarkView: View {
    @Environment(TordenStore.self) private var store
    @State private var navn = ""

    var body: some View {
        let s = store.sted
        let i = store.info
        ArkRamme(tittel: "Stedsark") {
            VStack(alignment: .leading, spacing: 4) {
                Text(s.navn).font(S.sora(30, .semibold)).foregroundStyle(T.tekst)
                if let b = s.beskrivelse, !b.isEmpty { Text(b).font(S.sora(16)).foregroundStyle(T.dempet) }
            }
            VStack(spacing: 0) {
                InfoRad(a: "Koordinater", b: s.koordinater)
                Divider().overlay(T.linje)
                InfoRad(a: "Høyde over havet", b: (i?.hoyde ?? store.vaer?.hoyde ?? s.hoyde).map { "\(F.heltall($0)) moh." } ?? "–")
                if let k = i?.hoydeKilde { Text("Høyden er fra \(k).").font(S.sora(12)).foregroundStyle(T.svak).frame(maxWidth: .infinity, alignment: .trailing) }
                Divider().overlay(T.linje)
                InfoRad(a: "Tidssone", b: i?.tz ?? s.tidssone)
                Divider().overlay(T.linje)
                InfoRad(a: "Sola", b: "opp \(F.klokke(store.vaer?.sol?.opp, tz: store.tz)) · ned \(F.klokke(store.vaer?.sol?.ned, tz: store.tz))")
                if let o = store.vaer?.oppdatert {
                    Divider().overlay(T.linje)
                    InfoRad(a: "Varselet oppdatert", b: F.klokke(o, tz: store.tz))
                }
            }
            .padding(.horizontal, 20).padding(.vertical, 8)
            .seksjon(radius: 24)

            Group {
                if store.erFavoritt {
                    Button { Task { await store.byttFavoritt() } } label: {
                        Label("Fjern fra Mine steder", systemImage: "star.slash").font(S.sora(16, .semibold)).frame(maxWidth: .infinity)
                    }
                    .glassKnapp()
                } else {
                    Button { Task { await store.byttFavoritt() } } label: {
                        Label("Legg til i Mine steder", systemImage: "star").font(S.sora(16, .semibold)).frame(maxWidth: .infinity)
                    }
                    .gullKnapp()
                }
            }
            .controlSize(.large)

            if store.erFavoritt, let mitt = store.mine.first(where: { $0.id == s.id }) {
                HStack(spacing: 10) {
                    TextField("Eget navn", text: $navn)
                        .glassFelt()
                    Button { Task { await store.giNyttNavn(mitt, navn) } } label: { Text("Lagre").font(S.sora(15, .semibold)) }
                        .glassKnapp()
                        .controlSize(.large)
                }
                .onAppear { navn = mitt.egetNavn ?? "" }
            }

            Button {
                kopier("\(s.lat), \(s.lon)")
                store.vis("Koordinatene er kopiert")
            } label: {
                Label("Kopier koordinatene", systemImage: "doc.on.doc")
                    .font(S.sora(15)).foregroundStyle(T.tekst)
                    .frame(maxWidth: .infinity)
            }
            .glassKnapp()
            .controlSize(.large)

            KrediteringLinje(kilder: ["met", "kartverket"])
        }
        .task { await store.hentInfo() }
    }

    private func kopier(_ t: String) {
        #if os(macOS)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(t, forType: .string)
        #else
        UIPasteboard.general.string = t
        #endif
    }
}

// ── profilen ────────────────────────────────────────────────────────────────

struct ProfilView: View {
    @Environment(TordenStore.self) private var store
    @Environment(\.openURL) private var apne
    @State private var navn = ""
    @State private var gammelt = ""
    @State private var nytt = ""
    @State private var feil: String?

    var body: some View {
        let b = store.bruker
        ArkRamme(tittel: "Profil") {
            HStack(spacing: 16) {
                Avatar(bruker: b, storrelse: 64)
                VStack(alignment: .leading, spacing: 3) {
                    Text(b?.visningsnavn ?? "").font(S.sora(22, .semibold)).foregroundStyle(T.tekst)
                    Text([b?.brukernavn, b?.erAdmin == true ? "administrator" : nil, b?.via == "skjold" ? "logget inn med Skjold" : nil].compactMap { $0 }.joined(separator: " · "))
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                }
            }

            if store.erLokal {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Du bruker Torden uten innlogging").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                    Text("Været hentes rett fra MET Norway og Open-Meteo, og stedene lagres bare på denne enheten. Logg inn med Skjold på Torden-serveren din for å synke stedene og bruke Glimt.")
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                        .fixedSize(horizontal: false, vertical: true)
                    Button { store.tilInnlogging() } label: {
                        Text("Logg inn").font(S.sora(15, .semibold)).frame(maxWidth: .infinity)
                    }
                    .glassKnapp()
                    .controlSize(.large)
                }
                .padding(20).seksjon(radius: 24)
            } else {
            VStack(alignment: .leading, spacing: 10) {
                Text("Navn").font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
                HStack(spacing: 10) {
                    TextField("Ditt navn", text: $navn)
                        .glassFelt()
                    Button { Task { await store.endreNavn(navn) } } label: { Text("Lagre").font(S.sora(15, .semibold)) }
                        .glassKnapp()
                        .controlSize(.large)
                }
            }
            .padding(20).seksjon(radius: 24)

            if b?.harPassord == true {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Bytt passord").font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
                    SecureField("Nåværende passord", text: $gammelt).glassFelt()
                    SecureField("Nytt passord (minst 8 tegn)", text: $nytt).glassFelt()
                    if let feil { Label(feil, systemImage: "info.circle").font(S.sora(13)).foregroundStyle(T.rod) }
                    Button {
                        Task {
                            do { try await store.byttPassord(gammelt: gammelt, nytt: nytt); gammelt = ""; nytt = ""; feil = nil }
                            catch { feil = (error as? TordenFeil)?.melding ?? "Det gikk ikke." }
                        }
                    } label: { Text("Bytt passord").font(S.sora(15, .semibold)) }
                    .glassKnapp()
                    .disabled(nytt.count < 8 || gammelt.isEmpty)
                }
                .padding(20).seksjon(radius: 24)
            }
            }

            VStack(spacing: 0) {
                if !store.erLokal {
                    InfoRad(a: "Server", b: Konto.adresse)
                    Divider().overlay(T.linje)
                    InfoRad(a: "Torden-serveren", b: store.oppstart?.versjon ?? "–")
                    Divider().overlay(T.linje)
                }
                InfoRad(a: "Appen", b: (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "") + " (" + (Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") + ")")
            }
            .padding(.horizontal, 20).padding(.vertical, 8)
            .seksjon(radius: 24)

            VStack(alignment: .leading, spacing: 8) {
                Text("Kildene").font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
                ForEach(store.kreditering.keys.sorted(), id: \.self) { id in
                    if let k = store.kreditering[id] {
                        Button {
                            if let l = k.lenke, let u = URL(string: l) { apne(u) }
                        } label: {
                            HStack {
                                Text(k.tekst ?? id).font(S.sora(15)).foregroundStyle(T.tekst).multilineTextAlignment(.leading)
                                Spacer()
                                Text(k.lisens ?? "").font(S.sora(12)).foregroundStyle(T.dempet)
                            }
                            .padding(.vertical, 6)
                        }
                        .buttonStyle(.plain)
                    }
                }
                Text("Torden henter data rett fra åpne kilder og skraper ingen andre værtjenester. Symbolene og designet er Skjold sine egne.")
                    .font(S.sora(12)).foregroundStyle(T.svak).padding(.top, 4)
            }
            .padding(20).seksjon(radius: 24)

            if !store.erLokal {
            HStack(spacing: 12) {
                Button { Task { await store.byttServer() } } label: {
                    Text("Bytt server").font(S.sora(15, .semibold)).frame(maxWidth: .infinity)
                }
                .glassKnapp()
                .controlSize(.large)
                Button(role: .destructive) { Task { await store.loggUt() } } label: {
                    Text("Logg ut").font(S.sora(15, .semibold)).foregroundStyle(T.rod).frame(maxWidth: .infinity)
                }
                .glassKnapp()
                .controlSize(.large)
            }
            }
        }
        .onAppear { navn = b?.navn ?? "" }
    }
}

// ── appvelgeren ─────────────────────────────────────────────────────────────

struct AppvelgerView: View {
    @Environment(TordenStore.self) private var store
    @Environment(\.openURL) private var apne
    @Environment(\.dismiss) private var lukk

    private let kol = Array(repeating: GridItem(.flexible(), spacing: 14), count: 3)

    var body: some View {
        ArkRamme(tittel: "Skjold-tjenestene") {
            if let lab = store.apps.first(where: { $0.id == "lab" })?.url,
               let base = URL(string: lab), base.scheme == "https",
               let side = URL(string: "/oppdater/torden", relativeTo: base)?.absoluteURL {
                Link("Oppdater Torden-serveren i Skjoldlab", destination: side)
            }
            if store.apps.isEmpty {
                Text("Koble Torden-serveren til Skjold Cloud for å se de andre tjenestene dine her.")
                    .font(S.sora(15)).foregroundStyle(T.dempet)
            }
            LazyVGrid(columns: kol, spacing: 18) {
                ForEach(store.apps) { a in
                    Button {
                        guard a.her != true, let u = adresse(a) else { lukk(); return }
                        apne(u)
                    } label: {
                        VStack(spacing: 8) {
                            ZStack {
                                RoundedRectangle(cornerRadius: 18, style: .continuous)
                                    .fill(LinearGradient(colors: [(Color(hexTekst: a.color) ?? T.gull), (Color(hexTekst: a.color) ?? T.gull).opacity(0.65)],
                                                         startPoint: .topLeading, endPoint: .bottomTrailing))
                                Image(systemName: symbol(a.id)).font(.system(size: 24, weight: .semibold)).foregroundStyle(T.bunn.opacity(0.85))
                            }
                            .frame(width: 64, height: 64)
                            .overlay { if a.her == true { RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white, lineWidth: 2).padding(-4) } }
                            Text(a.name).font(S.sora(14, .semibold)).foregroundStyle(T.tekst).lineLimit(1)
                        }
                        .opacity(a.url == nil && a.her != true ? 0.4 : 1)
                        .frame(maxWidth: .infinity)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(a.url == nil && a.her != true)
                    .accessibilityLabel("\(a.name): \(a.description ?? "")")
                }
            }
        }
        .task { await store.hentApps() }
    }

    private func adresse(_ a: SkjoldApp) -> URL? {
        guard let u = a.url, !u.isEmpty else { return nil }
        if u.hasPrefix("http") { return URL(string: u) }
        return URL(string: Konto.adresse + u)
    }

    private func symbol(_ id: String) -> String {
        switch id {
        case "musikk": return "music.note"
        case "media": return "play.rectangle.fill"
        case "bilder": return "photo.on.rectangle"
        case "drive": return "externaldrive.fill"
        case "kontor": return "doc.text.fill"
        case "skriv": return "text.book.closed.fill"
        case "notat": return "note.text"
        case "glimt": return "sparkles"
        case "torden": return "cloud.bolt.fill"
        case "stack": return "square.stack.3d.up.fill"
        case "backup": return "clock.arrow.circlepath"
        case "lab": return "house.fill"
        case "kalender": return "calendar"
        case "huske": return "checklist"
        case "cloud": return "cloud.fill"
        case "konto": return "person.crop.circle.fill"
        default: return "app.fill"
        }
    }
}
