import PhotosUI
import SwiftData
import QuickLook
import SwiftUI

struct OppgaveSkjerm: View {
    let oppgave: Oppgave
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @State private var utkast: Utkast
    @State private var velgerDato = false

    init(oppgave: Oppgave) {
        self.oppgave = oppgave
        _utkast = State(initialValue: Utkast(oppgave))
    }

    var body: some View {
        ScrollViewReader { rull in
            innhold(rull)
        }
    }

    private func innhold(_ rull: ScrollViewProxy) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                TextField("Tittel", text: $utkast.tittel, axis: .vertical)
                    .font(.snart(29, .fet, .title)).tracking(-0.6)
                    .submitLabel(.done)
                    .onChange(of: utkast.tittel) { _, ny in
                        // Linjeskift betyr ferdig, ikke ny linje i tittelen.
                        if ny.contains("\n") { utkast.tittel = ny.replacingOccurrences(of: "\n", with: " ").trimmet; Tastatur.lukk() }
                        while utkast.tittel.utf16.count > Skriving.maks { utkast.tittel.removeLast() }
                    }
                    .accessibilityLabel("Tittel")
                Flyt {
                    merke(oppgave.liste?.ikon ?? "tray", oppgave.liste?.fulltNavn ?? "Innboks") {
                        if let l = oppgave.liste { nav.gaa(.liste(l.id)) }
                    }
                    .accessibilityHint("Åpner listen")
                    merke("calendar", dato) { velgerDato = true }.accessibilityHint("Endrer datoen")
                }
                .padding(.bottom, 4)
                Sakvisning(slag: .task, id: oppgave.fjern)
                Oppgavefelter(utkast: $utkast, visDato: $velgerDato) {
                    // Gi feltet plass over både tastaturet og handlingslinjen.
                    rull.scrollTo(Oppgavefelter.nyDelID, anchor: .center)
                }
                Kommentarer(oppgave: oppgave)
                if GlimtAIKonto.delt.visHandlinger && !oppgave.erFullfoert {
                    GlimtAIKnapp(handling: .del_opp, tekst: "", oppgaver: [oppgave])
                }
                Overskrift("Historikk")
                VStack(alignment: .leading, spacing: 8) {
                    if let d = oppgave.fullfoert { Text("Fullført \(naar(d))") }
                    if oppgave.antallUtsatt > 0 { Text("Utsatt \(Norsk.antall(oppgave.antallUtsatt, "gang", "ganger"))") }
                    Text("Lagt til \(naar(oppgave.opprettet))")
                }
                .font(.snart(15, .vanlig, .subheadline)).foregroundStyle(Farge.dempet).padding(.horizontal, 2)
            }
            .padding(.horizontal, 18).padding(.top, 4).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Farge.bakgrunn.ignoresSafeArea())
        .foregroundStyle(Farge.tekst)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button(oppgave.flagget ? "Fjern flagg" : "Flagg", systemImage: oppgave.flagget ? "flag.fill" : "flag") { utkast.flagget.toggle(); Haptikk.spill(.lett) }
                Menu("Mer", systemImage: "ellipsis") {
                    Oppgavemeny(oppgave: oppgave, velgDato: { velgerDato = true }, visDetaljer: false)
                }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            HStack(spacing: 10) {
                Menu {
                    Utsettvalg(oppgave: oppgave)
                } label: {
                    Image(systemName: "clock").font(.system(size: 20, weight: .medium))
                        .frame(width: 56, height: 56).background(Farge.kort, in: .circle)
                }
                .accessibilityLabel("Utsett")
                Button(oppgave.erFullfoert ? "Åpne igjen" : "Fullfør") {
                    if oppgave.erFullfoert { handlinger.trykkHake(oppgave) } else {
                        nav.sti.removeLast()
                        handlinger.fullfor([oppgave])
                    }
                }
                .buttonStyle(Hovedknapp())
            }
            .padding(.horizontal, 18).padding(.vertical, 10)
            .background(Farge.bakgrunn)
        }
        .onChange(of: handlinger.glimtAIDelerEndret) {
            utkast.deler = Utkast(oppgave).deler
        }
        .onChange(of: utkast) { utkast.bruk(paa: oppgave, i: handlinger.kontekst) }
        // Utsett, angre og andre handlinger endrer oppgaven direkte.
        .onChange(of: Utkast(oppgave)) { _, ny in
            var sammenlign = ny
            if utkast.tittel.trimmet.isEmpty { sammenlign.tittel = utkast.tittel }
            if sammenlign.deler.count < utkast.deler.count { sammenlign.deler = utkast.deler }
            if sammenlign != utkast { utkast = sammenlign }
        }
        .onChange(of: [utkast.dag?.tall, utkast.minutt, utkast.varselFoer]) {
            handlinger.lagre()
            if utkast.varselFoer != nil { Varsler.delt.spoerVedBehov() }
        }
        .onDisappear { handlinger.lagre() }
    }

    private var dato: String {
        guard let d = utkast.dag else { return "Uten dato" }
        return Norsk.relativ(d, idag: nav.idag) + (utkast.minutt.map { " " + Norsk.klokke($0) } ?? "")
    }

    private func merke(_ ikon: String, _ tekst: String, _ trykk: @escaping () -> Void) -> some View {
        Button(action: trykk) {
            HStack(spacing: 7) {
                Image(systemName: ikon).font(.system(.footnote, weight: .medium)).accessibilityHidden(true)
                Text(tekst).multilineTextAlignment(.leading)
            }
            .font(.snart(15, .halvfet, .subheadline))
            .padding(.horizontal, 14).padding(.vertical, 6).frame(minHeight: 44)
            .background(Farge.kort, in: .rect(cornerRadius: 22))
        }
        .buttonStyle(Trykkstil())
    }

    private func naar(_ d: Date) -> String {
        "\(Norsk.relativ(Dag(d), idag: nav.idag).lowercased()) kl. \(Norsk.klokke(Klokke.minutt(d)))"
    }
}

