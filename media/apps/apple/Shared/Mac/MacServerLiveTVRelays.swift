#if os(macOS)
import SwiftUI
import AppKit
import UniformTypeIdentifiers

// «Utganger: Skjold-noder og VPN» på Direkte-TV-siden på Mac (som `Relays`, `RelaySheet`, `WgReplaceSheet` og
// `WgConfField` i LiveTvSettingsPage.tsx): innebygd Proton VPN / WireGuard (anbefalt), VPN-proxyer (Gluetun o.l.) og
// Skjold-noder (videresendingen i Skjold Backup), «Test forbindelse» med landet, og hvilke kanalgrupper og egne kilder
// som hentes gjennom hvilken utgang. Resten (og NRK) går rett fra serveren.

private let mscKindPill: [String: String] = ["wireguard": "Proton / WireGuard", "proxy": "VPN-proxy", "node": "Skjold-node"]

private enum MSCRelayTestState {
    case running
    case done(MSCRelayTest)
}

struct MSCLiveRelaysSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let data: MSCLiveOverview
    let apply: MSCApply
    @State private var adding = false
    @State private var replacing: MSCLiveRelay?
    @State private var removing: MSCLiveRelay?
    @State private var logOpen: Set<String> = []
    @State private var tests: [String: MSCRelayTestState] = [:]

    init(data: MSCLiveOverview, apply: @escaping MSCApply) {
        self.data = data
        self.apply = apply
    }

    var body: some View {
        let relays = data.relays ?? []
        let routes = data.routes
        let options = [MSCOption(value: "", label: "Rett fra serveren")] + relays.map { MSCOption(value: $0.id, label: "Via \($0.label)") }
        MSCSection(title: "Utganger: Skjold-noder og VPN",
                   description: "Hent utvalgte kanaler fra et annet land: gjennom Proton VPN rett i Skjold (lim inn WireGuard-filen, f.eks. DR fra Danmark), en VPN-proxy du kjører selv (Gluetun o.l.), eller Skjold Backup på et annet sted over Tailscale (f.eks. SVT via hytta i Sverige). Da går oppslaget, listene, nøkkelen og segmentene gjennom utgangen. Alt annet, også NRK, går rett fra serveren. DRM-beskyttede strømmer spilles ikke.") {
            Button { adding = true } label: { MSCIconLabel("Legg til utgang", systemImage: "plus") }
                .buttonStyle(.webSmall)
        } content: {
            if relays.isEmpty {
                MacSettingsEmpty(title: "Ingen utganger",
                                 message: "Legg til Proton VPN (lim inn WireGuard-filen fra Proton – anbefalt), en VPN-proxy (Gluetun o.l.), eller en Skjold-node (slå på «Videresending for Skjold Media» i Skjold Backup på noden).")
            } else {
                ForEach(relays) { r in relayRow(r) }
                ForEach(data.groups ?? []) { g in
                    MacSettingsRow(title: g.label, detail: Self.groupHelp(g.id)) {
                        MSCSelect(label: "Hvor \(g.label) hentes fra", value: routes?.groups?[g.id] ?? "", options: options) { v in
                            Task { await apply("route-g-\(g.id)", "Lagret") { try await model.api.mscLiveRoute("group", g.id, v.isEmpty ? nil : v) } }
                        }
                    }
                }
                ForEach(data.customSources) { s in
                    MacSettingsRow(title: s.name, detail: "Egen kilde") {
                        MSCSelect(label: "Hvor \(s.name) hentes fra", value: routes?.sources?[s.id] ?? "", options: options) { v in
                            Task { await apply("route-s-\(s.id)", "Lagret") { try await model.api.mscLiveRoute("source", s.id, v.isEmpty ? nil : v) } }
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $adding) {
            MSCRelaySheet { overview, kind in
                adding = false
                Task {
                    await apply("relay-add", kind == "node" ? "Noden er lagt til – trykk «Test forbindelse»" : "VPN-utgangen er lagt til – trykk «Test forbindelse»") { overview }
                }
            }
        }
        .sheet(item: $replacing) { relay in
            MSCWgReplaceSheet(relay: relay) { overview in
                tests[relay.id] = nil
                replacing = nil
                Task {
                    await apply("relay-wg-\(relay.id)", "Filen er byttet – tunnelen starter på nytt. Trykk «Test forbindelse»") { overview }
                }
            }
        }
        .confirmationDialog(removing.map { "Fjerne \($0.isVpn ? "VPN-utgangen" : "noden") «\($0.name)»?" } ?? "",
                            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible, presenting: removing) { r in
            Button("Fjern", role: .destructive) {
                Task {
                    await apply("relay-del-\(r.id)", r.isVpn ? "VPN-utgangen er fjernet" : "Noden er fjernet") { try await model.api.mscLiveDeleteRelay(r.id) }
                }
            }
            Button("Avbryt", role: .cancel) {}
        } message: { _ in
            Text("Kanalene som går via den, hentes rett fra serveren igjen.")
        }
    }

    private static func groupHelp(_ id: String) -> String? {
        switch id {
        case "no": "NRK sperrer utenlandske adresser og VPN: la NRK gå rett fra serveren."
        case "se": "SVT er sperret utenfor Sverige."
        case "dk": "DR er sperret utenfor Danmark (noe er åpent i EU/EØS). Velg VPN-utgangen eller en node i Danmark."
        case "pluto": "Plutos utvalg følger landet kanalen hentes fra."
        default: nil
        }
    }

    private func relayRow(_ r: MSCLiveRelay) -> some View {
        let state = tests[r.id]
        let result: MSCRelayTest? = { if case .some(.done(let t)) = state { return t } else { return nil } }()
        let running: Bool = { if case .some(.running) = state { return true } else { return false } }()
        let kind = r.relayKind
        // Testresultatet har ferskere tunnelstatus enn oversikten
        let tunnel = result?.tunnel ?? r.wireguard?.tunnel
        return MSCRow {
            Text(r.name)
            MacAPill(text: mscKindPill[kind] ?? kind, tone: r.isVpn ? .gold : .plain)
            if kind == "wireguard" { MSCTunnelPill(tunnel: tunnel) }
            if let c = r.countryName {
                MacAPill(text: c, tone: .green)
            } else {
                MacAPill(text: "land ikke sjekket")
            }
        } help: {
            if running {
                Text("Tester forbindelsen …")
            } else if let t = result {
                if t.ok == true {
                    if r.isVpn { vpnResult(t) } else { nodeResult(r, t) }
                } else {
                    MSCError(t.error ?? "Fikk ikke kontakt")
                }
            } else if kind == "wireguard" {
                wgSummary(r)
            } else {
                Text((r.url ?? "") + (r.isVpn && r.username != nil ? " · bruker \(r.username ?? "")" : ""))
                    .font(.webMono(WebUI.fsCaption, medium: false))
            }
            if kind == "wireguard" && logOpen.contains(r.id) {
                let log = tunnel?.log ?? []
                Text(log.isEmpty ? "Ingen logglinjer ennå." : log.joined(separator: "\n"))
                    .font(.webMono(WebUI.fsCaption, medium: false))
                    .foregroundStyle(WebUI.text2)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(Color.black.opacity(0.35)))
                    .padding(.top, 6)
                    .accessibilityLabel("Logg for \(r.name)")
            }
        } control: {
            Button { test(r) } label: { MSCIconLabel("Test forbindelse", systemImage: "globe") }
                .buttonStyle(.webSmall)
                .disabled(running)
            if kind == "wireguard" {
                Button { replacing = r } label: { MSCIconLabel("Bytt fil", systemImage: "arrow.clockwise") }
                    .buttonStyle(.webSmall)
                Button {
                    if logOpen.contains(r.id) { logOpen.remove(r.id) } else { logOpen.insert(r.id) }
                } label: { MSCIconLabel(logOpen.contains(r.id) ? "Skjul logg" : "Logg", systemImage: "doc.text") }
                    .buttonStyle(.webSmallGhost)
            }
            Button { removing = r } label: { MSCIconLabel("Fjern", systemImage: "trash") }
                .buttonStyle(.webSmallDanger)
        }
    }

    private func test(_ r: MSCLiveRelay) {
        tests[r.id] = .running
        Task {
            do {
                tests[r.id] = .done(try await model.api.mscLiveTestRelay(r.id))
            } catch {
                router.show(error.localizedDescription, tone: .error)
                tests[r.id] = nil
            }
        }
    }

    /// Resultatet av «Test forbindelse» for en node.
    private func nodeResult(_ r: MSCLiveRelay, _ t: MSCRelayTest) -> some View {
        var parts: [(String, Bool)] = [("\(t.node ?? r.name) svarer (\(MSCFormat.ms(t.ms))) · står i ", false), (t.countryName ?? "ukjent land", true)]
        if let home = t.homeName { parts.append((" · denne serveren står i \(home)", false)) }
        if let svt = t.svt { parts.append((" · SVT gjennom noden: \(svt == "ok" ? "svarer" : svt)", false)) }
        if let hosts = t.hosts, !hosts.isEmpty { parts.append((" · tillatte verter: \(hosts.joined(separator: ", "))", false)) }
        return HStack(alignment: .firstTextBaseline, spacing: 6) {
            MacDot(tone: .green)
            mscRich(parts)
        }
    }

    /// Resultatet for en VPN-utgang: tunnelen (wireguard), landet trafikken kommer ut i, og om DR svarer.
    private func vpnResult(_ t: MSCRelayTest) -> some View {
        var parts: [(String, Bool)] = [("\(t.kind == "wireguard" ? "Tunnelen kjører" : "Proxyen svarer") (\(MSCFormat.ms(t.ms))) · trafikken kommer ut i ", false),
                                       (t.countryName ?? "ukjent land", true)]
        if let home = t.homeName { parts.append((" · denne serveren står i \(home)", false)) }
        if let dr = t.dr { parts.append((" · DR gjennom VPN-en: \(dr == "ok" ? "svarer" : dr)", false)) }
        return VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                MacDot(tone: t.warning != nil ? .amber : .green)
                mscRich(parts)
            }
            if let warning = t.warning { MSCError(warning) }
        }
    }

    /// Serveren, adressen i tunnelen og at nøkkelen er satt (nøkkelen selv vises aldri).
    @ViewBuilder
    private func wgSummary(_ r: MSCLiveRelay) -> some View {
        if let w = r.wireguard {
            Text((w.server.map { "\($0) · " } ?? "") + "\(w.endpoint ?? "") · \((w.addresses ?? []).joined(separator: ", ")) · nøkkel satt"
                 + (w.presharedKeySet == true ? " · delt nøkkel satt" : ""))
                .font(.webMono(WebUI.fsCaption, medium: false))
            if let t = w.tunnel {
                if let message = t.message {
                    let bad = t.state == "feil" || t.state == "mangler" || message.contains("kom ikke opp")
                    Text(message).foregroundStyle(bad ? WebUI.danger : WebUI.text3)
                }
                if let at = t.handshakeAt {
                    Text("Siste kontakt med VPN-serveren: \(MSCFormat.ago(at))").foregroundStyle(WebUI.text3)
                }
            }
        }
    }
}

