import SwiftUI

/* ---------------- Skjold Torden: skallet ---------------- */
// Værsiden er hele appen. Fra 0.7.0 er den bygd i Vaer/Torden (TVRot): stedslista under, en side per sted over, kart og
// detaljark. Den forrige værsiden (Vaer/Lab, kopiert fra Skjoldlab med torden/apps/apple/kopier-vaer-fra-lab.mjs) og det
// Torden har i tillegg (profil, Skjold-tjenestene, 10 og 21 dager, MET mot modeller, Bytt server og Logg ut) ligger i
// «…»-menyen i stedslista (Vaer/Tilpasning/TordenMeny.swift).

struct HovedView: View {
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab

    var body: some View {
        TVRot()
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
