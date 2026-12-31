import AppKit
import AuthenticationServices
import DriveKjerne
import SwiftUI

/// Hovedvinduet: innlogging, eller status og knappene når du er logget inn.
struct Hovedvindu: View {
    @EnvironmentObject var m: AppModell
    @Environment(\.accessibilityReduceMotion) private var redusert

    var body: some View {
        ZStack {
            Glod(varm: !m.innlogget)
            // Innlogging og status toner over i hverandre (340 ms), med et lite løft på den som kommer.
            if m.innlogget {
                Statusvisning()
                    .disabled(!m.nyheter.isEmpty)
                    .transition(overgang)
            } else {
                Innloggingsvisning()
                    .transition(overgang)
            }
            // «Nytt i Skjold Drive» (Nyheter.swift): over statusen, aldri over innloggingen.
            if m.innlogget && !m.nyheter.isEmpty {
                Color.black.opacity(0.55)
                    .ignoresSafeArea()
                    .onTapGesture { m.nyheterFerdig() }
                    .transition(.opacity)
                NyheterArk(nyheter: m.nyheter) { m.nyheterFerdig() }
                    .padding(14)
                    .transition(redusert ? .opacity : .opacity.combined(with: .scale(scale: 0.96)))
            }
        }
        .animation(redusert ? Bevegelse.toning : Bevegelse.side, value: m.innlogget)
        .animation(redusert ? Bevegelse.toning : Bevegelse.inn, value: m.nyheter)
        .task {
            // Etter en oppdatering: nyhetene som ikke er sett, én gang (litt etter at vinduet er tegnet).
            try? await Task.sleep(for: .milliseconds(500))
            m.visNyheter()
        }
        // Feillinjen glir inn i stedet for å skyve feltene på plass med et rykk.
        .animation(redusert ? Bevegelse.toning : Bevegelse.inn, value: m.feil)
        .frame(width: 460, height: 600)
        .preferredColorScheme(.dark)
    }

    private var overgang: AnyTransition {
        redusert ? AnyTransition.opacity : AnyTransition.opacity.combined(with: AnyTransition.offset(y: 8))
    }
}

// MARK: - Innlogging

struct Innloggingsvisning: View {
    @EnvironmentObject var m: AppModell
    @Environment(\.webAuthenticationSession) private var nettInnlogging
    @State private var server = ""
    @State private var bruker = ""
    @State private var passord = ""
    @State private var avansert = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Logo(storrelse: 40)
            Spacer()
            Text("Skjold Drive\ni Finder")
                .font(.sora(40, .semibold))
                .foregroundStyle(Tema.tekst)
                .lineSpacing(-4)
            Text("Logg inn, så ligger filene dine under Steder i Finder. Du kan åpne og lagre rett i dem fra alle programmer.")
                .font(.sora(13))
                .foregroundStyle(Tema.dempet)
                .padding(.top, 10)
                .fixedSize(horizontal: false, vertical: true)

            VStack(spacing: 10) {
                Felt(ikon: "server.rack", tittel: "Serveradresse (drive.eksempel.no)", tekst: $server, feil: m.feil != nil && server.isEmpty)
                Felt(ikon: "person", tittel: "Brukernavn eller e-post", tekst: $bruker)
                Felt(ikon: "key", tittel: "Passord", tekst: $passord, hemmelig: true)
                if let f = m.feil { Feillinje(tekst: f).transition(.opacity) }

                Button {
                    Task { await m.loggInn(server: server, bruker: bruker, passord: passord) }
                } label: {
                    if m.arbeider { ProgressView().controlSize(.small) } else { Text("Logg inn") }
                }
                .buttonStyle(Kapselknapp(aktiv: !m.arbeider))
                .keyboardShortcut(.defaultAction)
                .disabled(m.arbeider)
                .padding(.top, 6)

                Button {
                    Task { await loggInnMedSkjold() }
                } label: {
                    Label("Logg inn med Skjold", systemImage: "shield.lefthalf.filled")
                        .frame(maxWidth: .infinity)
                }
                .skjoldGlassKnapp()
                .disabled(m.arbeider)

                Text("Glemt passordet? Spør administratoren av serveren.")
                    .font(.sora(11))
                    .foregroundStyle(Tema.svak)
                    .padding(.top, 4)
            }
            .padding(.top, 22)
        }
        .padding(28)
    }

    private func loggInnMedSkjold() async {
        guard let start = await m.skjoldStart(server: server) else { return }
        let (api, pkce, url) = start
        do {
            let svar = try await nettInnlogging.authenticate(using: url, callbackURLScheme: Pkce.skjema)
            await m.skjoldFerdig(api, pkce, svar: svar)
        } catch {
            if (error as? ASWebAuthenticationSessionError)?.code != .canceledLogin {
                m.feil = error.localizedDescription
            }
        }
    }
}

// MARK: - Logget inn

