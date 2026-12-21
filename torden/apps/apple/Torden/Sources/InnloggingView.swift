import SwiftUI

/* ---------------- Skjold Torden: oppsett og innlogging ---------------- */
// Samme mal som de andre Skjold-appene: svart bakgrunn med pustende glød øverst (indigo til venstre, Skjold-gull til
// høyre, varmere på innloggingen), Skjold-merket øverst til venstre, stor tung tittel og skjemaet nederst. Felt med ikon
// foran, rød ramme og rød feillinje med ⓘ, «Avanserte valg» (protokoll Auto/HTTPS/HTTP og port), hvit kapselknapp,
// rund tilbakeknapp og serverbrikke på innloggingen. «Logg inn med Skjold» vises bare når serveren støtter det.
// Oppsettet: «Sett opp med Skjold» øverst. På en ny server uten nøkkel kobler appen den til Skjold Cloud med kode
// (/api/oppsett/skjold): koden vises, godkjenningssiden åpnes i nettleseren, appen spør til serveren er koblet og
// fortsetter med «Logg inn med Skjold». «Lag konto med passord» er alternativet under.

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
    @State private var skjoldJobber = false
    @State private var medPassord = false
    @State private var kode: OppsettKode?
    @State private var kobler = false
    @State private var sjekkJobb: Task<Void, Never>?
    @Environment(\.openURL) private var openURL
    @FocusState private var fokus: Felt?

    enum Felt: Hashable { case adresse, port, navn, brukernavn, passord }

    private var steg: Oppstartstilstand { store.tilstand }

    /// Serveren kan settes opp med Skjold: allerede koblet (nøkkel), eller ny og klar for kobling med kode.
    private var kanSkjoldOppsett: Bool { store.oppstart?.skjold == true || store.oppstart?.skjoldOppsett == true }
    /// Oppsettet viser Skjold-valget (eller koden) i stedet for passordskjemaet.
    private var skjoldModus: Bool { steg == .oppsett && kanSkjoldOppsett && !medPassord }

    var body: some View {
        ZStack {
            Color.black.overlay {
                Image("FjordInnlogging").resizable().scaledToFill()
                    .overlay(LinearGradient(colors: [.black.opacity(0.25), .black.opacity(0.9)], startPoint: .top, endPoint: .bottom))
            }.ignoresSafeArea().allowsHitTesting(false)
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
                                SkjoldMerke(hoyde: 20)
                                VStack(alignment: .leading, spacing: 0) {
                                    Text("SKJOLD").font(S.mono(11, .semibold)).tracking(2.4).foregroundStyle(T.dempet)
                                    Text("Torden").font(S.sora(17, .semibold)).foregroundStyle(.white)
                                }
                                Spacer()
                            }
                            .padding(.top, 14)

                            if !delt { Spacer(minLength: 110) }

                            Text(tittel)
                                .font(S.sora(42, .semibold, .largeTitle))
                                .foregroundStyle(.white)
                                .fixedSize(horizontal: false, vertical: true)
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
                        .background { if delt { FjordGlass() } }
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
                Text("Bruk uten innlogging").font(S.sora(15, .semibold)).frame(maxWidth: .infinity)
            }
            .glassKnapp()
            .controlSize(.large)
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
        case .oppsett where !skjoldModus && kanSkjoldOppsett: return "Lag administratoren"
        case .oppsett: return "Sett opp Skjold Torden"
        case .innlogging: return "Logg inn"
        default: return "Logg inn med Skjold"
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
        .padding(.horizontal, 14).frame(height: 34)
        .glass(Capsule())
        .accessibilityLabel("Server: \(Konto.adresse)")
    }

    @ViewBuilder
    private var skjema: some View {
        VStack(spacing: 12) {
            switch steg {
            case .oppsett where skjoldModus:
                if kobler { kodePanel } else {
                    skjoldKnapp
                    Text("eller").font(S.sora(13)).foregroundStyle(T.svak)
                    kantKnapp("Lag konto med passord") { medPassord = true; feil = nil }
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
                    Text("eller med brukernavn og passord").font(S.sora(13)).foregroundStyle(T.svak)
                }
                felt("person", "Brukernavn", $brukernavn, .brukernavn)
                felt("lock", "Passord", $passord, .passord, hemmelig: true)
            default:
                skjoldKnapp
                Text("eller med serveradresse").font(S.sora(13)).foregroundStyle(T.svak)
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
                        if jobber { ProgressView().tint(T.bunn) }
                        Text(knappTekst)
                    }
                    .font(S.sora(17, .semibold))
                    .foregroundStyle(T.bunn)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(Color.white, in: Capsule())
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
                    .font(S.sora(14)).foregroundStyle(T.gullLys).buttonStyle(.plain)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.top, 8)
    }

    @ViewBuilder private var skjoldKnapp: some View {
        Button { skjoldTrykk() } label: {
            HStack(spacing: 10) {
                if skjoldJobber { ProgressView().tint(T.paGull) } else { SkjoldMerke(hoyde: 16, farge: T.paGull) }
                Text(steg == .oppsett ? "Sett opp med Skjold" : "Logg inn med Skjold")
            }
            .font(S.sora(16, .semibold))
            .foregroundStyle(T.paGull)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(LinearGradient(colors: [T.gullLys, T.gull], startPoint: .top, endPoint: .bottom), in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(skjoldJobber || jobber)
        if steg != .oppsett {
            Menu {
                    Button("Passkey") { startSkjoldInnlogging(finn: steg == .server, metode: "passkey") }
                    Button("QR-kode") { startSkjoldInnlogging(finn: steg == .server, metode: "qr") }
                    Button("Passord") { startSkjoldInnlogging(finn: steg == .server, metode: "passord") }
                    Button("Endre Skjold-domene") {
                        Task {
                            do { _ = try await SkjoldInnlogging().domene(endre: true) }
                            catch is CancellationError { }
                            catch { feil = error.localizedDescription }
                        }
                    }
                    Button("Glemt Skjold-passordet?") { startSkjoldInnlogging(finn: steg == .server, metode: "reset") }
                } label: {
                    Label("Flere måter å logge inn med Skjold", systemImage: "ellipsis.circle")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            .disabled(skjoldJobber || jobber)
        }
    }

    /// Koden og veien videre mens serveren kobles til Skjold Cloud.
    private var kodePanel: some View {
        VStack(spacing: 12) {
            Group {
                if kode?.tilstand == "koblet" {
                    Text("Koblet").font(S.sora(24, .semibold)).foregroundStyle(T.gronn)
                } else if let k = kode?.kode, !k.isEmpty {
                    Text(k).font(S.mono(34, .semibold)).tracking(4).foregroundStyle(T.gullLys)
                        .textSelection(.enabled)
                        .accessibilityLabel("Koden er \(k.map(String.init).joined(separator: " "))")
                } else {
                    ProgressView().tint(.white)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 92)
            .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))

            if kode?.tilstand == "pending", let side = kode?.godkjenningsside {
                Button { openURL(side) } label: {
                    HStack(spacing: 10) {
                        SkjoldMerke(hoyde: 15, farge: T.paGull)
                        Text("Godkjenn i Skjold Cloud")
                    }
                    .font(S.sora(17, .semibold))
                    .foregroundStyle(T.paGull)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .background(LinearGradient(colors: [T.gullLys, T.gull], startPoint: .top, endPoint: .bottom), in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                Text("Åpne \(side.host ?? "Skjold Cloud")/koble og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.")
                    .font(S.sora(13)).foregroundStyle(T.svak)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 10) {
                ProgressView().controlSize(.small).tint(T.gullLys)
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
                .font(S.sora(17, .medium))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 54)
                .overlay { Capsule().stroke(Color.white.opacity(0.22), lineWidth: 1) }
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
        switch steg { case .oppsett: return "Fortsett"; case .innlogging: return "Logg inn"; default: return "Koble til" }
    }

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
        .frame(minHeight: 54)
        .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(feil != nil ? T.rod : Color.white.opacity(0.14), lineWidth: feil != nil ? 1.4 : 0.8)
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