/// Kommentarer på oppgaven. Andre i en delt liste ser dem også.
private struct Kommentarer: View {
    let oppgave: Oppgave
    @Environment(Navigasjon.self) private var nav
    @Environment(Handlinger.self) private var handlinger
    @State private var ny = ""
    @State private var endrer: Kommentar?
    @State private var tekst = ""

    var body: some View {
        let alle = (oppgave.kommentarer ?? []).sorted { $0.opprettet < $1.opprettet }
        VStack(alignment: .leading, spacing: 8) {
            Overskrift("Kommentarer")
            Kort(linje: 16) {
                ForEach(alle) { k in
                    HStack(alignment: .top, spacing: 4) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text([k.avNavn.isEmpty ? nil : k.avNavn, tid(k.opprettet), k.redigert == nil ? nil : "endret"].compactMap(\.self).joined(separator: " · "))
                                .font(.under).foregroundStyle(Farge.dempet)
                            Text(verbatim: k.tekst).font(.snart(16)).textSelection(.enabled)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if k.min {
                            Menu {
                                Button("Endre", systemImage: "pencil") { tekst = k.tekst; endrer = k }
                                Button("Slett", systemImage: "trash", role: .destructive) { handlinger.slettKommentar(k) }
                            } label: { Image(systemName: "ellipsis").foregroundStyle(Farge.dempet).frame(width: 44, height: 44) }
                                .accessibilityLabel("Valg for kommentaren")
                        }
                    }
                    .padding(.leading, 16).padding(.vertical, 10).padding(.trailing, k.min ? 4 : 16)
                }
                HStack(alignment: .bottom, spacing: 4) {
                    TextField("Skriv en kommentar", text: $ny, axis: .vertical).font(.snart(16)).padding(.vertical, 16)
                        .accessibilityIdentifier("nykommentar")
                    if !ny.trimmet.isEmpty {
                        Button { if handlinger.kommenter(oppgave, ny) { ny = ""; Tastatur.lukk() } } label: {
                            Image(systemName: "arrow.up.circle.fill").font(.system(size: 28)).foregroundStyle(Farge.tone).frame(width: 48, height: 52)
                        }
                        .buttonStyle(Trykkstil()).accessibilityLabel("Legg til kommentaren").accessibilityIdentifier("sendkommentar")
                    }
                }
                .padding(.leading, 16)
            }
        }
        .alert("Endre kommentaren", isPresented: .init(get: { endrer != nil }, set: { if !$0 { endrer = nil } }), presenting: endrer) { k in
            TextField("Kommentar", text: $tekst)
            Button("Lagre") { handlinger.endreKommentar(k, tekst) }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private func tid(_ d: Date) -> String { "\(Norsk.relativ(Dag(d), idag: nav.idag)) \(Norsk.klokke(Klokke.minutt(d)))" }
}

/// Feltene som er felles for ny oppgave og detaljsiden.
struct Oppgavefelter: View {
    @Binding var utkast: Utkast
    @Binding var visDato: Bool
    static let nyDelID = "nydel"
    var visNyDel: () -> Void = {}
    @Environment(Navigasjon.self) private var nav
    @Query(filter: #Predicate<Liste> { $0.slettet == nil }, sort: \Liste.rekkefoelge) private var lister: [Liste]
    @Query(sort: \Etikett.navn) private var etiketter: [Etikett]
    @AppStorage(Nokkel.varsler, store: .felles) private var varslerPaa = true
    @State private var nyDel = ""
    @State private var nyEtikett = false
    @State private var etikettnavn = ""
    @State private var foto: PhotosPickerItem?
    @State private var vis: URL?
    @FocusState private var skriverDel: Bool
    @Environment(\.openURL) private var aapneLenke

    private var liste: Liste? { lister.first { $0.id == utkast.listeId } ?? lister.first(where: \.erInnboks) }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            datokort
            listekort
            deler
            merker
            vedlegg
        }
        .sheet(isPresented: $visDato) { DatoArk(utkast: $utkast) }
        .quickLookPreview($vis)
        .alert("Ny etikett", isPresented: $nyEtikett) {
            TextField("Navn", text: $etikettnavn).textInputAutocapitalization(.never)
            Button("Legg til") { leggTilEtikett(etikettnavn) }
            Button("Avbryt", role: .cancel) {}
        }
        .onChange(of: foto) { _, valgt in
            guard let valgt else { return }
            Task {
                if let d = try? await valgt.loadTransferable(type: Data.self), let liten = await Bildeverktoy.forminsk(d) {
                    if utkast.bilder.count < 20 { utkast.bilder.append(.init(data: liten, navn: "Bilde.jpg")) }
                }
                foto = nil
            }
        }
    }

