import SwiftUI
import MapKit

/* ---------------- Skjold Torden: værkartet på værsiden ---------------- */
// I Skjoldlab er værkartet en innebygd nettside fra en annen værtjeneste. I Torden er det Apple Kart med Tordens egne
// værlag fra /api/kart (modelldata fra Open-Meteo og MET Norway), de samme merkene som i Kart-siden (KartView.swift).
// Lagvelgeren (Nedbør, Temperatur, Vind, Skyer) er den fra Skjoldlab: «rain», «temp», «wind» og «clouds».

struct TordenVaerkart: View {
    let lat: Double
    let lon: Double
    /// Laget fra Skjoldlab-velgeren: rain, temp, wind eller clouds.
    let lag: String
    /// Lite kart i sidepanelet på bred skjerm: står stille, ingen kontroller.
    var liten: Bool = false

    @State private var posisjon: MapCameraPosition = .automatic
    @State private var punkter: [KartPunkt] = []
    @State private var henter: Task<Void, Never>?

    private var kartlag: KartLag {
        switch lag {
        case "temp": return .temperatur
        case "wind": return .vind
        case "clouds": return .skyer
        default: return .nedbor
        }
    }

    var body: some View {
        Map(position: $posisjon, interactionModes: liten ? [] : .all) {
            ForEach(punkter) { p in
                Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), anchor: .center) {
                    KartMerke(punkt: p, lag: kartlag)
                }
            }
            Marker("", systemImage: "location.fill", coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lon))
                .tint(T.gull)
        }
        .mapStyle(.standard(elevation: .realistic, pointsOfInterest: .excludingAll))
        .mapControls {
            if !liten {
                MapCompass()
                MapScaleView()
            }
        }
        .onMapCameraChange(frequency: .onEnd) { ctx in hentLag(ctx.region) }
        .onAppear { tilStedet() }
        .onChange(of: lat) { _, _ in tilStedet() }
        .onChange(of: lon) { _, _ in tilStedet() }
        .environment(\.colorScheme, .dark)
    }

    private func tilStedet() {
        let span = liten ? MKCoordinateSpan(latitudeDelta: 3, longitudeDelta: 4) : MKCoordinateSpan(latitudeDelta: 6, longitudeDelta: 8)
        posisjon = .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: lat, longitude: lon), span: span))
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
