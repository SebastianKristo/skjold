import SwiftData
import SwiftUI

struct Rotvisning: View {
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @AppStorage(Nokkel.introVist, store: .felles) private var introVist = false
    @State private var glimt = Glimt()

    var body: some View {
        @Bindable var nav = nav
        TabView(selection: $nav.fane) {
            Tab("I dag", systemImage: "sun.max", value: Fane.idag) { Faneside(fane: .idag) { IdagSkjerm() } }
            Tab("Planlagt", systemImage: "calendar", value: Fane.planlagt) { Faneside(fane: .planlagt) { PlanlagtSkjerm() } }
            Tab("Lister", systemImage: "list.bullet", value: Fane.lister) { Faneside(fane: .lister) { ListerSkjerm() } }
            Tab("Søk", systemImage: "magnifyingglass", value: Fane.sok) { Faneside(fane: .sok) { SokSkjerm() } }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tint(Farge.fane)
        .overlay { GlimtLag() }
        .environment(glimt)
        .sheet(item: $nav.ark) { ark in
            switch ark {
            case .ny(let u): NyOppgaveArk(start: u)
            case .liste(let l): ListeArk(liste: l)
            case .smart(let s): SmartlisteArk(smart: s)
            }
        }
        .fullScreenCover(isPresented: .init(get: { !introVist }, set: { introVist = !$0 })) {
            IntroSkjerm { introVist = true }
        }
        .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: RunLoop.main)) { _ in
            nav.idag = .idag
        }
        .onReceive(NotificationCenter.default.publisher(for: .aapneOppgave)) { n in
            if let id = n.userInfo?["id"] as? String, let url = URL(string: "snart://oppgave/\(id)") { nav.aapne(url) }
        }
        #if DEBUG
        .task { DemoSkjerm.vis(nav, handlinger) }
        #endif
        .safeAreaInset(edge: .top, spacing: 0) {
            if handlinger.midlertidig {
                Text("Oppgavene kunne ikke åpnes. Det du skriver nå, blir ikke lagret.")
                    .font(.under).padding(10).frame(maxWidth: .infinity)
                    .background(Farge.fare).foregroundStyle(Farge.bakgrunn)
            }
        }
    }
}

/// En fane med egen navigasjon, plussknapp og melding nederst.
struct Faneside<Innhold: View>: View {
    let fane: Fane
    @ViewBuilder let innhold: Innhold
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger

    private var sti: Binding<[Rute]> {
        Binding(get: { nav.stier[fane] ?? [] }, set: { nav.stier[fane] = $0 })
    }

    private var visPluss: Bool {
        guard !nav.velgerFlere else { return false }
        return switch sti.wrappedValue.last {
        case .oppgave, .innstillinger, .innstilling, .fast(.fullfoert): false
        default: true
        }
    }

    var body: some View {
        NavigationStack(path: sti) {
            innhold.navigationDestination(for: Rute.self) { Rutevisning(rute: $0) }
        }
        .overlay(alignment: .bottomTrailing) {
            VStack(alignment: .trailing, spacing: 12) {
                if visPluss { Plussknapp { nav.nyOppgave() } }
                if let m = handlinger.melding { Meldingslinje(melding: m) { handlinger.angre() } }
            }
            .padding(.horizontal, 18)
            .padding(.bottom, 14)
            .animation(.snappy(duration: 0.25), value: visPluss)
        }
    }
}

struct Rutevisning: View {
    let rute: Rute

    var body: some View {
        switch rute {
        case .oppgave(let id): Oppslag<Oppgave, _>(#Predicate { $0.id == id && $0.slettet == nil }) { OppgaveSkjerm(oppgave: $0) }
        case .liste(let id): Oppslag<Liste, _>(#Predicate { $0.id == id && $0.slettet == nil }) { ListeSkjerm(liste: $0) }
        case .smart(let id): Oppslag<Smartliste, _>(#Predicate { $0.id == id }) { UtvalgSkjerm(kilde: .smart($0)) }
        case .fast(let f): UtvalgSkjerm(kilde: .fast(f))
        case .etikett(let e): UtvalgSkjerm(kilde: .etikett(e))
        case .innstillinger: InnstillingerSkjerm()
        case .innstilling(let s): InnstillingSkjerm(side: s)
        }
    }
}

/// Henter ett element, og går tilbake hvis det er slettet.
struct Oppslag<Element: PersistentModel, Innhold: View>: View {
    @Query private var treff: [Element]
    @Environment(\.dismiss) private var lukk
    private let innhold: (Element) -> Innhold

    init(_ filter: Predicate<Element>, @ViewBuilder innhold: @escaping (Element) -> Innhold) {
        _treff = Query(filter: filter)
        self.innhold = innhold
    }

    var body: some View {
        if let e = treff.first {
            innhold(e)
        } else {
            Farge.bakgrunn.ignoresSafeArea().onAppear { lukk() }
        }
    }
}

#if DEBUG
@MainActor
enum DemoSkjerm {
    static func vis(_ nav: Navigasjon, _ h: Handlinger) {
        guard let s = Demo.skjerm else { return }
        let k = h.kontekst
        func oppgave(_ t: String) -> UUID { (try? k.fetch(FetchDescriptor<Oppgave>()))?.first { $0.tittel == t }?.id ?? UUID() }
        func liste(_ n: String) -> Liste? { (try? k.fetch(FetchDescriptor<Liste>()))?.first { $0.navn == n } }
        switch s {
        case "planlagt": nav.fane = .planlagt
        case "lister": nav.fane = .lister
        case "sok": nav.fane = .sok
        case "liste": nav.fane = .lister; if let l = liste("Hjem") { nav.gaa(.liste(l.id)) }
        case "kolonner": nav.fane = .lister; if let l = liste("Hjem") { l.kolonner = true; nav.gaa(.liste(l.id)) }
        case "smart": nav.fane = .lister; if let sm = try? k.fetch(FetchDescriptor<Smartliste>()).first { nav.gaa(.smart(sm.id)) }
        case "oppgave": nav.gaa(.oppgave(oppgave("Kjøre Ella til håndball")))
        case "ny": nav.nyOppgave()
        case "nyliste": nav.fane = .lister; nav.ark = .liste(nil)
        case "nysmart": nav.fane = .lister; nav.ark = .smart(nil)
        case "innstillinger": nav.gaa(.innstillinger)
        case "utseende": nav.sti = [.innstillinger, .innstilling(.utseende)]
        case "varsler": nav.sti = [.innstillinger, .innstilling(.varsler)]
        case "sveip": nav.sti = [.innstillinger, .innstilling(.sveip)]
        case "widgeter": nav.sti = [.innstillinger, .innstilling(.widgeter)]
        case "hjelp": nav.sti = [.innstillinger, .innstilling(.hjelp)]
        case "om": nav.sti = [.innstillinger, .innstilling(.om)]
        default: break
        }
    }
}
#endif
