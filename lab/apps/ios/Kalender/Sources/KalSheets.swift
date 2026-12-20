import SwiftUI
import UIKit

/* ---------------- Prompt 33: Kalender – hendelsesarket og «Ny hendelse» ---------------- */
// Ark nederfra over hele skjermen (også statuslinjen), bakteppe dim. Hendelse: tittel og tidspunkt, kalender, Når, Sted, Vær,
// «Lagt til av Glimt «…»», Varsel-chips (Ingen · 10 min · 30 min · 1 t · 1 dag), Slett hendelse, Ferdig.
// Ny hendelse: Avbryt · «Ny hendelse» · Legg til (grå til tittel er fylt ut). Endrer man starttid, flyttes slutt med samme varighet.

/// Felles ramme for arkene: avrundet topp, grep-linje, glir opp nederfra.
struct KalSheetFrame<Content: View>: View {
    @Environment(\.kal) private var t
    /// Prompt 42: bred iPad-layout – arket ligger i midten (formSheet-stil, maks 560 pt), ikke nederfra.
    @Environment(\.kalPad42) private var pad
    var maxFraction: CGFloat = 0.9
    /// Prompt 37 (Ny hendelse): arket går helt ned bak tastaturet (krymper ikke). Innholdet får selv
    /// padding = tastatur + 16, og en flate i arkets farge ligger under, så dimmingen aldri synes i tastaturhjørnene.
    var behindKeyboard: Bool = false
    @ViewBuilder let content: () -> Content

    var body: some View {
        if pad { padBody } else { phoneBody }
    }

    private var padBody: some View {
        GeometryReader { (geo: GeometryProxy) in
            let kb: CGFloat = KalKb37.shared.height > 40 ? KalKb37.shared.height : 0
            let avail: CGFloat = Swift.max(240, geo.size.height - kb)
            VStack(alignment: .leading, spacing: 12) {
                content()
            }
            .padding(.horizontal, 22)
            .padding(.top, 18)
            .padding(.bottom, 14)
            .frame(width: Swift.min(560, geo.size.width - 40), alignment: .leading)
            .frame(maxHeight: behindKeyboard ? Swift.min(640, avail - 40) : avail * 0.86, alignment: .top)
            .background(t.card)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .shadow(color: Color.black.opacity(0.2), radius: 30, y: 14)
            .frame(width: geo.size.width, height: avail)
        }
    }

    private var phoneBody: some View {
        GeometryReader { (geo: GeometryProxy) in
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                VStack(alignment: .leading, spacing: 12) {
                    KalGrabber().padding(.top, 10)
                    content()
                    if !behindKeyboard { Color.clear.frame(height: 24) }
                }
                .padding(.horizontal, 18)
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(maxHeight: geo.size.height * maxFraction, alignment: .top)
                .background(t.card)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28))
                .shadow(color: Color.black.opacity(0.15), radius: 20, y: -10)
                .background(alignment: .bottom) {
                    if behindKeyboard { t.card.frame(height: 260).offset(y: 250) }
                }
            }
        }
    }
}

private struct KalEventIcon: View {
    @Environment(\.kal) private var t
    let symbol: String

    var body: some View {
        let icon = Image(systemName: symbol).font(.title3).foregroundStyle(t.ink)
            .frame(width: 44, height: 44).contentShape(Circle())
        if #available(iOS 26, *) {
            icon.glassEffect(.regular.interactive(), in: Circle())
        } else {
            icon.background(.thinMaterial, in: Circle())
        }
    }
}