/// Hvor én kanal hentes fra: som gruppen/kilden, rett fra serveren, eller via en bestemt utgang (node eller VPN).
struct MSCChannelRoute: View {
    @Environment(AppModel.self) private var model
    let channel: MSCLiveChannel
    let relays: [MSCLiveRelay]
    let apply: MSCApply

    init(channel: MSCLiveChannel, relays: [MSCLiveRelay], apply: @escaping MSCApply) {
        self.channel = channel
        self.relays = relays
        self.apply = apply
    }

    var body: some View {
        let own = channel.via?.own == true ? (channel.via?.relayId ?? "direkte") : ""
        MSCSelect(label: "Hvor \(channel.name) hentes fra", value: own,
                  options: [MSCOption(value: "", label: "Som gruppen"), MSCOption(value: "direkte", label: "Rett fra serveren")]
                      + relays.map { MSCOption(value: $0.id, label: "Via \($0.label)") },
                  minWidth: 150) { v in
            Task { await apply("route-\(channel.id)", nil) { try await model.api.mscLiveRoute("channel", channel.id, v.isEmpty ? nil : v) } }
        }
        .controlSize(.small)
    }
}

/// Tunnelens tilstand som en pille: oppe, venter, starter, feil eller programmet mangler.
private struct MSCTunnelPill: View {
    let tunnel: MSCWgTunnel?

