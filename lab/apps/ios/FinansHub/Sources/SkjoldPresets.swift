import SwiftUI
import UIKit

/* ---------------- Forhåndsoppsettene for de 3D-printede hyllene ----------------
 Server (server/skjold/layout.js):
   GET /presets → [{id:'rutenett', name, description}, {id:'skjoldlab3d', name, options:{etasjer:[4,5]}, description}]
   POST /cabinets/:id/preset {id:'rutenett'} eller {id:'skjoldlab3d', etasjer:4|5} → oppdatert skap (rader, store og brede
   skuffer og LED-geometrien; host/enabled/farge røres ikke). Deler utenfor nye grenser → 409 med forklaring.
   POST /cabinets {name, preset:{…}} oppretter skapet ferdig satt opp.
 Valget er et tall: 0 = Rutenett-hylla (16 × 9 med 10 store skuffer, der én er elskuffen, fra skjoldlab_rutenett.scad),
 4 eller 5 = Verksted-hylla (LED-veggen): 11 × 11 med 8 store og 10 brede skuffer, eller 13 × 11 med 10 store og 10 brede. */

extension Skjold81 {
    static let presetId: String = "skjoldlab3d"
    static let presetName: String = "Verksted-hylla (3D-print)"
    static let presetCols: Int = 11
    static let rutenettId: String = "rutenett"
    static let rutenettName: String = "Rutenett-hylla (3D-print)"

    /// Navnet på valget (0 = rutenettet).
    static func name(_ valg: Int) -> String { valg == 0 ? rutenettName : presetName }

    /// 11 rader for 4 etasjer, 13 for 5.
    static func presetRows(_ etasjer: Int) -> Int { etasjer >= 5 ? 13 : 11 }

    /// Store skuffer (2 × 2): 8 for 4 etasjer, 10 for 5.
    static func presetBig(_ etasjer: Int) -> Int { etasjer >= 5 ? 10 : 8 }

    /// Brede skuffer (2 × 1): 10 i begge.
    static func presetWide(_ etasjer: Int) -> Int { 10 }

    /// Rader × kolonner for valget.
    static func size(_ valg: Int) -> (rows: Int, cols: Int) { valg == 0 ? (16, 9) : (presetRows(valg), presetCols) }

    /// «Skapet blir 11 × 11 med 8 store og 10 brede skuffer» / rutenettet: «Skapet blir 16 × 9 med 10 store skuffer (2 × 1), der én er elskuffen».
    static func confirm(_ etasjer: Int) -> String {
        if etasjer == 0 { return "Skapet blir 16 × 9 med 10 store skuffer (2 × 1), der én er elskuffen" }
        return "Skapet blir \(presetRows(etasjer)) × \(presetCols) med \(presetBig(etasjer)) store og \(presetWide(etasjer)) brede skuffer"
    }

    /// Kroppen til POST /cabinets/:id/preset (og «preset» ved oppretting).
    static func presetBody(_ etasjer: Int) -> [String: Any] {
        if etasjer == 0 { return ["id": rutenettId] }
        return ["id": presetId, "etasjer": etasjer >= 5 ? 5 : 4]
    }

    /// Valget som passer skapet: 13 × 11 = 5 etasjer, 11 × 11 = 4, ellers rutenettet.
    static func valg(rows: Int, cols: Int) -> Int { cols == 11 && rows == 13 ? 5 : cols == 11 && rows == 11 ? 4 : 0 }
}

/// Valget av hylle: Rutenett, eller LED-veggen med 4 eller 5 etasjer.
struct Skj81Levels: View {
    @Environment(\.paper) private var p
    @Binding var etasjer: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Hylle").font(PF.ui(14.5)).foregroundStyle(p.ink)
            Picker("Hylle", selection: $etasjer) {
                Text("Rutenett").tag(0)
                Text("LED-vegg 4").tag(4)
                Text("LED-vegg 5").tag(5)
            }
            .pickerStyle(.segmented)
        }
    }
}

