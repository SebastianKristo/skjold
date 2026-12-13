import SwiftUI

/* ---------------- Skjold Torden: oppsett og innlogging ---------------- */
// Samme mal som de andre Skjold-appene: svart bakgrunn med pustende glød øverst (indigo til venstre, Skjold-gull til
// høyre, varmere på innloggingen), Skjold-merket øverst til venstre, stor tung tittel og skjemaet nederst. Felt med ikon
// foran, rød ramme og rød feillinje med ⓘ, «Avanserte valg» (protokoll Auto/HTTPS/HTTP og port), hvit kapselknapp,
// rund tilbakeknapp og serverbrikke på innloggingen. «Logg inn med Skjold» vises bare når serveren støtter det.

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

    @State private var adresse = Konto.adresse.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: "")
    @State private var protokoll: Protokoll = .auto
    @State private var port = ""
    @State private var avansert = false
    @State private var navn = ""
    @State private var brukernavn = ""
    @State private var passord = ""
    @State private var feil: String?
    @State private var jobber = false
    @State private var visSkjold = false
    @FocusState private var fokus: Felt?

    enum Felt: Hashable { case adresse, port, navn, brukernavn, passord }

    private var steg: Oppstartstilstand { store.tilstand }

    var body: some View {
        ZStack {
            InnloggingBakgrunn(varm: steg == .innlogging)
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack(spacing: 10) {
                        if steg != .server {
                            Button { Task { await store.byttServer() } } label: {
                                Image(systemName: "chevron.left").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                                    .frame(width: 44, height: 44)
                            }
                            .buttonStyle(.plain)
                            .glass(Circle(), interaktiv: true)
                            .accessibilityLabel("Tilbake til serveradressen")
                        }
                        SkjoldMerke(hoyde: 20)
                        VStack(alignment: .leading, spacing: 0) {
                            Text("SKJOLD").font(S.mono(11, .semibold)).tracking(2.4).foregroundStyle(T.dempet)
                            Text("Torden").font(S.sora(17, .semibold)).foregroundStyle(.white)
                        }
                        Spacer()
                    }
                    .padding(.top, 14)

                    Spacer(minLength: 110)

                    Text(tittel)
                        .font(S.sora(42, .semibold, .largeTitle))
                        .foregroundStyle(.white)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(undertekst)
                        .font(S.sora(16))
                        .foregroundStyle(T.dempet)
                        .fixedSize(horizontal: false, vertical: true)

                    if steg != .server { serverBrikke }
                    skjema
                    Text("Data fra MET Norway (CC BY 4.0)")
                        .font(S.sora(12)).foregroundStyle(T.svak)
                        .padding(.top, 6)
                }
                .padding(.horizontal, 26)
                .padding(.bottom, 30)
                .frame(maxWidth: 480)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .preferredColorScheme(.dark)
        .sheet(isPresented: $visSkjold) {
            SkjoldInnloggingView { okt in
                visSkjold = false
                if let okt { Task { await store.skjoldFullfort(okt: okt) } }
            }
        }
        .onAppear { if let m = store.melding { feil = m } }
    }

    private var tittel: String {
        switch steg {
        case .oppsett: return "Sett opp Skjold Torden"
        case .innlogging: return "Logg inn"
        default: return "Koble til Torden"
        }
    }

    private var undertekst: String {
        switch steg {
        case .oppsett: return "Lag administratoren først. Andre brukere legger du til etterpå."
        case .innlogging: return "Været for stedene dine, fra din egen server."
        default: return "Skriv inn adressen til Torden-serveren din, for eksempel torden.eksempel.no eller 192.168.1.20:8282."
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
            .disabled(jobber || !kanFortsette)
            .opacity(kanFortsette ? 1 : 0.55)
            .keyboardShortcut(.defaultAction)

            if steg == .innlogging {
                Text("Glemt passordet? Spør administratoren av serveren.")
                    .font(S.sora(13)).foregroundStyle(T.svak)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if steg == .oppsett, store.oppstart?.skjold == true {
                skjoldKnapp
            }
        }
        .padding(.top, 8)
    }

    private var skjoldKnapp: some View {
        Button { visSkjold = true } label: {
            HStack(spacing: 10) {
                SkjoldMerke(hoyde: 15, farge: T.paGull)
                Text(steg == .oppsett ? "Sett opp med Skjold" : "Logg inn med Skjold")
            }
            .font(S.sora(17, .semibold))
            .foregroundStyle(T.paGull)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(LinearGradient(colors: [T.gullLys, T.gull], startPoint: .top, endPoint: .bottom), in: Capsule())
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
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
        guard kanFortsette, !jobber else { return }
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
