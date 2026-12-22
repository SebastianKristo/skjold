import SwiftUI

/* ---------------- Skjold Torden: siden for ett sted ----------------
   Stort stedsnavn, stor tynn temperatur, værtekst og H/L. Overskriften krymper til «Oslo / 0° | Tåke» når du ruller,
   og kortene glir under den. Deretter: Forhold / Nedbør / Vind med timesraden, dagslista, nedbørskartet, feltene,
   MET mot ECMWF, skiføret og Glimt · ukas vær (funksjonene fra før er med). */

struct TVSide: View, Equatable {
    @Environment(Store.self) private var store
    /// Settes mens siden rulles (himmelen går saktere da). Skrives bare, leses aldri her.
    @Environment(TVListeRulling.self) private var rulling: TVListeRulling?
    let sted: WxPlace
    let apne: (TVArk) -> Void
    let apneKart: () -> Void
    let apneSammenligning: () -> Void
    let apneTabell: (WeatherFull) -> Void
    /// Bred skjerm (Mac og iPad): værkortene fordeles etter plassen.
    var bred: Bool = false
    /// Rulleposisjonen og hvor kompakt toppen er. Bare overskriften, masken og den kompakte overskriften leser den,
    /// så selve siden tegnes ikke på nytt mens du ruller.
    @State private var rullPos: TVRull = TVRull()

    @AppStorage("torden.visFoles") private var visFoles = true
    @AppStorage("torden.kompakt") private var kompakt = false
    private var hodeHoyde: CGFloat { 300 - (kompakt ? 22 : 0) - (visFoles ? 0 : 22) }

    /// Siden er den samme så lenge stedet er det samme. Handlingene (apne …) endrer bare tilstand hos forelderen og er
    /// like hver gang. Da slipper alle sidene å bygges på nytt når et ark åpnes eller lukkes, eller når en melding vises.
    static func == (a: TVSide, b: TVSide) -> Bool {
        a.sted == b.sted && a.bred == b.bred
    }

