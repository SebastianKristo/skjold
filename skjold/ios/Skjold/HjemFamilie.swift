import SwiftUI

// Skjold Cloud i appen: innlogging og «Velg hjem» i oppsettet, «Uten hjem», flytting av enheter, deling av et hjem og
// familie. Avtalen med skyen står i docs/HJEM-FAMILIE-KONTRAKT.md (alle kall går via HjemAPI.call).

// MARK: - Typer

/// Et mål for «Flytt til …»: et hjem, eller «uten-hjem».
nonisolated struct HjemMal: Sendable, Hashable, Identifiable {
    var id: String
    var navn: String
}

/// Et medlem i et hjem (GET …/medlemmer). `familie`: lagt til av familien.
nonisolated struct HjemMedlem: Sendable, Hashable, Identifiable {
    var epost: String
    var rolle: String
    var familie: Bool
    var id: String { epost }

    init?(_ v: Any) {
        if let e = v as? String {
            epost = e; rolle = "medlem"; familie = false
            return
        }
        guard let o = v as? [String: Any], let e = o["epost"] as? String else { return nil }
        epost = e
        rolle = (o["rolle"] as? String) ?? "medlem"
        familie = (o["familie"] as? Bool) ?? false
    }
}

/// GET /api/hjem/familie → familie (eller null).
nonisolated struct Familie: Sendable, Hashable {
    struct Medlem: Sendable, Hashable, Identifiable {
        var epost: String
        var navn: String
        var rolle: String
        var id: String { epost }
    }
    struct Hjem: Sendable, Hashable, Identifiable {
        var id: String
        var navn: String
        var eier: String
    }
    var id: String
    var navn: String
    var eier: String
    /// Din rolle: "eier" eller "medlem".
    var rolle: String
    var medlemmer: [Medlem]
    var hjem: [Hjem]

    static let maks = 12

    init?(_ o: [String: Any]?) {
        guard let o, let id = o["id"] as? String else { return nil }
        self.id = id
        navn = (o["navn"] as? String) ?? "Familien"
        eier = (o["eier"] as? String) ?? ""
        rolle = (o["rolle"] as? String) ?? "medlem"
        medlemmer = ((o["medlemmer"] as? [[String: Any]]) ?? []).compactMap { x in
            guard let e = x["epost"] as? String else { return nil }
            return Medlem(epost: e, navn: (x["navn"] as? String) ?? "", rolle: (x["rolle"] as? String) ?? "medlem")
        }
        hjem = ((o["hjem"] as? [[String: Any]]) ?? []).compactMap { x in
            guard let i = x["id"] as? String else { return nil }
            return Hjem(id: i, navn: (x["navn"] as? String) ?? i, eier: (x["eier"] as? String) ?? "")
        }
    }

    var erEier: Bool { rolle == "eier" }
}

extension AppModel {
    /// Mål for «Flytt til …»: hjemmene dine (ikke det enheten står i) og «Uten hjem».
    func flyttMal(fra sted: String) -> [HjemMal] {
        var ut = steder.filter { $0.id != sted }.map { HjemMal(id: $0.id, navn: $0.navn) }
        if sted != utenHjemId { ut.append(HjemMal(id: "uten-hjem", navn: "Uten hjem")) }
        return ut
    }

    /// E-posten du er logget inn med (GET /api/hjem/meg), eller "".
    func hjemEpost() async -> String {
        guard case .ok(let d) = await HjemAPI.call("GET", "/api/hjem/meg") else { return "" }
        return (HjemAPI.object(d)["epost"] as? String) ?? ""
    }
}

// MARK: - Små byggeklosser

