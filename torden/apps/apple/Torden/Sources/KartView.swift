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
    @State private var visLag = true
    @Namespace private var kartNS

    var body: some View {
        ZStack(alignment: .bottom) {
            MapReader { proxy in
                Map(position: $posisjon) {
                    ForEach(visLag ? punkter : []) { p in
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
            // Kartet går helt ut under glasskapslene øverst og fanelinja nederst.
            .ignoresSafeArea()

            // Glasskontroller over kartet: tilbake til stedet og temperaturlaget av/på.
            VStack {
                GlassGruppe(avstand: 8) {
                    VStack(spacing: 8) {
                        GlassRund(symbol: "location.fill", storrelse: 46, etikett: "Vis \(store.sted.navn)") { tilStedet() }
                            .glassID("til-stedet", i: kartNS)
                        GlassRund(symbol: visLag ? "thermometer.medium" : "thermometer.medium.slash", storrelse: 46,
                                  farge: visLag ? T.gullLys : T.tekst, etikett: visLag ? "Skjul temperaturlaget" : "Vis temperaturlaget") {
                            withAnimation(.easeInOut(duration: 0.2)) { visLag.toggle() }
                        }
                        .glassID("lag", i: kartNS)
                    }
                }
                Spacer()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.trailing, 16)
            .padding(.top, 8)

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
                        GlassRund(symbol: "xmark", storrelse: 38, farge: T.dempet, etikett: "Lukk") { valgt = nil }
                    }
                    .padding(16)
                    .glass(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                }
                Text("Temperaturlag: Modelldata fra Open-Meteo (CC BY 4.0) · Data fra MET Norway (CC BY 4.0) · Kart: Apple")
                    .font(S.sora(11)).foregroundStyle(T.tekst.opacity(0.8))
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .klartGlass(Capsule())
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: valgt?.id)
        .onAppear { tilStedet() }
    }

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
