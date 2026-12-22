import SwiftUI

/* ---------------- Skjold Torden: sidene du blar mellom, og linja nederst ----------------
   Én side per sted (Min posisjon først). Himmelen bak følger stedet du ser på. Bunnlinja er Liquid Glass: kartknapp til
   venstre, sidepunkter med posisjonspil i midten og listeknapp til høyre. Detaljarkene, månen, sola, kartet og
   MET mot ECMWF åpnes herfra. */

private struct TVVarseltabellValg: Identifiable {
    let id = UUID()
    let w: WeatherFull
}

struct TVSider: View {
    @Environment(Store.self) private var store
    @Environment(TordenStore.self) private var torden
    @Binding var valgt: String
    let tilListe: () -> Void
    /// Bred skjerm (Mac og iPad på tvers): stedslista står i et sidepanel, så her vises bare det valgte stedet, uten
    /// sveip mellom sidene og uten linja nederst.
    var bred: Bool = false
    /// Sidepanelet flyttes: sett værtegningen på pause mens bredden endres.
    var sidepanelBevegerSeg: Bool = false
    @State private var ark: TVArk?
    @State private var kart: Bool = false
    @State private var sammenlign: Bool = false
    /// Været for akkurat stedet som åpnet tabellen. Beholdes mens arket er åpent.
    @State private var varseltabell: TVVarseltabellValg?
    /// Om sidene sveipes akkurat nå. En vanlig klasse (ikke observert), så den ikke tegner noe på nytt.
    @State private var sveip: TVSveip = TVSveip()
    /// Om en side rulles. Himmelen går saktere mens du ruller; bare himmelen leser denne.
    @State private var rulling: TVListeRulling = TVListeRulling()
    /// Stedet himmelen viser. Følger `valgt`, men byttes først når sveipet har stoppet: å lage og tone inn en ny himmel
    /// midt i sveipet (når valget skifter halvveis) fikk sidene til å stoppe opp.
    @State private var himmelSted: String = ""