struct KalDetailSheet: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }
    let e: KalEvent

    var embedded = false

    var body: some View {
        if embedded {
            VStack(spacing: 0) { content }
                .padding(18)
                .background(t.card, in: RoundedRectangle(cornerRadius: 22))
                .padding(12)
        } else {
            KalSheetFrame(maxFraction: 1) { content }
        }
    }

    @ViewBuilder private var content: some View {
        header
        ScrollView {
            detailBody.padding(.vertical, 12)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private var header: some View {
        HStack {
            Button(action: close) { KalEventIcon(symbol: "xmark") }
                .accessibilityLabel("Lukk hendelsen")
            Spacer()
            Text("Hendelse").font(.headline).foregroundStyle(t.ink)
            Spacer()
            if s.canEdit44(e) {
                Button { s.edit44(e) } label: { KalEventIcon(symbol: "pencil") }
                    .accessibilityLabel("Rediger hendelsen")
            } else {
                Color.clear.frame(width: 44, height: 44)
            }
        }
        .buttonStyle(.plain)
        .contentShape(Rectangle())
        .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { v in
            if v.translation.height > 64 && v.translation.height > abs(v.translation.width) { close() }
        })
    }

    private var detailBody: some View {
        let c: KalCal? = KalFag37.tint(s.cal(e.cal), e)
        return VStack(alignment: .leading, spacing: 16) {
            if !calLabel(c).isEmpty {
                HStack(spacing: 7) {
                    Circle().fill(t.calColor(c)).frame(width: 10, height: 10)
                    Text(calLabel(c)).font(.subheadline.weight(.semibold)).foregroundStyle(t.calText(c))
                }
            }
            // Prompt 42: trekk fra Abonnementer – egne felt, ikke redigerbare her (Endres i Finans → Abonnementer).
            if KalAb42.isSub(e) {
                KalAbDetail42(e: e)
            } else {
                normalBody(c)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func normalBody(_ c: KalCal?) -> some View {
            // Prompt 41: bursdager får eget kort (konfetti, avatar med festhatt, nedtelling, Gratuler · Gaveidé · Bursdager ›).
            if KalBd41.isBirthday(e, calName: c?.name ?? "") {
                KalBdCard41(e: e, color: t.calColor(c))
            } else {
                Text(e.title).font(.title3.bold()).accessibilityAddTraits(.isHeader).foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true)
            }
            rows
            // Prompt 44: Media-utgivelse – status fra Media og «Åpne i Media».
            if let m = e.media44 { KalMediaInfo44(e: e, m: m) }
            if let att = e.att44, !att.isEmpty { KalAttList44(att: att) }
            if !noteText.isEmpty { detailRow("text.alignleft", "Merknad", noteText) }
            KalFagPick37(e: e)
            if !e.allDay { reminders }
            // Q26: rommet i MazeMap, «Kopier til Personlig» og «Lær Glimt hva dette er…» (KalDetailExtras.swift).
            KalDetailExtras(e: e)
            Button(action: { s.delete(e) }) {
                Text("Slett hendelse").font(KalFont.ui(14, .bold)).foregroundStyle(t.acc).frame(height: 44)
            }
            .buttonStyle(.plain)
            if KalBd41.isBirthday(e, calName: c?.name ?? "") && KalBd41.fromGoogle(e) {
                Text("«Slett» fjerner bare bursdagen fra Kalender-visningen. Den ligger fortsatt i Google Kontakter.")
                    .font(KalFont.ui(12)).foregroundStyle(t.mut).fixedSize(horizontal: false, vertical: true)
            }
    }

    private func close() {
        withAnimation(.easeOut(duration: 0.22)) { s.detId = nil }
    }

    private func calLabel(_ c: KalCal?) -> String {
        let n: String = c?.name ?? ""
        let ty: String = KalSchool.typeName(e)
        if ty.isEmpty { return n }
        return n.isEmpty ? ty : n + " · " + ty
    }

    /// Merknaden (ikke Glimt-teksten, som har sin egen rad, og ikke Media-notatet).
    private var noteText: String {
        if e.media44 != nil { return "" }
        let n: String = e.note.trimmingCharacters(in: .whitespacesAndNewlines)
        if n.hasPrefix("Lagt til av Glimt") { return "" }
        return n
    }

    /// Faget når det ikke allerede er tittelen (timene heter som faget).
    private var subjectText: String {
        guard let su = e.subject, e.serverType != "time" else { return "" }
        return su == e.title ? "" : su
    }

    private var timeRow: some View {
        let duration = e.endMin - e.startMin
        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: "clock").foregroundStyle(t.mut).frame(width: 26).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                if e.allDay {
                    Text(e.days > 1 ? "Hele dagen · \(e.days) dager" : "Hele dagen")
                } else {
                    let times = Text(KalD.hm(e.startMin) + " → " + KalD.hm(e.endMin)).monospacedDigit()
                    if e.s != nil, e.e != nil, duration > 0, e.days == 1 {
                        let hours = duration / 60
                        let minutes = duration % 60
                        let parts = [hours > 0 ? "\(hours) t" : "", minutes > 0 ? "\(minutes) min" : ""]
                        let length = Text(parts.filter { !$0.isEmpty }.joined(separator: " ")).foregroundStyle(t.mut)
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 10) { times; length }
                            VStack(alignment: .leading) { times; length }
                        }
                    } else {
                        times
                    }
                }
                Text(KalD.cap(KalD.fd(KalD.date(e.day))))
            }
        }
        .font(.body.weight(.medium)).foregroundStyle(t.ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 14)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private func detailRow(_ icon: String, _ label: String, _ value: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon).foregroundStyle(t.mut).frame(width: 26).accessibilityHidden(true)
            Text(value).foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true)
        }
        .font(.body)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(label + ", " + value)
    }

    private var rows: some View {
        let wx: KalWxDay? = s.weather(e.day)
        return VStack(spacing: 0) {
            timeRow
            if !e.loc.isEmpty {
                detailRow("mappin.and.ellipse", "Sted", e.loc)
                // Prompt 37: kart med pin, full adresse, «Åpne i Kart» og «Veibeskrivelse ›».
                KalDetailMap37(e: e)
            }
            // Q26: lærer, fag, merknad og gjentakelse (feltene fra serveren, som i Homelabs gamle kalender).
            if let te = e.teacher, !te.isEmpty {
                KalInfoRow(label: "Lærer", value: te)
            }
            if !subjectText.isEmpty {
                KalInfoRow(label: "Fag", value: subjectText)
            }
            if !KalSchool.repeatName(e.repeatRule).isEmpty {
                detailRow("repeat", "Gjentas", KalSchool.repeatName(e.repeatRule))
            }
            if let wx {
                wxRow(wx)
            }
            if !e.src.isEmpty {
                srcRow
            }
        }
        .overlay(alignment: .top) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private func wxLabel(_ wx: KalWxDay) -> String {
        let desc: String = KalWx.text[wx.kind] ?? ""
        let hi: String = String(wx.hi)
        let lo: String = String(wx.lo)
        return desc + " · " + hi + "° / " + lo + "°"
    }

    private func wxRow(_ wx: KalWxDay) -> some View {
        let label: String = wxLabel(wx)
        let tint: Color = KalWx.color(wx.kind, mut: t.mut)
        return HStack(spacing: 10) {
            Text("Vær").font(KalFont.ui(14)).foregroundStyle(t.mut)
            Spacer()
            Image(systemName: KalWx.symbol(wx.kind)).font(.system(size: 14, weight: .semibold)).foregroundStyle(tint)
            Text(label).font(KalFont.ui(14, .bold)).foregroundStyle(t.ink)
        }
        .padding(.vertical, 11)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private var srcRow: some View {
        let quoted: String = "«" + e.src + "»"
        return HStack(alignment: .top, spacing: 10) {
            Text("Lagt til av Glimt").font(KalFont.ui(14)).foregroundStyle(t.mut)
            Spacer()
            Text(quoted).font(KalFont.ui(14)).italic().foregroundStyle(t.mut).multilineTextAlignment(.trailing)
        }
        .padding(.vertical, 11)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private var reminders: some View {
        VStack(alignment: .leading, spacing: 8) {
            KalLabel(text: "VARSEL")
            KalFlow(spacing: 6) {
                ForEach(0..<KalD.remOptions.count, id: \.self) { (i: Int) in
                    let opt: (Int?, String) = KalD.remOptions[i]
                    KalChip(title: opt.1, on: e.rem == opt.0) { s.setReminder(e, opt.0) }
                }
            }
        }
    }
}

struct KalInfoRow: View {
    @Environment(\.kal) private var t
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Text(label).font(KalFont.ui(14)).foregroundStyle(t.mut)
            Spacer()
            Text(value).font(KalFont.ui(14, .bold)).foregroundStyle(t.ink).multilineTextAlignment(.trailing)
        }
        .padding(.vertical, 11)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }
}