    private var datokort: some View {
        VStack(alignment: .leading, spacing: 8) {
            Kort {
                Knapperad(ikon: "calendar", tittel: "Dato", verdi: utkast.dag.map { Norsk.relativ($0, idag: nav.idag) } ?? "Ingen") { visDato = true }
                    .accessibilityIdentifier("dato")
                Knapperad(ikon: "clock", tittel: "Klokkeslett", verdi: utkast.minutt.map(Norsk.klokke) ?? "Hele dagen") { visDato = true }
                Valgrad(ikon: "repeat", tittel: "Gjenta", verdi: utkast.gjentakelse?.navn ?? "Aldri", valg: gjentakelse) {
                    Text("Aldri").tag(Gjentakelse?.none)
                    ForEach(Gjentakelse.allCases) { Text($0.navn).tag(Gjentakelse?.some($0)) }
                }
                Valgrad(ikon: "bell", tittel: "Varsel", verdi: Varseltid.tekst(utkast.varselFoer), valg: varsel) {
                    Text("Av").tag(Int?.none)
                    ForEach(Varseltid.valg, id: \.self) { Text(Varseltid.tekst($0)).tag(Int?.some($0)) }
                }
            }
            if utkast.varselFoer != nil, Varsler.delt.avslaatt || !varslerPaa {
                VStack(alignment: .leading, spacing: 2) {
                    Text(varslerPaa ? "Varsler er slått av for appen på telefonen." : "Varsler er slått av i innstillingene.")
                        .foregroundStyle(Farge.dempet)
                    if varslerPaa {
                        Button("Åpne Innstillinger") {
                            if let u = URL(string: UIApplication.openNotificationSettingsURLString) { aapneLenke(u) }
                        }
                        .fontWeight(.semibold).foregroundStyle(Farge.tone).frame(minHeight: 44)
                    }
                }
                .font(.under).padding(.horizontal, 4)
            }
        }
    }

    private var gjentakelse: Binding<Gjentakelse?> {
        Binding(get: { utkast.gjentakelse }, set: { utkast.gjentakelse = $0; utkast.rett(idag: nav.idag) })
    }

    private var varsel: Binding<Int?> {
        Binding(get: { utkast.varselFoer }, set: { utkast.varselFoer = $0; utkast.rett(idag: nav.idag) })
    }

    private var listekort: some View {
        Kort {
            Valgrad(ikon: liste?.ikon ?? "tray", tittel: "Liste", verdi: liste?.fulltNavn ?? "Innboks", valg: Binding(
                get: { liste?.id }, set: { utkast.listeId = $0; utkast.seksjonId = nil }
            )) {
                Listevalg(lister: lister)
            }
            if let s = liste?.sorterteSeksjoner, !s.isEmpty {
                Valgrad(ikon: "rectangle.split.1x2", tittel: "Seksjon", verdi: s.first { $0.id == utkast.seksjonId }?.navn ?? "Ingen", valg: $utkast.seksjonId) {
                    Text("Ingen").tag(UUID?.none)
                    ForEach(s) { Text($0.navn).tag(UUID?.some($0.id)) }
                }
            }
            Valgrad(ikon: "exclamationmark", tittel: "Prioritet", verdi: Prioritet.tekst(utkast.prioritet), valg: $utkast.prioritet) {
                ForEach(0..<4) { Text(Prioritet.tekst($0)).tag($0) }
            }
            Bryterrad(ikon: "flag", tittel: "Flagg", paa: $utkast.flagget)
        }
    }

