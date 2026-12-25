import SwiftUI
import UIKit
import CoreLocation

/* ---------------- Skjold Torden: posisjonstilgangen i stedslista ----------------
   Følger med på om appen har tilgang til posisjon, uten å spørre selv. Spørsmålet stilles fortsatt bare av
   «Min posisjon» (Vaer46 i Vaer/Lab/WeatherLocation.swift), etter at innloggingen er ferdig.
   Uten tilgang viser stedslista en rad som sier det og åpner Innstillinger. Har appen en lagret posisjon fra før,
   merkes kortet «Siste kjente posisjon», så det ikke ser ut som om det følger telefonen. */

@MainActor
@Observable
final class TVPosisjonTilgang: NSObject, CLLocationManagerDelegate {
    static let shared: TVPosisjonTilgang = TVPosisjonTilgang()

    private(set) var status: CLAuthorizationStatus = .notDetermined
    @ObservationIgnored private let manager: CLLocationManager = CLLocationManager()

    override init() {
        super.init()
        manager.delegate = self
        status = manager.authorizationStatus
    }

    /// Avslått av brukeren, eller sperret på enheten.
    var avslatt: Bool { status == .denied || status == .restricted }

    var tillatt: Bool { status == .authorizedWhenInUse || status == .authorizedAlways }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let ny: CLAuthorizationStatus = manager.authorizationStatus
        MainActor.assumeIsolated {
            if self.status != ny { self.status = ny }
        }
    }
}

/// Raden øverst i stedslista når posisjon er slått av. Trykk åpner Innstillinger.
struct TVPosisjonAvRad: View {
    /// Appen har en posisjon lagret fra før (kortet «Min posisjon» vises fortsatt).
    let harLagret: Bool

    var body: some View {
        Button {
            Haptics.shared.tap()
            if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "location.slash.fill").font(.system(size: 15, weight: .bold))
                    .foregroundStyle(T.gullLys)
                    .frame(width: 34, height: 34)
                    .background(Color.white.opacity(0.1), in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("Posisjon er slått av").font(.system(size: 16, weight: .semibold))
                    Text(harLagret ? "Min posisjon viser siste kjente sted. Trykk for å åpne Innstillinger."
                                   : "Gi Torden tilgang for å se været der du er. Trykk for å åpne Innstillinger.")
                        .font(.system(size: 13)).foregroundStyle(T.dempet)
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 6)
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(T.svak)
            }
            .padding(.horizontal, 14).padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("torden.posisjon.av")
        .accessibilityHint("Åpner Innstillinger")
    }
}