/* ---------- Ny hendelse / Rediger (prompt 44: delt opp i små visninger for typesjekkeren i Xcode 16) ---------- */

struct KalNewSheet: View {
    @Environment(\.kal) private var t
    @Environment(\.kalPad42) private var pad
    @MainActor private var s: KalStore { KalStore.shared }
    @State private var f: KalNewForm
    @State private var askScope: Bool = false
    @FocusState private var titleFocus: Bool

    init(form: KalNewForm) {
        _f = State(initialValue: form)
    }

    private var ok: Bool { !f.title.trimmingCharacters(in: .whitespaces).isEmpty }
    private var editing: Bool { f.editId != nil }
    private var recurring: Bool { editing && (s.event(f.editId ?? "")?.rec44 ?? false) }

    /// Prompt 37: padding nederst = tastatur + 16 (34 uten tastatur), så innholdet kan scrolles over tastaturet.
    private var kbPad: CGFloat {
        // Prompt 42: på iPad ligger arket i midten over tastaturet (ingen ekstra padding).
        if pad { return 20 }
        let k: CGFloat = KalKb37.shared.height
        return k > 40 ? k + 16 : 34
    }

    var body: some View {
        KalSheetFrame(maxFraction: 1, behindKeyboard: true) {
            KalNewTop44(editing: editing, ok: ok, cancel: cancel, save: save)
            ScrollView {
                // Prompt 46: arket melder fra til vakten når innholdet er lagt ut (ellers lukkes bakteppet med en feilmelding).
                fields.padding(.top, 12).padding(.bottom, kbPad).modifier(KalNewSeen46())
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .onAppear { appear() }
        .onDisappear { KalKeyboard37.windowBg(nil) }
        .onChange(of: f.start) { (old: Date, new: Date) in moveEnd(old, new) }
        .confirmationDialog("Gjentakende hendelse", isPresented: $askScope, titleVisibility: .visible) {
            Button("Bare denne") { s.saveForm44(f, scope: "this") }
            Button("Denne og fremtidige") { s.saveForm44(f, scope: "future") }
            Button("Alle") { s.saveForm44(f, scope: "all") }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 16) {
            titleField
            // Q26: «✦ Beskriv med Glimt» fyller ut feltene (POST /api/kalender/describe), og feilmeldingen fra en rask time.
            // Gruppert, så skjemaet holder seg under ti barn (typesjekkeren i Xcode 16).
            Group {
                if !f.error.isEmpty {
                    Text(f.error).font(KalFont.ui(13, .semibold)).foregroundStyle(t.acc).fixedSize(horizontal: false, vertical: true)
                }
                if !editing { KalDescribeBox(f: $f) }
            }
            VStack(spacing: 0) {
                KalNewWhen44(f: $f)
                KalAddrField44(f: $f)
                KalNewCals44(cal: $f.cal)
                if !f.allDay { KalNewRem44(rem: $f.rem) }
            }
            // Q26: Gjenta og Merknad (KalNewExtras.swift).
            KalNewMore(f: $f)
            KalPeople44(att: $f.att)
            if !editing {
                Text("Du kan også skrive «frisør 14.30 fredag» i Glimt-feltet øverst og trykke på «Fyll ut».")
                    .font(.footnote).foregroundStyle(t.mut)
            }

        }
    }

    private var titleField: some View {
        TextField("Tittel", text: $f.title)
            .font(.title3.bold()).foregroundStyle(t.ink)
            // Prompt 47: vanlig tastatur uten autofyll (iOS foreslo «mobil +47 …» i tittelfeltet).
            .textContentType(nil)
            .keyboardType(.default)
            .textInputAutocapitalization(.sentences)
            .submitLabel(.done)
            .focused($titleFocus)
            .accessibilityIdentifier("kal.new.title")
            .frame(minHeight: 50)
            .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private func appear() {
        KalKeyboard37.windowBg(UIColor(t.card))
        // Prompt 47: fokus (og tastaturet) først når arket har glidd ferdig inn (0,32 s), ikke midt i overgangen.
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 360_000_000)
            if KalStore.shared.newForm != nil { titleFocus = true }
            // Prompt 47: når tastaturet er oppe – sjekk at ingen flate over appen skjuler arket.
            try? await Task.sleep(nanoseconds: 500_000_000)
            KalKeyboard37.clearCovers47()
        }
    }

    /// Flytt slutten med samme varighet.
    private func moveEnd(_ old: Date, _ new: Date) {
        let dur: TimeInterval = Swift.max(900, f.end.timeIntervalSince(old))
        f.end = new.addingTimeInterval(dur)
    }

    private func cancel() {
        withAnimation(.easeOut(duration: 0.22)) {
            let back: String? = f.editId
            s.newForm = nil
            // Rediger → Avbryt: tilbake til detaljarket.
            if let back { s.detId = back }
        }
    }

    private func save() {
        if !ok { return }
        if recurring {
            askScope = true
            return
        }
        s.saveForm44(f)
    }
}

/// Avbryt · «Ny hendelse» / «Rediger» · Legg til / Lagre.
struct KalNewTop44: View {
    @Environment(\.kal) private var t
    let editing: Bool
    let ok: Bool
    let cancel: () -> Void
    let save: () -> Void