    var body: some View {
        if let t = tunnel {
            switch t.state {
            case "kjører":
                if t.handshakeAt != nil { MacAPill(text: "Tunnel oppe", tone: .green) } else { MacAPill(text: "Venter på kontakt", tone: .amber) }
            case "starter": MacAPill(text: "Starter", tone: .amber)
            case "feil": MacAPill(text: "Feil", tone: .red)
            case "mangler": MacAPill(text: "wireproxy mangler", tone: .red)
            default: MacAPill(text: "Stoppet")
            }
        }
    }
}

// MARK: - WireGuard-filen

/// Tekstfelt for WireGuard-filen fra Proton, med «Last opp fil». Teksten blir bare på Macen til den lagres; serveren
/// sender aldri nøkkelen tilbake.
private struct MSCWgConfField: View {
    @Binding var text: String
    var invalid = false
    @State private var readError: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            MacDialogField(placeholder: "[Interface]\nPrivateKey = …\nAddress = 10.2.0.2/32\nDNS = 10.2.0.1\n\n[Peer]\nPublicKey = …\nAllowedIPs = 0.0.0.0/0\nEndpoint = 192.0.2.10:51820",
                           text: $text, multiline: true, invalid: invalid, mono: true)
                .autocorrectionDisabled()
                .accessibilityLabel("WireGuard-filen fra Proton")
            HStack(spacing: 10) {
                Button { pick() } label: { MSCIconLabel("Last opp fil", systemImage: "square.and.arrow.up") }
                    .buttonStyle(.webSmall)
                Text(".conf-filen fra Proton. Nøkkelen lagres bare på serveren og vises aldri igjen.")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let readError { WebErrorLine(text: readError) }
        }
    }

    /// NSOpenPanel i stedet for nettleserens filvelger: .conf eller ren tekst, høyst 16 kB.
    private func pick() {
        readError = nil
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.allowedContentTypes = [UTType(filenameExtension: "conf"), UTType.plainText].compactMap { $0 }
        panel.message = "Velg WireGuard-filen fra Proton"
        panel.prompt = "Last opp"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if size > 16 * 1024 {
            readError = "Filen er for stor til å være en WireGuard-fil (maks 16 kB)"
            return
        }
        guard let data = try? Data(contentsOf: url), let content = String(data: data, encoding: .utf8) else {
            readError = "Fikk ikke lest filen"
            return
        }
        text = content
    }
}

