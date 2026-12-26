import SwiftData
import SwiftUI
import UserNotifications

struct InnstillingerSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil && $0.fullfoert != nil }) private var ferdige: [Oppgave]
    @AppStorage(Nokkel.tema, store: .felles) private var tema = "system"
    @AppStorage(Nokkel.varsler, store: .felles) private var varsler = true
    @AppStorage(Nokkel.standardliste, store: .felles) private var standardliste = ""
    @AppStorage(Nokkel.sveip, store: .felles) private var sveip = Sveipvalg.utsett.rawValue
    #if DEBUG
    @AppStorage("huske.demo.innlogget") private var demoprofil = false
    @State private var bekreftUt = false
    #endif
    @State private var bekreft = false

    var body: some View {
        let std = lister.first { $0.id.uuidString == standardliste } ?? lister.first(where: \.erInnboks)
        Innstillingsramme(tittel: "Innstillinger") {
            Gruppe("Oppgaver") {
                Valgrad(ikon: std?.ikon ?? "tray", tittel: "Standardliste", verdi: std?.navn ?? "Innboks",
                        valg: Binding(get: { std?.id.uuidString ?? "" }, set: { standardliste = $0 })) {
                    ForEach(lister) { Label($0.navn, systemImage: $0.ikon).tag($0.id.uuidString) }
                }
                Knapperad(ikon: "bell", tittel: "Varsler", verdi: varselstatus) { nav.gaa(.innstilling(.varsler)) }
            }
            GlimtAIInnstillingsrad()
            Gruppe("Tilpasning") {
                Knapperad(ikon: "circle.lefthalf.filled", tittel: "Utseende", verdi: Tema.navn[tema] ?? "System") { nav.gaa(.innstilling(.utseende)) }
                Knapperad(ikon: "hand.draw", tittel: "Sveip og hurtigvalg",
                          under: "Mot venstre · " + (Sveipvalg(rawValue: sveip)?.navn ?? "Utsett")) { nav.gaa(.innstilling(.sveip)) }
                if Fellesomraade.mappe != nil {
                    Knapperad(ikon: "square.grid.2x2", tittel: "Widgeter") { nav.gaa(.innstilling(.widgeter)) }
                }
            }
            Gruppe("Hjelp og informasjon") {
                Knapperad(ikon: "questionmark.circle", tittel: "Hjelp") { nav.gaa(.innstilling(.hjelp)) }
                Knapperad(ikon: "info.circle", tittel: "Om appen") { nav.gaa(.innstilling(.om)) }
            }
            Kort {
                Button(role: .destructive) { bekreft = true } label: {
                    HStack(spacing: 12) {
                        Ikon("trash")
                        Text("Fjern alle fullførte").font(.snart(16, .halvfet))
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        Text("\(ferdige.count)").font(.snart(16)).monospacedDigit()
                    }
                    .foregroundStyle(ferdige.isEmpty ? Farge.dempet : Farge.fare)
                    .padding(.horizontal, 16).padding(.vertical, 9).frame(minHeight: 56)
                }
                .buttonStyle(Radstil())
                .disabled(ferdige.isEmpty)
            }
            .padding(.top, 10)
            #if DEBUG
            if demoprofil {
                Kort {
                    Button(role: .destructive) { bekreftUt = true } label: {
                        HStack(spacing: 12) {
                            Ikon("rectangle.portrait.and.arrow.right")
                            Text("Logg ut").font(.snart(16, .halvfet))
                            Spacer()
                        }
                        .foregroundStyle(Farge.fare)
                        .padding(.horizontal, 16).frame(minHeight: 56)
                    }
                    .buttonStyle(Radstil())
                    .alert("Logge ut?", isPresented: $bekreftUt) {
                        Button("Logg ut", role: .destructive) { demoprofil = false }
                        Button("Avbryt", role: .cancel) {}
                    } message: { Text("Oppgavene blir liggende på telefonen.") }
                }
            }
            #endif
        }
        .oppdaterVarselstatus()
        .alert("Fjerne \(ferdige.count) fullførte?", isPresented: $bekreft) {
            Button("Fjern", role: .destructive) { handlinger.slett(ferdige) }
            Button("Avbryt", role: .cancel) {}
        } message: { Text("Du kan angre rett etterpå.") }
    }

    private var varselstatus: String {
        guard varsler else { return "Av" }
        switch Varsler.delt.status {
        case .denied: return "Av på iPhone"
        case .notDetermined: return "Ikke avklart"
        case .provisional: return "Stille"
        case .authorized, .ephemeral: return "På"
        @unknown default: return "Ukjent"
        }
    }
}

private struct Gruppe<Rader: View>: View {
    let navn: String
    let rader: Rader

    init(_ navn: String, @ViewBuilder innhold: () -> Rader) {
        self.navn = navn
        rader = innhold()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Overskrift(navn)
            Kort { rader }
        }
    }
}

private struct Varselstatus: ViewModifier {
    @Environment(\.scenePhase) private var fase

    func body(content: Content) -> some View {
        content.task(id: fase) {
            if fase == .active { await Varsler.delt.oppdaterStatus() }
        }
    }
}