    var body: some View {
        HStack {
            Button(action: cancel) { KalEventIcon(symbol: "xmark") }
                .accessibilityLabel("Avbryt")
            Spacer()
            Text(editing ? "Rediger hendelse" : "Ny hendelse")
                .font(.headline).foregroundStyle(t.ink).multilineTextAlignment(.center)
                .accessibilityIdentifier("kal.new.heading")
            Spacer()
            Button(action: save) { KalEventIcon(symbol: "checkmark") }
                .accessibilityLabel(editing ? "Lagre" : "Legg til")
                .disabled(!ok)
                .opacity(ok ? 1 : 0.65)
        }
        .buttonStyle(.plain)
    }
}

/// Felles innrykk og radhøyde for valgene i hendelsesarket.
struct KalEventField<Content: View>: View {
    @Environment(\.kal) private var t
    let icon: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(t.mut).frame(width: 26).accessibilityHidden(true)
            content()
        }
        .font(.body).foregroundStyle(t.ink)
        .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }
}

struct KalNewWhen44: View {
    @Environment(\.kal) private var t
    @Binding var f: KalNewForm

    var body: some View {
        VStack(spacing: 0) {
            KalEventField(icon: "sun.max") {
                Toggle("Hele dagen", isOn: $f.allDay)
                    .onChange(of: f.allDay) { _, _ in KalHaptic.tap() }
            }
            KalEventField(icon: "calendar") {
                DatePicker("Dato", selection: $f.day, displayedComponents: .date)
            }
            if !f.allDay {
                KalEventField(icon: "clock") {
                    ViewThatFits(in: .horizontal) {
                        HStack {
                            Text("Fra – til")
                            Spacer()
                            times
                        }
                        times
                    }
                }
            }
        }
        .environment(\.locale, Locale(identifier: "nb_NO"))
        .tint(t.acc)
    }