/// Kort veiledning: hent WireGuard-filen hos Proton.
private struct MSCProtonGuide: View {
    var body: some View {
        MSCNote {
            Text("Proton VPN til Danmark, rett i Skjold:").font(.web(WebUI.fsSmall, .semibold)).foregroundStyle(WebUI.text)
            MSCSteps(steps: [
                "Logg inn på account.proton.me › Nedlastinger › WireGuard-konfigurasjon.",
                "Gi den et navn (f.eks. «skjold»), velg Router eller GNU/Linux, og velg en server i Danmark.",
                "Last ned .conf-filen, og lim den inn her eller trykk «Last opp fil».",
                "Trykk «Test forbindelse». Den første VPN-utgangen brukes for DR og de regionale danske kanalene.",
            ])
            Text("Ingen .env-fil og ingen ekstra beholder: Skjold kjører WireGuard selv. Danmark krever trolig et betalt Proton-abonnement. DR tilbyr kanalene til seere i Danmark: bruk via VPN bryter DRs vilkår, og DR kan sperre kjente VPN-adresser. Se docs/DIREKTE-TV.md.")
        }
    }
}

/// `.ltv-steps`: nummerert liste.
private struct MSCSteps: View {
    let steps: [String]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("\(i + 1).").monospacedDigit().foregroundStyle(WebUI.text3)
                    Text(s).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(.vertical, 2)
    }
}

// MARK: - «Bytt fil»