    var body: some View {
        let data: TVData = TVData.shared
        let w: WeatherFull? = data.vaer(for: sted.id, store)
        ZStack(alignment: .top) {
            ScrollView {
                // Leseren lar dagslista holde en dag på skjermen når en annen dag over den lukkes.
                ScrollViewReader { leser in
                    VStack(spacing: kompakt ? 6 : 12) {
                        hode(w)
                        if let w {
                            if data.feil[sted.id] != nil {
                                Text("Viser tidligere vær fra " + w.loadedAt.formatted(date: .abbreviated, time: .shortened))
                                    .font(.callout.weight(.semibold))
                            }
                            innhold(w, leser)
                        } else if let f = data.feil[sted.id] {
                            feil(f)
                        } else {
                            ProgressView().tint(.white).padding(.top, 60)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 120)
                    .frame(maxWidth: bred ? 1440 : 700)
                    .frame(maxWidth: .infinity)
                }
            }
            .scrollIndicators(.hidden)
            // Innholdet ruller helt ned til kanten, bak glasslinja nederst.
            .ignoresSafeArea(edges: .bottom)
            // Bare hvor «kompakt» toppen er (0–1, i 20 trinn) lagres. Å lagre selve rulleposisjonen tegnet hele
            // siden på nytt for hver frame mens du ruller.
            .onScrollGeometryChange(for: CGFloat.self) { g in
                let y: CGFloat = g.contentOffset.y + g.contentInsets.top
                return (Swift.min(1, Swift.max(0, (y - 150) / 40)) * 20).rounded() / 20
            } action: { _, ny in
                if ny != rullPos.kompakt { rullPos.kompakt = ny }
            }
            .onScrollGeometryChange(for: CGFloat.self) { g in
                g.contentOffset.y + g.contentInsets.top
            } action: { _, ny in
                // Overskriften er borte etter 110 pt; lenger ned trengs ingen oppdatering.
                if ny < 130 || rullPos.y < 130 { rullPos.y = Swift.max(0, ny) }
            }
            // Høyden på det synlige feltet, så dagslista kan rulle en dag til en bestemt plass (ikke observert).
            .onScrollGeometryChange(for: CGFloat.self) { g in g.containerSize.height } action: { _, ny in
                rullPos.hoyde = ny
            }
            .onScrollPhaseChange { _, fase in
                if rulling?.aktiv != fase.isScrolling { rulling?.aktiv = fase.isScrolling }
            }
            .mask { TVRulleMaske(rull: rullPos) }
            .refreshable {
                await data.hent(sted, store, tving: true)
                if store.weatherPlace == sted.id { await store.loadWeatherFull(force: true) }
            }
            TVKompaktFade(rull: rullPos) { kompaktHode(w) }
                .allowsHitTesting(false)
        }
        .ignoresSafeArea(edges: .bottom)
        .foregroundStyle(Color.white)
        .environment(\.tordenKortRegn, kortRegn(w))
        .task(id: sted.id) { await data.hent(sted, store) }
    }

    /// Regn (og sludd) på kortene, like sterkt som på himmelen.
    private func kortRegn(_ w: WeatherFull?) -> Double {
        guard let w else { return 0 }
        let v: TVSkyValg = TVSkyValg.fra(w)
        return v.nedfall == .regn || v.nedfall == .sludd ? Swift.max(0.2, Swift.min(1, v.styrke)) : 0
    }

    /* ---------- Overskriften ---------- */

    private func hode(_ w: WeatherFull?) -> some View {
        let gps: Bool = sted.id == Vaer46.gpsId
        return VStack(spacing: 0) {
            if gps && !Vaer46.shared.name.isEmpty {
                HStack(spacing: 4) {
                    Image(systemName: "location.fill").font(.system(size: 12, weight: .bold))
                    Text("MIN POSISJON").font(.system(size: 13, weight: .bold)).tracking(0.6)
                }
                .wrapFade(rullPos, over: 60)
            }
            Text(sted.id == Vaer46.gpsId ? Vaer46.shared.title : (w?.placeName ?? sted.name)).font(.system(size: 36, weight: .regular)).lineLimit(1).minimumScaleFactor(0.6)
            Text(w.map { TVF.grad($0.temp) } ?? "–")
                .font(.system(size: 104, weight: .thin))
                .padding(.leading, 26)
                .wrapFade(rullPos, over: 110, krymp: true)
            Text(w.map { WxFmt22.desc($0.code) } ?? " ").font(.system(size: 22, weight: .semibold))
                .wrapFade(rullPos, over: 110)
            Text(w.map { "H:\(TVF.gradValgfri($0.hi))  L:\(TVF.gradValgfri($0.lo))" } ?? " ").font(.system(size: 20, weight: .semibold))
                .wrapFade(rullPos, over: 110)
            // «Føles som» (vindavkjøling og fuktighet), litt dempet under H og L.
            if visFoles {
                Text(w.map { "Føles som \(TVF.grad($0.feels))" } ?? " ").font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.white.opacity(0.8))
                    .padding(.top, 2)
                    .wrapFade(rullPos, over: 90)
            }
        }
        // Ingen skygge her: skyggen måtte regnes ut på nytt for hver frame mens teksten toner ut og krymper.
        .frame(maxWidth: .infinity)
        .frame(height: hodeHoyde, alignment: .top)
        .padding(.top, 36)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    private func kompaktHode(_ w: WeatherFull?) -> some View {
        VStack(spacing: 0) {
            Text(sted.id == Vaer46.gpsId ? Vaer46.shared.title : (w?.placeName ?? sted.name)).font(.system(size: 30, weight: .regular)).lineLimit(1)
            Text(w.map { TVF.grad($0.temp) + " | " + WxFmt22.desc($0.code) } ?? "").font(.system(size: 20, weight: .semibold))
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 4)
    }

    /* ---------- Kortene ---------- */

    @ViewBuilder
    private func innhold(_ w: WeatherFull, _ leser: ScrollViewProxy) -> some View {
        toppKort(w)
        if bred {
            // Timer, dager, kart og målefelter deler samme rutenett i brede vinduer.
            felter(w, timekort: { timeKort(w) }, prognose: { dagsliste(w, leser) })
            ski
        } else {
            timeKort(w)
            dagsliste(w, leser)
            ski
            felter(w, timekort: { EmptyView() }, prognose: { EmptyView() })
        }
        uke(w)
        bunntekst(w)
    }

    /// Farevarsler fra MET øverst, når det finnes noen for stedet, og nedbør den neste timen.
    /// Begge kan holdes inne for å flyttes ned blant feltene eller skjules (TVToppPlass).
    @ViewBuilder
    private func toppKort(_ w: WeatherFull) -> some View {
        if let lat = w.lat, let lon = w.lon,
           let feil = TVEkstra.delt.varselFeil[TVEkstra.nokkel(lat, lon)] {
            Label(feil, systemImage: "exclamationmark.triangle")
                .font(.callout.weight(.semibold))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding().background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 18))
        }
        TVToppPlass(nokkel: "farevarsel") {
            TVFarevarselKort(w: w) { id in apne(.farevarsel(id)) }
        }
        // Bare når det regner eller snør nå, eller nedbør er på vei den neste timen (MET Nowcast, Norden).
        TVToppPlass(nokkel: "naanedbor") {
            TVNaaNedborKort(w: w)
        }
    }

    private func timeKort(_ w: WeatherFull) -> some View {
        TVTimeKort(w: w) { modus in
            apne(.detalj(modus == TVModus.nedbor ? .nedbor : modus == TVModus.vind ? .vind : .forhold, 0, false))
        }
        // Farevarslene og nedbør den neste timen hentes her, på et kort som alltid vises. Kortene over er tomme
        // til dataene finnes, og en tom visning kjører aldri `.task`.
        .tvHentEkstra(lat: w.lat, lon: w.lon)
    }

    private func dagsliste(_ w: WeatherFull, _ leser: ScrollViewProxy) -> some View {
        TVDagsliste(w: w, apneAlle: { i in apne(.dagVarsel(i)) }, apneTabell: { apneTabell(w) }) { id, y, radHoyde in
            // Uten høyde: rett under den kompakte overskriften øverst. Med: tilbake der dagen sto.
            // scrollTo legger punktet f i raden over punktet f i feltet, så toppen havner på maal når
            // f = maal / (feltets høyde − radens høyde).
            let maal: CGFloat = y ?? 104
            let f: CGFloat = maal / Swift.max(1, rullPos.hoyde - radHoyde)
            leser.scrollTo(id, anchor: UnitPoint(x: 0.5, y: Swift.min(1, Swift.max(0, f))))
        }
    }

    @ViewBuilder
    private var ski: some View {
        if store.weatherPlace == sted.id, let ski = Vaer41.shared.skiData {
            Vaer41SkiCard(s: ski)
        }
    }

    private func felter<Timekort: View, Prognose: View>(_ w: WeatherFull,
            @ViewBuilder timekort: () -> Timekort, @ViewBuilder prognose: () -> Prognose) -> some View {
        // Nedbørskartet er et felt i oppsettet (kan flyttes og skjules).
        TVFelter(w: w, apne: { k in
            Haptics.shared.tap()
            switch k {
            case "kart": apneKart()
            case "vind": apne(.detalj(.vind, 0, false))
            case "maane": apne(.maane)
            case "sol": apne(.sol)
            case "uv": apne(.detalj(.uv, 0, false))
            case "foles": apne(.detalj(.forhold, 0, true))
            case "snitt": apne(.detalj(.forhold, 0, false))
            case "nedbor": apne(.detalj(.nedbor, 0, false))
            case "sikt": apne(.detalj(.sikt, 0, false))
            case "fukt": apne(.detalj(.fukt, 0, false))
            case "trykk": apne(.detalj(.trykk, 0, false))
            case "luft": apne(.luft)
            case "bad": apne(.bad)
            case "sammenlign": apneSammenligning()
            default:
                // Farevarselkortet blant feltene sender «farevarsel:<id>».
                if k.hasPrefix("farevarsel:") { apne(.farevarsel(String(k.dropFirst("farevarsel:".count)))) }
            }
        }, dashbord: bred, timekort: timekort(), prognose: prognose())
    }

    /// Glimt · ukas vær følger innloggingen: uten Torden-server (appen på egen hånd) vises bare været.
    @ViewBuilder
    private func uke(_ w: WeatherFull) -> some View {
        if store.weatherPlace == sted.id, !Konto.lokal {
            WxWeek39Card(w: w)
        }
    }

    private func bunntekst(_ w: WeatherFull) -> some View {
        VStack(spacing: 6) {
            Rectangle().fill(Color.white.opacity(0.2)).frame(height: 1).padding(.vertical, 6)
            Text("Været for \(w.placeName)").font(.system(size: 17, weight: .semibold))
            Text(w.mock ? "Eksempeldata – fikk ikke kontakt med MET." : "Oppdatert " + TVTid.klokke(w.loadedAt))
                .font(.system(size: 14)).foregroundStyle(Color.white.opacity(0.7))
            Button { store.openLink(w.kildeUrl) } label: {
                // Utenfor Norden kommer været fra Open-Meteo (landets egen modell), ellers fra MET (src/vaerappen.js).
                Text(w.kildeUrl.contains("open-meteo")
                     ? "Data fra Open-Meteo (CC BY 4.0), beste modell for stedet ↗"
                     : "Data fra MET Norway (CC BY 4.0) og Open-Meteo ↗").font(.system(size: 13)).underline()
            }
            .buttonStyle(.plain)
            .foregroundStyle(Color.white.opacity(0.75))
        }
        .frame(maxWidth: .infinity)
        .multilineTextAlignment(.center)
        .padding(.top, 4)
    }

    private func feil(_ tekst: String) -> some View {
        VStack(spacing: 12) {
            Text("Fikk ikke hentet været").font(.system(size: 17, weight: .semibold))
            Text(tekst).font(.system(size: 14)).opacity(0.8)
            Button {
                Haptics.shared.tap()
                Task { await TVData.shared.hent(sted, store, tving: true) }
            } label: {
                Text("Prøv igjen").font(.system(size: 15, weight: .semibold))
                    .padding(.horizontal, 18).frame(height: 40)
                    .tordenGlass(Capsule(), interaktiv: true) { v in v.background(Color.white.opacity(0.18), in: Capsule()) }
            }
            .buttonStyle(.plain)
        }
        .multilineTextAlignment(.center)
        .padding(.top, 40)
    }
}