private extension View {
    func oppdaterVarselstatus() -> some View { modifier(Varselstatus()) }
}

private enum Tema {
    static let navn = ["system": "System", "lys": "Lyst", "mork": "Mørkt"]
}

private struct Innstillingsramme<Innhold: View>: View {
    let tittel: String
    @ViewBuilder let innhold: Innhold

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Sidetittel(tekst: tittel).padding(.bottom, 4)
                innhold
            }
            .padding(.horizontal, 18).padding(.bottom, 24)
        }
        .underside()
    }
}

private struct Hint: View {
    let tekst: String
    init(_ t: String) { tekst = t }
    var body: some View { Text(tekst).font(.under).foregroundStyle(Farge.dempet).padding(.horizontal, 4) }
}

struct InnstillingSkjerm: View {
    let side: Innstillingsside
    @Environment(Handlinger.self) private var handlinger
    @Environment(\.openURL) private var aapneLenke
    @AppStorage(Nokkel.tema, store: .felles) private var tema = "system"
    @AppStorage(Nokkel.varsler, store: .felles) private var varsler = true
    @AppStorage(Nokkel.vanligVarsel, store: .felles) private var vanlig = 0
    @AppStorage(Nokkel.heldag, store: .felles) private var heldag = 540
    @AppStorage(Nokkel.merke, store: .felles) private var merke = true
    @AppStorage(Nokkel.sveip, store: .felles) private var sveip = Sveipvalg.utsett.rawValue
    @AppStorage(Nokkel.haptikk, store: .felles) private var haptikk = true
    @AppStorage(Nokkel.mandag, store: .felles) private var mandag = true
    @AppStorage(Nokkel.introVist, store: .felles) private var introVist = true
    @Environment(\.accessibilityReduceMotion) private var reduserBevegelse
    @State private var aapent: String?

    var body: some View {
        switch side {
        case .utseende: utseende
        case .varsler: varselside
        case .sveip: sveipside
        case .widgeter: widgeter
        case .hjelp: hjelp
        case .om: om
        }
    }

    private var utseende: some View {
        Innstillingsramme(tittel: "Utseende") {
            Kort {
                ForEach([("system", "Følg systemet", "circle.lefthalf.filled"), ("lys", "Lyst", "sun.max"), ("mork", "Mørkt", "moon")], id: \.0) { v in
                    Button { Haptikk.spill(.valg); tema = v.0 } label: {
                        HStack { Radinnhold(ikon: v.2, tittel: v.1, pil: false); if tema == v.0 { Image(systemName: "checkmark").fontWeight(.semibold).padding(.trailing, 18) } }
                    }
                    .buttonStyle(Radstil())
                    .accessibilityAddTraits(tema == v.0 ? .isSelected : [])
                }
            }
            Hint("Tekststørrelsen følger innstillingen på telefonen.")
        }
    }

    private var varselside: some View {
        Innstillingsramme(tittel: "Varsler") {
            if Varsler.delt.avslaatt {
                Kort {
                    Knapperad(ikon: "bell.slash", tittel: "Åpne Innstillinger",
                              under: "Varsler er slått av for Huske på iPhone.") {
                        if let u = URL(string: UIApplication.openNotificationSettingsURLString) { aapneLenke(u) }
                    }
                }
            } else if varsler && Varsler.delt.status == .notDetermined {
                Button("Tillat varsler på iPhone") { Task { await Varsler.delt.spoer() } }
                    .buttonStyle(Hovedknapp())
            }
            Kort {
                Bryterrad(ikon: "bell", tittel: "Varsler i Huske", paa: $varsler)
                Bryterrad(ikon: "app.badge", tittel: "Vis antall på appikonet", under: "Dagens og forfalte oppgaver", paa: $merke)
            }
            if varsler {
                Gruppe("Tidspunkt") {
                    Valgrad(ikon: "clock", tittel: "Vanlig varsel", verdi: vanlig < 0 ? "Av" : Varseltid.tekst(vanlig), valg: $vanlig) {
                        Text("Av").tag(-1)
                        ForEach(Varseltid.valg, id: \.self) { Text(Varseltid.tekst($0)).tag($0) }
                    }
                    Valgrad(ikon: "sun.max", tittel: "Oppgaver uten klokkeslett", verdi: Norsk.klokke(heldag), valg: $heldag) {
                        ForEach([420, 480, 540, 600, 720, 960], id: \.self) { Text(Norsk.klokke($0)).tag($0) }
                    }
                }
                Hint("Vanlig varsel brukes når du skriver et klokkeslett. Du kan fullføre eller utsette fra oppgavevarselet.")
                if !Varsler.delt.avslaatt && Varsler.delt.status != .notDetermined {
                    Button("Send et prøvevarsel") { Task { await Varsler.delt.prove() } }
                        .buttonStyle(Hovedknapp())
                }
            } else {
                Hint("Slå på varsler i Huske for å få påminnelser om oppgaver.")
            }
        }
        .onChange(of: [varsler ? 1 : 0, heldag, merke ? 1 : 0]) {
            Varsler.delt.planleggSnart()
        }
        .onChange(of: varsler) { _, paa in
            if paa { Varsler.delt.spoerVedBehov() }
        }
        .oppdaterVarselstatus()
    }