/// Hele WireGuard-oppsettet erstattes (f.eks. en annen dansk server), og tunnelen startes på nytt.
private struct MSCWgReplaceSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let relay: MSCLiveRelay
    let onSaved: (MSCLiveOverview) -> Void
    @State private var conf = ""
    @State private var err: String?
    @State private var saving = false

    var body: some View {
        MSCDialog(title: "Bytt WireGuard-fil for «\(relay.name)»", width: 600, height: 620, onClose: { dismiss() }) {
            MSCNote("Den nye filen erstatter hele oppsettet: nøkkelen, adressen og serveren. Last ned en ny fil hos Proton (account.proton.me › Nedlastinger › WireGuard-konfigurasjon), f.eks. med en annen server i Danmark hvis DR sperrer den du har.")
            WebFieldGroup(label: "WireGuard-filen") {
                MSCWgConfField(text: $conf, invalid: err != nil)
            }
            if let err { MSCNote(err, tone: .red) }
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.webGhost)
            Button(saving ? "Lagrer …" : "Bytt fil") { save() }
                .buttonStyle(.webPrimary)
                .disabled(conf.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || saving)
        }
    }

    private func save() {
        saving = true
        err = nil
        let body: [String: MSCJSON] = ["conf": .string(conf)]
        Task {
            defer { saving = false }
            do {
                onSaved(try await model.api.mscLivePatchRelay(relay.id, body))
            } catch {
                err = error.localizedDescription
            }
        }
    }
}

// MARK: - «Legg til utgang»