/// Rød feillinje med ⓘ-ikon.
struct HjemFeil: View {
    let tekst: String
    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            SKIcon(d: HjemIkon.info, size: 15, stroke: 1.8, color: .danger)
            Text(tekst).sora(12, .regular, .danger, lineHeight: 1.45).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Liten merkelapp («Eier», «Familie», «Du»).
struct HjemMerke: View {
    let tekst: String
    var on = false
    var body: some View {
        Text(tekst).mono(9.5, on ? .accent2 : .ink2, em: 0.04)
            .padding(.horizontal, 6).frame(height: 18)
            .background(Capsule().fill(on ? Color.selBg : .clear))
            .skCapsuleBorder(on ? .selLine : .line2)
    }
}

/// Rund forbokstav for en person.
struct HjemAvatar: View {
    let epost: String
    var body: some View {
        Text(String(epost.prefix(1)).uppercased()).sora(13, .semibold, .accent2)
            .frame(width: 32, height: 32)
            .background(Circle().fill(Color.selBg))
            .overlay(Circle().strokeBorder(Color.selLine, lineWidth: 1))
    }
}

enum HjemIkon {
    static let info = "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01"
    static let sky = "M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5z"
    static let hus = "M3 20h18M5 20V11l7-6 7 6v9M10 20v-5h4v5"
    static let familie = "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 11a3 3 0 1 0 0-6M21 20c0-2.8-1.8-5.1-4.3-5.8"
    static let fjern = "M12 3a3 3 0 0 1 3 3v1h-6V6a3 3 0 0 1 3-3zM5 8h14M7 8l1 12h8l1-12"
    static let hylle = "M4 7h16v12H4zM4 11h16M9 15h6"
    static let sjekk = "M5 12l5 5 9-10"
    static let pil = "M5 12h14M13 6l6 6-6 6"
}

// MARK: - Flytt

/// «Flytt til et annet hjem» / «Flytt til hjem …»: systemmenyen (Liquid Glass i iOS 26) med hjemmene og «Uten hjem».
struct FlyttMeny: View {
    @Environment(AppModel.self) private var m
    let fra: String
    let enhet: HjemEnhet
    var tittel = "Flytt til hjem …"
    let ferdig: (String?) -> Void
    @State private var busy = false

    var body: some View {
        let mal = m.flyttMal(fra: fra)
        Menu {
            Section("Flytt «\(enhet.navn)» til") {
                ForEach(mal) { t in
                    Button { flytt(t.id) } label: {
                        Label(t.navn, systemImage: t.id == "uten-hjem" ? "tray" : "house")
                    }
                }
            }
        } label: {
            Text(busy ? "Flytter …" : tittel).sora(13, .regular, busy ? .muted : .ink).lineLimit(1)
                .padding(.horizontal, 10).frame(height: 30)
                .skCapsuleBorder(.line2)
                .contentShape(Capsule())
        }
        .disabled(busy || mal.isEmpty)
        .simultaneousGesture(TapGesture().onEnded { Haptics.tap() })
        .accessibilityLabel("\(tittel), \(enhet.navn)")
    }

    private func flytt(_ til: String) {
        busy = true
        Task {
            let f = await m.flyttEnhet(fra: fra, id: enhet.id, til: til)
            busy = false
            ferdig(f)
        }
    }
}

// MARK: - Uten hjem

/// Innstillinger → Steder: enhetene i «Uten hjem», med sitt eget navn.
struct UtenHjemCard: View {
    @Environment(AppModel.self) private var m
    @State private var msg = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                SKIcon(d: HjemIkon.hylle, size: 18, stroke: 1.7, color: .ink2)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Uten hjem").sora(15, .semibold)
                    Text("Satt opp med kontoen din, men ikke lagt i et hjem.").sora(12, .regular, .muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            VStack(spacing: 0) {
                ForEach(Array(m.utenHjem.enumerated()), id: \.element.id) { i, e in
                    VStack(alignment: .leading, spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(e.navn + (e.rom.isEmpty ? "" : " · " + e.rom)).sora(14)
                            HjemBadges(e: e)
                        }
                        FlowLayout(spacing: 6) {
                            SKPill(title: "Styr", height: 30, hPad: 10, border: .selLine, fg: .accent2) {
                                Task { await m.velgUtenHjem(e) }
                            }
                            FlyttMeny(fra: m.utenHjemId, enhet: e, tittel: "Flytt til hjem …") { feil in msg = feil ?? "" }
                        }
                    }
                    .padding(.vertical, 10).padding(.horizontal, 12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .topLine(i > 0 ? .line : .clear)
                }
            }
            .skBox(.bg, .line, radius: 12)
            if !msg.isEmpty { HjemFeil(tekst: msg) }
        }
        .padding(14)
        .skBox(.card, .line)
    }
}

// MARK: - Del hjemmet

/// «Del hjemmet»: e-post, «Send invitasjon på e-post», medlemmene med «Familie»-merke, fjern.
struct DelHjemSheet: View {
    @Environment(AppModel.self) private var m
    @Environment(\.dismiss) private var dismiss
    let sted: HjemSted
    @State private var epost = ""
    @State private var inviter = true
    @State private var liste: [HjemMedlem] = []
    @State private var eier = ""
    @State private var meg = ""
    @State private var lastet = false
    @State private var busy = false
    @State private var feil = ""
    @State private var ok = ""
    @State private var confirm = ""

