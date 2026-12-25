import SwiftUI

/* ---------------- Skjold Torden: oppsett og innlogging ---------------- */
// Skjermene følger Studio-fasiten (Skjold-OS/Studio/Innlogging.html): et rolig mørkt ark, værscenen øverst, tittel,
// felt og kapselknapper. «Velg innlogging» har Logg inn med Skjold, Finn eller bytt server og Fortsett lokalt.
// «Velkommen tilbake» er innloggingen på en kjent server. «Opprett konto» er oppsettet av en ny server
// («Sett opp med Skjold» med kode mot Skjold Cloud, eller konto med passord). Funksjonene er de samme som før.

/// Illustrasjonen for Torden i fasiten: sol med stråler og en sky som driver, på scenefargen.
struct StudioVaerscene: View {
    @Environment(\.accessibilityReduceMotion) private var reduser
    @State private var driver = false

    var body: some View {
        ZStack {
            Color(hex: 0x215892)
            StudioSol().fill(Color(hex: 0xFFDB79))
            StudioSky().fill(Color.white).offset(x: driver ? 7 : -7)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 132)
        .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
        .onAppear {
            guard !reduser else { return }
            withAnimation(.easeInOut(duration: 6).repeatForever(autoreverses: true)) { driver = true }
        }
        .accessibilityHidden(true)
    }
}

// Fasiten tegner scenen i 320 × 110.
private struct StudioSol: Shape {
    func path(in r: CGRect) -> Path {
        let u: CGFloat = r.height / 110
        let c = CGPoint(x: r.midX - 21 * u, y: 42 * u)
        var p = Path(ellipseIn: CGRect(x: c.x - 21 * u, y: c.y - 21 * u, width: 42 * u, height: 42 * u))
        var straler = Path()
        for i in 0..<12 {
            let a = CGFloat(i) * CGFloat.pi / 6
            straler.move(to: CGPoint(x: c.x + sin(a) * 26 * u, y: c.y - cos(a) * 26 * u))
            straler.addLine(to: CGPoint(x: c.x + sin(a) * 30 * u, y: c.y - cos(a) * 30 * u))
        }
        p.addPath(straler.strokedPath(StrokeStyle(lineWidth: 3 * u, lineCap: .round)))
        return p
    }
}

private struct StudioSky: Shape {
    func path(in r: CGRect) -> Path {
        let u: CGFloat = r.height / 110
        let dx: CGFloat = r.midX - 160 * u
        let deler: [(CGFloat, CGFloat, CGFloat)] = [(157, 65, 16), (176, 56, 22), (199, 63, 17)]
        var p = Path()
        for (x, y, radius) in deler {
            p.addEllipse(in: CGRect(x: dx + (x - radius) * u, y: (y - radius) * u, width: 2 * radius * u, height: 2 * radius * u))
        }
        p.addRoundedRect(in: CGRect(x: dx + 155 * u, y: 62 * u, width: 46 * u, height: 19 * u), cornerSize: CGSize(width: 6 * u, height: 6 * u))
        return p
    }
}

struct InnloggingBakgrunn: View {
    var varm: Bool
    @Environment(\.accessibilityReduceMotion) private var reduser
    @State private var puster = false

    var body: some View {
        ZStack(alignment: .top) {
            T.bunn
            GeometryReader { g in
                ZStack {
                    RadialGradient(colors: [Color(hex: 0x4B4BD6).opacity(0.55), .clear], center: .topLeading, startRadius: 0,
                                   endRadius: max(g.size.width * 0.8, 280))
                    RadialGradient(colors: [T.gull.opacity(varm ? 0.55 : 0.38), .clear], center: .topTrailing, startRadius: 0,
                                   endRadius: max(g.size.width * (varm ? 0.8 : 0.65), 260))
                }
                .frame(height: min(g.size.height * 0.6, 520))
                .opacity(puster ? 1 : 0.7)
                .scaleEffect(puster ? 1.04 : 1, anchor: .top)
            }
        }
        .ignoresSafeArea()
        .onAppear {
            guard !reduser else { return }
            withAnimation(.easeInOut(duration: 4).repeatForever(autoreverses: true)) { puster = true }
        }
        .accessibilityHidden(true)
    }
}

struct InnloggingView: View {
    @Environment(TordenStore.self) private var store