/// Rulleposisjonen til en side. Ligger i en egen observerbar klasse, så bare de små visningene som leser den
/// (overskriften som toner ut) tegnes på nytt mens du ruller, ikke hele siden.
@Observable final class TVRull {
    var y: CGFloat = 0
    /// Hvor kompakt toppen er (0–1, i 20 trinn).
    var kompakt: CGFloat = 0
    /// Høyden på det synlige feltet. Leses bare i handlinger, så den tegner ingenting på nytt.
    @ObservationIgnored var hoyde: CGFloat = 800
}

/// Masken over kortene: de forsvinner under den kompakte overskriften. Leser bare `kompakt`.
struct TVRulleMaske: View {
    let rull: TVRull

    var body: some View {
        let kompakt: Double = Double(rull.kompakt)
        VStack(spacing: 0) {
            Color.black.opacity(1 - kompakt).frame(height: 78)
            LinearGradient(colors: [Color.black.opacity(1 - kompakt), Color.black], startPoint: .top, endPoint: .bottom).frame(height: 18)
            Color.black
        }
    }
}

/// Den kompakte overskriften («Oslo / 0° | Tåke») tones inn når toppen blir kompakt. Leser bare `kompakt`.
struct TVKompaktFade<Innhold: View>: View {
    let rull: TVRull
    @ViewBuilder let innhold: Innhold

    var body: some View {
        innhold.opacity(Double(rull.kompakt))
    }
}

extension View {
    /// Pakker visningen inn i `TVRulleFade`.
    func wrapFade(_ rull: TVRull, over: CGFloat, krymp: Bool = false) -> some View {
        TVRulleFade(rull: rull, over: over, krymp: krymp) { self }
    }
}

/// Toner ut (og krymper) innholdet mens siden rulles. `over` er hvor mange punkter som må rulles før det er borte.
struct TVRulleFade<Innhold: View>: View {
    let rull: TVRull
    let over: CGFloat
    var krymp: Bool = false
    @ViewBuilder let innhold: Innhold

    var body: some View {
        let fade: Double = Double(Swift.max(0, 1 - rull.y / over))
        innhold
            .opacity(fade)
            .scaleEffect(krymp ? 0.85 + 0.15 * fade : 1, anchor: .top)
    }
}
