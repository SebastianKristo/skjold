import SwiftUI
import MapKit

/* ---------------- Skjold Torden: Kart ---------------- */
// Apple Kart (MapKit) med værlag fra Torden-serveren (/api/kart, modelldata fra Open-Meteo): Nedbør, Temperatur, Vind og
// Skyer, valgt med systemets segmentkontroll nederst. Mine steder står som stjerner. Trykk i kartet for å se været der.
// Ingen kart eller fliser fra andre værtjenester bygges inn.

enum KartLag: String, CaseIterable, Identifiable {
    case nedbor, temperatur, vind, skyer
    var id: String { rawValue }
    var tittel: String {
        switch self { case .nedbor: return "Nedbør"; case .temperatur: return "Temperatur"; case .vind: return "Vind"; case .skyer: return "Skyer" }
    }
}

struct KartView: View {
    @Environment(TordenStore.self) private var store
    @State private var posisjon: MapCameraPosition = .automatic
    @State private var punkter: [KartPunkt] = []
    @State private var omrade: MKCoordinateRegion?
    @State private var valgt: Sted?
    @State private var henter: Task<Void, Never>?
    @AppStorage("torden.kartlag") private var lagNavn: String = KartLag.temperatur.rawValue

    var body: some View {
        ZStack(alignment: .bottom) {
            MapReader { proxy in
                Map(position: $posisjon) {
                    ForEach(punkter) { p in
                        Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), anchor: .center) {
                            KartMerke(punkt: p, lag: lag)
                        }
                    }
                    ForEach(store.mine) { s in
                        Annotation(s.navn, coordinate: CLLocationCoordinate2D(latitude: s.lat, longitude: s.lon)) {
                            Image(systemName: "star.fill").font(.system(size: 13)).foregroundStyle(T.gullLys)
                                .padding(6).background(Circle().fill(T.bunn.opacity(0.75)))
                        }
                    }
                    Marker(store.sted.navn, systemImage: "location.fill", coordinate: CLLocationCoordinate2D(latitude: store.sted.lat, longitude: store.sted.lon))
                        .tint(T.gull)
                    if let v = valgt {
                        Marker(v.navn, systemImage: "mappin", coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon))
                            .tint(Color(hex: 0x8FB4FF))
                    }
                }
                .mapStyle(.standard(elevation: .realistic, pointsOfInterest: .excludingAll))
                .mapControls {
                    MapCompass()
                    MapScaleView()
                }
                .onMapCameraChange(frequency: .onEnd) { ctx in
                    omrade = ctx.region
                    hentLag(ctx.region)
                }
                .onTapGesture { punkt in
                    guard let c = proxy.convert(punkt, from: .local) else { return }
                    Task { valgt = await store.stedFor(lat: c.latitude, lon: c.longitude) }
                }
            }
            // Kartet går helt ut under glasskapslene øverst og fanelinja nederst.
            .ignoresSafeArea()

            // Tilbake til stedet: systemets glassknapp oppe til høyre.
            VStack {
                GlassRund(symbol: "location.fill", storrelse: 48, etikett: "Vis \(store.sted.navn)") { tilStedet() }
                Spacer()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.trailing, 16)
            .padding(.top, 8)

            GlassGruppe(avstand: 10) {
                VStack(spacing: 10) {
                    if let v = valgt {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(v.navn).font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                                Text(v.beskrivelse ?? v.koordinater).font(S.sora(13)).foregroundStyle(T.dempet).lineLimit(1)
                            }
                            Spacer()
                            Button { store.velg(v); valgt = nil } label: { Text("Se været").font(S.sora(15, .semibold)) }
                                .gullKnapp()
                            Button { valgt = nil } label: { Image(systemName: "xmark") }
                                .buttonStyle(.plain)
                                .foregroundStyle(T.dempet)
                                .frame(width: 32, height: 32)
                                .accessibilityLabel("Lukk")
                        }
                        .padding(16)
                        .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                    // Lagvelgeren: systemets segmentkontroll på en glasskapsel over kartet.
                    Segmentvalg(tittel: "Kartlag", valg: Binding(get: { lag }, set: { lagNavn = $0.rawValue }),
                         alternativer: KartLag.allCases.map { ($0, $0.tittel) })
                        .padding(6)
                        .glass(Capsule())
                        .frame(maxWidth: 480)
                    Text("\(lag.tittel): modelldata fra Open-Meteo (CC BY 4.0) · Data fra MET Norway (CC BY 4.0) · Kart: Apple")
                        .font(S.sora(11)).foregroundStyle(T.tekst.opacity(0.85))
                        .shadow(color: .black.opacity(0.6), radius: 3)
                        .multilineTextAlignment(.center)
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: valgt?.id)
        .onAppear { tilStedet() }
    }

    private var lag: KartLag { KartLag(rawValue: lagNavn) ?? .temperatur }

    private func tilStedet() {
        withAnimation(.easeInOut(duration: 0.6)) {
            posisjon = .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: store.sted.lat, longitude: store.sted.lon),
                                                  span: MKCoordinateSpan(latitudeDelta: 6, longitudeDelta: 8)))
        }
    }

    private func hentLag(_ r: MKCoordinateRegion) {
        henter?.cancel()
        henter = Task {
            try? await Task.sleep(nanoseconds: 350_000_000)
            if Task.isCancelled { return }
            // Serveren tar høyst 30 × 60 grader.
            let halvLat = min(r.span.latitudeDelta, 30) / 2, halvLon = min(r.span.longitudeDelta, 60) / 2
            let nord = min(r.center.latitude + halvLat, 85), sor = max(r.center.latitude - halvLat, -85)
            let ost = min(r.center.longitude + halvLon, 180), vest = max(r.center.longitude - halvLon, -180)
            let q = ["nord": String(format: "%.3f", nord), "sor": String(format: "%.3f", sor), "ost": String(format: "%.3f", ost), "vest": String(format: "%.3f", vest)]
            if let s: KartSvar = try? await TordenAPI.hent("/api/kart", q), !Task.isCancelled {
                punkter = s.punkter ?? []
            }
        }
    }
}

