import SwiftUI
import MapKit

/* ---------------- Skjold Torden: Kart ---------------- */
// Apple Kart (MapKit) med temperaturlaget fra Torden-serveren (/api/kart, modelldata fra Open-Meteo) og Mine steder.
// Trykk i kartet for å se været der.

struct KartView: View {
    @Environment(TordenStore.self) private var store
    @State private var posisjon: MapCameraPosition = .automatic
    @State private var punkter: [KartPunkt] = []
    @State private var omrade: MKCoordinateRegion?
    @State private var valgt: Sted?
    @State private var henter: Task<Void, Never>?

    var body: some View {
        ZStack(alignment: .bottom) {
            MapReader { proxy in
                Map(position: $posisjon) {
                    ForEach(punkter) { p in
                        Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), anchor: .center) {
                            Text(F.grad(p.temp))
                                .font(S.sora(12, .semibold))
                                .foregroundStyle(T.bunn)
                                .padding(.horizontal, 7).padding(.vertical, 3)
                                .background(T.temp(p.temp), in: Capsule())
                                .opacity(0.9)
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
            .ignoresSafeArea(edges: .horizontal)

            VStack(spacing: 10) {
                if let v = valgt {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(v.navn).font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                            Text(v.beskrivelse ?? v.koordinater).font(S.sora(13)).foregroundStyle(T.dempet).lineLimit(1)
                        }
                        Spacer()
                        Button("Se været") { store.velg(v); valgt = nil }
                            .font(S.sora(15, .semibold))
                            .foregroundStyle(T.paGull)
                            .padding(.horizontal, 16).frame(height: 40)
                            .background(T.gullLys, in: Capsule())
                            .buttonStyle(.plain)
                        Button { valgt = nil } label: { Image(systemName: "xmark").foregroundStyle(T.dempet) }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Lukk")
                    }
                    .padding(16)
                    .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                }
                Text("Temperaturlag: Modelldata fra Open-Meteo (CC BY 4.0) · Data fra MET Norway (CC BY 4.0) · Kart: Apple")
                    .font(S.sora(11)).foregroundStyle(T.tekst.opacity(0.8))
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .glass(Capsule())
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .onAppear {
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