    @State private var adresse = (Konto.adresse.isEmpty ? Konto.forrigeAdresse : Konto.adresse).replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: "")
    @State private var protokoll: Protokoll = .auto
    @State private var port = ""
    @State private var avansert = false
    @State private var navn = ""
    @State private var brukernavn = ""
    @State private var passord = ""
    @State private var feil: String?
    @State private var jobber = false
    @State private var visEksempel = false
    @State private var skjoldJobber = false
    @State private var medPassord = false
    @State private var kode: OppsettKode?
    @State private var kobler = false
    @State private var sjekkJobb: Task<Void, Never>?
    @Environment(\.openURL) private var openURL
    @FocusState private var fokus: Felt?

    enum Felt: Hashable { case adresse, port, navn, brukernavn, passord }

    // Fargene på arket i Studio-fasiten (mørkt). Appen er alltid mørk på Apple-plattformene.
    private static let ark = Color(hex: 0x18191E)
    private static let flate = Color(hex: 0x2B2C32)
    private static let hoved = Color(hex: 0xFAFAFA)
    private static let blekk = Color(hex: 0x141419)

    private var steg: Oppstartstilstand { store.tilstand }

    /// Serveren kan settes opp med Skjold: allerede koblet (nøkkel), eller ny og klar for kobling med kode.
    private var kanSkjoldOppsett: Bool { store.oppstart?.skjold == true || store.oppstart?.skjoldOppsett == true }
    /// Oppsettet viser Skjold-valget (eller koden) i stedet for passordskjemaet.
    private var skjoldModus: Bool { steg == .oppsett && kanSkjoldOppsett && !medPassord }

    var body: some View {
        ZStack {
            Self.ark.ignoresSafeArea()
            GeometryReader { vindu in
                let delt = UIDevice.current.userInterfaceIdiom == .pad && vindu.size.width >= 800
                let oppsett = delt ? AnyLayout(HStackLayout(spacing: 40)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 18))
                ScrollView {
                    oppsett {
                        VStack(alignment: .leading, spacing: 18) {
                            HStack(spacing: 10) {
                                if steg != .server {
                                    GlassRund(symbol: "chevron.left", storrelse: 44, etikett: "Tilbake til serveradressen") {
                                        Task { await store.byttServer() }
                                    }
                                    .disabled(skjoldJobber)
                                }
                                Spacer()
                            }

                            StudioVaerscene()

                            Text(tittel)
                                .font(S.sora(28, .semibold, .title))
                                .foregroundStyle(.white)
                                .fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                            Text(undertekst)
                                .font(S.sora(16))
                                .foregroundStyle(T.dempet)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .leading, spacing: 18) {
                            if steg != .server { serverBrikke }
                            skjema
                            utenInnlogging
                            Text("Data fra MET Norway (CC BY 4.0)")
                                .font(S.sora(12)).foregroundStyle(T.svak)
                                .padding(.top, 6)
                        }
                        .padding(delt ? 20 : 0)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(maxWidth: delt ? 1080 : 480)
                    .padding(.horizontal, delt ? 32 : 26)
                    .padding(.vertical, delt ? 36 : 24)
                    .frame(maxWidth: .infinity, minHeight: delt ? vindu.size.height : nil)
                }
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .preferredColorScheme(.dark)
        .onAppear { if let m = store.melding { feil = m } }
        .onDisappear { sjekkJobb?.cancel() }
        .onChange(of: steg) { _, _ in stoppKobling() }
    }

    /// Innloggingen er et valg: uten den henter appen været selv, og stedene lagres på enheten.
    private var utenInnlogging: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                stoppKobling()
                Task { await store.brukUtenInnlogging() }
            } label: {
                Text("Fortsett lokalt").font(S.sora(15, .semibold)).foregroundStyle(.white)
                    .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(skjoldJobber)
            Text("Uten innlogging henter Torden været rett fra MET Norway, og stedene lagres bare på denne enheten. Logg inn for å synke stedene og bruke Glimt.")
                .font(S.sora(12)).foregroundStyle(T.dempet)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 4)
    }

    private var tittel: String {
        switch steg {
        case .oppsett where kobler: return "Sett opp med Skjold"
        case .oppsett where !skjoldModus: return "Opprett konto"
        case .oppsett: return "Sett opp Skjold Torden"
        case .innlogging: return "Velkommen tilbake"
        default: return "Velg innlogging"
        }
    }

    private var undertekst: String {
        switch steg {
        case .oppsett where kobler: return "Godkjenn serveren med Skjold-kontoen din. Du blir administrator her."
        case .oppsett where skjoldModus: return "Serveren er ny. Koble den til Skjold-kontoen din. Ingen nøkkel å lime inn."
        case .oppsett: return "Lag administratoren først. Andre brukere legger du til etterpå."
        case .innlogging: return "Været for stedene dine, fra din egen server."
        default: return "Finn Torden-serveren med Skjold-kontoen din, eller koble til med en egen serveradresse."
        }
    }

    private var serverBrikke: some View {
        HStack(spacing: 8) {
            Circle().fill(T.gronn).frame(width: 8, height: 8)
            Text(Konto.adresse.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: ""))
                .font(S.mono(13)).foregroundStyle(.white).lineLimit(1)
        }
        .padding(.horizontal, 14).frame(minHeight: 34)
        .background(Self.flate, in: Capsule())
        .accessibilityLabel("Server: \(Konto.adresse)")
    }

    @ViewBuilder
    private var skjema: some View {
        VStack(spacing: 12) {
            switch steg {
            case .oppsett where skjoldModus:
                if kobler { kodePanel } else {
                    skjoldKnapp
                    kantKnapp("Opprett konto med passord") { medPassord = true; feil = nil }
                    Text("Med Skjold blir du administrator med Skjold-kontoen din, og «Logg inn med Skjold» settes opp av seg selv.")
                        .font(S.sora(13)).foregroundStyle(T.svak)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            case .oppsett:
                felt("person", "Ditt navn", $navn, .navn)
                felt("at", "Brukernavn", $brukernavn, .brukernavn)
                felt("lock", "Passord (minst 8 tegn)", $passord, .passord, hemmelig: true)
            case .innlogging:
                if store.oppstart?.skjold == true {
                    skjoldKnapp
                    Text("Eller med brukernavn og passord").font(S.sora(13, .semibold)).foregroundStyle(T.dempet)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                felt("person", "Brukernavn", $brukernavn, .brukernavn)
                felt("lock", "Passord", $passord, .passord, hemmelig: true)
            default:
                skjoldKnapp
                Text("Finn eller bytt server").font(S.sora(13, .semibold)).foregroundStyle(T.dempet)
                    .frame(maxWidth: .infinity, alignment: .leading)
                felt("server.rack", "Serveradresse", $adresse, .adresse)
                DisclosureGroup(isExpanded: $avansert) {
                    VStack(alignment: .leading, spacing: 10) {
                        Picker("Protokoll", selection: $protokoll) {
                            ForEach(Protokoll.allCases) { Text($0.rawValue).tag($0) }
                        }
                        .pickerStyle(.segmented)
                        felt("number", "Port (valgfri)", $port, .port)
                        Text("Auto prøver HTTPS, så HTTP, så port 8282.").font(S.sora(12)).foregroundStyle(T.svak)
                    }
                    .padding(.top, 10)
                } label: {
                    Text("Avanserte valg").font(S.sora(14)).foregroundStyle(T.dempet)
                }
                .tint(T.dempet)
            }

            if let feil {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "info.circle")
                    Text(feil).frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(S.sora(14))
                .foregroundStyle(T.rod)
                .accessibilityElement(children: .combine)
            }

            if !skjoldModus {
                Button(action: fortsett) {
                    HStack(spacing: 10) {
                        if jobber { ProgressView().tint(fortsettErHoved ? Self.blekk : .white) }
                        Text(knappTekst)
                    }
                    .font(S.sora(16, .semibold))
                    .foregroundStyle(fortsettErHoved ? Self.blekk : .white)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(fortsettErHoved ? Self.hoved : Self.flate, in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .disabled(jobber || skjoldJobber || !kanFortsette)
                .opacity(kanFortsette ? 1 : 0.55)
                .keyboardShortcut(.defaultAction)
            }

            if steg == .innlogging {
                Text("Glemt passordet? Spør administratoren av serveren.")
                    .font(S.sora(13)).foregroundStyle(T.svak)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if steg == .oppsett, kanSkjoldOppsett, medPassord {
                Button("Sett opp med Skjold i stedet") { medPassord = false; feil = nil }
                    .font(S.sora(15, .semibold)).foregroundStyle(.white).buttonStyle(.plain)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
        }
        .padding(.top, 8)
    }

    @ViewBuilder private var skjoldKnapp: some View {
        Button { skjoldTrykk() } label: {
            HStack(spacing: 10) {
                if skjoldJobber { ProgressView().tint(Self.blekk) } else { SkjoldMerke(hoyde: 16, farge: Self.blekk) }
                Text(steg == .oppsett ? "Sett opp med Skjold" : "Logg inn med Skjold")
            }
            .font(S.sora(16, .semibold))
            .foregroundStyle(Self.blekk)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(Self.hoved, in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(skjoldJobber || jobber)
        if steg != .oppsett {
            Menu {
                    Button("Passkey") { startSkjoldInnlogging(finn: steg == .server, metode: "passkey") }
                    Button("QR-kode") { startSkjoldInnlogging(finn: steg == .server, metode: "qr") }
                    Button("Passord") { startSkjoldInnlogging(finn: steg == .server, metode: "passord") }
                    Button("Glemt Skjold-passordet?") { startSkjoldInnlogging(finn: steg == .server, metode: "reset") }
                } label: {
                    Label("Flere måter å logge inn med Skjold", systemImage: "ellipsis.circle")
                        .font(S.sora(15, .semibold)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            .disabled(skjoldJobber || jobber)
            .sheet(isPresented: $visEksempel) { EksempelVaer() }
        }
    }

    /// Koden og veien videre mens serveren kobles til Skjold Cloud.
    private var kodePanel: some View {
        VStack(spacing: 12) {
            Group {
                if kode?.tilstand == "koblet" {
                    Text("Koblet").font(S.sora(24, .semibold)).foregroundStyle(T.gronn)
                } else if let k = kode?.kode, !k.isEmpty {
                    Text(k).font(S.mono(34, .semibold)).tracking(4).foregroundStyle(.white)
                        .textSelection(.enabled)
                        .accessibilityLabel("Koden er \(k.map(String.init).joined(separator: " "))")
                } else {
                    ProgressView().tint(.white)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 92)
            .background(Self.flate, in: RoundedRectangle(cornerRadius: 20, style: .continuous))

            if kode?.tilstand == "pending", let side = kode?.godkjenningsside {
                Button { openURL(side) } label: {
                    HStack(spacing: 10) {
                        SkjoldMerke(hoyde: 15, farge: Self.blekk)
                        Text("Godkjenn i Skjold Cloud")
                    }
                    .font(S.sora(16, .semibold))
                    .foregroundStyle(Self.blekk)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(Self.hoved, in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                Text("Åpne \(side.host ?? "Skjold Cloud")/koble og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.")
                    .font(S.sora(13)).foregroundStyle(T.svak)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 10) {
                ProgressView().controlSize(.small).tint(.white)
                Text(kode?.tilstand == "koblet" ? "Koblet. Fortsetter med «Logg inn med Skjold» …" : "Venter på godkjenning …")
                    .font(S.sora(14)).foregroundStyle(T.dempet)
                Spacer()
            }
            if kode?.tilstand != "koblet" {
                kantKnapp("Avbryt") {
                    stoppKobling()
                    Task { await store.avbrytSkjoldOppsett() }
                }
            }
        }
    }

    private func kantKnapp(_ tittel: String, _ handling: @escaping () -> Void) -> some View {
        Button(action: handling) {
            Text(tittel)
                .font(S.sora(16, .semibold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 56)
                .background(Self.flate, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    /// «Sett opp med Skjold» / «Logg inn med Skjold». En ny server uten kobling kobles til med kode først.
    private func skjoldTrykk() {
        guard !skjoldJobber, !jobber else { return }
        if steg == .oppsett, store.oppstart?.skjold != true, store.oppstart?.skjoldOppsett == true {
            startKobling()
        } else {
            startSkjoldInnlogging(finn: steg == .server)
        }
    }

    private func startSkjoldInnlogging(finn: Bool, metode: String = "valg") {
        guard !skjoldJobber else { return }
        skjoldJobber = true
        feil = nil
        fokus = nil
        Task {
            defer { skjoldJobber = false }
            let innlogging = SkjoldInnlogging()
            do {
                if finn {
                    let funnet = try await innlogging.finnServer(metode: metode)
                    if let m = await store.koble(funnet, protokoll: .https, port: "") { throw TordenFeil(melding: m) }
                    if store.tilstand == .klar { return }
                }
                try await innlogging.loggInn(store, metode: finn ? "" : metode)
            } catch is CancellationError {
                // Innlogging er valgfri; brukeren er tilbake der hen var.
            } catch {
                feil = (error as? TordenFeil)?.melding ?? "Innloggingen med Skjold feilet. Prøv igjen."
            }
        }
    }

    private func startKobling() {
        guard !kobler else { return }
        feil = nil
        kobler = true
        kode = nil
        Task {
            do {
                let k = try await store.startSkjoldOppsett()
                kode = k
                if let side = k.godkjenningsside { openURL(side) }
                sjekkJobb?.cancel()
                sjekkJobb = Task { await sjekkLopende() }
            } catch {
                let f = error as? TordenFeil
                kobler = false
                if f?.status == 409 { await store.start(); return }
                feil = f?.melding ?? "Fikk ingen kode fra Skjold Cloud."
            }
        }
    }

    /// Spør serveren hvert par sekunder til Skjold Cloud har godkjent koden.
    private func sjekkLopende() async {
        while !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(2500))
            if Task.isCancelled { return }
            let k: OppsettKode
            do { k = try await store.sjekkSkjoldOppsett() } catch {
                if (error as? TordenFeil)?.status == 409 { stoppKobling(); await store.start(); return }
                continue
            }
            kode = k
            switch k.tilstand {
            case "pending": continue
            case "koblet":
                guard k.klar == true else { continue }
                await store.oppdaterOppstart()
                kobler = false
                startSkjoldInnlogging(finn: false)
                return
            case "expired": avbrytMed("Koden gikk ut før den ble godkjent. Prøv igjen.")
            case "denied": avbrytMed("Koblingen ble avvist i Skjold Cloud.")
            case "error": avbrytMed(k.feil?.isEmpty == false ? k.feil! : "Skjold Cloud avviste koden.")
            default: avbrytMed("Koden er borte. Prøv igjen.")
            }
            return
        }
    }

    private func avbrytMed(_ tekst: String) {
        kobler = false
        kode = nil
        feil = tekst
    }

    private func stoppKobling() {
        sjekkJobb?.cancel()
        sjekkJobb = nil
        kobler = false
        kode = nil
    }

    private var knappTekst: String {
        switch steg { case .oppsett: return "Opprett konto"; case .innlogging: return "Logg inn"; default: return "Koble til" }
    }

    /// Der «Logg inn med Skjold» står øverst, er knappen under valg nummer to.
    private var fortsettErHoved: Bool { steg == .oppsett || (steg == .innlogging && store.oppstart?.skjold != true) }

    private var kanFortsette: Bool {
        switch steg {
        case .oppsett: return !brukernavn.isEmpty && passord.count >= 8
        case .innlogging: return !brukernavn.isEmpty && !passord.isEmpty
        default: return !adresse.trimmingCharacters(in: .whitespaces).isEmpty
        }
    }

    private func felt(_ ikon: String, _ tittel: String, _ tekst: Binding<String>, _ f: Felt, hemmelig: Bool = false) -> some View {
        HStack(spacing: 12) {
            Image(systemName: ikon).foregroundStyle(T.svak).frame(width: 22)
            Group {
                if hemmelig { SecureField(tittel, text: tekst) } else { TextField(tittel, text: tekst) }
            }
            .textFieldStyle(.plain)
            .font(S.sora(16))
            .foregroundStyle(.white)
            .focused($fokus, equals: f)
            .autocorrectionDisabled()
            #if os(iOS)
            .textInputAutocapitalization(f == .navn ? .words : .never)
            .keyboardType(f == .adresse ? .URL : f == .port ? .numberPad : .default)
            .textContentType(f == .passord ? (steg == .oppsett ? .newPassword : .password) : f == .brukernavn ? .username : nil)
            #endif
            .onSubmit(fortsett)
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 56)
        .background(Self.flate, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(feil != nil ? T.rod : Color.clear, lineWidth: 1.4)
        }
    }

    private func fortsett() {
        guard kanFortsette, !jobber, !skjoldJobber else { return }
        jobber = true
        feil = nil
        Task {
            defer { jobber = false }
            switch steg {
            case .server:
                feil = await store.koble(adresse, protokoll: protokoll, port: port)
                passord = ""
            case .innlogging:
                do { try await store.loggInn(brukernavn: brukernavn.trimmingCharacters(in: .whitespaces), passord: passord) }
                catch { feil = (error as? TordenFeil)?.melding ?? "Innloggingen feilet."; passord = "" }
            case .oppsett:
                do { try await store.settOpp(navn: navn, brukernavn: brukernavn.trimmingCharacters(in: .whitespaces), passord: passord) }
                catch { feil = (error as? TordenFeil)?.melding ?? "Oppsettet feilet." }
            default: break
            }
        }
    }
}

#if os(iOS)
private struct FjordGlass: View {
    var body: some View {
        let form = RoundedRectangle(cornerRadius: 32, style: .continuous)
        if #available(iOS 26.0, *) {
            Color.clear.glassEffect(.regular, in: form)
        } else {
            form.fill(.regularMaterial)
        }
    }
}
#endif

// Isolert fra TordenStore, plasseringstjenester og brukerens lagrede steder.
struct EksempelVaer: View {
    @Environment(\.dismiss) private var lukk
    @State private var valgt = 0
    @State private var dag = 0
    @State private var celsius = true
    @State private var favoritter: Set<Int> = [0, 1]
    private let steder = ["Oslo", "Bergen", "Tromsø", "Stavanger"]
    private let symboler = ["sun.max.fill", "cloud.rain.fill", "cloud.snow.fill", "cloud.sun.fill"]
    private let grader = [10, 8, -3, 9]

    private func temperatur(_ time: Int, forDag: Int? = nil) -> String {
        let c = grader[valgt] + [0, 1, -2, 3, 2][(forDag ?? dag) % 5] + [0, 1, 2, 3, 1, 0][time % 6]
        return celsius ? "\(c)°C" : "\(c * 9 / 5 + 32)°F"
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(spacing: 12) {
                        Picker("Sted", selection: $valgt) {
                            ForEach(steder.indices, id: \.self) { i in Text(steder[i]).tag(i) }
                        }
                        Image(systemName: symboler[(valgt + dag) % 4])
                            .symbolRenderingMode(.multicolor).font(.system(size: 62))
                        Text(temperatur(0)).font(.largeTitle.bold())
                        Text("Vind \(3 + dag) m/s · Luftfuktighet \(70 + valgt * 5) %")
                        Button(favoritter.contains(valgt) ? "Fjern fra favoritter" : "Legg til som favoritt") {
                            if !favoritter.insert(valgt).inserted { favoritter.remove(valgt) }
                        }.buttonStyle(.bordered)
                    }.frame(maxWidth: .infinity).padding(.vertical)
                } footer: { Text("Fiktivt vær. Ingen posisjon eller konto brukes.") }
                Section("Time for time") {
                    ScrollView(.horizontal) {
                        HStack(spacing: 24) {
                            ForEach(0..<12, id: \.self) { i in
                                VStack { Text("\(i+8).00"); Image(systemName: symboler[(valgt+dag+i/4)%4]); Text(temperatur(i)) }
                            }
                        }
                    }
                }
                Section("10 dager") {
                    ForEach(0..<10, id: \.self) { i in
                        Button { dag = i } label: {
                            HStack {
                                Text(i == 0 ? "I dag" : "Om \(i) døgn")
                                Spacer()
                                Image(systemName: symboler[(valgt+i)%4])
                                Text(temperatur(0, forDag: i))
                                if dag == i { Image(systemName: "checkmark") }
                            }
                        }
                    }
                }
                Section("Mine steder") {
                    ForEach(favoritter.sorted(), id: \.self) { i in Button(steder[i]) { valgt = i } }
                    Toggle("Vis Celsius", isOn: $celsius)
                }
            }
            .navigationTitle("Torden · Demo")
            .toolbar { Button("Avslutt demo") { lukk() } }
        }
    }
}
