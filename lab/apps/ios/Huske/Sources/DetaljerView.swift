import SwiftUI

/* ---------------- Skjold Huske: detaljene for en påminnelse ---------------- */
// Ark på iPhone, inspektøren til høyre på iPad og Mac. Samme oppsett som «Ny påminnelse»: tittel og notat, «Dato og tid»
// med brytere (Dato, Tid, Haster), varsel og gjentakelse, «Flere valg» (liste, sted, tildel, flagg), deloppgaver og
// «Endre med tekst». Endringer sendes med PATCH /api/tasks/:id, deloppgavene med /api/tasks/:id/subs. Tekstene
// (dueText, repText, earlyText …) kommer fra serveren.

struct DetaljerView: View {
    let oppgaveId: Int
    var lukk: (() -> Void)?
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @State private var tittel = ""
    @State private var notat = ""
    @State private var nyUnder = ""
    @State private var endreTekst = ""
    @State private var endreTolking: HuskeTolking?
    @State private var endreLokal = false
    @State private var lastetId: Int?
    @State private var visSlett = false

    init(oppgaveId: Int, lukk: (() -> Void)? = nil) {
        self.oppgaveId = oppgaveId
        self.lukk = lukk
    }

    var body: some View {
        if let t = store.oppgave(oppgaveId) {
            Form {
                tittelSeksjon(t)
                datoSeksjon(t)
                if t.snoozeUntil != nil || t.remindAt != nil { utsettSeksjon(t) }
                flereValg(t)
                underoppgaver(t)
                endreMedTekst(t)
                bunn(t)
            }
            .formStyle(.grouped)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Detaljer")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { verktoy(t) }
            .tint(HuskeFarge.gull)
            .onAppear { last(t) }
            .onChange(of: oppgaveId) { _, _ in if let n = store.oppgave(oppgaveId) { last(n) } }
            .onDisappear { lagreTekst() }
            .confirmationDialog("Slette «" + t.title + "»?", isPresented: $visSlett, titleVisibility: .visible) {
                Button("Slett", role: .destructive) {
                    store.slett(t)
                    lukk?()
                }
                Button("Avbryt", role: .cancel) {}
            }
        } else {
            ContentUnavailableView("Velg en påminnelse", systemImage: "checklist", description: Text("Detaljene vises her."))
        }
    }

    private func last(_ t: HuskeOppgave) {
        if lastetId != t.id {
            tittel = t.title
            notat = t.note ?? ""
            lastetId = t.id
        }
    }

    private func lagreTekst() {
        guard let t = store.oppgave(oppgaveId) else { return }
        var felt: [String: Any] = [:]
        let ny = tittel.trimmingCharacters(in: .whitespacesAndNewlines)
        if !ny.isEmpty && ny != t.title { felt["title"] = ny }
        if notat != (t.note ?? "") { felt["note"] = notat }
        if !felt.isEmpty { store.endre(t, felt) }
    }

    /* ---------- Verktøylinja: X, «…» og Ferdig ---------- */

    @ToolbarContentBuilder private func verktoy(_ t: HuskeOppgave) -> some ToolbarContent {
        if let lukk {
            ToolbarItem(placement: .cancellationAction) {
                Button {
                    lagreTekst()
                    lukk()
                } label: { Label("Lukk", systemImage: "xmark") }
                .keyboardShortcut(.cancelAction)
            }
        }
        ToolbarItemGroup(placement: .primaryAction) {
            Menu { OppgaveMeny(oppgave: t) } label: { Label("Mer", systemImage: "ellipsis") }
            Button {
                lagreTekst()
                store.veksleFerdig(t)
            } label: {
                Label(t.done ? "Marker som ikke fullført" : "Fullført", systemImage: t.done ? "arrow.uturn.backward" : "checkmark")
            }
            .huskeHovedknapp()
            .tint(HuskeFarge.gull)
        }
    }

    /* ---------- Tittel og notat ---------- */