    private var deler: some View {
        VStack(alignment: .leading, spacing: 8) {
            Overskrift(tekst: "Deloppgaver") {
                if !utkast.deler.isEmpty { Text("\(utkast.deler.count { $0.fullfoert }) av \(utkast.deler.count)").monospacedDigit() }
            }
            Kort {
                ForEach($utkast.deler) { $d in
                    HStack(spacing: 4) {
                        Button { withAnimation(.snappy(duration: 0.2)) { d.fullfoert.toggle() }; Haptikk.spill(.lett) } label: {
                            Hake(paa: d.fullfoert, stoerrelse: 24).frame(width: 44, height: 44)
                        }
                        .buttonStyle(Trykkstil())
                        .accessibilityLabel(d.fullfoert ? "Åpne \(d.tittel) igjen" : "Fullfør \(d.tittel)")
                        TextField("Deloppgave", text: $d.tittel).font(.snart(16))
                            .strikethrough(d.fullfoert).foregroundStyle(d.fullfoert ? Farge.dempet : Farge.tekst)
                        Button { let id = d.id; withAnimation(.snappy(duration: 0.25)) { utkast.deler.removeAll { $0.id == id } } } label: {
                            Image(systemName: "xmark").font(.system(.footnote, weight: .semibold)).foregroundStyle(Farge.dempet).frame(width: 44, height: 44)
                        }
                        .buttonStyle(Trykkstil())
                        .accessibilityLabel("Fjern \(d.tittel)")
                    }
                    .padding(.horizontal, 6).frame(minHeight: 54)
                }
                HStack(spacing: 2) {
                    Button { skriverDel = true } label: {
                        Ikon("plus").frame(width: 44, height: 54)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Skriv ny deloppgave")
                    TextField("Ny deloppgave", text: $nyDel)
                        .font(.snart(16))
                        .focused($skriverDel)
                        .submitLabel(.done)
                        .onSubmit(leggTilDel)
                        .accessibilityIdentifier(Self.nyDelID)
                        .frame(minHeight: 54)
                }
                .padding(.leading, 6).padding(.trailing, 16)
                .id(Self.nyDelID)
                .onChange(of: skriverDel) { _, aktiv in
                    if aktiv { visNyDel() }
                }
            }
        }
    }

    private func leggTilDel() {
        let t = nyDel.trimmet
        guard !t.isEmpty else { return }
        withAnimation(.snappy(duration: 0.25)) { utkast.deler.append(.init(tittel: t)) }
        nyDel = ""
        skriverDel = true
    }

    private var merker: some View {
        VStack(alignment: .leading, spacing: 8) {
            Overskrift("Etiketter")
            Flyt {
                ForEach(utkast.etiketter, id: \.self) { e in
                    Pille(tekst: "#\(e)", ikon: "xmark", valgt: true) { withAnimation(.snappy(duration: 0.2)) { utkast.etiketter.removeAll { $0 == e } } }
                        .accessibilityLabel("Fjern etiketten \(e)")
                }
                Menu {
                    ForEach(etiketter.filter { !utkast.etiketter.contains($0.navn) }) { e in Button("#\(e.navn)") { leggTilEtikett(e.navn) } }
                    Button("Ny etikett", systemImage: "plus") { etikettnavn = ""; nyEtikett = true }
                } label: {
                    HStack(spacing: 6) { Image(systemName: "plus"); Text("Legg til") }
                        .font(.snart(15, .halvfet, .subheadline)).padding(.horizontal, 16).frame(minHeight: 44)
                        .foregroundStyle(Farge.tekst).background(Farge.felt, in: .capsule)
                }
                .accessibilityLabel("Legg til etikett")
            }
        }
    }

    private func leggTilEtikett(_ navn: String) {
        let n = navn.trimmet.lowercased().filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
        guard !n.isEmpty, !utkast.etiketter.contains(n) else { return }
        withAnimation(.snappy(duration: 0.2)) { utkast.etiketter = (utkast.etiketter + [n]).sorted() }
    }

    private func fjernknapp(_ b: Utkast.Foto) -> some View {
        Button { withAnimation(.snappy(duration: 0.25)) { utkast.bilder.removeAll { $0.id == b.id } } } label: {
            Image(systemName: "xmark").fontWeight(.semibold).foregroundStyle(.white)
                .frame(width: 44, height: 44).background(.black.opacity(0.6), in: .circle)
        }
        .buttonStyle(Trykkstil()).accessibilityLabel(b.mime.hasPrefix("image/") ? "Fjern bildet" : "Fjern \(b.navn)")
    }

    /// En midlertidig fil, bare for visningen.
    private static func fil(_ b: Utkast.Foto) -> URL? {
        let mappe = FileManager.default.temporaryDirectory.appending(path: b.id.uuidString)
        let navn = b.navn.components(separatedBy: CharacterSet(charactersIn: "/\\:")).last ?? ""
        let u = mappe.appending(path: navn.isEmpty ? "Dokument.pdf" : navn)
        do {
            try FileManager.default.createDirectory(at: mappe, withIntermediateDirectories: true)
            try b.data.write(to: u, options: [.atomic, .completeFileProtection])
            return u
        } catch { return nil }
    }

    private var vedlegg: some View {
        VStack(alignment: .leading, spacing: 8) {
            Overskrift("Notat og vedlegg")
            Kort {
                TextField("Skriv et notat", text: $utkast.notat, axis: .vertical).font(.snart(16)).lineLimit(3...)
                    .padding(16).accessibilityLabel("Notat")
                HStack(spacing: 12) {
                    Ikon("link")
                    TextField("Lim inn en lenke", text: $utkast.lenke).font(.snart(16))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().accessibilityLabel("Lenke")
                    if let u = Lenke.url(utkast.lenke) {
                        Button("Åpne") { aapneLenke(u) }.font(.snart(15, .fet)).foregroundStyle(Farge.tone).frame(minWidth: 44, minHeight: 44)
                            .buttonStyle(Trykkstil())
                    }
                }
                .padding(.horizontal, 16).frame(minHeight: 54)
                ForEach(utkast.bilder) { b in
                    if b.mangler {
                        Radinnhold(ikon: "arrow.down.circle", tittel: b.navn.isEmpty ? "Vedlegg" : b.navn, under: "Lastes ned når du er på nett", pil: false)
                    } else if !b.mime.hasPrefix("image/") {
                        HStack(spacing: 0) {
                            Knapperad(ikon: "doc", tittel: b.navn.isEmpty ? "Dokument" : b.navn) { vis = Self.fil(b) }
                            fjernknapp(b).padding(.trailing, 6)
                        }
                    } else if let i = UIImage(data: b.data) {
                        Image(uiImage: i).resizable().scaledToFill().frame(maxWidth: .infinity).frame(height: 200).clipped()
                            .accessibilityLabel("Vedlagt bilde")
                            .overlay(alignment: .topTrailing) {
                                fjernknapp(b).padding(10)
                            }
                    }
                }
                PhotosPicker(selection: $foto, matching: .images) { Radinnhold(ikon: "photo", tittel: "Legg til bilde", pil: false) }
                    .buttonStyle(Radstil())
            }
        }
    }
}

/// Rad som åpner en meny med valg.
struct Valgrad<Verdi: Hashable, Valg: View>: View {
    let ikon: String?
    let tittel: String
    let verdi: String
    @Binding var valg: Verdi
    @ViewBuilder let innhold: Valg