/// Ny skap-dialog: «Egne rader × kolonner» eller «3D-hylle» (rutenettet eller LED-veggen). nil = egne.
struct Skj81PresetNew: View {
    @Environment(\.paper) private var p
    @Binding var etasjer: Int?
    @Binding var name: String
    @Binding var rows: Int
    @Binding var cols: Int
    @Binding var kind: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Picker("Oppsett", selection: Binding<Bool>(get: { etasjer != nil }, set: { toggle($0) })) {
                Text("Egne rader × kolonner").tag(false)
                Text("3D-hylle").tag(true)
            }
            .pickerStyle(.segmented)
            if let e = etasjer {
                Skj81Levels(etasjer: Binding<Int>(get: { e }, set: { choose($0) }))
                Text(Skjold81.confirm(e) + (e == 0 ? ". LED-stripa går i slange, 32 LED-er per rad, som i 3D-modellen." : ". Store skuffer er 2 × 2 ruter og brede 2 × 1, som i 3D-modellen."))
                    .font(PF.ui(12.5)).foregroundStyle(p.mut).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func toggle(_ on: Bool) {
        if on {
            if name.trimmingCharacters(in: .whitespaces).isEmpty { name = "Rutenett-hylla" }
            choose(0)
        } else {
            etasjer = nil
        }
    }

    private func choose(_ e: Int) {
        etasjer = e
        rows = Skjold81.size(e).rows
        cols = Skjold81.size(e).cols
        kind = "3d"
    }
}

/// Eksisterende skap: «Bruk Rutenett-hylla / Verksted-hylla (3D-print)» med valget og bekreftelse.
struct Skj81PresetApply: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p
    @MainActor private var m: Skjold76 { Skjold76.shared }
    let cab: Skj76Cabinet
    var done: (String) -> Void = { (_: String) in }
    @State private var etasjer: Int = 0
    @State private var ask: Bool = false
    @State private var busy: Bool = false
    @State private var info: String = ""

    var body: some View {
        PCard {
            VStack(alignment: .leading, spacing: 10) {
                PLabel(text: "Forhåndsoppsett")
                Skj81Levels(etasjer: $etasjer)
                Skj76Button(title: busy ? "Setter opp …" : "Bruk " + Skjold81.name(etasjer), icon: "cube") { ask = true }
                    .disabled(busy)
                Text(info.isEmpty ? "Rader, skuffer og LED-oppsett som på den 3D-printede hylla. Delene blir liggende der de er." : info)
                    .font(PF.ui(12.5)).foregroundStyle(p.mut).fixedSize(horizontal: false, vertical: true)
            }
        }
        .confirmationDialog(Skjold81.name(etasjer) + "?", isPresented: $ask, titleVisibility: .visible) {
            Button("Bruk oppsettet") { apply() }
            Button("Avbryt", role: .cancel) {}
        } message: {
            Text(Skjold81.confirm(etasjer) + ".")
        }
        .task { etasjer = Skjold81.valg(rows: cab.rows, cols: cab.cols); await loadInfo() }
        .onChange(of: etasjer) { (_: Int, _: Int) in Task { await loadInfo() } }
    }

    /// GET /presets: beskrivelsen fra serveren (valgfritt; eldre server mangler den).
    private func loadInfo() async {
        guard let d = try? await store.api.callAt(Skjold76.prefix, "GET", Skjold76.root + "/presets", timeout: 10) else { return }
        let list: [[String: Any]] = Skjold76.rows(d, "presets")
        let id: String = etasjer == 0 ? Skjold81.rutenettId : Skjold81.presetId
        if let x = list.first(where: { JS.str($0, "id") == id }) { info = JS.str(x, "description") ?? "" }
    }

    private func apply() {
        busy = true
        let id: String = cab.id
        let body: [String: Any] = Skjold81.presetBody(etasjer)
        Task { @MainActor in
            defer { busy = false }
            do {
                _ = try await store.api.callAt(Skjold76.prefix, "POST", Skjold76.root + "/cabinets/\(id)/preset", json: body, timeout: 20)
                Haptics.shared.success()
                m.flash("Skapet er satt opp som " + Skjold81.name(etasjer).replacingOccurrences(of: " (3D-print)", with: ""))
                await m.refresh(store)
                await m.loadMap(id, store)
                done(id)
            } catch { m.fail(error) }
        }
    }
}
