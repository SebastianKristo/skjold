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
            if m.innlogget { Glod(varm: false) }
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
    @State private var viaSkjold = false
    @State private var hjelp = false

    private var opptatt: Bool { m.arbeider || viaSkjold }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                DriveMappe()
                    .padding(.top, 24)
                Text("Skjold Drive")
                    .font(.sora(27, .semibold))
                    .padding(.top, 13)
                Text("Logg inn for å åpne filene dine i Finder.")
                    .font(.sora(13))
                    .foregroundStyle(.white.opacity(0.72))
                    .padding(.top, 5)

                VStack(spacing: 14) {
                    Felt(ikon: "server.rack", tittel: "Serveradresse", hint: "drive.eksempel.no", tekst: $server)
                    Felt(ikon: "person", tittel: "Brukernavn eller e-post", hint: "navn@eksempel.no", tekst: $bruker)
                    Felt(ikon: "lock", tittel: "Passord", hint: "Skriv inn passord", tekst: $passord, hemmelig: true)
                }
                .padding(.top, 22)
                .disabled(opptatt)
                .onChange(of: server) { _, _ in m.feil = nil }

                if let f = m.feil {
                    Feillinje(tekst: f).padding(.top, 10).transition(.opacity)
                }

                Button {
                    guard !opptatt else { return }
                    Task { await m.loggInn(server: server, bruker: bruker, passord: passord) }
                } label: {
                    if m.arbeider && !viaSkjold {
                        ProgressView().controlSize(.small).environment(\.colorScheme, .light)
                    } else {
                        HStack(spacing: 8) {
                            Text("Logg inn")
                            Image(systemName: "arrow.right")
                        }
                    }
                }
                .buttonStyle(Innloggingsknapp(primær: true))
                .keyboardShortcut(.defaultAction)
                .disabled(opptatt)
                .padding(.top, 20)

                HStack(spacing: 12) {
                    Rectangle().frame(height: 1).foregroundStyle(Tema.kant)
                    Text("eller").font(.sora(11)).foregroundStyle(Tema.dempet)
                    Rectangle().frame(height: 1).foregroundStyle(Tema.kant)
                }
                .padding(.vertical, 11)

                Button {
                    viaSkjold = true
                    Task {
                        defer { viaSkjold = false }
                        await loggInnMedSkjold()
                    }
                } label: {
                    if viaSkjold { ProgressView().controlSize(.small) }
                    else { Label("Logg inn med Skjold", systemImage: "shield.lefthalf.filled") }
                }
                .buttonStyle(Innloggingsknapp(primær: false))
                .disabled(opptatt)

                Button("Trenger du hjelp?") { hjelp = true }
                    .font(.sora(12))
                    .foregroundStyle(.white.opacity(0.72))
                    .buttonStyle(.plain)
                    .padding(.top, 15)
                    .popover(isPresented: $hjelp) {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Hjelp med innlogging").font(.headline)
                            Text("Bruk adressen du åpner Drive med i nettleseren. Begge innloggingsmåtene trenger serveradressen.")
                            Text("Har du glemt passordet? Kontakt den som administrerer serveren din.")
                        }.padding(18).frame(width: 290).fixedSize(horizontal: false, vertical: true)
                    }
            }
            .foregroundStyle(Tema.tekst)
            .padding(.horizontal, 42)
            .padding(.bottom, 16)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollIndicators(.hidden)
        .background {
            RadialGradient(colors: [Color(red: 0.22, green: 0.18, blue: 0.14),
                                    Color(red: 0.095, green: 0.092, blue: 0.105),
                                    Color(red: 0.065, green: 0.065, blue: 0.075)],
                           center: .top, startRadius: 0, endRadius: 320).ignoresSafeArea()
        }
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