    private var sveipside: some View {
        Innstillingsramme(tittel: "Sveip og hurtigvalg") {
            Gruppe("Oppgaver") {
                Radinnhold(ikon: "arrow.right", tittel: "Sveip til høyre", under: "Åpner fullførte oppgaver igjen", verdi: "Fullfør", pil: false)
                Valgrad(ikon: "arrow.left", tittel: "Sveip helt til venstre", verdi: Sveipvalg(rawValue: sveip)?.navn ?? "Utsett", valg: $sveip) {
                    ForEach(Sveipvalg.allCases, id: \.rawValue) { Text($0.navn).tag($0.rawValue) }
                }
            }
            Hint("Hold på en oppgave for å se alle valgene.")
            Gruppe("Respons og kalender") {
                Bryterrad(ikon: "iphone.radiowaves.left.and.right", tittel: "Følbar respons", paa: $haptikk)
                Bryterrad(ikon: "calendar", tittel: "Uka starter på mandag", paa: $mandag)
            }
        }
    }

    private var widgeter: some View {
        Innstillingsramme(tittel: "Widgeter") {
            Gruppe("Hjem-skjerm") {
                Radinnhold(ikon: "square", tittel: "Liten", under: "Hvor mye som er igjen, og neste oppgave", pil: false)
                Radinnhold(ikon: "rectangle", tittel: "Middels", under: "Dagens oppgaver, som du kan krysse av", pil: false)
            }
            Hint("Hold på Hjem-skjermen, trykk Rediger, velg Legg til widget og finn Huske.")
            Gruppe("Låst skjerm") {
                Radinnhold(ikon: "circle", tittel: "Rund", under: "Antall igjen og fremdrift", pil: false)
                Radinnhold(ikon: "rectangle", tittel: "Rektangulær", under: "Neste oppgave og antall igjen", pil: false)
            }
            Hint("Hold på låst skjerm, velg Tilpass og trykk på widgetfeltet under klokka.")
        }
    }

    private var hjelp: some View {
        Innstillingsramme(tittel: "Hjelp") {
            Kort(linje: 16) {
                ForEach([
                    ("Hvordan skriver jeg dato og tid?", "Skriv som du snakker: «ring mamma i morgen kl. 18», «levere pant på lørdag» eller «vaske bilen annenhver uke». Skriv #etikett for å merke oppgaven, og «viktig» for høy prioritet."),
                    ("Kan jeg endre flere samtidig?", "Åpne en liste, trykk på de tre prikkene og velg «Velg flere»."),
                    ("Hvordan flytter jeg en oppgave?", "Hold på oppgaven i en liste og dra den dit du vil. Listen må ha egen rekkefølge."),
                    ("Hva er en smartliste?", "En liste som fyller seg selv etter regler du velger, for eksempel alt med etiketten #byen."),
                    ("Jeg slettet noe ved en feil", "Trykk Angre i meldingen nederst. Den vises i fem sekunder, eller tolv med VoiceOver."),
                    ("Hvorfor fikk jeg ikke varsel?", "Sjekk at oppgaven har varsel, og at varsler er på både i appen og på telefonen."),
                ], id: \.0) { h in
                    VStack(alignment: .leading, spacing: 0) {
                        Button { withAnimation(reduserBevegelse ? nil : .snappy(duration: 0.25)) { aapent = aapent == h.0 ? nil : h.0 } } label: {
                            HStack {
                                Radinnhold(ikon: nil, tittel: h.0, pil: false)
                                Image(systemName: "chevron.down").font(.system(.footnote, weight: .bold)).foregroundStyle(Farge.dempet)
                                    .rotationEffect(.degrees(aapent == h.0 ? 180 : 0)).padding(.trailing, 18)
                            }
                        }
                        .buttonStyle(Radstil())
                        .accessibilityValue(aapent == h.0 ? "Åpen" : "Lukket")
                        if aapent == h.0 {
                            Text(h.1).font(.snart(15, .vanlig, .subheadline)).foregroundStyle(Farge.dempet)
                                .padding(.horizontal, 16).padding(.bottom, 16).transition(.opacity)
                        }
                    }
                }
            }
        }
    }

    private var om: some View {
        let i = Bundle.main.infoDictionary
        return Innstillingsramme(tittel: "Om appen") {
            Kort {
                Radinnhold(ikon: "info.circle", tittel: "Versjon", verdi: "\(i?["CFBundleShortVersionString"] ?? "") (\(i?["CFBundleVersion"] ?? ""))", pil: false)
                Knapperad(ikon: "sparkles.rectangle.stack", tittel: "Vis introduksjonen") { introVist = false }
            }
            Overskrift("Personvern")
            Hint("Oppgavene ligger på telefonen. Appen har ingen konto, reklame eller sporing.")
            Overskrift("Skrift")
            Hint("Skriften er Hanken Grotesk, lisensiert under SIL Open Font License 1.1.")
        }
    }
}
