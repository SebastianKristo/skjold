import SwiftUI

/* ---------------- Skjold Huske: detaljene for en oppgave ---------------- */
// Tredje kolonne på iPad (liggende) og Mac, ark på iPhone og iPad (stående). Endringer sendes med PATCH /api/tasks/:id,
// underoppgavene med /api/tasks/:id/subs. Tekstene (dueText, repText, earlyText …) kommer fra serveren.

struct DetaljerView: View {
    let oppgaveId: Int
    var lukk: (() -> Void)?
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @State private var tittel = ""
    @State private var notat = ""
    @State private var nyUnder = ""
    @State private var lastetId: Int?

    init(oppgaveId: Int, lukk: (() -> Void)? = nil) {
        self.oppgaveId = oppgaveId
        self.lukk = lukk
    }

    var body: some View {
        if let t = store.oppgave(oppgaveId) {
            ScrollView {
                VStack(alignment: .leading, spacing: DS.Space.lg) {
                    topp(t)
                    tittelFelt(t)
                    felter(t)
                    underoppgaver(t)
                    notatFelt(t)
                    bunn(t)
                }
                .padding(DS.Space.lg)
            }
            .scrollDismissesKeyboard(.interactively)
            .onAppear { last(t) }
            .onChange(of: oppgaveId) { _, _ in if let n = store.oppgave(oppgaveId) { last(n) } }
            .onDisappear { lagreTekst() }
        } else {
            VStack(spacing: DS.Space.sm) {
                Image(systemName: "checklist").font(.system(size: 30)).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                Text("Velg en oppgave").font(HuskeSkrift.sora(14, .semibold)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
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

    /* ---------- Toppen: liste, Merket, lukk ---------- */

    private func topp(_ t: HuskeOppgave) -> some View {
        HStack(spacing: DS.Space.sm) {
            if let l = store.liste(t.list) {
                HStack(spacing: 6) {
                    Circle().fill(HuskeFarge.liste(l.color)).frame(width: 7, height: 7)
                    Text(l.name).font(HuskeSkrift.sora(12, .semibold))
                }
                .padding(.horizontal, 10).padding(.vertical, 5)
                .background(HuskeFarge.f(.surfaceChip, s), in: Capsule())
            }
            Spacer()
            Button { store.veksleMerket(t) } label: {
                Label(t.flag ? "Merket" : "Merk", systemImage: t.flag ? "bookmark.fill" : "bookmark")
                    .font(HuskeSkrift.sora(12, .semibold))
                    .foregroundStyle(t.flag ? HuskeFarge.paGull : HuskeFarge.f(.textPrimary, s))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background {
                        if t.flag { Capsule().fill(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .leading, endPoint: .trailing)) }
                        else { Capsule().fill(HuskeFarge.f(.surfaceChip, s)) }
                    }
            }
            .buttonStyle(.plain)
            Menu { OppgaveMeny(oppgave: t) } label: {
                Image(systemName: "ellipsis").frame(width: 28, height: 28).huskeGlass(Circle(), interaktiv: true)
            }
            .menuStyle(.borderlessButton)
            .fixedSize()
            .accessibilityLabel("Mer")
            if let lukk {
                Button(action: { lagreTekst(); lukk() }) {
                    Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).frame(width: 28, height: 28).huskeGlass(Circle(), interaktiv: true)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Lukk")
                .keyboardShortcut(.cancelAction)
            }
        }
    }

    private func tittelFelt(_ t: HuskeOppgave) -> some View {
        HStack(alignment: .top, spacing: DS.Space.md) {
            Button { store.veksleFerdig(t) } label: {
                ZStack {
                    Circle().stroke(t.done ? HuskeFarge.gull : HuskeFarge.f(.textTertiary, s), lineWidth: 1.6)
                    if t.done {
                        Circle().fill(HuskeFarge.gull)
                        Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(HuskeFarge.paGull)
                    }
                }
                .frame(width: 24, height: 24)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(t.done ? "Marker som ikke gjort" : "Ferdig")
            TextField("Tittel", text: $tittel, axis: .vertical)
                .textFieldStyle(.plain)
                .font(HuskeSkrift.sora(20, .semibold, relativTil: .title3))
                .foregroundStyle(HuskeFarge.f(.textPrimary, s))
                .onSubmit(lagreTekst)
        }
    }

    /* ---------- Feltene ---------- */

    private func felter(_ t: HuskeOppgave) -> some View {
        VStack(spacing: 0) {
            feltRad("calendar", "Dato") { datoValg(t) }
            skille
            feltRad("clock", "Tid") { tidValg(t) }
            skille
            feltRad("repeat", "Gjentas") {
                valgMeny(HuskeValg.gjentakelse, valgt: t.rep, tekst: t.repText ?? HuskeValg.navn(HuskeValg.gjentakelse, t.rep)) { store.endre(t, ["rep": $0]) }
            }
            skille
            feltRad("bell", "Varsle meg") {
                valgMeny(HuskeValg.varsel, valgt: t.early, tekst: t.earlyText ?? HuskeValg.navn(HuskeValg.varsel, t.early), uthev: t.early != "none") { store.endre(t, ["early": $0]) }
            }
            skille
            feltRad("mappin.and.ellipse", "Sted") {
                valgMeny(HuskeValg.sted, valgt: t.place ?? "", tekst: t.placeText ?? "Legg til sted") { v in
                    let ny: Any = v.isEmpty ? NSNull() : v
                    store.endre(t, ["place": ny, "geo": NSNull()])
                }
            }
            skille
            feltRad("person", "Hvem gjør det") { hvem(t) }
            if t.snoozeUntil != nil || t.remindAt != nil {
                skille
                feltRad("moon.zzz", "Påminnelse") {
                    Menu {
                        ForEach(store.utsettValg.isEmpty ? HuskeValg.utsettReserve : store.utsettValg.map { HuskeValgPunkt($0.id, $0.label) }) { v in
                            Button(v.navn) { store.utsett(t, valg: v.id) }
                        }
                    } label: {
                        Text(t.snoozeUntil != nil ? "Utsatt" : "Utsett …").font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.gull)
                    }
                    .menuStyle(.borderlessButton)
                    .fixedSize()
                }
            }
        }
        .huskeKort(s)
    }

    private var skille: some View {
        Rectangle().fill(HuskeFarge.f(.lineSubtle, s)).frame(height: 0.5).padding(.leading, 40)
    }

    private func feltRad<V: View>(_ ikon: String, _ navn: String, @ViewBuilder verdi: () -> V) -> some View {
        HStack(spacing: DS.Space.md) {
            Image(systemName: ikon).font(.system(size: 13)).foregroundStyle(HuskeFarge.f(.textTertiary, s)).frame(width: 18)
            Text(navn).font(HuskeSkrift.sora(13.5)).foregroundStyle(HuskeFarge.f(.textPrimary, s))
            Spacer(minLength: DS.Space.sm)
            verdi()
        }
        .padding(.horizontal, DS.Space.md)
        .frame(minHeight: 44)
    }

    private func valgMeny(_ liste: [HuskeValgPunkt], valgt: String, tekst: String, uthev: Bool = false, velg: @escaping (String) -> Void) -> some View {
        Menu {
            Picker(selection: Binding(get: { valgt }, set: { velg($0) })) {
                ForEach(liste) { v in Text(v.navn).tag(v.id) }
            } label: { EmptyView() }
            .pickerStyle(.inline)
        } label: {
            Text(tekst).font(HuskeSkrift.mono(11)).foregroundStyle(uthev ? HuskeFarge.gull : HuskeFarge.f(.textSecondary, s)).lineLimit(1)
        }
        .menuStyle(.borderlessButton)
        .fixedSize()
    }

    private func hvem(_ t: HuskeOppgave) -> some View {
        let folk = store.oversikt?.members ?? []
        return Menu {
            Button("Ingen") { store.endre(t, ["assignee": NSNull()]) }
            ForEach(folk) { p in
                Button(p.name) { store.endre(t, ["assignee": p.id]) }
            }
        } label: {
            HStack(spacing: 6) {
                if let p = store.person(t.assignee) {
                    HuskeAvatar(tekst: HuskeMedlem(id: p.id, name: p.name).forbokstaver, storrelse: 18)
                    Text(p.name).font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                } else {
                    Text("Ingen").font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                }
            }
        }
        .menuStyle(.borderlessButton)
        .fixedSize()
    }

    /* ---------- Dato og tid (Oslo-tid) ---------- */

    private static func dato(fra s: String?, tid: String?) -> Date? {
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

    private static func tid(_ d: Date) -> String {
        let k = OsloDate.calendar.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", k.hour ?? 0, k.minute ?? 0)
    }

    @ViewBuilder private func datoValg(_ t: HuskeOppgave) -> some View {
        if let d = DetaljerView.dato(fra: t.due, tid: t.time) {
            HStack(spacing: 6) {
                DatePicker("Dato", selection: Binding(get: { d }, set: { ny in
                    let key = OsloDate.key(ny)
                    if key != t.due { store.endre(t, ["due": key]) }
                }), displayedComponents: .date)
                .labelsHidden()
                .environment(\.timeZone, OsloDate.timeZone)
                Button { store.endre(t, ["due": NSNull(), "time": NSNull()]) } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(HuskeFarge.f(.textTertiary, s))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Fjern dato")
            }
        } else {
            Menu {
                Button("I dag") { store.endre(t, ["due": OsloDate.today()]) }
                Button("I morgen") { store.endre(t, ["due": OsloDate.key(Date().addingTimeInterval(86_400))]) }
                Button("Om en uke") { store.endre(t, ["due": OsloDate.key(Date().addingTimeInterval(7 * 86_400))]) }
            } label: {
                Text("Legg til dato").font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
            }
            .menuStyle(.borderlessButton)
            .fixedSize()
        }
    }

    @ViewBuilder private func tidValg(_ t: HuskeOppgave) -> some View {
        if t.time != nil, let d = DetaljerView.dato(fra: t.due ?? OsloDate.today(), tid: t.time) {
            HStack(spacing: 6) {
                DatePicker("Tid", selection: Binding(get: { d }, set: { ny in
                    let hm = DetaljerView.tid(ny)
                    if hm != t.time { store.endre(t, ["time": hm, "due": t.due ?? OsloDate.today()]) }
                }), displayedComponents: .hourAndMinute)
                .labelsHidden()
                .environment(\.timeZone, OsloDate.timeZone)
                Button { store.endre(t, ["time": NSNull()]) } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(HuskeFarge.f(.textTertiary, s))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Fjern tid")
            }
        } else {
            Menu {
                ForEach(["08:00", "10:00", "12:00", "15:00", "18:00", "20:00"], id: \.self) { hm in
                    Button(hm) { store.endre(t, ["time": hm, "due": t.due ?? OsloDate.today()]) }
                }
            } label: {
                Text("Hele dagen").font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
            }
            .menuStyle(.borderlessButton)
            .fixedSize()
        }
    }

    /* ---------- Underoppgaver og notat ---------- */

    private func underoppgaver(_ t: HuskeOppgave) -> some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            HStack {
                Text("UNDEROPPGAVER").font(HuskeSkrift.mono(10.5)).tracking(1)
                Spacer()
                if let st = t.subsText { Text(st).font(HuskeSkrift.mono(10.5)) }
            }
            .foregroundStyle(HuskeFarge.f(.textTertiary, s))
            ForEach(t.subs) { u in
                HStack(spacing: DS.Space.sm) {
                    Button { store.veksleUnderoppgave(t, u) } label: {
                        Image(systemName: u.done ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(u.done ? HuskeFarge.gull : HuskeFarge.f(.textTertiary, s))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(u.done ? "Marker som ikke gjort" : "Ferdig")
                    Text(u.n)
                        .font(HuskeSkrift.sora(13.5))
                        .strikethrough(u.done)
                        .foregroundStyle(u.done ? HuskeFarge.f(.textTertiary, s) : HuskeFarge.f(.textPrimary, s))
                    Spacer()
                }
                .contextMenu { Button(role: .destructive) { store.slettUnderoppgave(t, u) } label: { Label("Slett", systemImage: "trash") } }
            }
            HStack(spacing: DS.Space.sm) {
                Image(systemName: "plus").foregroundStyle(HuskeFarge.f(.textTertiary, s))
                TextField("Legg til underoppgave", text: $nyUnder)
                    .textFieldStyle(.plain)
                    .font(HuskeSkrift.sora(13.5))
                    .onSubmit {
                        store.nyUnderoppgave(t, nyUnder)
                        nyUnder = ""
                    }
            }
        }
    }

    private func notatFelt(_ t: HuskeOppgave) -> some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Text("NOTAT").font(HuskeSkrift.mono(10.5)).tracking(1).foregroundStyle(HuskeFarge.f(.textTertiary, s))
            TextField("Skriv et notat", text: $notat, axis: .vertical)
                .textFieldStyle(.plain)
                .font(HuskeSkrift.sora(13.5))
                .lineLimit(2...10)
                .padding(DS.Space.md)
                .huskeKort(s, radius: DS.Radius.md)
            if notat != (t.note ?? "") {
                Button("Lagre notatet") { lagreTekst() }
                    .font(HuskeSkrift.sora(12, .semibold))
                    .foregroundStyle(HuskeFarge.gull)
                    .buttonStyle(.plain)
            }
            if let kilde = t.sourceText {
                Text("Laget fra «" + kilde + "»").font(HuskeSkrift.mono(10.5)).foregroundStyle(HuskeFarge.f(.textTertiary, s))
            }
        }
    }

    private func bunn(_ t: HuskeOppgave) -> some View {
        HStack {
            Text(laget(t)).font(HuskeSkrift.mono(10.5)).foregroundStyle(HuskeFarge.f(.textTertiary, s))
            Spacer()
            Button("Slett", role: .destructive) {
                store.slett(t)
                lukk?()
            }
            .font(HuskeSkrift.sora(13, .semibold))
            .foregroundStyle(HuskeFarge.f(.danger, s))
            .buttonStyle(.plain)
        }
        .padding(.top, DS.Space.sm)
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
}
