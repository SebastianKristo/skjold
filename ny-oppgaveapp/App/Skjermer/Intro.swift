import SwiftData
import SwiftUI
import UserNotifications

struct IntroSkjerm: View {
    let ferdig: () -> Void
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.accessibilityReduceMotion) private var ro
    @Environment(\.scenePhase) private var fase
    @Environment(\.openURL) private var aapne
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }) private var lister: [Liste]
    @AppStorage(Nokkel.varsler, store: .felles) private var varsler = true
    @AppStorage(Nokkel.heldag, store: .felles) private var heldag = 540
    @State private var framover = true
    @State private var side = 0
    @State private var valgte: Set<String> = []
    @State private var visDemo = false
    @AppStorage("huske.demo.innlogget") private var demoprofil = false
    private let forslag = [("Hjem", "house"), ("Familie", "person.2"), ("Ærend", "bag"), ("Jobb", "briefcase"), ("Trening", "figure.run"), ("Reise", "airplane"), ("Bilen", "car")]
    private let titler = ["Husk det som teller.", "Når vil du få beskjed?", "Velg listene dine"]
    private let tekster = ["Skriv som du snakker. Huske finner dato og tid for deg.", "Fullfør eller utsett en oppgave rett fra varselet.", "Velg det du trenger. Du kan alltid lage flere senere."]

    @State private var valgtDomene = ""

    var body: some View {
        #if DEBUG
        NavigationStack {
            oppsett
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(isPresented: $visDemo) {
                    DemoInnlogging(innlogget: $demoprofil, valgt: $valgtDomene) { bytt(1) }
                }
        }
        #else
        oppsett
        #endif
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
                        .buttonStyle(.plain).frame(minHeight: 44)
                }
                Spacer()
                HStack(spacing: 6) {
                    ForEach(0..<3) { i in
                        Capsule().fill(.white.opacity(side == i ? 1 : 0.4)).frame(width: side == i ? 26 : 8, height: 7)
                    }
                }
                .accessibilityElement(children: .ignore).accessibilityLabel("Steg \(side + 1) av 3")
            }
            if side == 0 {
                ZStack(alignment: .bottomTrailing) {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(0..<3, id: \.self) { i in
                            HStack(spacing: 12) {
                                if i == 2 {
                                    Circle().stroke(Farge.hode, lineWidth: 2).frame(width: 14, height: 14)
                                } else {
                                    IntroHake(vent: i == 0 ? 180 : 430, stor: false)
                                        .frame(width: 14, height: 14)
                                }
                                Capsule().fill(Farge.hode.opacity(i == 2 ? 0.25 : 1))
                                    .frame(width: i == 0 ? 86 : 58, height: 6)
                            }
                        }
                    }
                    .frame(width: 166, height: 108)
                    .background(.white, in: .rect(cornerRadius: 24)).rotationEffect(.degrees(-9))
                    IntroHake(vent: 710, stor: true).offset(x: 24, y: 12)
                }
                .padding(.vertical, 22).frame(maxWidth: .infinity).accessibilityHidden(true)
            }
            Text(titler[side]).font(.snart(36, .fet, .largeTitle)).tracking(-1).accessibilityAddTraits(.isHeader)
            Text(tekster[side]).font(.snart(17))
        }
        .foregroundStyle(.white).padding(24).frame(maxWidth: .infinity, alignment: .leading)
        .background(Farge.hode, in: UnevenRoundedRectangle(bottomLeadingRadius: 34, bottomTrailingRadius: 34))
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

    private var visInnlogging: Bool { side == 0 && Demo.aktiv && !demoprofil }

    private var knapper: some View {
        VStack(spacing: 8) {
            if handlinger.lagringsfeil { Text("Kunne ikke lagre listene. Prøv igjen.").font(.under).foregroundStyle(Farge.fare) }
            if visInnlogging {
                Button { visDemo = true } label: { SkjoldKnapptekst() }
                    .buttonStyle(Hovedknapp())
            }
            Button(side == 2 ? "Kom i gang" : side == 0 && !demoprofil ? "Fortsett uten konto" : "Fortsett") {
                if side == 2 { avslutt() } else { bytt(1) }
            }
            .buttonStyle(Hovedknapp(slag: visInnlogging ? .rolig : .gul)).accessibilityIdentifier("introfram")
            if side > 0 {
                Button("Hopp over", action: ferdig).font(.rad).frame(minHeight: 44).buttonStyle(.plain)
            } else if Demo.aktiv {
                if demoprofil {
                    Button("Vis demoprofil") { visDemo = true }
                        .buttonStyle(Hovedknapp(slag: .rolig))
                }
                Text("Kun demonstrasjon").font(.under)
            } else {
                Text("Oppgavene lagres på denne telefonen.").font(.under).foregroundStyle(Farge.dempet)
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 10).background(Farge.bakgrunn)
    }

    private func bytt(_ steg: Int) {
        framover = steg > 0
        withAnimation(ro ? nil : .smooth(duration: 0.21)) { side = min(2, max(0, side + steg)) }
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

private struct IntroHake: View {
    let vent: Int
    let stor: Bool
    @Environment(\.accessibilityReduceMotion) private var ro
    @State private var tegnet = false
    @State private var sprett = false

    var body: some View {
        Hakestrek()
            .trim(from: 0, to: ro || tegnet ? 1 : 0)
            .stroke(stor ? Farge.paaGul : Farge.hode,
                    style: StrokeStyle(lineWidth: stor ? 8 : 2.8, lineCap: .round, lineJoin: .round))
            .frame(width: stor ? 36 : 14, height: stor ? 34 : 14)
            .frame(width: stor ? 76 : 14, height: stor ? 76 : 14)
            .background(stor ? Farge.gul : Color.clear, in: .circle)
            .keyframeAnimator(initialValue: 1.0, trigger: sprett) { innhold, skala in
                innhold.scaleEffect(ro ? 1 : skala)
            } keyframes: { _ in
                CubicKeyframe(1.085, duration: 0.115)
                CubicKeyframe(0.98, duration: 0.119)
                CubicKeyframe(1, duration: 0.126)
            }
            .task(id: ro) {
                guard !ro else { return }
                do { try await Task.sleep(for: .milliseconds(vent)) }
                catch { return }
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
