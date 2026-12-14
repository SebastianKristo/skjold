import SwiftUI
import CoreLocation

/* ---------------- Skjold Torden: søk og Mine steder ---------------- */
// Søkefelt øverst (Kartverket i Norge, «Søk i hele verden» med Nominatim når du ber om det, aldri mens du skriver),
// Mine steder med de tre neste dagene, Min posisjon (følger telefonen) og Sist besøkt.

@MainActor
final class Posisjon: NSObject, CLLocationManagerDelegate {
    static let delt = Posisjon()
    private let mgr = CLLocationManager()
    private var venter: [CheckedContinuation<CLLocation?, Never>] = []

    override init() {
        super.init()
        mgr.delegate = self
        mgr.desiredAccuracy = kCLLocationAccuracyKilometer
    }

    var tillatt: Bool {
        let s = mgr.authorizationStatus
        #if os(macOS)
        return s == .authorizedAlways || s == .authorized
        #else
        return s == .authorizedWhenInUse || s == .authorizedAlways
        #endif
    }

    func hent() async -> CLLocation? {
        await withCheckedContinuation { k in
            venter.append(k)
            if mgr.authorizationStatus == .notDetermined {
                #if os(macOS)
                mgr.requestAlwaysAuthorization()
                #else
                mgr.requestWhenInUseAuthorization()
                #endif
            } else if mgr.authorizationStatus == .denied || mgr.authorizationStatus == .restricted {
                lever(nil)
            } else {
                mgr.requestLocation()
            }
        }
    }