    private var gyldig: Bool {
        let e = epost.trimmingCharacters(in: .whitespaces)
        return e.contains("@") && e.contains(".") && e.count >= 5
    }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    SKMonoLabel(text: "DEL HJEMMET")
                    Spacer()
                    SKLinkButton(title: "Lukk") { dismiss() }
                }
                Text(sted.navn).sora(28, .semibold, lineHeight: 1.15)
                Text("Personen får tilgang til alle enhetene i hjemmet, også hjemmefra.")
                    .sora(13, .regular, .body, lineHeight: 1.5).fixedSize(horizontal: false, vertical: true)

                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 10) {
                        SKIcon(d: "M4 6h16v12H4zM4 7l8 6 8-6", size: 18, stroke: 1.7, color: .muted)
                        TextField("", text: $epost, prompt: Text("navn@eksempel.no").font(.sora(15)).foregroundStyle(Color.dim))
                            .font(.sora(15)).foregroundStyle(Color.ink).tint(.accent)
                            .keyboardType(.emailAddress)
                            .textContentType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled(true)
                            .submitLabel(.send)
                            .onSubmit { del() }
                    }
                    .padding(.horizontal, 14).frame(height: 48)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.bg))
                    .skBorder(feil.isEmpty ? .line2 : .danger, radius: 12)

                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Send invitasjon på e-post").sora(14)
                            Text("Med en lenke, så personen kan lage en Skjold-konto.").sora(12, .regular, .muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        SKToggle(on: inviter) { Haptics.tick(); inviter.toggle() }
                            .accessibilityLabel("Send invitasjon på e-post")
                            .accessibilityValue(inviter ? "På" : "Av")
                    }
                    SKButton(title: busy ? "Deler …" : "Del hjemmet", kind: gyldig && !busy ? .primary : .disabled, height: 48) { del() }
                    if !feil.isEmpty { HjemFeil(tekst: feil) }
                    if !ok.isEmpty {
                        HStack(spacing: 8) {
                            SKIcon(d: HjemIkon.sjekk, size: 15, stroke: 2, color: .ok)
                            Text(ok).sora(12, .regular, .ok).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .padding(14)
                .skBox(.card, .line)

                SKMonoLabel(text: "MEDLEMMER")
                if !lastet { Text("Henter medlemmer …").sora(12, .regular, .muted) }
                VStack(spacing: 0) {
                    ForEach(Array(liste.enumerated()), id: \.element.id) { i, x in
                        HStack(spacing: 12) {
                            HjemAvatar(epost: x.epost)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(x.epost).sora(14).lineLimit(1).truncationMode(.middle)
                                HStack(spacing: 4) {
                                    if x.rolle == "eier" || x.epost == eier { HjemMerke(tekst: "Eier", on: true) }
                                    if x.familie { HjemMerke(tekst: "Familie") }
                                    if x.epost == meg { HjemMerke(tekst: "Du") }
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if x.rolle != "eier" && x.epost != eier {
                                SKPill(title: confirm == x.epost ? "Sikker?" : "Fjern", height: 30, hPad: 10, border: .danger.opacity(0.5), fg: .danger) {
                                    if confirm == x.epost { confirm = ""; fjern(x.epost) } else { Haptics.warning(); confirm = x.epost }
                                }
                            }
                        }
                        .padding(.vertical, 10).padding(.horizontal, 12)
                        .topLine(i > 0 ? .line : .clear)
                    }
                }
                .skBox(.card, .line)
                if liste.contains(where: { $0.familie }) {
                    Text("«Familie» betyr at personen har tilgang via familien. Det styres under Innstillinger → Familie.")
                        .sora(12, .regular, .muted).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
        .task {
            meg = await m.hjemEpost()
            await last()
        }
    }

    private var sti: String { "/api/hjem/steder/\(HjemAPI.enc(sted.id))/medlemmer" }

    private func last() async {
        let r = await HjemAPI.call("GET", sti)
        lastet = true
        switch r {
        case .ok(let d):
            let o = HjemAPI.object(d)
            eier = (o["eier"] as? String) ?? ""
            let raa: [Any] = (o["medlemmer"] as? [Any]) ?? HjemAPI.list(d).map { $0 as Any }
            liste = raa.compactMap(HjemMedlem.init)
        case .login: m.hjemLogin = true
        case .feil(let e): feil = e
        }
    }

    private func del() {
        let e = epost.trimmingCharacters(in: .whitespaces).lowercased()
        guard gyldig, !busy else { return }
        busy = true; feil = ""; ok = ""
        Haptics.tap()
        Task {
            var data: [String: Any] = ["epost": e]
            if inviter { data["inviter"] = true }
            let r = await HjemAPI.call("POST", sti, data)
            busy = false
            switch r {
            case .ok(let d):
                Haptics.success()
                // inviter: true → invitasjon { sendt, grunn?, lenke }. grunn "for_mange" = delt, men uten e-post.
                let inv = HjemAPI.object(d)["invitasjon"] as? [String: Any]
                if !inviter {
                    ok = "Delt med \(e)."
                } else if (inv?["sendt"] as? Bool) == false {
                    ok = (inv?["grunn"] as? String) == "for_mange"
                        ? "Delt med \(e). Ingen e-post nå: for mange invitasjoner siste time."
                        : "Delt med \(e), men e-posten ble ikke sendt."
                } else {
                    ok = "Delt med \(e). Invitasjonen er sendt."
                }
                epost = ""
                await last()
                await m.loadSteder()
            case .login: m.hjemLogin = true
            case .feil(let x): Haptics.error(); feil = x
            }
        }
    }

    private func fjern(_ e: String) {
        Task {
            let r = await HjemAPI.call("DELETE", sti + "/" + HjemAPI.enc(e))
            switch r {
            case .ok: Haptics.success(); ok = ""; feil = ""
            case .login: m.hjemLogin = true
            case .feil(let x): Haptics.error(); feil = x
            }
            await last()
            await m.loadSteder()
        }
    }
}

// MARK: - Familie

/// Innstillinger → Familie: lag familie, medlemmer, legg til, fjern, forlat, oppløs, og hjemmene familien deler.
struct FamilieView: View {
    @Environment(AppModel.self) private var m
    @State private var familie: Familie? = nil
    @State private var lastet = false
    @State private var meg = ""
    @State private var navn = ""
    @State private var nyttNavn = ""
    @State private var epost = ""
    @State private var feil = ""
    @State private var busy = false
    @State private var confirm = ""

    var body: some View {
        Group {
            if m.hjemState == "login" || !HjemAPI.loggedIn {
                loggInn
            } else if !lastet {
                Text("Henter familien …").sora(12, .regular, .muted)
            } else if let f = familie {
                visning(f)
            } else {
                lagNy
            }
        }
        .task(id: m.hjemState) { await last() }
    }

    // MARK: Ikke logget inn

    private var loggInn: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Logg inn for å bruke familie").sora(15, .semibold)
            Text("En familie deler alle hjemmene sine med hverandre, også hjem dere lager senere.")
                .sora(12, .regular, .ink2).fixedSize(horizontal: false, vertical: true)
            SKPill(title: "Logg inn på Skjold Cloud", primary: true, height: 38) { m.hjemLogin = true }
        }
        .padding(14)
        .skBox(.card, .line)
    }

    // MARK: Ingen familie ennå

    private var lagNy: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                SKIcon(d: HjemIkon.familie, size: 22, stroke: 1.6, color: .accent2)
                    .frame(width: 44, height: 44)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.selBg))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Lag en familie").sora(17, .semibold)
                    Text("Opptil \(Familie.maks) personer").mono(10.5)
                }
            }
            VStack(alignment: .leading, spacing: 8) {
                punkt("Alle i familien får tilgang til alle hjemmene til hverandre.")
                punkt("Nye hjem deles med familien med en gang.")
                punkt("«Uten hjem» deles aldri.")
            }
            SKField(placeholder: "For eksempel Familien Berg", text: $navn, height: 44, size: 14, maxLength: 40)
            SKButton(title: busy ? "Lager …" : "Lag familie",
                     kind: navn.trimmingCharacters(in: .whitespaces).isEmpty || busy ? .disabled : .primary, height: 46) {
                let n = navn.trimmingCharacters(in: .whitespaces)
                guard !n.isEmpty else { return }
                gjor("POST", "/api/hjem/familie", ["navn": n]) { navn = "" }
            }
            if !feil.isEmpty { HjemFeil(tekst: feil) }
        }
        .padding(14)
        .skBox(.card, .line)
    }

    private func punkt(_ t: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            SKIcon(d: HjemIkon.sjekk, size: 13, stroke: 2.2, color: .accent2).padding(.top, 2)
            Text(t).sora(13, .regular, .ink2).fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Familien

    @ViewBuilder private func visning(_ f: Familie) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                SKIcon(d: HjemIkon.familie, size: 22, stroke: 1.6, color: .accent2)
                    .frame(width: 44, height: 44)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.selBg))
                VStack(alignment: .leading, spacing: 2) {
                    Text(f.navn).sora(17, .semibold).lineLimit(1)
                    Text("\(f.medlemmer.count) av \(Familie.maks) · du er \(f.erEier ? "eier" : "medlem")").mono(10.5)
                }
            }
            if f.erEier {
                HStack(spacing: 8) {
                    SKField(placeholder: "Navn", text: $nyttNavn, height: 40, size: 14, maxLength: 40)
                    SKPill(title: "Gi nytt navn", height: 40) {
                        let n = nyttNavn.trimmingCharacters(in: .whitespaces)
                        guard !n.isEmpty, n != f.navn else { return }
                        gjor("PATCH", "/api/hjem/familie", ["navn": n])
                    }
                }
            }
        }
        .padding(14)
        .skBox(.card, .line)
        .onAppear { if nyttNavn.isEmpty { nyttNavn = f.navn } }

        SKMonoLabel(text: "MEDLEMMER")
        VStack(spacing: 0) {
            ForEach(Array(f.medlemmer.enumerated()), id: \.element.id) { i, x in
                HStack(spacing: 12) {
                    HjemAvatar(epost: x.epost)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(x.navn.isEmpty ? x.epost : x.navn).sora(14).lineLimit(1)
                        if !x.navn.isEmpty { Text(x.epost).mono(10).lineLimit(1).truncationMode(.middle) }
                        HStack(spacing: 4) {
                            if x.rolle == "eier" { HjemMerke(tekst: "Eier", on: true) }
                            if x.epost == meg { HjemMerke(tekst: "Du") }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if f.erEier && x.rolle != "eier" {
                        SKPill(title: confirm == x.epost ? "Sikker?" : "Fjern", height: 30, hPad: 10, border: .danger.opacity(0.5), fg: .danger) {
                            if confirm == x.epost {
                                confirm = ""
                                gjor("DELETE", "/api/hjem/familie/medlemmer/" + HjemAPI.enc(x.epost), nil)
                            } else { Haptics.warning(); confirm = x.epost }
                        }
                    }
                }
                .padding(.vertical, 10).padding(.horizontal, 12)
                .topLine(i > 0 ? .line : .clear)
            }
        }
        .skBox(.card, .line)

        if f.erEier && f.medlemmer.count < Familie.maks {
            VStack(alignment: .leading, spacing: 10) {
                Text("Legg til i familien").sora(14, .semibold)
                Text("Personen legges rett til og får en e-post. Hjemmene deres deles begge veier.")
                    .sora(12, .regular, .muted).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    SKField(placeholder: "navn@eksempel.no", text: $epost, height: 44, size: 14, keyboard: .emailAddress, plainInput: true)
                    SKPill(title: "Legg til", primary: true, height: 44) {
                        let e = epost.trimmingCharacters(in: .whitespaces).lowercased()
                        guard e.contains("@") else { feil = "Skriv en gyldig e-postadresse"; Haptics.error(); return }
                        gjor("POST", "/api/hjem/familie/medlemmer", ["epost": e]) { epost = "" }
                    }
                }
            }
            .padding(14)
            .skBox(.card, .line)
        }
        if !feil.isEmpty { HjemFeil(tekst: feil) }

        SKMonoLabel(text: "HJEM FAMILIEN DELER")
        VStack(spacing: 0) {
            if f.hjem.isEmpty {
                Text("Ingen hjem ennå. Hjem dere lager, deles med familien med en gang.")
                    .sora(12, .regular, .muted).fixedSize(horizontal: false, vertical: true)
                    .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            }
            ForEach(Array(f.hjem.enumerated()), id: \.element.id) { i, h in
                HStack(spacing: 12) {
                    SKIcon(d: HjemIkon.hus, size: 17, stroke: 1.7, color: .ink2)
                        .frame(width: 32, height: 32)
                        .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(Color.line))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(h.navn).sora(14).lineLimit(1)
                        Text(h.eier == meg ? "Ditt hjem" : h.eier).mono(10).lineLimit(1).truncationMode(.middle)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if m.steder.contains(where: { $0.id == h.id }) {
                        SKPill(title: h.id == m.stedId ? "Valgt" : "Bruk", height: 30, hPad: 10, border: .selLine, fg: .accent2) {
                            Task { await m.selectSted(h.id) }
                        }
                    }
                }
                .padding(.vertical, 10).padding(.horizontal, 12)
                .topLine(i > 0 ? .line : .clear)
            }
        }
        .skBox(.card, .line)

        // Forlat (medlem) eller oppløs (eier)
        let tittel = f.erEier ? "Oppløs familien" : "Forlat familien"
        VStack(alignment: .leading, spacing: 8) {
            Text(f.erEier
                 ? "Alle mister tilgangen de fikk via familien. Det dere har delt for hånd, beholdes."
                 : "Du mister tilgangen du fikk via familien. Hjem som er delt med deg for hånd, beholdes.")
                .sora(12, .regular, .muted).fixedSize(horizontal: false, vertical: true)
            SKPill(title: confirm == "ut" ? "Sikker? \(tittel)" : tittel, height: 38, border: .danger.opacity(0.5), fg: .danger) {
                guard confirm == "ut" else { Haptics.warning(); confirm = "ut"; return }
                confirm = ""
                if f.erEier { gjor("DELETE", "/api/hjem/familie", nil) }
                else if !meg.isEmpty { gjor("DELETE", "/api/hjem/familie/medlemmer/" + HjemAPI.enc(meg), nil) }
                else { feil = "Fant ikke e-posten din. Prøv igjen." }
            }
        }
        .padding(.top, 4)
    }

    // MARK: Kall

    private func last() async {
        guard HjemAPI.loggedIn else { lastet = true; return }
        if meg.isEmpty { meg = await m.hjemEpost() }
        let r = await HjemAPI.call("GET", "/api/hjem/familie")
        lastet = true
        switch r {
        case .ok(let d):
            familie = Familie(HjemAPI.object(d)["familie"] as? [String: Any])
            if let f = familie { nyttNavn = f.navn }
        case .login: m.hjemState = "login"
        case .feil(let e): feil = e
        }
    }

    private func gjor(_ method: String, _ path: String, _ body: [String: Any]?, ok: (() -> Void)? = nil) {
        guard !busy else { return }
        busy = true; feil = ""
        Haptics.tap()
        Task {
            let r = await HjemAPI.call(method, path, body)
            busy = false
            switch r {
            case .ok:
                Haptics.success()
                ok?()
            case .login: m.hjemLogin = true
            case .feil(let e):
                Haptics.error()
                if e == "HTTP 409" {
                    feil = path.hasSuffix("/medlemmer") ? "Personen er allerede med i en annen familie." : "Du er allerede med i en familie."
                } else {
                    feil = e
                }
            }
            await last()
            await m.loadSteder()   // familien endrer hvilke hjem du har
        }
    }
}

