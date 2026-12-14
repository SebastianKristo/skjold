import SwiftUI

/* ---------------- Skjold Torden: ekte Liquid Glass på værsiden ---------------- */
// Værsiden er kopiert fra Skjoldlab (Vaer/Lab). Der er glasset laget med materialer (.ultraThinMaterial), egne fyll,
// kanter og skygger, så det virker likt fra iOS 17. I Torden bytter kopi-skriptet (kopier-vaer-fra-lab.mjs) disse
// stedene med hjelperne under:
// - iOS, iPadOS og Mac Catalyst 26: Apples Liquid Glass (glassEffect, GlassEffectContainer, glassEffectID), uten egne
//   fyll, kanter eller skygger oppå glasset. Glasset står alene, slik Apple beskriver det.
// - Eldre systemer (fra iOS 18): akkurat det samme materialet som i Skjoldlab (`reserve`).
// Bare kontroll- og navigasjonslaget blir glass (knappene nederst, ✕, velgerne og pillen i dem, lagvelgeren over kartet).
// Kortene med data (Forhold, 10 dager, flisene) er innhold og beholder sin egen flate, som Apple anbefaler.
// Se torden/docs/vaer-fra-lab.md.

@available(iOS 26.0, macCatalyst 26.0, *)
private func tordenGlassVariant(interaktiv: Bool, tint: Color?) -> Glass {
    var g: Glass = .regular
    if let tint { g = g.tint(tint) }
    if interaktiv { g = g.interactive() }
    return g
}

extension View {
    /// Liquid Glass i en form (iOS 26). `interaktiv`: glasset svarer på trykk (knapper og velgere).
    /// `tint` bare for vekt. Eldre systemer: `reserve` får visningen og legger på materialet som før.
    @ViewBuilder
    func tordenGlass<F: Shape, R: View>(_ form: F, interaktiv: Bool = false, tint: Color? = nil,
                                         @ViewBuilder reserve: (Self) -> R) -> some View {
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            self.glassEffect(tordenGlassVariant(interaktiv: interaktiv, tint: tint), in: form)
        } else {
            reserve(self)
        }
    }

    /// Glassflater som står nær hverandre samles i én `GlassEffectContainer` (iOS 26): de tegnes sammen og kan
    /// smelte over i hverandre. Eldre systemer: uendret.
    @ViewBuilder
    func tordenGlassGruppe(avstand: CGFloat = 12) -> some View {
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            GlassEffectContainer(spacing: avstand) { self }
        } else {
            self
        }
    }

    /// Ark fra værsiden: iOS 26 gir arket systemets glass, så egen bakgrunn tas bort. Eldre: fargen som i Skjoldlab.
    @ViewBuilder
    func tordenArkBakgrunn(_ farge: Color) -> some View {
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            self
        } else {
            self.presentationBackground(farge)
        }
    }

    /// Flaten bak innholdet i et ark. iOS 26: ingen (arkets glass synes). I sidepanelet på iPad (`iPanel`) og på eldre
    /// systemer: fargen som i Skjoldlab.
    @ViewBuilder
    func tordenArkFlate(_ farge: Color, iPanel: Bool = false) -> some View {
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            if iPanel {
                self.background(farge.ignoresSafeArea())
            } else {
                self
            }
        } else {
            self.background(farge.ignoresSafeArea())
        }
    }
}

/// Den valgte pillen i en velger (Temperatur / Nedbør / Vind, Faktisk / Føles som, kartlagene).
/// iOS 26: en interaktiv glasskapsel med `glassEffectID`, så den flyter mellom valgene i velgerens glassgruppe.
/// Eldre systemer: `reserve` (glasspillen fra Skjoldlab, laget med materiale, gradient og glans).
struct TordenGlassPille<Reserve: View>: View {
    let id: String
    let navnerom: Namespace.ID
    @ViewBuilder let reserve: () -> Reserve

    var body: some View {
        if #available(iOS 26.0, macCatalyst 26.0, *) {
            Color.clear
                .glassEffect(.regular.interactive(), in: Capsule())
                .glassEffectID(id, in: navnerom)
        } else {
            reserve()
        }
    }
}