    private func lever(_ l: CLLocation?) {
        let v = venter
        venter = []
        v.forEach { $0.resume(returning: l) }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            guard !self.venter.isEmpty else { return }
            switch manager.authorizationStatus {
            case .notDetermined: break
            case .denied, .restricted: self.lever(nil)
            default: manager.requestLocation()
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let l = locations.last
        Task { @MainActor in self.lever(l) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.lever(nil) }
    }
}

struct StederView: View {
    @Environment(TordenStore.self) private var store
    @State private var tekst = ""
    @State private var treff: [Sted] = []
    @State private var sokt = false
    @State private var verden = false
    @State private var soker = false
    @State private var feil: String?
    @State private var henterPosisjon = false
    @State private var nyttNavn: Sted?
    @State private var navnTekst = ""
    @FocusState private var fokus: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text("Søk etter sted").font(S.sora(17, .semibold)).foregroundStyle(T.tekst).padding(.top, 14)
                sokefelt
                if sokt { resultater } else { mineSteder; sistBesokt }
                KrediteringLinje(kilder: ["met", "kartverket", "osm"])
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
            .frame(maxWidth: innholdBredde)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .mykKant()
        .scrollDismissesKeyboard(.interactively)
        .task {
            await store.hentOversikt()
            await store.hentNylige()
        }
        .alert("Gi nytt navn", isPresented: Binding(get: { nyttNavn != nil }, set: { if !$0 { nyttNavn = nil } })) {
            TextField("Navn", text: $navnTekst)
            Button("Lagre") { if let s = nyttNavn { Task { await store.giNyttNavn(s, navnTekst) } } }
            Button("Bruk stedsnavnet") { if let s = nyttNavn { Task { await store.giNyttNavn(s, "") } } }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private var sokefelt: some View {
        HStack(spacing: 12) {
            Image(systemName: "magnifyingglass").font(.system(size: 19)).foregroundStyle(T.svak)
            TextField("Sted, adresse eller fjelltopp", text: $tekst)
                .textFieldStyle(.plain)
                .font(S.sora(18))
                .foregroundStyle(T.tekst)
                .focused($fokus)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .onSubmit { sok(verden: false) }
            if !tekst.isEmpty {
                Button { tekst = ""; treff = []; sokt = false; feil = nil } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(T.svak)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Tøm søket")
            }
        }
        .padding(.horizontal, 20)
        .frame(height: 60)
        .glass(Capsule(), tonet: Color(hex: 0x2B3CA8).opacity(0.25))
    }

    private func sok(verden v: Bool) {
        let q = tekst.trimmingCharacters(in: .whitespaces)
        guard q.count >= 2 else { return }
        soker = true
        feil = nil
        verden = v
        Task {
            defer { soker = false }
            do { treff = try await store.sok(q, verden: v); sokt = true }
            catch { feil = (error as? TordenFeil)?.melding ?? "Søket feilet."; sokt = true }
        }
    }

    @ViewBuilder
    private var resultater: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(verden ? "Treff i hele verden" : "Treff i Norge").font(S.sora(26, .semibold)).foregroundStyle(T.tekst)
                Spacer()
                if soker { ProgressView().tint(.white) }
            }
            .padding(.bottom, 12)
            if let feil { Text(feil).font(S.sora(15)).foregroundStyle(T.rod).padding(.vertical, 8) }
            if treff.isEmpty, !soker, feil == nil {
                Text("Fant ingen steder som heter «\(tekst)».").font(S.sora(16)).foregroundStyle(T.dempet).padding(.vertical, 12)
            }
            ForEach(treff) { s in
                Divider().overlay(T.linje)
                Button { store.velg(s) } label: {
                    HStack(spacing: 14) {
                        Image(systemName: "mappin.and.ellipse").foregroundStyle(T.dempet).frame(width: 24)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.navn).font(S.sora(19, .semibold)).foregroundStyle(T.tekst)
                            if let b = s.beskrivelse, !b.isEmpty { Text(b).font(S.sora(14)).foregroundStyle(T.dempet) }
                        }
                        Spacer()
                        stjerne(s)
                    }
                    .padding(.vertical, 14)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            if !verden {
                Button { sok(verden: true) } label: {
                    Label("Søk i hele verden", systemImage: "globe.europe.africa")
                        .font(S.sora(16, .semibold)).foregroundStyle(T.tekst)
                }
                .glassKnapp()
                .controlSize(.large)
                .padding(.top, 18)
            }
        }
    }

    private func stjerne(_ s: Sted) -> some View {
        let fav = store.mine.contains { $0.id == s.id }
        return Button { Task { await store.byttFavoritt(s) } } label: {
            Image(systemName: fav ? "star.fill" : "star").font(.system(size: 22)).foregroundStyle(fav ? T.gullLys : T.dempet)
                .frame(width: 44, height: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(fav ? "Fjern \(s.navn) fra Mine steder" : "Legg \(s.navn) til i Mine steder")
    }

    // ── Mine steder ─────────────────────────────────────────────────────────

    private var dagHoder: [String] {
        let forste = store.oversikt.first?.dager ?? []
        return forste.prefix(3).map { F.kortUkedag($0.dato) }
    }

    private var mineSteder: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Mine steder").font(S.sora(28, .semibold)).foregroundStyle(T.tekst)
                Spacer()
                ForEach(dagHoder, id: \.self) { d in
                    Text(d).font(S.sora(16)).foregroundStyle(T.dempet).frame(width: 54)
                }
            }
            .padding(.bottom, 14)

            minPosisjonRad
            ForEach(store.mine) { s in
                Divider().overlay(T.linje)
                let o = store.oversikt.first { $0.sted.id == s.id }
                Button { store.velg(s) } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "star.fill").font(.system(size: 22)).foregroundStyle(T.gullLys)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.navn).font(S.sora(20, .semibold)).foregroundStyle(T.tekst).lineLimit(1).minimumScaleFactor(0.7)
                            if let e = s.egetNavn, !e.isEmpty, let n = s.stedsnavn, n != e {
                                Text(n).font(S.sora(13)).foregroundStyle(T.dempet)
                            }
                        }
                        Spacer(minLength: 4)
                        tredager(o?.dager ?? [])
                    }
                    .padding(.vertical, 18)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .contextMenu {
                    Button { navnTekst = s.egetNavn ?? s.navn; nyttNavn = s } label: { Label("Gi nytt navn", systemImage: "pencil") }
                    Button { Task { await store.flytt(s, opp: true) } } label: { Label("Flytt opp", systemImage: "arrow.up") }
                    Button { Task { await store.flytt(s, opp: false) } } label: { Label("Flytt ned", systemImage: "arrow.down") }
                    Button(role: .destructive) { Task { await store.byttFavoritt(s) } } label: { Label("Fjern fra Mine steder", systemImage: "star.slash") }
                }
            }
            if store.mine.isEmpty {
                Text("Trykk på stjernen øverst for å legge til steder.").font(S.sora(15)).foregroundStyle(T.dempet).padding(.top, 14)
            } else {
                Text("Hold inne et sted for å gi det nytt navn, flytte eller fjerne det.").font(S.sora(13)).foregroundStyle(T.svak).padding(.top, 10)
            }
        }
    }

    private var minPosisjonRad: some View {
        Button {
            henterPosisjon = true
            Task {
                defer { henterPosisjon = false }
                guard let l = await Posisjon.delt.hent() else { store.vis("Fikk ikke posisjonen. Sjekk tillatelsen i Innstillinger."); return }
                if let s = await store.stedFor(lat: l.coordinate.latitude, lon: l.coordinate.longitude) {
                    store.minPosisjon = s
                    store.velg(s)
                }
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "location").font(.system(size: 22)).foregroundStyle(Color(hex: 0x8FB4FF))
                VStack(alignment: .leading, spacing: 2) {
                    Text(store.minPosisjon?.navn ?? "Min posisjon").font(S.sora(20, .semibold)).foregroundStyle(T.tekst)
                    Text(store.minPosisjon == nil ? "Vis været der du er" : "Min posisjon · følger telefonen").font(S.sora(14)).foregroundStyle(T.dempet)
                }
                Spacer()
                if henterPosisjon { ProgressView().tint(.white) }
            }
            .padding(.vertical, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func tredager(_ dager: [OversiktDag]) -> some View {
        HStack(spacing: 0) {
            ForEach(Array(dager.prefix(3).enumerated()), id: \.offset) { i, d in
                VStack(spacing: 6) {
                    // I dag er animert (diskret), de neste dagene står stille.
                    VaerSymbol(kode: dagKode(d.symbol), storrelse: 36, animert: i == 0)
                    TempTekst(verdi: d.tmaks, font: S.sora(19, .semibold))
                }
                .frame(width: 54)
            }
        }
    }

    @ViewBuilder
    private var sistBesokt: some View {
        let nylige = store.nylige.filter { n in !store.mine.contains { $0.id == n.id } }
        if !nylige.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Sist besøkt").font(S.sora(28, .semibold)).foregroundStyle(T.tekst)
                    Spacer()
                    Button("Tøm") { Task { await store.tomNylige() } }
                        .font(S.sora(15)).foregroundStyle(T.dempet).buttonStyle(.plain)
                }
                .padding(.bottom, 10)
                ForEach(nylige) { s in
                    Divider().overlay(T.linje)
                    HStack(spacing: 6) {
                        stjerne(s)
                        Button { store.velg(s) } label: {
                            Text(s.navn).font(S.sora(20)).foregroundStyle(T.tekst)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.vertical, 18)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.top, 12)
        }
    }
}
