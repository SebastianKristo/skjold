import SwiftUI

/* ---------------- Innstillinger → Konto og sikkerhet → Skjold Cloud (bare admin) ---------------- */
// Viser koblingen til Skjold Cloud fra GET /api/admin/cloud/status (app-token): status per tjeneste (Skjoldlab, Skjold Kalender) med
// ikon, adressene som sendes, «Sist sendt» og siste feil. Tekstene kommer ferdige fra serveren (Oslo-tid); appen regner ikke selv.
// «Send adressene nå» (POST /api/admin/cloud/status/report) er det eneste appen kan gjøre. Koble til, koble fra og nøkkelen krever
// økt, så «Åpne i nettleseren» åpner siden på web (webSti fra serveren). Serveren sender aldri hemmeligheter hit (docs/skjold-cloud.md).

struct SkjoldCloudStatus: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p

    @State private var status: SkjoldCloudStatusDTO? = nil
    @State private var feil: String = ""
    @State private var laster: Bool = false
    @State private var sender: Bool = false
    /// Serveren har ikke endepunktet ennå (eldre Skjoldlab).
    @State private var mangler: Bool = false

    var body: some View {
        if Update28Model.isAdmin(store) {
            VStack(alignment: .leading, spacing: 0) {
                PLabel(text: "Skjold Cloud").padding(.top, 12).padding(.leading, 4)
                innhold
            }
            .task { await last() }
        }
    }

    @ViewBuilder private var innhold: some View {
        if mangler {
            PaperLinkList(rows: [
                PaperLinkRow(name: "Skjold Cloud", sub: "Serveren har ikke denne funksjonen ennå. Oppdater Skjoldlab-serveren.", value: "Ikke tilgjengelig", valueColor: p.mut, icon: "cloud") {},
            ])
        } else if let s = status {
            PaperLinkList(rows: [oversikt(s)] + s.tjenester.map { (t: SkjoldCloudStatusDTO.Tjeneste) -> PaperLinkRow in rad(t) })
            ForEach(s.tjenester.filter { (t: SkjoldCloudStatusDTO.Tjeneste) -> Bool in !t.adresser.isEmpty && t.tilstand != "av" }) { t in
                VStack(alignment: .leading, spacing: 0) {
                    PLabel(text: "Adresser · " + t.navn).padding(.top, 10).padding(.leading, 4)
                    PaperLinkList(rows: t.adresser.map { (a: SkjoldCloudStatusDTO.Adresse) -> PaperLinkRow in
                        PaperLinkRow(name: a.label, sub: a.url, value: "", icon: SkjoldCloudStatus.adresseIkon(a.type)) {}
                    })
                }
            }
            if !s.melding.isEmpty { notat(s.melding) }
            PaperLinkList(rows: handlinger(s)).padding(.top, 10)
            notat("Koble til, koble fra og koblingsnøkkelen endres på web, der du er logget inn med passord.")
        } else {
            PaperLinkList(rows: [
                PaperLinkRow(name: "Skjold Cloud", sub: feil.isEmpty ? "Henter fra serveren" : feil, value: laster ? "Laster …" : "Prøv igjen ›", icon: "cloud") {
                    Task { await last() }
                },
            ])
        }
    }

    /* ---------- Radene ---------- */

    private func oversikt(_ s: SkjoldCloudStatusDTO) -> PaperLinkRow {
        let deler: [String] = [s.kontoTekst ?? "", s.sistSendtTekst.isEmpty ? "" : "Sist sendt: " + s.sistSendtTekst]
            .filter { (x: String) -> Bool in !x.isEmpty }
        let sub: String = deler.isEmpty ? (s.beskrivelse ?? "") : deler.joined(separator: " · ")
        return PaperLinkRow(name: s.label, sub: sub, value: "", icon: SkjoldCloudStatus.ikon(s.ikon), tint30: SkjoldCloudStatus.farge(s.ikon)) {}
    }

    private func rad(_ t: SkjoldCloudStatusDTO.Tjeneste) -> PaperLinkRow {
        var linjer: [String] = []
        if let k = t.kobletTekst, !k.isEmpty { linjer.append(k) }
        if !t.sistSendtTekst.isEmpty { linjer.append("Sist sendt: " + t.sistSendtTekst) }
        if !t.feil.isEmpty { linjer.append(t.feil) }
        return PaperLinkRow(name: t.navn, sub: linjer.joined(separator: "\n"), value: t.label, valueColor: SkjoldCloudStatus.farge(t.ikon),
                            icon: SkjoldCloudStatus.ikon(t.ikon), tint30: SkjoldCloudStatus.farge(t.ikon)) {}
    }

    private func handlinger(_ s: SkjoldCloudStatusDTO) -> [PaperLinkRow] {
        var rader: [PaperLinkRow] = []
        if s.kanSende {
            rader.append(PaperLinkRow(name: "Send adressene nå", sub: "Skjold Cloud får adressene med en gang", value: sender ? "Sender …" : "Send ›", valueColor: p.lab, icon: "paperplane") {
                Task { await send() }
            })
        }
        rader.append(PaperLinkRow(name: "Åpne i nettleseren", sub: "Koble til, koble fra og koblingsnøkkel", value: "Åpne ›", icon: "safari") {
            store.openURL(SkjoldCloudStatus.webURL(store, sti: s.webSti))
        })
        return rader
    }

    private func notat(_ tekst: String) -> some View {
        Text(tekst).font(PF.ui(12.5)).foregroundStyle(p.mut).padding(.horizontal, 4).padding(.top, 6)
            .fixedSize(horizontal: false, vertical: true)
    }

    /* ---------- Serveren ---------- */

    private func last() async {
        if laster { return }
        laster = true
        defer { laster = false }
        do {
            let d: Data = try await store.api.callAt("/api", "GET", "/admin/cloud/status", timeout: 15)
            status = try JSONDecoder().decode(SkjoldCloudStatusDTO.self, from: d)
            feil = ""
            mangler = false
        } catch let e as APIError {
            if e.status == 404 || e.status == 405 { mangler = true } else { feil = e.message }
        } catch {
            feil = "Fikk ikke lest svaret fra serveren"
        }
    }

    private func send() async {
        if sender { return }
        sender = true
        defer { sender = false }
        do {
            let d: Data = try await store.api.callAt("/api", "POST", "/admin/cloud/status/report", json: [:], timeout: 30)
            status = try JSONDecoder().decode(SkjoldCloudStatusDTO.self, from: d)
            store.flash("Adressene er sendt")
        } catch let e as APIError {
            store.flash(e.message)
        } catch {
            store.flash("Fikk ikke lest svaret fra serveren")
        }
    }

    /* ---------- Ikon og farge (designtokens) ---------- */

    static func ikon(_ i: String) -> String {
        switch i {
        case "ok": return "checkmark.icloud"
        case "feil": return "exclamationmark.icloud"
        case "av": return "icloud.slash"
        default: return "icloud"
        }
    }

    static func farge(_ i: String) -> Color {
        switch i {
        case "ok": return DS.color(.success, stil: .papir)
        case "feil": return DS.color(.danger, stil: .papir)
        case "av": return DS.color(.textTertiary, stil: .papir)
        default: return DS.color(.warning, stil: .papir)
        }
    }

    static func adresseIkon(_ type: String) -> String {
        switch type {
        case "ute": return "globe"
        case "tailscale": return "point.3.connected.trianglepath.dotted"
        default: return "house"
        }
    }

    /// Siden på web (serveradressen + webSti fra serveren).
    static func webURL(_ store: Store, sti: String) -> URL? {
        let base: String = store.api.base.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return URL(string: base + sti)
    }
}
