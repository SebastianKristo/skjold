import SwiftData
import SwiftUI
import UserNotifications

struct IntroSkjerm: View {
    let ferdig: () -> Void
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.accessibilityReduceMotion) private var ro
    @Environment(\.scenePhase) private var fase
    @Environment(\.dynamicTypeSize) private var tekststorrelse
    @Environment(\.openURL) private var aapne
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }) private var lister: [Liste]
    @AppStorage(Nokkel.varsler, store: .felles) private var varsler = true
    @AppStorage(Nokkel.heldag, store: .felles) private var heldag = 540
    @State private var framover = true
    @State private var side = 0
    @State private var valgte: Set<String> = []
    @State private var visInnlogging = false
    private let konto = Konto.delt
    private let forslag = [("Hjem", "house"), ("Familie", "person.2"), ("Ærend", "bag"), ("Jobb", "briefcase"), ("Trening", "figure.run"), ("Reise", "airplane"), ("Bilen", "car")]
    private let titler = ["Husk det som teller.", "Når vil du få beskjed?", "Velg listene dine"]
    private let tekster = ["Skriv som du snakker. Huske finner dato og tid for deg.", "Fullfør eller utsett en oppgave rett fra varselet.", "Velg det du trenger. Du kan alltid lage flere senere."]

    /// Med konto kommer listene fra serveren, og da foreslås ingen nye.
    private var sider: Int { konto.innlogget ? 2 : 3 }

    init(ferdig: @escaping () -> Void) {
        self.ferdig = ferdig
        // Innlogging bytter lager og åpner introduksjonen på nytt. Den fortsetter der den var.
        _side = State(initialValue: Konto.delt.innlogget ? 1 : 0)
    }

    var body: some View {
        NavigationStack {
            oppsett
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(isPresented: $visInnlogging) { InnloggingSkjerm() }
        }
        .onChange(of: konto.innlogget) { _, inne in if inne, side == 0 { side = 1 } }
    }

    private var oppsett: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                hode
                VStack(alignment: .leading, spacing: 12) {
                    switch side {
                    case 0: fordeler
                    case 1: varselvalg
                    default: listevalg
                    }
                }
                .padding(.horizontal, 18)
                .id(side)
                .transition(ro ? AnyTransition.opacity :
                    .asymmetric(insertion: .offset(x: framover ? 16 : -16).combined(with: .opacity),
                                removal: .opacity))
            }
            .padding(.bottom, 18)
        }
        .scrollIndicators(.hidden)
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) { knapper }
        .foregroundStyle(Farge.tekst)
        .background(Farge.bakgrunn.ignoresSafeArea())
        .task(id: fase) { if fase == .active { await Varsler.delt.oppdaterStatus() } }
        .onChange(of: heldag) { Varsler.delt.planleggSnart() }
        .onChange(of: varsler) { Varsler.delt.planleggSnart() }

    }

    private var hode: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                if side == 0 {
                    Image("HuskeMerke").resizable().scaledToFit()
                        .frame(width: 32, height: 32).clipShape(.rect(cornerRadius: 9))
                        .accessibilityHidden(true)
                    Text("Huske").font(.snart(23, .fet, .title2))
                } else {
                    Button("Tilbake", systemImage: "chevron.left") { bytt(-1) }
                        .buttonStyle(.plain).frame(minHeight: 44).opacity(side == 1 && konto.innlogget ? 0 : 1)
                        .disabled(side == 1 && konto.innlogget)
                }
                Spacer()
                HStack(spacing: 6) {
                    ForEach(0..<sider, id: \.self) { i in
                        Capsule().fill(.white.opacity(side == i ? 1 : 0.4)).frame(width: side == i ? 26 : 8, height: 7)
                    }
                }
                .frame(minHeight: 44).contentShape(.rect)
                .accessibilityElement(children: .ignore).accessibilityLabel("Steg \(side + 1) av \(sider)")
            }
            // Med svært stor tekst går teksten foran tegningen.
            if side == 0, !tekststorrelse.isAccessibilitySize { Introbilde().padding(.vertical, 10).frame(maxWidth: .infinity) }
            Text(titler[side]).font(.snart(36, .fet, .largeTitle)).tracking(-1).accessibilityAddTraits(.isHeader)
            Text(tekster[side]).font(.snart(17))
        }
        .foregroundStyle(.white).padding(24).frame(maxWidth: .infinity, alignment: .leading)
        .blaattHode()
    }

    private var fordeler: some View {
        Kort(linje: 16) {
            fordel("bell", "Få påminnelser når du trenger dem")
            fordel("calendar", "Få oversikt over dagen")
            fordel("checkmark.circle", "Samle alt på ett sted")
        }
    }

    private func fordel(_ ikon: String, _ tekst: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: ikon).foregroundStyle(Farge.tone).frame(width: 22).accessibilityHidden(true)
            Text(tekst).font(.snart(16, .halvfet))
        }
        .padding(.horizontal, 14).padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
    }

    @ViewBuilder private var varselvalg: some View {
        Overskrift("Påminnelser")
        if Varsler.delt.avslaatt {
            Knapperad(ikon: "bell.slash", tittel: "Åpne Innstillinger", under: "Varsler er slått av på iPhone.") {
                if let u = URL(string: UIApplication.openNotificationSettingsURLString) { aapne(u) }
            }
        } else if Varsler.delt.status == .notDetermined && !Demo.aktiv {
            Button("Tillat varsler på iPhone") {
                Task {
                    await Varsler.delt.spoer()
                    if Varsler.delt.status == .authorized { varsler = true }
                }
            }.buttonStyle(Hovedknapp(slag: .rolig))
        } else {
            Bryterrad(ikon: "bell", tittel: "Varsler i Huske", paa: $varsler)
        }
        if varsler {
            Kort {
                Valgrad(ikon: "sun.max", tittel: "Uten klokkeslett", verdi: Norsk.klokke(heldag), valg: $heldag) {
                    ForEach([420, 480, 540, 600, 720, 960], id: \.self) { Text(Norsk.klokke($0)).tag($0) }
                }
            }
        }
        Text("Du kan endre valgene i Innstillinger.").font(.under).foregroundStyle(Farge.dempet)
    }

    @ViewBuilder private var listevalg: some View {
        let ledige = forslag.filter { f in !lister.contains { $0.navn == f.0 } }
        if ledige.isEmpty { Text("Alle de foreslåtte listene finnes allerede.").font(.rad) }
        Kort {
            ForEach(ledige, id: \.0) { f in
                Button {
                    Haptikk.spill(.valg)
                    valgte.formSymmetricDifference([f.0])
                } label: {
                    HStack {
                        Radinnhold(ikon: f.1, tittel: f.0, pil: false)
                        Image(systemName: valgte.contains(f.0) ? "checkmark" : "plus")
                            .foregroundStyle(Farge.tone).padding(.trailing, 18).accessibilityHidden(true)
                    }
                }
                .buttonStyle(Radstil()).accessibilityAddTraits(valgte.contains(f.0) ? .isSelected : [])
            }
        }
    }

    private var knapper: some View {
        VStack(spacing: 8) {
            if handlinger.lagringsfeil { Text("Kunne ikke lagre listene. Prøv igjen.").font(.under).foregroundStyle(Farge.fare) }
            if side == 0 && !konto.innlogget {
                Button { visInnlogging = true } label: { SkjoldKnapptekst() }
                    .buttonStyle(Hovedknapp()).accessibilityIdentifier("introinnlogging")
            }
            Button(side == sider - 1 ? "Kom i gang" : side == 0 && !konto.innlogget ? "Fortsett uten konto" : "Fortsett") {
                if side == sider - 1 { avslutt() } else { bytt(1) }
            }
            .buttonStyle(Hovedknapp(slag: side == 0 && !konto.innlogget ? .rolig : .gul)).accessibilityIdentifier("introfram")
            if side > 0 {
                Button("Hopp over", action: ferdig).font(.rad).frame(minHeight: 44).buttonStyle(.plain)
            } else {
                Text(Demo.aktiv ? "Valgfri innlogging · Kun demonstrasjon" : "Innlogging er valgfritt. Uten konto lagres alt på telefonen.")
                    .font(.under).foregroundStyle(Farge.dempet).multilineTextAlignment(.center)
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 10).background(Farge.bakgrunn)
    }

    private func bytt(_ steg: Int) {
        framover = steg > 0
        withAnimation(ro ? nil : .smooth(duration: 0.21)) { side = min(sider - 1, max(konto.innlogget ? 1 : 0, side + steg)) }
    }

    private func avslutt() {
        for (i, f) in forslag.enumerated() where valgte.contains(f.0) && !lister.contains(where: { $0.navn == f.0 }) {
            let l = Liste(navn: f.0, ikon: f.1)
            l.rekkefoelge += Double(i)
            handlinger.kontekst.insert(l)
        }
        if handlinger.lagre() { ferdig() }
    }
}

