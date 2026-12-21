import SwiftUI

/* ---------------- Skjold Huske: innlogging ---------------- */
// Samme mal som de andre Skjold-appene: mørk bakgrunn med glød øverst, Skjold-merket øverst til venstre, stor tittel og skjemaet
// nederst. «Logg inn med Skjold» vises bare når serveren sier ja. Serveradressen ligger under «Avanserte valg».

struct InnloggingView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @Environment(\.openURL) private var openURL

    @State private var adresse: String = HuskeKonto.lagretAdresse
    @State private var brukernavn = ""
    @State private var passord = ""
    @State private var kode = ""
    @State private var trengerKode = false
    @State private var avansert = HuskeKonto.lagretAdresse.isEmpty
    @State private var domene = SkjoldInstallasjon.domene
    @State private var velgDomene = false
    @State private var domeneFeil = false
    @State private var oppdaget = HuskeKonto.Oppdagelse()
    @State private var jobber = false
    @State private var feil: String?
    @State private var verifier = ""
    @State private var forventet = ""
    @FocusState private var fokus: Felt?

    enum Felt: Hashable { case adresse, brukernavn, passord, kode }

    var body: some View {
        ZStack {
            HuskeBakgrunn().overlay { Image("FjordInnlogging").resizable().scaledToFill().opacity(0.23).ignoresSafeArea().allowsHitTesting(false) }
            GeometryReader { vindu in
                #if os(iOS)
                let delt = UIDevice.current.userInterfaceIdiom == .pad && vindu.size.width >= 800
                #else
                let delt = vindu.size.width >= 800
                #endif
                let oppsett = delt ? AnyLayout(HStackLayout(spacing: 40)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 18))
                ScrollView {
                    oppsett {
                        VStack(alignment: .leading, spacing: DS.Space.lg) {
                            HStack(spacing: DS.Space.sm) {
                                HuskeMerke(hoyde: 18)
                                Text("SKJOLD").font(HuskeSkrift.mono(12)).tracking(2).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                            }
                            .padding(.top, DS.Space.lg)
                            if !delt { Spacer(minLength: 80) }
                            Text("Huske")
                                .font(HuskeSkrift.sora(44, .semibold, relativTil: .largeTitle))
                                .foregroundStyle(HuskeFarge.f(.textPrimary, s))
                            Text(store.melding ?? "Påminnelser for hele husstanden. Logg inn med Skjold-kontoen din.")
                                .font(HuskeSkrift.sora(15))
                                .foregroundStyle(HuskeFarge.f(.textSecondary, s))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .leading, spacing: DS.Space.lg) {
                            skjema
                        }
                        .padding(delt ? 20 : 0)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background { if delt { FjordGlass() } }
                    }
                    .frame(maxWidth: delt ? 1080 : 460)
                    .padding(.horizontal, delt ? 32 : 26)
                    .padding(.vertical, delt ? 36 : 24)
                    .frame(maxWidth: .infinity, minHeight: delt ? vindu.size.height : nil)
                }
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .task(id: adresse) {
            try? await Task.sleep(nanoseconds: 400_000_000)
            oppdaget = await HuskeKonto.oppdag(adresse: adresse)
        }
    }

    private var skjema: some View {
        VStack(spacing: DS.Space.md) {
            if oppdaget.oppsett, let url = HuskeKonto.oppsettAdresse(adresse: adresse) {
                // Serveren er ny og har ingen brukere ennå: oppsettet skjer på nettsiden (kode fra Skjold).
                Button { openURL(url) } label: {
                    Label("Sett opp med Skjold", systemImage: "wand.and.stars")
                        .font(HuskeSkrift.sora(16, .semibold))
                        .foregroundStyle(DS.SkjoldKonto.onFill)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(DS.SkjoldKonto.secondaryText, in: Capsule())
                }
                .buttonStyle(.plain)
                Text("Serveren er ikke satt opp ennå. Sett den opp i nettleseren, og kom tilbake for å logge inn.")
                    .font(HuskeSkrift.sora(12))
                    .foregroundStyle(HuskeFarge.f(.textTertiary, s))
                    .frame(maxWidth: .infinity, alignment: .leading)
                SkjoldKontoSkille(color: HuskeFarge.f(.textTertiary, s))
            }
            if oppdaget.skjoldInnlogging {
                SkjoldKontoKnapp(isLoading: jobber && !verifier.isEmpty, action: { viaSkjold() })
                Menu {
                    Button("Passkey") { viaSkjold("passkey") }
                    Button("QR-kode") { viaSkjold("qr") }
                    Button("Passord") { viaSkjold("passord") }
                    Button("Glemt Skjold-passordet?") { viaSkjold("reset") }
                } label: {
                    Label("Flere måter å logge inn med Skjold", systemImage: "ellipsis.circle")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }.disabled(jobber)
                SkjoldKontoSkille(color: HuskeFarge.f(.textTertiary, s))
            }
            felt(ikon: "person", tittel: "Brukernavn", tekst: $brukernavn, felt: .brukernavn)
            felt(ikon: "lock", tittel: "Passord", tekst: $passord, felt: .passord, hemmelig: true)
            if trengerKode {
                felt(ikon: "number", tittel: "Kode fra autentiseringsappen", tekst: $kode, felt: .kode)
            }
            if let feil {
                HStack(alignment: .top, spacing: DS.Space.sm) {
                    Image(systemName: "info.circle")
                    Text(feil).frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(HuskeSkrift.sora(13))
                .foregroundStyle(HuskeFarge.f(.danger, s))
                .accessibilityElement(children: .combine)
            }
            Button(action: loggInn) {
                HStack {
                    if jobber && verifier.isEmpty { ProgressView().tint(HuskeFarge.paGull) }
                    Text(trengerKode ? "Bekreft" : "Logg inn")
                }
                .font(HuskeSkrift.sora(16, .semibold))
                .foregroundStyle(DS.SkjoldKonto.onFill)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(DS.SkjoldKonto.secondaryText, in: Capsule())
            }
            .buttonStyle(.plain)
            .disabled(jobber || brukernavn.isEmpty || passord.isEmpty)
            .keyboardShortcut(.defaultAction)

            DisclosureGroup(isExpanded: $avansert) {
                #if os(iOS)
                Button("Velg Skjold-domene") { velgDomene = true }
                    .alert("Ditt Skjold-domene", isPresented: $velgDomene) {
                        TextField("eksempel.no", text: $domene)
                        Button("Avbryt", role: .cancel) {}
                        Button("Lagre") {
                            if SkjoldInstallasjon.lagre(domene) { adresse = HuskeKonto.standardAdresse }
                            else { domeneFeil = true }
                        }
                    }
                    .alert("Kunne ikke lagre domenet", isPresented: $domeneFeil) { Button("OK", role: .cancel) {} }
                #endif
                felt(ikon: "server.rack", tittel: "Serveradresse", tekst: $adresse, felt: .adresse)
                    .padding(.top, DS.Space.sm)
            } label: {
                Text("Avanserte valg").font(HuskeSkrift.sora(13)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
            }
            .tint(HuskeFarge.f(.textSecondary, s))
            Text("Glemt passordet? Spør administratoren av serveren.")
                .font(HuskeSkrift.sora(12))
                .foregroundStyle(HuskeFarge.f(.textTertiary, s))
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.top, DS.Space.md)
    }

    private func felt(ikon: String, tittel: String, tekst: Binding<String>, felt: Felt, hemmelig: Bool = false) -> some View {
        HStack(spacing: DS.Space.sm) {
            Image(systemName: ikon).foregroundStyle(HuskeFarge.f(.textTertiary, s)).frame(width: 20)
            Group {
                if hemmelig {
                    SecureField(tittel, text: tekst)
                } else {
                    TextField(tittel, text: tekst)
                }
            }
            .textFieldStyle(.plain)
            .font(HuskeSkrift.sora(15))
            .focused($fokus, equals: felt)
            .autocorrectionDisabled()
            #if os(iOS)
            .textInputAutocapitalization(.never)
            .keyboardType(felt == .adresse ? .URL : (felt == .kode ? .numberPad : .default))
            #endif
            .onSubmit(loggInn)
        }
        .padding(.horizontal, DS.Space.md)
        .frame(minHeight: 48)
        .background(HuskeFarge.f(.surfaceField, s), in: RoundedRectangle(cornerRadius: DS.Radius.md, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: DS.Radius.md, style: .continuous)
                .stroke(feil != nil && felt != .adresse ? HuskeFarge.f(.danger, s) : HuskeFarge.f(.lineSubtle, s), lineWidth: feil != nil && felt != .adresse ? 1.2 : 0.5)
        }
    }

    private func loggInn() {
        guard !jobber, !brukernavn.isEmpty, !passord.isEmpty else { return }
        jobber = true
        feil = nil
        let a = HuskeAPI.rydd(adresse)
        Task {
            defer { jobber = false }
            do {
                let r = try await HuskeKonto.loggInn(adresse: a, brukernavn: brukernavn, passord: passord, kode: trengerKode ? kode : nil)
                if r.trengerKode {
                    trengerKode = true
                    fokus = .kode
                    return
                }
                if let svar = r.svar { store.innloggingFullfort(svar, adresse: a) }
            } catch let f as HuskeFeil {
                feil = f.melding
            } catch {
                feil = "Innloggingen feilet."
            }
        }
    }

    private func viaSkjold(_ metode: String = "") {
        let a = HuskeAPI.rydd(adresse)
        let v = HuskeKonto.tilfeldig(32)
        let st = HuskeKonto.tilfeldig(18)
        guard let url = HuskeKonto.skjoldAdresse(adresse: a, state: st, verifier: v, metode: metode) else {
            feil = "Ugyldig serveradresse."
            return
        }
        verifier = v
        forventet = st
        jobber = true
        feil = nil
        HuskeNettleserInnlogging.delt.start(url) { svar in
            guard let svar else {
                jobber = false
                verifier = ""
                return
            }
            let q = URLComponents(url: svar, resolvingAgainstBaseURL: false)?.queryItems ?? []
            let verdi: (String) -> String? = { n in q.first { $0.name == n }?.value }
            if let beskrivelse = verdi("error_description") ?? verdi("error") {
                feil = "Skjold: " + beskrivelse
                jobber = false
                verifier = ""
                return
            }
            guard verdi("state") == forventet, let k = verdi("code") else {
                feil = "Innloggingen kom ikke tilbake riktig. Prøv igjen."
                jobber = false
                verifier = ""
                return
            }
            Task {
                do {
                    let r = try await HuskeKonto.byttKode(adresse: a, kode: k, verifier: v)
                    store.innloggingFullfort(r, adresse: a)
                } catch let f as HuskeFeil {
                    feil = f.melding
                } catch {
                    feil = "Innloggingen feilet."
                }
                jobber = false
                verifier = ""
            }
        }
    }
}

private struct FjordGlass: View {
    var body: some View {
        let form = RoundedRectangle(cornerRadius: 32, style: .continuous)
        if #available(iOS 26.0, macOS 26.0, *) {
            Color.clear.glassEffect(.regular, in: form)
        } else {
            form.fill(.regularMaterial)
        }
    }
}