    init(ikon: String?, tittel: String, verdi: String, valg: Binding<Verdi>, @ViewBuilder innhold: () -> Valg) {
        self.ikon = ikon
        self.tittel = tittel
        self.verdi = verdi
        _valg = valg
        self.innhold = innhold()
    }

    var body: some View {
        Menu {
            Picker(tittel, selection: $valg) { innhold }.pickerStyle(.inline)
        } label: {
            Radinnhold(ikon: ikon, tittel: tittel, verdi: verdi)
        }
        .buttonStyle(Radstil())
        .accessibilityLabel(tittel)
        .accessibilityValue(verdi)
    }
}

enum Lenke {
    static func url(_ s: String) -> URL? {
        let t = s.trimmet
        guard t.contains("."), !t.contains(" ") else { return nil }
        let u = URL(string: t.contains("://") ? t : "https://\(t)")
        return ["http", "https"].contains(u?.scheme?.lowercased()) ? u : nil
    }
}

@MainActor
enum Tastatur {
    static func lukk() { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
}

enum Bildeverktoy {
    @concurrent static func forminsk(_ data: Data) async -> Data? {
        guard let b = UIImage(data: data) else { return nil }
        let k = min(1, 1600 / max(b.size.width, b.size.height))
        let m = CGSize(width: b.size.width * k, height: b.size.height * k)
        return b.preparingThumbnail(of: m)?.jpegData(compressionQuality: 0.8)
    }
}