private struct MSCRelaySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let onAdded: (MSCLiveOverview, String) -> Void
    @State private var kind = "wireguard"
    @State private var name = "Danmark (Proton)"
    @State private var url = ""
    @State private var token = ""
    @State private var username = ""
    @State private var password = ""
    @State private var conf = ""
    @State private var err: String?
    @State private var saving = false

    private static let suggested = ["wireguard": "Danmark (Proton)", "proxy": "Danmark (VPN)", "node": "Hytta"]
    private static let proxyDefault = "http://skjold-vpn:8888"

    private var ready: Bool {
        let n = !name.trimmingCharacters(in: .whitespaces).isEmpty
        if kind == "wireguard" { return n && !conf.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return n && !url.trimmingCharacters(in: .whitespaces).isEmpty && (kind == "proxy" || !token.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        MSCDialog(title: kind == "node" ? "Legg til node" : "Legg til VPN-utgang", width: 640, height: 720, onClose: { dismiss() }) {
            WebFieldGroup(label: "Type") {
                MSCChoice(value: kind, items: [
                    .init(value: "wireguard", label: "Proton VPN / WireGuard (innebygd)", badge: "Anbefalt",
                          hint: "Lim inn WireGuard-filen fra Proton. Skjold kjører tunnelen selv: ingen .env-fil og ingen ekstra beholder."),
                    .init(value: "proxy", label: "VPN via egen proxy (Gluetun o.l.)",
                          hint: "En HTTP-proxy du kjører selv, f.eks. Gluetun med profilen «vpn»."),
                    .init(value: "node", label: "Skjold-node",
                          hint: "Skjold Backup på et annet sted over Tailscale, f.eks. hytta i Sverige."),
                ]) { pickKind($0) }
            }
            guide
            WebFieldGroup(label: "Navn") {
                WebTextField(label: "Navn", text: $name, prompt: Self.suggested[kind], width: nil)
            }
            switch kind {
            case "wireguard":
                WebFieldGroup(label: "WireGuard-filen fra Proton",
                              hint: "Hele .conf-filen: [Interface] med PrivateKey, Address og DNS, og [Peer] med PublicKey og Endpoint.") {
                    MSCWgConfField(text: $conf, invalid: err != nil)
                }
            case "proxy":
                WebFieldGroup(label: "Adressen til proxyen",
                              hint: "Gluetuns HTTP-proxy (HTTPPROXY=on), port 8888. Bare http:// eller https://, uten brukernavn og passord i adressen.") {
                    WebTextField(label: "Adresse", text: $url, prompt: Self.proxyDefault, invalid: has("dresse"), width: nil, mono: true)
                }
                WebFieldGroup(label: "Brukernavn (valgfritt)", hint: "Bare hvis du har satt HTTPPROXY_USER i Gluetun.") {
                    WebTextField(label: "Brukernavn", text: $username, invalid: has("rukernavn"), width: nil, mono: true)
                }
                WebFieldGroup(label: "Passord (valgfritt)", hint: "HTTPPROXY_PASSWORD i Gluetun. Lagres på serveren og vises aldri igjen.") {
                    WebTextField(label: "Passord", text: $password, secure: true, invalid: has("assord"), width: nil, mono: true)
                }
            default:
                WebFieldGroup(label: "Adresse over Tailscale", hint: "Skjold Backup på noden, port 8091 (maskin-til-maskin-porten).") {
                    WebTextField(label: "Adresse", text: $url, prompt: "http://hytta.tailnet-navn.ts.net:8091", invalid: has("dresse"), width: nil, mono: true)
                }
                WebFieldGroup(label: "Token", hint: "Det delte tokenet fra Skjold Backup på noden.") {
                    WebTextField(label: "Token", text: $token, secure: true, invalid: has("oken"), width: nil, mono: true)
                }
            }
            if let err { MSCNote(err, tone: .red) }
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.webGhost)
            Button(saving ? "Lagrer …" : "Legg til") { save() }
                .buttonStyle(.webPrimary)
                .disabled(!ready || saving)
        }
    }

    @ViewBuilder
    private var guide: some View {
        switch kind {
        case "wireguard":
            MSCProtonGuide()
        case "proxy":
            MSCNote {
                Text("Proton VPN med Gluetun (alternativ):").font(.web(WebUI.fsSmall, .semibold)).foregroundStyle(WebUI.text)
                MSCSteps(steps: [
                    "Hent en WireGuard-nøkkel hos Proton: account.proton.me › Nedlastinger › WireGuard. Velg en server i Danmark.",
                    "Sett nøkkelen i Gluetun: WIREGUARD_PRIVATE_KEY i .env (Docker Compose) eller i Unraid-malen «Skjold VPN».",
                    "Start profilen vpn: docker compose --profile vpn up -d.",
                    "Legg til utgangen her med adressen til proxyen, og trykk «Test forbindelse». Den første VPN-utgangen brukes for DR og de regionale danske kanalene.",
                ])
                Text("Enklere: velg «Proton VPN / WireGuard (innebygd)» og lim inn filen. DR tilbyr kanalene til seere i Danmark. Bruk via VPN bryter DRs vilkår, og DR kan sperre kjente VPN-adresser. Se docs/DIREKTE-TV.md.")
            }
        default:
            MSCNote("På noden: Skjold Backup › Innstillinger › «Videresending for Skjold Media» › slå på, og kopier adressen og tokenet. Den første noden brukes for SVT-kanalene.")
        }
    }

    private func has(_ word: String) -> Bool { err?.contains(word) == true }

    /// Forslag til navn og adresse som passer typen (eieren kan endre dem).
    private func pickKind(_ k: String) {
        kind = k
        err = nil
        if name.trimmingCharacters(in: .whitespaces).isEmpty || Self.suggested.values.contains(name) { name = Self.suggested[k] ?? name }
        if k == "proxy" && url.trimmingCharacters(in: .whitespaces).isEmpty { url = Self.proxyDefault }
        if k != "proxy" && url == Self.proxyDefault { url = "" }
    }

    private func save() {
        saving = true
        err = nil
        let n = name.trimmingCharacters(in: .whitespaces)
        var body: [String: MSCJSON] = ["kind": .string(kind), "name": .string(n)]
        switch kind {
        case "wireguard":
            body["conf"] = .string(conf)
        case "proxy":
            body["url"] = .string(url.trimmingCharacters(in: .whitespaces))
            let u = username.trimmingCharacters(in: .whitespaces)
            if !u.isEmpty { body["username"] = .string(u) }
            if !password.isEmpty { body["password"] = .string(password) }
        default:
            body["url"] = .string(url.trimmingCharacters(in: .whitespaces))
            body["token"] = .string(token.trimmingCharacters(in: .whitespaces))
        }
        let chosen = kind
        Task {
            defer { saving = false }
            do {
                onAdded(try await model.api.mscLiveAddRelay(body), chosen)
            } catch {
                err = error.localizedDescription
            }
        }
    }
}
#endif