    var body: some View {
        let data: TVData = TVData.shared
        let steder: [WxPlace] = data.steder(store)
        let w: WeatherFull? = data.vaer(for: valgt, store)
        let himmelW: WeatherFull? = data.vaer(for: himmelSted.isEmpty ? valgt : himmelSted, store)
        // Himmelen står stille når kart, sammenligning eller varseltabell dekker hele skjermen. Under vanlige
        // detaljark fortsetter den (den synes i kanten øverst og bak arket når det dras ned).
        let dekket: Bool = kart || sammenlign || varseltabell != nil || sidepanelBevegerSeg
        ZStack(alignment: .bottom) {
            TVHimmel(w: himmelW, rulling: rulling)
                .id(himmelNokkel(himmelW))
                .transition(.opacity)
                .animation(.easeInOut(duration: 0.6), value: himmelNokkel(himmelW))
                .environment(\.tordenAnimasjonPause, dekket)
            if bred {
                bredSide(steder)
            } else {
                // Sidene: vannrett rulling med sidevise stopp. (TabView med .page klipte innholdet over hjemmelinja, så
                // kortene stoppet over glasslinja i stedet for å gå helt ned til kanten.)
                ScrollViewReader { leser in
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 0) {
                        ForEach(steder) { s in
                            // Equatable: sidene bygges ikke på nytt når et ark åpnes eller lukkes (bare når stedet endres,
                            // eller når dataene siden selv leser endres).
                            TVSide(sted: s, apne: { a in ark = a }, apneKart: { kart = true }, apneSammenligning: { sammenlign = true },
                                   apneTabell: { varseltabell = TVVarseltabellValg(w: $0) })
                                .equatable()
                                // Bare siden du ser på, har levende symboler. De andre (bygget ved siden av) står stille.
                                .environment(\.tordenAnimasjonPause, s.id != valgt || kart || sammenlign || varseltabell != nil)
                                .containerRelativeFrame(.horizontal)
                                .id(s.id)
                        }
                    }
                    .scrollTargetLayout()
                }
                .environment(rulling)
                .scrollTargetBehavior(.paging)
                .scrollIndicators(.hidden)
                .scrollPosition(id: Binding<String?>(get: { valgt }, set: { if let v = $0 { valgt = v } }))
                // Det valgte stedet lagres og været hentes når sveipet har stoppet, ikke midt i det. Da bygges ikke sidene
                // på nytt mens de glir.
                .onScrollPhaseChange { _, fase in
                    sveip.aktiv = fase.isScrolling
                    TVSveipStatus.aktiv = fase.isScrolling
                    rulling.aktiv = fase.isScrolling
                    if !fase.isScrolling {
                        velg(valgt)
                        if himmelSted != valgt { himmelSted = valgt }
                    }
                }
                .ignoresSafeArea(edges: .bottom)
                // Rullefeltet kan bli stående på første side når det vises (selv om valget er et annet sted), og tror
                // likevel at det står på det valgte. Rull dit eksplisitt, uten animasjon, når sidene er lagt ut.
                .onAppear {
                    let id: String = valgt
                    Task { @MainActor in
                        var t: Transaction = Transaction()
                        t.disablesAnimations = true
                        withTransaction(t) { leser.scrollTo(id, anchor: .leading) }
                    }
                }
                }
                // Linja står lavt, ned mot hjemmelinja: 12 pt inn i den sikre sonen nederst (omtrent 22 pt fra kanten på
                // iPhone), men aldri nærmere kanten enn 16 pt (iPad og Mac uten hjemmelinje).
                GeometryReader { g in
                    TVBunnlinje(steder: steder, valgt: $valgt, kart: { kart = true }, liste: tilListe)
                        .padding(.horizontal, 18)
                        .padding(.bottom, Swift.max(16, g.safeAreaInsets.bottom - 12))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                        .ignoresSafeArea(edges: .bottom)
                }
            }
        }
        .preferredColorScheme(.dark)
        // Kartknappen tilhører vinduet, ikke værkortet som bytter identitet ved stedsbytte.
        .overlay(alignment: .topTrailing) {
            if bred {
                TVGlassKnapp(ikon: "map", navn: "Kart", storrelse: 44) { kart = true }
                    .padding(.top, 12).padding(.trailing, 16)
            }
        }
        .overlay(alignment: .top) { TVToastLag() }
        .onAppear {
            rett(steder)
            himmelSted = valgt
            forvarmNaboer(valgt)
        }
        .onChange(of: valgt) { _, ny in
            if !sveip.aktiv && !ny.isEmpty { himmelSted = ny }
            guard !ny.isEmpty, store.weatherPlace != ny else { return }
            Haptics.shared.select()
            if !sveip.aktiv { velg(ny) }
        }
        .onChange(of: steder.map(\.id)) { _, _ in rett(data.steder(store)) }
        .onChange(of: store.weatherFull?.loadedAt) { _, _ in data.taVare(store) }
        .sheet(item: $ark) { a in
            arkVisning(a)
                .presentationDetents([.large])
                .presentationBackground(Color(red: 0.11, green: 0.11, blue: 0.12))
                .environment(store)
                .environment(torden)
        }
        .fullScreenCover(isPresented: $kart) {
            TVKart(navn: w?.placeName ?? store.weatherPlaceObj?.name ?? "Kart",
                   lat: w?.lat ?? store.weatherPlaceObj?.lat ?? 59.91,
                   lon: w?.lon ?? store.weatherPlaceObj?.lon ?? 10.75, w: w)
                .edgeSwipeClose30 { kart = false }
                .environment(store)
                .environment(torden)
        }
        .fullScreenCover(item: $varseltabell) { valg in
            TVVarseltabellArk(w: valg.w)
                .environment(store)
                .environment(torden)
        }
        .fullScreenCover(isPresented: $sammenlign) {
            if let w {
                TVSammenlignArk(w: w)
                    .edgeSwipeClose30 { sammenlign = false }
                    .environment(store)
                    .environment(torden)
            }
        }
    }

    /// Det valgte stedet alene. Kartknappen ligger i den felles kontrollflaten over siden.
    @ViewBuilder
    private func bredSide(_ steder: [WxPlace]) -> some View {
        if let s = steder.first(where: { $0.id == valgt }) ?? steder.first {
            TVSide(sted: s, apne: { a in ark = a }, apneKart: { kart = true }, apneSammenligning: { sammenlign = true },
                   apneTabell: { varseltabell = TVVarseltabellValg(w: $0) }, bred: true)
                .equatable()
                .environment(\.tordenAnimasjonPause, kart || sammenlign || varseltabell != nil || sidepanelBevegerSeg)
                .environment(rulling)
                .id(s.id)
                .transition(.opacity)

        }
    }

    private func himmelNokkel(_ w: WeatherFull?) -> String {
        guard let w else { return "tom" }
        return "\(wxFxKind22(w.code, night: !w.isDay))-\(w.code)"
    }

    @ViewBuilder
    private func arkVisning(_ a: TVArk) -> some View {
        if let w = TVData.shared.vaer(for: valgt, store) {
            switch a {
            case .detalj(let m, let d, let f): TVDetaljArk(w: w, maal: m, dag: d, foles: f)
            case .maane: TVMaaneArk(w: w)
            case .sol: TVSolArk(w: w)
            case .dagVarsel(let i): TVDagVarselArk(w: w, fraDag: i)
            case .luft: TVLuftArk(w: w)
            case .bad: TVBadArk(w: w)
            case .farevarsel(let id): TVFarevarselArk(w: w, forst: id)
            }
        }
    }

    /// Sørger for at valgt side finnes (et sted kan ha fått ny id fra serveren, eller blitt slettet).
    private func rett(_ steder: [WxPlace]) {
        if steder.contains(where: { $0.id == valgt }) { return }
        if steder.contains(where: { $0.id == store.weatherPlace }) { valgt = store.weatherPlace; return }
        if let f = steder.first { valgt = f.id }
    }

    /// Ny side: den blir det valgte stedet (som før), og været hentes for den.
    private func velg(_ id: String) {
        guard !id.isEmpty, store.weatherPlace != id else { return }
        if id != Vaer46.gpsId { UserDefaults.standard.set(true, forKey: "vaer46_user_pick") }
        store.weatherPlace = id
        if id == Vaer46.gpsId { Task { await Vaer46.shared.refresh(store) } }
        // Været er hentet for under et kvarter siden (sidene henter selv): bruk det. Å hente og tolke det på nytt for
        // hvert sveip, og så tegne alle sidene på nytt, var det som fikk sveipet til å stoppe opp.
        // Skiføret kommer bare med Store sin henting, så det huskes per sted (første gang hentes alt som før).
        if let w = TVData.shared.vaer(for: id, store), Date().timeIntervalSince(w.loadedAt) < 15 * 60, let ski = TVSkiMinne.ski[id] {
            if store.weatherFull?.placeId != id { store.weatherFull = w }
            Vaer41.shared.skiData = ski
            forvarmNaboer(id)
            return
        }
        Task {
            await store.loadWeatherFull(force: true)
            if store.weatherPlace == id { TVSkiMinne.ski[id] = .some(Vaer41.shared.skiData) }
            TVData.shared.taVare(store)
            forvarmNaboer(id)
        }
    }

    /// Lager himmelen for stedene til venstre og høyre i bakgrunnen, så sveipet dit ikke hakker.
    private func forvarmNaboer(_ id: String) {
        let data: TVData = TVData.shared
        let steder: [WxPlace] = data.steder(store)
        guard let i = steder.firstIndex(where: { $0.id == id }) else { return }
        let naboer: [WxPlace] = [i - 1, i + 1].filter { steder.indices.contains($0) }.map { steder[$0] }
        let valg: [TVSkyValg] = naboer.compactMap { s in data.vaer(for: s.id, store).map { TVSkyValg.fra($0) } }
        TVSkyLager.forvarm(valg)
    }
}