extension View {
    /// Blått felt som fortsetter over skjermkanten når siden dras ned.
    func blaattHode() -> some View {
        background {
            UnevenRoundedRectangle(bottomLeadingRadius: 34, bottomTrailingRadius: 34).fill(Farge.hode).padding(.top, -900)
        }
    }
}

/// Arket med to haker og en ring. Hakene tegnes etter hverandre, og den gule sirkelen spretter lett til slutt.
private struct Introbilde: View {
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 30).fill(Color(lys: 0xAEBBFF, mork: 0x8D9DF5))
                .frame(width: 192, height: 142).rotationEffect(.degrees(-3)).offset(x: 6, y: 6)
            VStack(alignment: .leading, spacing: 17) {
                linje(180, 104)
                linje(430, 72)
                HStack(spacing: 15) {
                    Circle().stroke(Farge.hode, lineWidth: 3.5).frame(width: 15, height: 15).frame(width: 20)
                    Capsule().fill(Farge.hode.opacity(0.28)).frame(width: 92, height: 7)
                }
            }
            .frame(width: 192, height: 142)
            .background(.white, in: .rect(cornerRadius: 30))
            .rotationEffect(.degrees(-9))
            IntroHake(vent: 710, stor: true).offset(x: 82, y: 38)
            straaler.offset(x: -125, y: -54)
            straaler.scaleEffect(x: -1).offset(x: 128, y: -58)
        }
        .frame(width: 300, height: 184)
        .accessibilityHidden(true)
    }

    private func linje(_ vent: Int, _ bredde: CGFloat) -> some View {
        HStack(spacing: 15) {
            IntroHake(vent: vent, stor: false).frame(width: 20)
            Capsule().fill(Farge.hode).frame(width: bredde, height: 7)
        }
    }

    private var straaler: some View {
        ZStack {
            Capsule().frame(width: 6, height: 20).rotationEffect(.degrees(-14)).offset(x: 12, y: -16)
            Capsule().frame(width: 6, height: 22).rotationEffect(.degrees(-48)).offset(x: -3, y: -4)
            Capsule().frame(width: 6, height: 20).rotationEffect(.degrees(-84)).offset(x: -10, y: 13)
        }
        .foregroundStyle(Farge.gul)
    }
}

