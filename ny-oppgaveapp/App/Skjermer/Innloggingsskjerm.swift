import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Domenet skrives én gang. Resten skjer i systemets nettleservindu, hos Skjold OS eller Skjold Cloud. Appen finner selv ut hvilken.
struct InnloggingSkjerm: View {
    @Environment(\.dismiss) private var lukk
    private let konto = Konto.delt
    @State private var domene = Konto.delt.domene
    /// Domenet er kjent fra før, her eller i en annen Skjold-app. Da vises det uten felt.
    @State private var kjent = !Konto.delt.domene.isEmpty
    /// Brukeren skriver selv. Da endres ikke feltet av seg selv.
    @State private var bytter = false
    @State private var kopiert = false
    @FocusState private var skriver: Bool

    private var kode: String? { if case .venter(let k) = konto.tilstand { k } else { nil } }
    private var arbeider: Bool { konto.tilstand == .starter || kode != nil }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                topp
                VStack(alignment: .leading, spacing: 12) {
                    if let kode { venter(kode) } else { felt }
                }
                .padding(.horizontal, 18)
            }
            .padding(.bottom, 24)
        }
        .scrollIndicators(.hidden)
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .background(Farge.bakgrunn.ignoresSafeArea())
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 8) {
                if kode != nil {
                    Button { konto.aapneSkjold() } label: {
                        HStack(spacing: 8) { Text("Åpne Skjold"); Image(systemName: "chevron.right").font(.system(.footnote, weight: .bold)) }
                    }
                    .buttonStyle(Hovedknapp()).accessibilityIdentifier("aapneskjold")
                }
                if arbeider {
                    Button("Avbryt") { konto.avbryt() }.buttonStyle(Hovedknapp(slag: .rolig))
                } else {
                    Button { start() } label: {
                        HStack(spacing: 8) { Text("Logg inn med Skjold"); Image(systemName: "chevron.right").font(.system(.footnote, weight: .bold)) }
                    }
                    .buttonStyle(Hovedknapp()).disabled(domene.trimmet.isEmpty).accessibilityIdentifier("fortsettinnlogging")
                }
                if Demo.aktiv { Text("Kun demonstrasjon. Ingen opplysninger sendes.").font(.under).foregroundStyle(Farge.dempet) }
            }
            .padding(.horizontal, 18).padding(.vertical, 10).background(Farge.bakgrunn)
        }
        .foregroundStyle(Farge.tekst)
        .toolbar(.hidden, for: .navigationBar)
        .onAppear {
            konto.lesDomene()
            hentDomene()
            konto.tomFeil()
        }
        // Domenet kan være byttet i en annen Skjold-app mens denne lå i bakgrunnen.
        .onChange(of: konto.domene) { hentDomene() }
        .onDisappear { konto.avbryt() }
        .onChange(of: konto.tilstand) { _, ny in
            kopiert = false
            if ny == .innlogget { lukk() }
        }
    }

    private var topp: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Button { konto.avbryt(); lukk() } label: {
                    Image(systemName: "chevron.left").font(.system(size: 17, weight: .semibold))
                        .frame(width: 46, height: 46).background(.white.opacity(0.14), in: .circle)
                }
                .buttonStyle(Trykkstil()).accessibilityLabel("Tilbake")
                Spacer()
                HStack(spacing: 9) { SkjoldMerke(); Text("Skjold").font(.snart(21, .halvfet, .title3)) }
                    .accessibilityElement(children: .ignore).accessibilityLabel("Skjold")
            }
            .padding(.bottom, 22)
            Text("Logg inn med Skjold").font(.snart(28, .fet, .title)).tracking(-0.6).accessibilityAddTraits(.isHeader)
            Text(kjent ? "Du fortsetter i et eget vindu." : "Skriv inn domenet du har fått fra Skjold.").font(.snart(16))
        }
        .foregroundStyle(.white).padding(.horizontal, 22).padding(.top, 14).padding(.bottom, 28)
        .frame(maxWidth: .infinity, alignment: .leading)
        .blaattHode()
    }

    @ViewBuilder private var felt: some View {
        Overskrift("Skjold-domene")
        if kjent {
            HStack(spacing: 12) {
                Text(domene).font(.snart(18)).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading).accessibilityIdentifier("kjentdomene")
                Button("Bytt") { bytter = true; kjent = false; skriver = true }.font(.snart(16, .halvfet)).foregroundStyle(Farge.tone)
                    .frame(minWidth: 44, minHeight: 44).contentShape(.rect).disabled(arbeider)
                    .accessibilityLabel("Bytt domene").accessibilityIdentifier("byttdomene")
            }
            .padding(.leading, 16).padding(.trailing, 10).frame(minHeight: 56).background(Farge.kort, in: .rect(cornerRadius: 20))
        } else {
            skrivefelt
        }
        if let f = konto.feil?.errorDescription {
            Label(f, systemImage: "exclamationmark.circle").font(.snart(15)).foregroundStyle(Farge.fare)
                .padding(.horizontal, 4).accessibilityIdentifier("innloggingsfeil")
        }
        if konto.tilstand == .starter { ProgressView("Kontakter Skjold").padding(.horizontal, 4) }
    }

    private var skrivefelt: some View {
        TextField("eksempel.no", text: $domene).font(.snart(18))
            .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL).textContentType(.URL)
            .submitLabel(.continue).focused($skriver).onSubmit(start)
            .padding(.horizontal, 16).frame(minHeight: 56).background(Farge.kort, in: .rect(cornerRadius: 20))
            .disabled(arbeider)
            .accessibilityLabel("Skjold-domene").accessibilityIdentifier("domene")
            .onChange(of: domene) { konto.tomFeil() }
    }

    @ViewBuilder private func venter(_ kode: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Koden din").font(.rad)
            Text("\(kode.prefix(3)) \(kode.suffix(3))").font(.snart(44, .fet, .largeTitle)).monospacedDigit().tracking(1)
                .accessibilityLabel("Koden er \(kode.map(String.init).joined(separator: " "))")
            Text("Husk eller kopier koden. Trykk «Åpne Skjold», og skriv den inn i vinduet som åpnes. Koden gjelder i tre minutter.")
                .font(.snart(15)).foregroundStyle(Farge.dempet)
            Button {
                // Koden blir på denne telefonen og fjernes fra utklippstavlen når den er utløpt.
                UIPasteboard.general.setItems([[UTType.plainText.identifier: kode]], options: [.localOnly: true, .expirationDate: Date.now.addingTimeInterval(Paring.varighet)])
                Haptikk.spill(.valg)
                kopiert = true
            } label: {
                Label(kopiert ? "Kopiert" : "Kopier koden", systemImage: kopiert ? "checkmark" : "doc.on.doc").font(.snart(16, .halvfet))
                    .foregroundStyle(Farge.tone).frame(minHeight: 44).contentShape(.rect)
            }
            .buttonStyle(Trykkstil()).accessibilityIdentifier("kopierkode")
            if let f = konto.feil?.errorDescription { Text(f).font(.snart(15)).foregroundStyle(Farge.fare) }
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading).background(Farge.kort, in: .rect(cornerRadius: 24))
    }

    private func hentDomene() {
        guard !arbeider, !bytter, kjent || domene.isEmpty else { return }
        domene = konto.domene
        kjent = !domene.isEmpty
    }

    private func start() {
        konto.loggInn(domene)
        // Er domenet skrevet feil, kan det rettes med en gang.
        skriver = konto.feil == .ugyldigAdresse && !kjent
    }
}