/// Skiføret for hvert sted (også «ingen»), fra siste gang Store hentet været der.
@MainActor enum TVSkiMinne {
    static var ski: [String: Ski41?] = [:]
}

/// Om sidene sveipes. Ikke observert: den leses bare i handlingene, aldri i body.
final class TVSveip {
    var aktiv: Bool = false
}

/// Meldingen øverst. Egen visning, så bare den tegnes på nytt når en melding kommer eller går, ikke alle sidene.
struct TVToastLag: View {
    @Environment(TordenStore.self) private var torden

    var body: some View {
        if let t = torden.toast { Toast(tekst: t).padding(.top, 8) }
    }
}

/// Linja nederst: kart, sidepunktene og lista.
struct TVBunnlinje: View {
    let steder: [WxPlace]
    @Binding var valgt: String
    let kart: () -> Void
    let liste: () -> Void

    var body: some View {
        HStack {
            TVGlassKnapp(ikon: "map", navn: "Kart", storrelse: 50, handling: kart)
            Spacer(minLength: 8)
            punkter
            Spacer(minLength: 8)
            TVGlassKnapp(ikon: "list.bullet", navn: "Steder", storrelse: 50, handling: liste)
        }
        .tordenGlassGruppe(avstand: 16)
    }

    private var punkter: some View {
        HStack(spacing: 9) {
            ForEach(steder.prefix(12)) { s in
                Button {
                    Haptics.shared.select()
                    withAnimation(.easeInOut(duration: 0.3)) { valgt = s.id }
                } label: {
                    Group {
                        if s.id == Vaer46.gpsId {
                            Image(systemName: "location.fill").font(.system(size: 11, weight: .bold))
                        } else {
                            Circle().frame(width: 8, height: 8)
                        }
                    }
                    .foregroundStyle(Color.white.opacity(s.id == valgt ? 1 : 0.4))
                    .frame(width: 14, height: 30)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(s.name)
                .accessibilityAddTraits(s.id == valgt ? .isSelected : [])
            }
        }
        .padding(.horizontal, 18)
        .frame(height: 50)
        .tordenGlass(Capsule(), interaktiv: true) { v in
            v.background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1))
        }
    }
}