    private func tittelSeksjon(_ t: HuskeOppgave) -> some View {
        Section {
            HStack(alignment: .top, spacing: DS.Space.md) {
                Button { store.veksleFerdig(t) } label: {
                    HuskeRing(ferdig: t.done, farge: HuskeFarge.liste(store.liste(t.list)?.color), storrelse: 24)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(t.done ? "Marker som ikke fullført" : "Fullført")
                TextField("Tittel", text: $tittel, axis: .vertical)
                    .font(HuskeSkrift.sora(19, .semibold, relativTil: .title3))
                    .onSubmit(lagreTekst)
            }
            TextField("Notater og lenke", text: $notat, axis: .vertical)
                .font(HuskeSkrift.sora(16, relativTil: .body))
                .lineLimit(1...10)
            if notat != (t.note ?? "") || tittel != t.title {
                Button("Lagre teksten") { lagreTekst() }
            }
        } footer: {
            if let kilde = t.sourceText {
                Text("Laget fra «" + kilde + "»")
            }
        }
    }

    /* ---------- Dato og tid (Oslo-tid) ---------- */

    private func datoSeksjon(_ t: HuskeOppgave) -> some View {
        Section {
            Toggle(isOn: Binding(get: { t.due != nil }, set: { pa in
                if pa { store.endre(t, ["due": OsloDate.today()]) } else { store.endre(t, ["due": NSNull(), "time": NSNull()]) }
            })) {
                VStack(alignment: .leading, spacing: 2) {
                    Label("Dato", systemImage: "calendar")
                    if let d = t.dueText {
                        Text(d)
                            .font(HuskeSkrift.sora(13, relativTil: .footnote))
                            .foregroundStyle(t.dueState == "over" ? HuskeFarge.f(.danger, s) : HuskeFarge.gull)
                    }
                }
            }
            if let d = DetaljerView.dato(fra: t.due, tid: t.time) {
                DatePicker("Dag", selection: Binding(get: { d }, set: { ny in
                    let key = OsloDate.key(ny)
                    if key != t.due { store.endre(t, ["due": key]) }
                }), displayedComponents: .date)
                .environment(\.timeZone, OsloDate.timeZone)
            }
            Toggle(isOn: Binding(get: { t.time != nil }, set: { pa in
                if pa {
                    store.endre(t, ["time": DetaljerView.forslagTid(), "due": t.due ?? OsloDate.today()])
                } else {
                    store.endre(t, ["time": NSNull()])
                }
            })) { Label("Tid", systemImage: "clock") }
            if t.time != nil, let d = DetaljerView.dato(fra: t.due ?? OsloDate.today(), tid: t.time) {
                DatePicker("Klokkeslett", selection: Binding(get: { d }, set: { ny in
                    let hm = DetaljerView.tid(ny)
                    if hm != t.time { store.endre(t, ["time": hm, "due": t.due ?? OsloDate.today()]) }
                }), displayedComponents: .hourAndMinute)
                .environment(\.timeZone, OsloDate.timeZone)
                Picker(selection: Binding(get: { t.early }, set: { store.endre(t, ["early": $0]) })) {
                    ForEach(HuskeValg.varsel) { v in Text(v.navn).tag(v.id) }
                } label: { Label("Varsle meg", systemImage: "bell") }
            }
            Toggle(isOn: Binding(get: { t.urgent }, set: { store.endre(t, ["urgent": $0]) })) {
                Label("Haster", systemImage: "exclamationmark.2")
            }
            Picker(selection: Binding(get: { t.rep }, set: { store.endre(t, ["rep": $0]) })) {
                ForEach(HuskeValg.gjentakelse) { v in Text(v.navn).tag(v.id) }
            } label: { Label("Gjenta", systemImage: "repeat") }
        } header: {
            Text("Dato og tid")
        } footer: {
            if let r = t.repText, t.rep != "none" { Text(r) }
        }
    }

    private func utsettSeksjon(_ t: HuskeOppgave) -> some View {
        Section("Påminnelse") {
            Menu {
                ForEach(store.utsettValg.isEmpty ? HuskeValg.utsettReserve : store.utsettValg.map { HuskeValgPunkt($0.id, $0.label) }) { v in
                    Button(v.navn) { store.utsett(t, valg: v.id) }
                }
                if t.snoozeUntil != nil {
                    Divider()
                    Button("Fjern utsettelsen") { store.utfor { try await $0.fjernUtsettelse(t.id); return nil } }
                }
            } label: {
                LabeledContent {
                    Text(t.snoozeUntil != nil ? "Utsatt" : "Utsett …").foregroundStyle(HuskeFarge.gull)
                } label: {
                    Label("Utsett", systemImage: "moon.zzz")
                }
            }
        }
    }

    /* ---------- Flere valg ---------- */

    private func flereValg(_ t: HuskeOppgave) -> some View {
        Section("Flere valg") {
            Picker(selection: Binding(get: { t.list ?? "" }, set: { ny in if !ny.isEmpty && ny != t.list { store.flytt(t.id, tilListe: ny) } })) {
                ForEach(store.oversikt?.lists ?? []) { l in Text(l.name).tag(l.id) }
            } label: { Label("Liste", systemImage: "list.bullet") }
            Picker(selection: Binding(get: { t.place ?? "" }, set: { v in
                if v.isEmpty { store.endre(t, ["place": NSNull(), "geo": NSNull()]) } else { store.endre(t, ["place": v, "geo": NSNull()]) }
            })) {
                ForEach(HuskeValg.sted) { v in Text(v.navn).tag(v.id) }
            } label: { Label("Sted", systemImage: "location") }
            if let p = t.placeText, t.place == nil {
                LabeledContent { Text(p) } label: { Label("Stedsvarsel", systemImage: "location.fill") }
            }
            Picker(selection: Binding(get: { t.assignee ?? "" }, set: { v in
                if v.isEmpty { store.endre(t, ["assignee": NSNull()]) } else { store.endre(t, ["assignee": v]) }
            })) {
                Text("Ingen").tag("")
                ForEach(store.oversikt?.members ?? []) { p in Text(p.name).tag(p.id) }
            } label: { Label("Tildel", systemImage: "person") }
            Toggle(isOn: Binding(get: { t.flag }, set: { _ in store.veksleMerket(t) })) {
                Label("Flagg", systemImage: "bookmark")
            }
        }
    }

    /* ---------- Deloppgaver ---------- */

    private func underoppgaver(_ t: HuskeOppgave) -> some View {
        Section {
            ForEach(t.subs) { u in
                HStack(spacing: DS.Space.md) {
                    Button { store.veksleUnderoppgave(t, u) } label: {
                        HuskeRing(ferdig: u.done, farge: HuskeFarge.liste(store.liste(t.list)?.color), storrelse: 20)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(u.done ? "Marker som ikke fullført" : "Fullført")
                    Text(u.n)
                        .foregroundStyle(u.done ? Color.secondary : Color.primary)
                    Spacer()
                }
                .swipeActions { Button(role: .destructive) { store.slettUnderoppgave(t, u) } label: { Label("Slett", systemImage: "trash") } }
                .contextMenu { Button(role: .destructive) { store.slettUnderoppgave(t, u) } label: { Label("Slett", systemImage: "trash") } }
            }
            HStack(spacing: DS.Space.md) {
                Image(systemName: "plus.circle.fill").foregroundStyle(HuskeFarge.gull)
                TextField("Ny deloppgave", text: $nyUnder)
                    .onSubmit {
                        store.nyUnderoppgave(t, nyUnder)
                        nyUnder = ""
                    }
            }
        } header: {
            HStack {
                Text("Deloppgaver")
                Spacer()
                if let st = t.subsText { Text(st) }
            }
        }
    }

    /* ---------- Endre med tekst ---------- */

    private func endreMedTekst(_ t: HuskeOppgave) -> some View {
        Section {
            HStack(spacing: DS.Space.sm) {
                Image(systemName: "sparkles").foregroundStyle(HuskeFarge.gull)
                TextField("F.eks. «fredag kl 9» eller «hver mandag»", text: $endreTekst)
                    .submitLabel(.done)
                    .onSubmit { endre(t) }
                if !endreTekst.isEmpty {
                    Button("Endre") { endre(t) }
                        .huskeGlassknapp()
                        .controlSize(.small)
                }
            }
            if HuskeTolkeLinje.harNoe(endreTolking), !endreTekst.isEmpty, let x = endreTolking {
                HuskeTolkeLinje(tolking: x, lokal: endreLokal)
            }
        } header: {
            Text("Endre med tekst")
        } footer: {
            Text("Bare det Huske forstår, endres: dato, tid, gjentakelse, varsel, flagg, liste (#navn), person (@navn) og sted.")
        }
        .huskeTolk(endreTekst, tolking: $endreTolking, lokal: $endreLokal)
    }

    private func endre(_ t: HuskeOppgave) {
        let tekst = endreTekst
        Task {
            if await store.endreMedTekst(t, tekst) {
                endreTekst = ""
                endreTolking = nil
            }
        }
    }

    /* ---------- Bunnen ---------- */

    private func bunn(_ t: HuskeOppgave) -> some View {
        Section {
            Button(role: .destructive) { visSlett = true } label: {
                Label("Slett påminnelsen", systemImage: "trash").foregroundStyle(HuskeFarge.f(.danger, s))
            }
        } footer: {
            Text(laget(t))
        }
    }

    private func laget(_ t: HuskeOppgave) -> String {
        var deler: [String] = []
        if let iso = t.createdAtIso, let d = HuskeVarsler.dato(iso) {
            let f = DateFormatter()
            f.locale = Locale(identifier: "nb_NO")
            f.timeZone = OsloDate.timeZone
            f.dateFormat = "d. MMM"
            deler.append("Laget " + f.string(from: d))
        }
        if let by = t.createdBy {
            deler.append(by == store.oversikt?.me?.id ? "av deg" : "av " + (store.person(by)?.name ?? by))
        }
        return deler.joined(separator: " · ")
    }

    /* ---------- Dato og tid ---------- */

    static func dato(fra s: String?, tid: String?) -> Date? {
        guard let s else { return nil }
        let d = s.split(separator: "-").compactMap { Int($0) }
        guard d.count == 3 else { return nil }
        var k = DateComponents()
        k.year = d[0]
        k.month = d[1]
        k.day = d[2]
        let t = (tid ?? "").split(separator: ":").compactMap { Int($0) }
        k.hour = t.count == 2 ? t[0] : 12
        k.minute = t.count == 2 ? t[1] : 0
        return OsloDate.calendar.date(from: k)
    }

    static func tid(_ d: Date) -> String {
        let k = OsloDate.calendar.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", k.hour ?? 0, k.minute ?? 0)
    }

    /// Neste hele time (Oslo), når Tid slås på.
    static func forslagTid() -> String {
        let k = OsloDate.calendar.dateComponents([.hour], from: Date())
        return String(format: "%02d:00", min((k.hour ?? 8) + 1, 23))
    }
}