    private var times: some View {
        HStack(spacing: 8) {
            DatePicker("Fra", selection: $f.start, displayedComponents: .hourAndMinute).labelsHidden()
            Image(systemName: "arrow.right").foregroundStyle(t.mut).accessibilityHidden(true)
            DatePicker("Til", selection: $f.end, displayedComponents: .hourAndMinute).labelsHidden()
        }
    }
}

struct KalNewCals44: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }
    @Binding var cal: String

    private var list: [KalCal] { s.cals.filter { (c: KalCal) -> Bool in c.writable } }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Kalender").font(.subheadline.bold()).foregroundStyle(t.ink)
                KalNewCalsHint46()
            }
            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(list) { c in
                            Button { cal = c.id } label: {
                                HStack(spacing: 7) {
                                    Circle().fill(t.calColor(c)).frame(width: 10, height: 10)
                                    Text(c.name).font(.subheadline.weight(.semibold))
                                }
                                .foregroundStyle(cal == c.id ? t.acc : t.ink)
                                .padding(.horizontal, 12).frame(minHeight: 38)
                                .background(cal == c.id ? t.acc.opacity(0.14) : t.chip, in: RoundedRectangle(cornerRadius: 12))
                                .frame(minHeight: 44)
                            }
                            .buttonStyle(.plain).id(c.id)
                            .accessibilityAddTraits(cal == c.id ? .isSelected : [])
                        }
                    }
                }
                .onAppear { proxy.scrollTo(cal, anchor: .center) }
                .onChange(of: cal) { _, value in proxy.scrollTo(value, anchor: .center) }
            }
        }.padding(.vertical, 8)
    }
}