/// Haken i introduksjonen. Den store står i en gul sirkel.
private struct IntroHake: View {
    let vent: Int
    let stor: Bool
    @Environment(\.accessibilityReduceMotion) private var ro
    @State private var tegnet = false
    @State private var sprett = false

    var body: some View {
        Hakestrek()
            .trim(from: 0, to: ro || tegnet ? 1 : 0)
            .stroke(stor ? Farge.paaGul : Farge.hode, style: StrokeStyle(lineWidth: stor ? 11 : 3.6, lineCap: .round, lineJoin: .round))
            .frame(width: stor ? 46 : 16, height: stor ? 40 : 15)
            .frame(width: stor ? 98 : 16, height: stor ? 98 : 16)
            .background(stor ? Farge.gul : Color.clear, in: .circle)
            .keyframeAnimator(initialValue: 1.0, trigger: sprett) { [ro] innhold, skala in
                innhold.scaleEffect(ro ? 1 : skala)
            } keyframes: { _ in
                CubicKeyframe(1.085, duration: 0.115)
                CubicKeyframe(0.98, duration: 0.119)
                CubicKeyframe(1, duration: 0.126)
            }
            .task(id: ro) {
                guard !ro else { return }
                do { try await Task.sleep(for: .milliseconds(vent)) } catch { return }
                withAnimation(.easeInOut(duration: stor ? 0.38 : 0.24)) { tegnet = true } completion: {
                    if stor && !ro { sprett = true }
                }
            }
    }
}

struct SkjoldKnapptekst: View {
    var body: some View {
        HStack(spacing: 8) {
            SkjoldMerke()
            Text("Logg inn med Skjold")
        }
    }
}

struct SkjoldMerke: View {
    var body: some View {
        HStack(alignment: .top, spacing: 2) {
            ForEach(0..<5) { i in
                Capsule().frame(width: 3, height: CGFloat(16 - abs(2 - i) * 4))
            }
        }.accessibilityHidden(true)
    }
}