/// Ett punkt i værlaget: egne merker i Skjold-fargene.
private struct KartMerke: View {
    let punkt: KartPunkt
    let lag: KartLag

    var body: some View {
        switch lag {
        case .temperatur:
            if let t = punkt.temp {
                Text(F.grad(t))
                    .font(S.sora(12, .semibold)).foregroundStyle(T.bunn)
                    .padding(.horizontal, 7).padding(.vertical, 3)
                    .background(T.temp(t), in: Capsule())
                    .opacity(0.92)
            }
        case .nedbor:
            let mm = punkt.nedbor ?? 0
            HStack(spacing: 3) {
                Image(systemName: mm >= 0.1 ? "drop.fill" : "drop").font(.system(size: 10, weight: .semibold))
                Text(mm >= 0.1 ? F.komma(mm) : "0").font(S.sora(12, .semibold))
            }
            .foregroundStyle(mm >= 0.1 ? T.bunn : T.tekst)
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background(mm >= 0.1 ? T.regn.opacity(min(1, 0.55 + mm / 4)) : Color.black.opacity(0.35), in: Capsule())
        case .vind:
            if let v = punkt.vind {
                HStack(spacing: 3) {
                    VindPil(retning: punkt.retning, storrelse: 11)
                    Text(F.heltall(v)).font(S.sora(12, .semibold))
                }
                .foregroundStyle(v >= 10 ? T.bunn : T.tekst)
                .padding(.horizontal, 7).padding(.vertical, 3)
                .background(v >= 10 ? T.gullLys : Color.black.opacity(0.45), in: Capsule())
            }
        case .skyer:
            if let s = punkt.sky {
                HStack(spacing: 3) {
                    Image(systemName: s >= 85 ? "cloud.fill" : s >= 40 ? "cloud" : "sun.max").font(.system(size: 10, weight: .semibold))
                    Text("\(F.heltall(s)) %").font(S.sora(11, .semibold))
                }
                .foregroundStyle(T.tekst)
                .padding(.horizontal, 7).padding(.vertical, 3)
                .background(Color.white.opacity(0.10 + s / 100 * 0.35), in: Capsule())
                .background(Color.black.opacity(0.35), in: Capsule())
            }
        }
    }
}