// MARK: - Oppsett: Logg inn på Skjold Cloud (første steg)

struct CloudLoginStep: View {
    @Environment(AppModel.self) private var m
    @State private var epost = ""

    private var inne: Bool { HjemAPI.loggedIn && m.hjemState != "login" }

    var body: some View {
        Group {
            HStack(spacing: 12) {
                SKIcon(d: HjemIkon.sky, size: 22, stroke: 1.6, color: inne ? .accent2 : .ink2)
                    .frame(width: 46, height: 46)
                    .background(RoundedRectangle(cornerRadius: 13, style: .continuous).fill(inne ? Color.selBg : .line))
                VStack(alignment: .leading, spacing: 3) {
                    Text(inne ? "Du er logget inn" : "Ikke logget inn").sora(15, .semibold)
                    Text(inne ? (epost.isEmpty ? "Skjold Cloud" : epost) : "Passkey, passord eller kode på e-post")
                        .mono(10.5).lineLimit(1).truncationMode(.middle)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Circle().fill(inne ? Color.ok : .off).frame(width: 8, height: 8)
            }
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(inne ? Color.selBg : .card))
            .skBorder(inne ? .accent : .line2, radius: 14)

            VStack(alignment: .leading, spacing: 12) {
                fordel(HjemIkon.sky, "Styr enhetene hjemmefra", "Via skyen når du ikke er på samme nett.")
                fordel(HjemIkon.hus, "Samle hjemmene dine", "Hjemme, hytta og kontoret i samme app.")
                fordel(HjemIkon.familie, "Del med familien", "Alle i familien får tilgang til hjemmene.")
            }
            .padding(.top, 4)

            Spacer(minLength: 0)
            if inne {
                SKButton(title: "Fortsett") { m.obNext() }
                SKLinkButton(title: "Bytt konto") { m.hjemLogout(); m.hjemLogin = true }
                    .frame(maxWidth: .infinity).padding(.vertical, 6)
            } else {
                SKButton(title: "Logg inn") { Haptics.tap(); m.hjemLogin = true }
                SKLinkButton(title: "Hopp over") { Haptics.tap(); m.obNext() }
                    .frame(maxWidth: .infinity).padding(.vertical, 6)
            }
        }
        .task(id: m.hjemState) {
            if HjemAPI.loggedIn { epost = await m.hjemEpost() } else { epost = "" }
        }
    }

