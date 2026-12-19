import SwiftUI

/* ---------------- Skjold Torden: roten for værsiden ----------------
   Stedslista ligger under. Siden for et sted legges over hele skjermen og vokser ut fra kortet i lista
   (navigationTransition(.zoom)). Appen åpner rett på det valgte stedet, uten animasjon.
   På en bred skjerm kan stedslista skjules, slik at været bruker hele vinduet. */

struct TVRot: View {
    @Environment(Store.self) private var store
    @Environment(TordenStore.self) private var torden
    @Namespace private var zoom
    @State private var valgt: String = ""
    @State private var visSted: Bool = false
    @State private var startet: Bool = false
    /// Ved oppstart dekkes stedslista av himmelen til siden for stedet er på plass, så lista ikke blinker forbi.
    @State private var dekkLista: Bool = true
    @AppStorage(TVEnhet.tempNokkel) private var tempEnhet: String = "c"
    @AppStorage(TVEnhet.vindNokkel) private var vindEnhet: String = "ms"
    @Environment(\.horizontalSizeClass) private var storrelse
    @Environment(\.accessibilityReduceMotion) private var reduserBevegelse
    // Visningstilstanden må endres synkront i animasjonstransaksjonen. UserDefaults brukes
    // til å huske valget, ikke til å drive animasjonen via en senere AppStorage-oppdatering.
    @State private var sidepanelSkjult = UserDefaults.standard.bool(forKey: "torden.sidepanel.skjult")
    @State private var sidepanelBevegerSeg = false
    @State private var sidepanelGenerasjon = 0

    /// Bredden der sidepanelet tas i bruk. Under det får siden for stedet for liten plass ved siden av lista.
    private let bredGrense: CGFloat = 740

    var body: some View {
        GeometryReader { g in
            if storrelse == .regular && g.size.width >= bredGrense {
                bredVisning(g.size.width)
            } else {
                smalVisning
            }
        }
        .onAppear {
            guard !startet else { return }
            startet = true
            let steder: [WxPlace] = TVData.shared.steder(store)
            let id: String = steder.contains(where: { $0.id == store.weatherPlace }) ? store.weatherPlace : (steder.first?.id ?? store.weatherPlace)
            valgt = id
            // Første gang: rett på stedet, uten animasjon.
            var t: Transaction = Transaction()
            t.disablesAnimations = true
            withTransaction(t) { visSted = true }
            // Sikkerhetsnett: dekket forsvinner uansett etter tre sekunder.
            Task { try? await Task.sleep(for: .seconds(3)); dekkLista = false }
        }
        .onChange(of: sidepanelSkjult) { _, skjult in
            UserDefaults.standard.set(skjult, forKey: "torden.sidepanel.skjult")
        }
        .onChange(of: Vaer46.shared.name) { _, _ in
            TVData.shared.oppdaterPosisjonsnavn(store)
        }
        // Trykk på widgeten: torden://sted/<id> åpner stedet.
        .onOpenURL { url in
            guard url.scheme == "torden", url.host == "sted" else { return }
            let id: String = url.lastPathComponent
            guard !id.isEmpty, TVData.shared.steder(store).contains(where: { $0.id == id }) else { return }
            valgt = id
            visSted = true
        }
        .task {
            await store.loadWeatherFull()
            TVData.shared.taVare(store)
            await store.loadWeatherPlaces()
            await Vaer41.shared.load(store)
            await TVData.shared.hentAlle(store)
        }
    }

