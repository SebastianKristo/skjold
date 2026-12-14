import SwiftUI

/* ---------------- Skjold Torden: skallet ---------------- */
// Værsiden er hele appen: den samme koden som værsiden i Skjoldlab-appen (Vaer/Lab, kopiert med
// torden/apps/apple/kopier-vaer-fra-lab.mjs). Kart og Steder ☰ er de to runde glassknappene nederst. Det Torden har i
// tillegg (profil, Skjold-tjenestene, 10 og 21 dager, Forhold, Detaljer, MET mot modeller, Kart med Mine steder, Bytt server
// og Logg ut) ligger i ☰-arket (Vaer/Tilpasning/TordenMeny.swift).

struct HovedView: View {
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab

    var body: some View {
        PaperWeatherView()
            .vaer46Keeper()
            .overlay(alignment: .top) {
                if let t = store.toast { Toast(tekst: t).padding(.top, 8).zIndex(2) }
            }
            .animation(.easeInOut(duration: 0.25), value: store.toast)
            .preferredColorScheme(.dark)
    }
}

/// Hva systemet har av Liquid Glass-komponenter.
enum Systemet {
    /// Liquid Glass (glassEffect, glassknapper og glassark) finnes fra iOS, iPadOS og macOS 26.
    static var harGlass: Bool {
        if #available(iOS 26.0, macOS 26.0, *) { return true }
        return false
    }

    /// Tilbehøret over fanelinja (tabViewBottomAccessory) finnes fra iOS 26.
    static var harFaneTilbehor: Bool {
        #if os(iOS)
        if #available(iOS 26.0, *) { return true }
        #endif
        return false
    }
}

extension View {
    /// Liten tittel i navigasjonslinja (stedsvelgeren står i midten), og gjennomsiktig linje over himmelen.
    @ViewBuilder
    func tittelInnebygd() -> some View {
        #if os(iOS)
        self
            .toolbarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
        #else
        self
        #endif
    }
}