    private func fordel(_ ikon: String, _ tittel: String, _ tekst: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            SKIcon(d: ikon, size: 18, stroke: 1.7, color: .accent2).frame(width: 24)
            VStack(alignment: .leading, spacing: 2) {
                Text(tittel).sora(14)
                Text(tekst).sora(12, .regular, .muted).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

// MARK: - Oppsett: Velg hjem (siste steg)

private enum KoblFase: Equatable {
    case velg
    case kobler(String, Double)
    /// Navnet på hjemmet, eller "" for «Uten hjem».
    case ferdig(String)
    case feil(String)
}

struct VelgHjemStep: View {
    @Environment(AppModel.self) private var m
    /// Sted-id, "ny" (lag nytt hjem) eller "uten-hjem" (Ikke nå).
    @State private var valg = ""
    @State private var navn = ""
    @State private var fase: KoblFase = .velg

    private var kan: Bool {
        if valg == "ny" { return !navn.trimmingCharacters(in: .whitespaces).isEmpty }
        return !valg.isEmpty
    }

    var body: some View {
        Group {
            switch fase {
            case .velg: velgListe
            case .kobler(let tekst, let andel): fremdrift(tekst, andel)
            case .ferdig(let hjem): ferdig(hjem)
            case .feil(let tekst): feilKort(tekst)
            }
        }
        .animation(.easeOut(duration: 0.25), value: fase)
        .task {
            await m.loadSteder()
            if valg.isEmpty {
                valg = m.steder.first(where: { $0.id == m.stedId })?.id ?? m.steder.first?.id ?? "uten-hjem"
            }
        }
    }

    // MARK: Velg

    @ViewBuilder private var velgListe: some View {
        if m.hjemState == "login" {
            HjemFeil(tekst: "Du er logget ut av Skjold Cloud.")
            SKPill(title: "Logg inn på nytt", primary: true, height: 38) { m.hjemLogin = true }
        }
        if !m.steder.isEmpty { SKMonoLabel(text: "HJEMMENE DINE") }
        VStack(spacing: 8) {
            ForEach(m.steder) { s in
                rad(id: s.id, ikon: s.familie ? HjemIkon.familie : HjemIkon.hus, tittel: s.navn,
                    under: "\(s.enheter) \(s.enheter == 1 ? "enhet" : "enheter")" + (s.familie ? " · via familien" : (s.rolle == "eier" ? "" : " · delt med deg")))
            }
            Button { Haptics.tick(); valg = "ny" } label: {
                HStack(spacing: 12) {
                    SKIcon(d: Icons.plus, size: 16, stroke: 2, color: valg == "ny" ? .accent2 : .ink2)
                        .frame(width: 36, height: 36)
                    Text("Lag nytt hjem").sora(14, .regular, valg == "ny" ? .accent2 : .ink2)
                    Spacer()
                }
                .padding(.horizontal, 10).frame(minHeight: 56)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(valg == "ny" ? Color.selBg : .clear))
                .skBorder(valg == "ny" ? .accent : .off, radius: 12, dash: [4, 3])
            }
            .plain()
            if valg == "ny" {
                SKField(placeholder: "For eksempel Hytta", text: $navn, border: .accent, maxLength: 40)
            }
            rad(id: "uten-hjem", ikon: HjemIkon.hylle, tittel: "Ikke nå",
                under: "Enheten havner i «Uten hjem». Du kan flytte den senere.")
        }
        Spacer(minLength: 0)
        SKButton(title: valg == "uten-hjem" ? "Fortsett uten hjem" : "Koble til", kind: kan ? .primary : .disabled) { kobl() }
        SKLinkButton(title: "Ikke koble til Skjold Cloud") { Haptics.tap(); m.finishSetup() }
            .frame(maxWidth: .infinity).padding(.vertical, 6)
    }

    private func rad(id: String, ikon: String, tittel: String, under: String) -> some View {
        let on = valg == id
        let s = SelStyle.of(on)
        return Button { Haptics.tick(); valg = id } label: {
            HStack(spacing: 12) {
                SKIcon(d: ikon, size: 18, stroke: 1.7, color: on ? .accent2 : .ink2)
                    .frame(width: 36, height: 36)
                    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(on ? Color.bg : .line))
                VStack(alignment: .leading, spacing: 2) {
                    Text(tittel).sora(14, .regular, s.fg).lineLimit(1)
                    Text(under).sora(11.5, .regular, .muted).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text(on ? "✓" : "").sora(12, .regular, .accent2)
            }
            .padding(.horizontal, 10).padding(.vertical, 10)
            .frame(minHeight: 56)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(s.bg))
            .skBorder(s.bd, radius: 12)
        }
        .plain()
    }

    // MARK: Fremdrift, ferdig og feil

    private func fremdrift(_ tekst: String, _ andel: Double) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                ProgressView().tint(.accent)
                Text(tekst).sora(14).fixedSize(horizontal: false, vertical: true)
            }
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Color.line
                    Color.accent.frame(width: g.size.width * CGFloat(andel))
                }
            }
            .frame(height: 6)
            .clipShape(RoundedRectangle(cornerRadius: 3))
            .animation(.easeOut(duration: 0.4), value: andel)
            Text("Ikke lukk appen.").mono(10.5)
        }
        .padding(16)
        .skBox(.card, .line)
    }

    @ViewBuilder private func ferdig(_ hjem: String) -> some View {
        VStack(spacing: 10) {
            SKIcon(d: HjemIkon.sjekk, size: 28, stroke: 2.4, color: .bg)
                .frame(width: 56, height: 56)
                .background(Circle().fill(Color.accent))
            Text(hjem.isEmpty ? "Lagt i «Uten hjem»" : "Koblet til \(hjem)").sora(18, .semibold).multilineTextAlignment(.center)
            Text(hjem.isEmpty
                 ? "Du finner enheten under «Uten hjem» i stedsmenyen. Flytt den til et hjem når du vil."
                 : "Du når enheten fra \(hjem) i stedsmenyen, også hjemmefra.")
                .sora(13, .regular, .ink2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(20)
        .skBox(.selBg, .selLine)
        Spacer(minLength: 0)
        SKButton(title: "Ferdig") { m.finishSetup() }
    }

    @ViewBuilder private func feilKort(_ tekst: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                SKIcon(d: HjemIkon.info, size: 18, stroke: 1.8, color: .danger)
                Text("Fikk ikke koblet til").sora(15, .semibold)
            }
            Text(tekst).sora(13, .regular, .danger, lineHeight: 1.45).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .skBox(.card, .danger)
        Spacer(minLength: 0)
        SKButton(title: "Prøv igjen") { kobl() }
        SKButton(title: "Velg et annet hjem", kind: .secondary) { Haptics.tap(); fase = .velg }
        SKLinkButton(title: "Fullfør uten Skjold Cloud") { Haptics.tap(); m.finishSetup() }
            .frame(maxWidth: .infinity).padding(.vertical, 6)
    }

    // MARK: Kobling

    /// Lag hjem (valgfritt) → POST /api/hjem/kobl-ny {sted?} → koden til enheten (POST /api/sky {kode}) → vent på skyen.
    private func kobl() {
        guard kan else { return }
        guard let h = m.activeHost else {
            fase = .feil("Fant ikke enheten. Gå tilbake og velg den på nytt.")
            Haptics.error()
            return
        }
        let valgt = valg
        let nytt = navn.trimmingCharacters(in: .whitespaces)
        Haptics.tap()
        Task {
            var sted: String? = valgt == "uten-hjem" ? nil : valgt
            var stedNavn = m.steder.first { $0.id == valgt }?.navn ?? ""
            if valgt == "ny" {
                fase = .kobler("Lager «\(nytt)» …", 0.15)
                let r = await HjemAPI.call("POST", "/api/hjem/steder", ["navn": nytt])
                guard case .ok(let d) = r, let id = HjemAPI.object(d)["id"] as? String, !id.isEmpty else {
                    vis(r, "Fikk ikke laget hjemmet.")
                    return
                }
                sted = id
                stedNavn = nytt
                valg = id   // «Prøv igjen» lager ikke et hjem til
            }
            fase = .kobler("Henter en kode fra Skjold Cloud …", 0.35)
            var data: [String: Any] = [:]
            if let sted { data["sted"] = sted }
            let r = await HjemAPI.call("POST", "/api/hjem/kobl-ny", data)
            guard case .ok(let d) = r, let kode = HjemAPI.object(d)["kode"] as? String, !kode.isEmpty else {
                vis(r, "Fikk ikke en kode fra Skjold Cloud.")
                return
            }
            let o = HjemAPI.object(d)
            let egen = (o["egen"] as? Bool) ?? (sted == nil)
            if let n = o["stedNavn"] as? String, !n.isEmpty { stedNavn = n }

            fase = .kobler("Sender koden til enheten …", 0.6)
            guard await DeviceLink.shared.send("/api/sky", ["kode": kode], on: h, timeout: 15) != nil else {
                Haptics.error()
                fase = .feil("Enheten godtok ikke koden. Sjekk at den er på nett og har nyeste programvare.")
                return
            }

            fase = .kobler("Venter på at enheten kobler seg til …", 0.85)
            for _ in 0..<8 {
                if let svar = await DeviceLink.shared.get("/api/sky", on: h),
                   (HjemAPI.object(svar)["tilkoblet"] as? Bool) == true { break }
                try? await Task.sleep(for: .seconds(1))
            }
            await m.loadSteder()
            Haptics.success()
            fase = .ferdig(egen ? "" : stedNavn)
        }
    }

    private func vis(_ r: HjemSvar, _ standard: String) {
        Haptics.error()
        switch r {
        case .login: fase = .feil("Du er logget ut av Skjold Cloud. Logg inn og prøv igjen."); m.hjemLogin = true
        case .feil(let e): fase = .feil(standard + " " + e)
        case .ok: fase = .feil(standard)
        }
    }
}