    /// Stedslista og været ligger ved siden av hverandre. Det valgte stedet og rullingen beholdes når lista skjules.
    private func bredVisning(_ bredde: CGFloat) -> some View {
        let panelbredde = Swift.min(340, Swift.max(280, bredde * 0.33)) + 1
        let vaerbredde = Swift.max(0, bredde - (sidepanelSkjult ? 0 : panelbredde))
        return ZStack(alignment: .topLeading) {
            // Gi SwiftUI de to endelige rammene, slik at den kan interpolere geometrien selv.
            // Ikke mål hele dashbordet på nytt manuelt for hvert steg i en animert Layout.
            TVSider(valgt: $valgt, tilListe: {}, bred: true, sidepanelBevegerSeg: sidepanelBevegerSeg)
                .frame(width: vaerbredde)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)

            // Panelet beholder fast bredde og samme forekomst. Bare posisjonen animeres;
            // søkefeltet, stedskortene og rulleposisjonen skal ikke komprimeres eller fjernes.
            HStack(spacing: 0) {
                TVStedsliste(zoom: zoom, apne: { id in
                    withAnimation(reduserBevegelse ? nil : .easeInOut(duration: 0.25)) { valgt = id }
                    visSted = true
                }, valgt: valgt, smal: true, sidepanelSynlig: !sidepanelSkjult)
                .frame(width: panelbredde - 1)
                Rectangle().fill(Color.white.opacity(0.08)).frame(width: 1).ignoresSafeArea()
            }
            .frame(width: panelbredde)
            .environment(\.tordenAnimasjonPause, sidepanelSkjult || sidepanelBevegerSeg)
            .offset(x: sidepanelSkjult ? -panelbredde : 0)
            .allowsHitTesting(!sidepanelSkjult)
            .accessibilityHidden(sidepanelSkjult)
            .zIndex(1)

            // Én knapp i samme koordinatsystem som panelet. Den flyttes med panelet,
            // i stedet for at to glassknapper toner inn og ut på forskjellige steder.
            TVGlassKnapp(ikon: "sidebar.leading",
                         navn: sidepanelSkjult ? "Vis stedslisten" : "Skjul stedslisten",
                         storrelse: 46, handling: byttSidepanel)
                .padding(.top, 8)
                .offset(x: sidepanelSkjult ? 16 : panelbredde - 1 - 16 - 46)
                .accessibilityIdentifier("torden.sidepanel")
                .zIndex(2)
        }
        .id(tempEnhet + vindEnhet)
        .background(T.vaerPanelBunn.ignoresSafeArea())
    }

    private func byttSidepanel() {
        sidepanelGenerasjon += 1
        let generasjon = sidepanelGenerasjon
        guard !reduserBevegelse else {
            var t = Transaction()
            t.disablesAnimations = true
            withTransaction(t) {
                sidepanelSkjult.toggle()
                sidepanelBevegerSeg = false
            }
            return
        }
        // Én transaksjon styrer knappen, panelet og værvisningens ramme.
        // Bakgrunnen og symbolene får hvile mens layouten endres. Nytt trykk kan snu bevegelsen.
        sidepanelBevegerSeg = true
        withAnimation(sidepanelAnimasjon, completionCriteria: .logicallyComplete) {
            sidepanelSkjult.toggle()
        } completion: {
            if generasjon == sidepanelGenerasjon { sidepanelBevegerSeg = false }
        }
    }

    private var sidepanelAnimasjon: Animation {
        #if targetEnvironment(macCatalyst)
        return .smooth(duration: 0.35, extraBounce: 0)
        #else
        return .easeInOut(duration: 0.28)
        #endif
    }

    /// iPhone (og smale vinduer): lista under, stedet over hele skjermen.
    private var smalVisning: some View {
        TVStedsliste(zoom: zoom, apne: { id in
            valgt = id
            visSted = true
        })
        // Himlene i kortene står stille mens siden for et sted ligger over lista.
        .environment(\.tordenAnimasjonPause, visSted)
        .id(tempEnhet + vindEnhet)
        .overlay {
            if dekkLista {
                TVHimmel(w: store.weatherFull)
                    .ignoresSafeArea()
                    .transition(.identity)
            }
        }
        .fullScreenCover(isPresented: $visSted) {
            TVSider(valgt: $valgt) { visSted = false }
                .id(tempEnhet + vindEnhet)
                .navigationTransition(.zoom(sourceID: valgt, in: zoom))
                .environment(store)
                .environment(torden)
                .task {
                    // Tar bort dekket når siden har zoomet ferdig inn.
                    guard dekkLista else { return }
                    try? await Task.sleep(for: .milliseconds(700))
                    dekkLista = false
                }
        }
    }
}