struct Statusvisning: View {
    @EnvironmentObject var m: AppModell

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Logo(storrelse: 36)
                Spacer()
                Statusbrikke(status: m.status)
            }
            Spacer()
            Text(m.bruker?.name ?? m.konto?.navn ?? "Skjold Drive")
                .font(.sora(34, .semibold))
                .foregroundStyle(Tema.tekst)
                .lineLimit(2)
            Text(m.konto?.server ?? "")
                .font(.plexMono(12))
                .foregroundStyle(Tema.dempet)
                .padding(.top, 6)
                .textSelection(.enabled)

            VStack(alignment: .leading, spacing: 14) {
                if let l = m.lagring { Lagringsmaler(brukt: l.brukt, grense: l.grense) }
                Text("Åpne Skjold Drive under Steder i Finder. Dra inn filer og mapper for å laste dem opp, eller velg Skjold Drive når du lagrer. Filer lastes ned når du åpner dem.")
                    .font(.sora(12))
                    .foregroundStyle(Tema.dempet)
                    .fixedSize(horizontal: false, vertical: true)
                Toggle(isOn: Binding(get: { m.startVedInnlogging }, set: { m.settStartVedInnlogging($0) })) {
                    Text("Start når du logger inn på Macen").font(.sora(13)).foregroundStyle(Tema.tekst)
                }
                .toggleStyle(.switch)
                .tint(Tema.gull)
                HStack {
                    Button { m.visNyheter(alle: true) } label: {
                        Label("Hva er nytt", systemImage: "sparkles")
                    }
                    Spacer()
                    Button { m.oppdater() } label: {
                        Label("Oppdater i TestFlight", systemImage: "arrow.down.circle")
                    }
                    .help("\(m.versjon) · Velg Skjold Drive i TestFlight og trykk Oppdater hvis en ny versjon er klar.")
                }
                .font(.sora(12, .semibold))
                .foregroundStyle(Tema.gullLys)
                .buttonStyle(.plain)
            }
            .padding(18)
            .skjoldGlass(18)
            .padding(.top, 22)

            if let f = m.feil { Feillinje(tekst: f).padding(.top, 10).transition(.opacity) }

            VStack(spacing: 10) {
                Button("Vis i Finder") { m.visIFinder() }
                    .buttonStyle(Kapselknapp())
                    .keyboardShortcut(.defaultAction)
                HStack(spacing: 10) {
                    Button { m.synkNa() } label: { Label("Synk nå", systemImage: "arrow.triangle.2.circlepath").frame(maxWidth: .infinity) }
                        .skjoldGlassKnapp()
                    Button { m.apnePaNett() } label: { Label("Åpne på nett", systemImage: "safari").frame(maxWidth: .infinity) }
                        .skjoldGlassKnapp()
                    Button(role: .destructive) { Task { await m.loggUt() } } label: {
                        Label("Logg ut", systemImage: "rectangle.portrait.and.arrow.right").frame(maxWidth: .infinity)
                    }
                    .skjoldGlassKnapp()
                }
            }
            .padding(.top, 18)
        }
        .padding(28)
    }
}

struct Statusbrikke: View {
    let status: AppModell.Status

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(status.ok ? Tema.gronn : (status == .kobler ? Tema.gull : Tema.rod)).frame(width: 7, height: 7)
            Text(status.tekst).font(.plexMono(11, .medium)).foregroundStyle(Tema.tekst)
        }
        .padding(.horizontal, 12)
        .frame(height: 28)
        .skjoldGlass(14)
        .help(hjelp)
    }

    private var hjelp: String {
        if case .frakoblet(let m) = status { return m }
        return status.tekst
    }
}

struct Lagringsmaler: View {
    let brukt: Int64
    let grense: Int64?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Lagring").font(.sora(12, .semibold)).foregroundStyle(Tema.tekst)
                Spacer()
                Text(grense.map { "\(tekst(brukt)) av \(tekst($0))" } ?? "\(tekst(brukt)) brukt")
                    .font(.plexMono(11))
                    .foregroundStyle(Tema.dempet)
            }
            if let g = grense, g > 0 {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.08))
                        Capsule()
                            .fill(LinearGradient(colors: [Tema.gull, Tema.gullLys], startPoint: .leading, endPoint: .trailing))
                            .frame(width: geo.size.width * min(1, CGFloat(brukt) / CGFloat(g)))
                    }
                }
                .frame(height: 6)
                .animation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.34), value: brukt)
            }
        }
    }

    private func tekst(_ b: Int64) -> String {
        ByteCountFormatter.string(fromByteCount: b, countStyle: .file)
    }
}

// MARK: - Menylinjen

struct Menyinnhold: View {
    @EnvironmentObject var m: AppModell
    @Environment(\.openWindow) private var apneVindu

    var body: some View {
        if m.innlogget {
            Text("\(m.bruker?.name ?? m.konto?.navn ?? "Skjold Drive") · \(m.status.tekst)")
            Divider()
            Button("Vis i Finder") { m.visIFinder() }
            Button("Synk nå") { m.synkNa() }
            Button("Åpne på nett") { m.apnePaNett() }
            Button("Hva er nytt …") {
                m.visNyheter(alle: true)
                apneVindu(id: "hoved")
                NSApplication.shared.activate(ignoringOtherApps: true)
            }
        } else {
            Text("Ikke logget inn")
        }
        Divider()
        Button("Skjold Drive …") {
            apneVindu(id: "hoved")
            NSApplication.shared.activate(ignoringOtherApps: true)
        }
        Divider()
        Text(m.versjon)
        Button("Oppdater i TestFlight …") { m.oppdater() }
        Divider()
        Button("Avslutt") { NSApplication.shared.terminate(nil) }
            .keyboardShortcut("q")
    }
}