struct KalNewRem44: View {
    @Binding var rem: Int?

    var body: some View {
        KalEventField(icon: "bell") {
            Text("Varsel")
            Spacer()
            Picker("Varsel", selection: $rem) {
                ForEach(KalD.remOptions, id: \.1) { item in
                    Text(item.1).tag(item.0)
                }
            }.labelsHidden().pickerStyle(.menu)
        }
    }
}

/* ---------------- Prompt 44: detaljarket – Media-utgivelse og deltakere ---------------- */
// Fasit: Kalender App.dc.html (MEDREL, detaljarket). Media: status fra Media (Lastet ned / Lastes ned 64 % / Mangler) og
// «Åpne i Media» (Homelab-appen). Skrivebeskyttet. Deltakere: navn og svar (Invitert / Ja / Kanskje / Nei).

struct KalMediaInfo44: View {
    @Environment(\.kal) private var t
    let e: KalEvent
    let m: KalMedia44

    private var status: String {
        if !m.statusText.isEmpty { return m.statusText }
        switch m.status {
        case "ok", "downloaded": return "Lastet ned"
        case "dl", "downloading": return "Lastes ned"
        case "missing": return "Mangler"
        default: return "Kommer"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            KalInfoRow(label: m.movie ? "Film" : "Episode", value: e.note.isEmpty ? "–" : e.note)
            KalInfoRow(label: "Status i Media", value: status)
            Button(action: open) {
                Text("Åpne i Media ›").font(KalFont.ui(14, .bold)).foregroundStyle(t.bg)
                    .frame(maxWidth: .infinity).frame(height: 44)
                    .background(Capsule().fill(t.ink))
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            Text("Fra Sonarr og Radarr · endres i Media, ikke her.").font(KalFont.ui(12)).foregroundStyle(t.mut)
        }
    }

    /// papir://media/sonarr/12 → homelab://media/sonarr/12 (Homelab-appen), ellers Media-fanen.
    private func open() {
        KalHaptic.tap()
        var link: String = m.deepLink
        if link.hasPrefix("papir://") { link = "homelab://" + String(link.dropFirst("papir://".count)) }
        if link.isEmpty { link = "homelab://media" }
        guard let u = URL(string: link) else { return }
        UIApplication.shared.open(u, options: [:]) { (ok: Bool) in
            if !ok, let w = URL(string: "homelab://media") { UIApplication.shared.open(w) }
        }
    }
}

struct KalAttList44: View {
    @Environment(\.kal) private var t
    let att: [KalAtt44]

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(att.count == 1 ? "1 deltaker" : "\(att.count) deltakere", systemImage: "person")
                .font(.headline).foregroundStyle(t.ink).padding(.bottom, 6)
            ForEach(att) { (a: KalAtt44) in
                KalAttRow44(a: a)
            }
        }
    }
}

struct KalAttRow44: View {
    @Environment(\.kal) private var t
    let a: KalAtt44

    private var label: String {
        if !a.name.isEmpty { return a.name }
        return a.email ?? ""
    }

    var body: some View {
        HStack(spacing: 10) {
            Text(String(label.prefix(1)).uppercased()).font(.subheadline.bold()).foregroundStyle(t.ink)
                .frame(width: 34, height: 34)
                .background(Circle().fill(t.line))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.body.weight(.medium)).foregroundStyle(t.ink)
                if let email = a.email, !email.isEmpty, email != label {
                    Text(email).font(.subheadline).foregroundStyle(t.mut)
                }
            }
            Spacer(minLength: 4)
            Text(a.statusLabel).font(.subheadline.weight(.semibold)).foregroundStyle(t.mut)
                .layoutPriority(1)
        }
        .frame(minHeight: 48)
        .accessibilityElement(children: .combine)
    }
}
