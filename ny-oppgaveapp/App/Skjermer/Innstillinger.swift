import SwiftData
import SwiftUI

struct InnstillingerSkjerm: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]
    @Query(filter: #Predicate<Oppgave> { $0.slettet == nil && $0.fullfoert != nil }) private var ferdige: [Oppgave]
    @AppStorage(Nokkel.tema, store: .felles) private var tema = "system"
    @AppStorage(Nokkel.varsler, store: .felles) private var varsler = true
    @AppStorage(Nokkel.standardliste, store: .felles) private var standardliste = ""
    @State private var bekreft = false

    var body: some View {
        let std = lister.first { $0.id.uuidString == standardliste } ?? lister.first(where: \.erInnboks)
        Innstillingsramme(tittel: "Innstillinger") {
            Kort {
                Knapperad(ikon: "circle.lefthalf.filled", tittel: "Utseende", verdi: Tema.navn[tema] ?? "System") { nav.gaa(.innstilling(.utseende)) }
                Knapperad(ikon: "bell", tittel: "Varsler", verdi: varsler && !Varsler.delt.avslaatt ? "På" : "Av") { nav.gaa(.innstilling(.varsler)) }
                Knapperad(ikon: "hand.draw", tittel: "Sveip og hurtigvalg") { nav.gaa(.innstilling(.sveip)) }
                if Fellesomraade.mappe != nil {
                    Knapperad(ikon: "square.grid.2x2", tittel: "Widgeter") { nav.gaa(.innstilling(.widgeter)) }
                }
            }
            Kort {
                Valgrad(ikon: std?.ikon ?? "tray", tittel: "Nye oppgaver legges i", verdi: std?.navn ?? "Innboks",
                        valg: Binding(get: { std?.id.uuidString ?? "" }, set: { standardliste = $0 })) {
                    ForEach(lister) { Label($0.navn, systemImage: $0.ikon).tag($0.id.uuidString) }
                }
                Knapperad(ikon: "checkmark", tittel: "Fjern alle fullførte", verdi: "\(ferdige.count)", pil: false) { bekreft = true }
                    .disabled(ferdige.isEmpty)
            }
            Kort {
                Knapperad(ikon: "questionmark.circle", tittel: "Hjelp") { nav.gaa(.innstilling(.hjelp)) }
                Knapperad(ikon: "info.circle", tittel: "Om appen") { nav.gaa(.innstilling(.om)) }
            }
        }
        .alert("Fjerne \(ferdige.count) fullførte?", isPresented: $bekreft) {
            Button("Fjern", role: .destructive) { handlinger.slett(ferdige) }
            Button("Avbryt", role: .cancel) {}
        } message: { Text("Du kan angre rett etterpå.") }
    }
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
            Kort { Bryterrad(ikon: "bell", tittel: "Varsler på", paa: $varsler) }
            if Varsler.delt.avslaatt {
                Hint("Varsler er slått av for appen på telefonen.")
                Button("Åpne Innstillinger") { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { aapneLenke(u) } }
                    .buttonStyle(Hovedknapp(slag: .sterk))
            }
            if varsler {
                Kort {
                    Valgrad(ikon: "clock", tittel: "Vanlig varsel", verdi: vanlig < 0 ? "Av" : Varseltid.tekst(vanlig), valg: $vanlig) {
                        Text("Av").tag(-1)
                        ForEach(Varseltid.valg, id: \.self) { Text(Varseltid.tekst($0)).tag($0) }
                    }
                    Valgrad(ikon: "sun.max", tittel: "Oppgaver uten klokkeslett", verdi: Norsk.klokke(heldag), valg: $heldag) {
                        ForEach([420, 480, 540, 600, 720, 960], id: \.self) { Text(Norsk.klokke($0)).tag($0) }
                    }
                }
                Hint("Vanlig varsel brukes når du skriver et klokkeslett. Du kan fullføre eller utsette rett fra varselet.")
                if !Varsler.delt.avslaatt {
                    Button("Send et prøvevarsel") { Task { await Varsler.delt.prove() }; handlinger.meld("Varselet kommer om tre sekunder") }
                        .buttonStyle(Hovedknapp(slag: .sterk))
                }
            }
            Kort { Bryterrad(ikon: "app.badge", tittel: "Vis antall på appikonet", paa: $merke) }
        }
        .onChange(of: [varsler ? 1 : 0, heldag, merke ? 1 : 0]) {
            Varsler.delt.planleggSnart()
            if varsler { Varsler.delt.spoerVedBehov() }
        }
        .task { await Varsler.delt.oppdaterStatus() }
    }

    private var sveipside: some View {
        Innstillingsramme(tittel: "Sveip og hurtigvalg") {
            Kort {
                Radinnhold(ikon: "arrow.right", tittel: "Sveip til høyre", verdi: "Fullfør", pil: false)
                Valgrad(ikon: "arrow.left", tittel: "Sveip helt til venstre", verdi: Sveipvalg(rawValue: sveip)?.navn ?? "Utsett", valg: $sveip) {
                    ForEach(Sveipvalg.allCases, id: \.rawValue) { Text($0.navn).tag($0.rawValue) }
                }
            }
            Hint("Hold på en oppgave for å se alle valgene.")
            Kort {
                Bryterrad(ikon: "iphone.radiowaves.left.and.right", tittel: "Følbar respons", paa: $haptikk)
                Bryterrad(ikon: "calendar", tittel: "Uka starter på mandag", paa: $mandag)
            }
        }
    }

    private var widgeter: some View {
        Innstillingsramme(tittel: "Widgeter") {
            Kort(linje: 16) {
                Radinnhold(ikon: "square", tittel: "Liten", under: "Hvor mye som er igjen, og neste oppgave", pil: false)
                Radinnhold(ikon: "rectangle", tittel: "Middels", under: "Dagens oppgaver, som du kan krysse av", pil: false)
                Radinnhold(ikon: "lock", tittel: "Låst skjerm", under: "Neste oppgave og fremdrift", pil: false)
            }
            Hint("Hold på Hjem-skjermen, trykk Rediger, velg Legg til widget og finn Huske.")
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
                    ("Jeg slettet noe ved en feil", "Trykk Angre i meldingen nederst. Den blir stående i fem sekunder."),
                    ("Hvorfor fikk jeg ikke varsel?", "Sjekk at oppgaven har varsel, og at varsler er på både i appen og på telefonen."),
                ], id: \.0) { h in
                    VStack(alignment: .leading, spacing: 0) {
                        Button { withAnimation(.snappy(duration: 0.25)) { aapent = aapent == h.0 ? nil : h.0 } } label: {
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
            Hint("Oppgavene ligger på telefonen. Appen har ingen konto, reklame eller sporing.")
            Hint("Skriften er Hanken Grotesk, lisensiert under SIL Open Font License 1.1.")
        }
    }
}
