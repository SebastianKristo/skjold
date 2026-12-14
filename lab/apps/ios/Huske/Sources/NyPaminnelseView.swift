import SwiftUI

/* ---------------- Skjold Huske: «Ny påminnelse» (arket) ---------------- */
// Åpnes med den runde +-knappen (⌘N på Mac). X og ✓ i glass øverst. Tittelfeltet bruker «Skriv som du snakker»: det
// tolkeren forstår («fredag kl 10», «hver mandag», «#handle», «@Kari», «viktig»), vises under feltet og fyller inn bryterne
// og valgene under. Det du setter selv i arket, går foran tolkingen. Over tastaturet står snarveier til dato, sted, flagg
// og liste. Lagres med POST /api/huske/add (teksten) og PATCH /api/tasks/:id (valgene). Uten nett: teksten i køen.

struct NyPaminnelseView: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.dismiss) private var lukk

    @State private var tittel = ""
    @State private var notat = ""
    @State private var datoPa = false
    @State private var dato = Date()
    @State private var tidPa = false
    @State private var tid = NyPaminnelseView.nesteHeleTime()
    @State private var haster = false
    @State private var liste: String?
    @State private var gjenta = "none"
    @State private var varsel = "1h"
    @State private var sted = ""
    @State private var tildelt: String?
    @State private var flagg = false
    @State private var underoppgaver: [String] = []
    @State private var nyUnder = ""
    /// Det brukeren har satt selv. Det går foran tolkingen og sendes med PATCH etter at påminnelsen er laget.
    @State private var satt: Set<String> = []
    @State private var tolking: HuskeTolking?
    @State private var lokal = false
    @State private var lagrer = false
    @State private var startet = false
    @FocusState private var fokus: Felt?

    private enum Felt: Hashable { case tittel, notat, under }

    private var kanLagre: Bool { !tittel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !lagrer }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Tittel eller beskriv påminnelsen", text: $tittel, axis: .vertical)
                        .font(HuskeSkrift.sora(17, relativTil: .body))
                        .focused($fokus, equals: .tittel)
                        .lineLimit(1...4)
                        .accessibilityHint("Skriv som du snakker, for eksempel tannlege fredag klokka ti")
                    if HuskeTolkeLinje.harNoe(tolking), let t = tolking {
                        HuskeTolkeLinje(tolking: t, lokal: lokal)
                    }
                }
                Section {
                    TextField("Notater og lenke", text: $notat, axis: .vertical)
                        .font(HuskeSkrift.sora(16, relativTil: .body))
                        .focused($fokus, equals: .notat)
                        .lineLimit(1...8)
                }

                Section {
                    Toggle(isOn: merk($datoPa, "dato")) { Label("Dato", systemImage: "calendar") }
                    if datoPa {
                        DatePicker("Dato", selection: merk($dato, "dato"), displayedComponents: .date)
                            .datePickerStyle(.graphical)
                            .environment(\.timeZone, OsloDate.timeZone)
                            .tint(HuskeFarge.gull)
                    }
                    Toggle(isOn: merk($tidPa, "tid")) { Label("Tid", systemImage: "clock") }
                    if tidPa {
                        DatePicker("Klokkeslett", selection: merk($tid, "tid"), displayedComponents: .hourAndMinute)
                            .environment(\.timeZone, OsloDate.timeZone)
                        Picker(selection: merk($varsel, "varsel")) {
                            ForEach(HuskeValg.varsel) { v in Text(v.navn).tag(v.id) }
                        } label: { Label("Varsle meg", systemImage: "bell") }
                    }
                    Toggle(isOn: merk($haster, "haster")) { Label("Haster", systemImage: "exclamationmark.2") }
                } header: {
                    Text("Dato og tid")
                } footer: {
                    Text("Merk påminnelsen som haster, så havner den i Haster og skiller seg ut i lista.")
                }

                Section("Flere valg") {
                    Picker(selection: merk($liste, "liste")) {
                        ForEach(store.oversikt?.lists ?? []) { l in
                            Text(l.name).tag(Optional(l.id))
                        }
                    } label: { Label("Liste", systemImage: "list.bullet") }
                    Picker(selection: merk($gjenta, "gjenta")) {
                        ForEach(HuskeValg.gjentakelse) { v in Text(v.navn).tag(v.id) }
                    } label: { Label("Gjenta", systemImage: "repeat") }
                    Picker(selection: merk($sted, "sted")) {
                        ForEach(HuskeValg.sted) { v in Text(v.navn).tag(v.id) }
                    } label: { Label("Sted", systemImage: "location") }
                    Picker(selection: merk($tildelt, "tildelt")) {
                        Text("Ingen").tag(String?.none)
                        ForEach(store.oversikt?.members ?? []) { p in Text(p.name).tag(Optional(p.id)) }
                    } label: { Label("Tildel", systemImage: "person") }
                    NavigationLink {
                        deloppgaver
                    } label: {
                        LabeledContent {
                            Text(underoppgaver.isEmpty ? "" : "\(underoppgaver.count)")
                        } label: {
                            Label("Deloppgaver", systemImage: "checklist")
                        }
                    }
                    Toggle(isOn: merk($flagg, "flagg")) { Label("Flagg", systemImage: "bookmark") }
                }
            }
            .formStyle(.grouped)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Ny påminnelse")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { verktoy }
            .huskeTolk(tittel, tolking: $tolking, lokal: $lokal)
            .onChange(of: tolking) { _, ny in bruk(ny) }
            .onAppear(perform: start)
            .interactiveDismissDisabled(!tittel.isEmpty || !notat.isEmpty)
        }
        .tint(HuskeFarge.gull)
        #if os(macOS)
        .frame(minWidth: 460, minHeight: 620)
        #endif
    }

    /* ---------- Verktøylinja: X og ✓, og snarveiene over tastaturet ---------- */

    @ToolbarContentBuilder private var verktoy: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button { lukk() } label: { Label("Avbryt", systemImage: "xmark") }
                .keyboardShortcut(.cancelAction)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(action: lagre) {
                if lagrer {
                    ProgressView()
                } else {
                    Label("Legg til", systemImage: "checkmark")
                }
            }
            .huskeHovedknapp()
            .tint(HuskeFarge.gull)
            .disabled(!kanLagre)
            .keyboardShortcut(.defaultAction)
        }
        #if os(iOS)
        ToolbarItemGroup(placement: .keyboard) {
            Button {
                satt.insert("dato")
                withAnimation { datoPa.toggle() }
            } label: { Label("Dato", systemImage: datoPa ? "calendar.badge.checkmark" : "calendar") }
            Menu {
                Picker("Sted", selection: merk($sted, "sted")) {
                    ForEach(HuskeValg.sted) { v in Text(v.navn).tag(v.id) }
                }
            } label: { Label("Sted", systemImage: sted.isEmpty ? "location" : "location.fill") }
            Button {
                satt.insert("flagg")
                flagg.toggle()
            } label: { Label("Flagg", systemImage: flagg ? "bookmark.fill" : "bookmark") }
            Menu {
                Picker("Liste", selection: merk($liste, "liste")) {
                    ForEach(store.oversikt?.lists ?? []) { l in Text(l.name).tag(Optional(l.id)) }
                }
            } label: { Label("Liste", systemImage: "list.bullet") }
            Spacer()
            Button { fokus = nil } label: { Label("Skjul tastaturet", systemImage: "keyboard.chevron.compact.down") }
        }
        #endif
    }

    /* ---------- Deloppgaver ---------- */

    private var deloppgaver: some View {
        Form {
            Section {
                ForEach(Array(underoppgaver.enumerated()), id: \.offset) { i, u in
                    Label(u, systemImage: "circle")
                        .swipeActions { Button(role: .destructive) { underoppgaver.remove(at: i) } label: { Label("Fjern", systemImage: "trash") } }
                }
                .onMove { underoppgaver.move(fromOffsets: $0, toOffset: $1) }
                HStack {
                    Image(systemName: "plus.circle.fill").foregroundStyle(HuskeFarge.gull)
                    TextField("Ny deloppgave", text: $nyUnder)
                        .focused($fokus, equals: .under)
                        .submitLabel(.next)
                        .onSubmit {
                            let n = nyUnder.trimmingCharacters(in: .whitespacesAndNewlines)
                            if !n.isEmpty { underoppgaver.append(n) }
                            nyUnder = ""
                            fokus = .under
                        }
                }
            } footer: {
                Text("Deloppgavene legges til når påminnelsen er laget.")
            }
        }
        .formStyle(.grouped)
        .navigationTitle("Deloppgaver")
        .onAppear { fokus = .under }
    }

    /* ---------- Verdiene ---------- */

    /// Binding som også husker at brukeren har satt feltet selv.
    private func merk<T>(_ b: Binding<T>, _ navn: String) -> Binding<T> {
        Binding(get: { b.wrappedValue }, set: { ny in
            satt.insert(navn)
            withAnimation(.easeOut(duration: DS.Motion.fast)) { b.wrappedValue = ny }
        })
    }

    /// Når arket åpnes: lista som er åpen (ellers standardlista) og standardvarselet.
    private func start() {
        guard !startet else { return }
        startet = true
        liste = store.aktivListe ?? store.oversikt?.defaultList ?? store.oversikt?.lists.first?.id
        varsel = store.innstillinger?.defaultEarly ?? "1h"
        if store.aktivVisning == "merket" { flagg = true }
        if store.aktivVisning == "haster" { haster = true }
        if store.aktivVisning == "meg" { tildelt = store.oversikt?.me?.id }
        if store.aktivVisning == "na" { datoPa = true }
        fokus = .tittel
    }

    /// Fyller inn det tolkeren forsto, men bare der brukeren ikke har satt noe selv.
    private func bruk(_ t: HuskeTolking?) {
        guard let t else { return }
        withAnimation(.easeOut(duration: DS.Motion.fast)) {
            if !satt.contains("dato") {
                if let d = t.due, let ny = NyPaminnelseView.dato(d) { datoPa = true; dato = ny } else if store.aktivVisning != "na" { datoPa = false }
            }
            if !satt.contains("tid") {
                if let k = t.time, let ny = NyPaminnelseView.klokke(k) { tidPa = true; tid = ny } else { tidPa = false }
            }
            if !satt.contains("varsel") && t.time != nil && t.early != "none" { varsel = t.early }
            if !satt.contains("gjenta") { gjenta = t.rep }
            if !satt.contains("flagg") && t.flag { flagg = true }
            if !satt.contains("liste"), let l = t.listeId, t.listeVia == "tagg" || t.listeVia == "navn" { liste = l }
            if !satt.contains("tildelt"), let p = t.tildeltId { tildelt = p }
            if !satt.contains("sted") { sted = t.place ?? "" }
        }
    }

    private func lagre() {
        guard kanLagre else { return }
        lagrer = true
        var felt: [String: Any] = [:]
        let n = notat.trimmingCharacters(in: .whitespacesAndNewlines)
        if !n.isEmpty { felt["note"] = n }
        if satt.contains("dato") || satt.contains("tid") || (datoPa && tolking?.due == nil) {
            if datoPa || tidPa {
                felt["due"] = datoPa ? OsloDate.key(dato) : OsloDate.today()
            } else {
                felt["due"] = NSNull()
            }
            if tidPa { felt["time"] = NyPaminnelseView.hm(tid) } else { felt["time"] = NSNull() }
        }
        if satt.contains("varsel") && tidPa { felt["early"] = varsel }
        if haster { felt["urgent"] = true }
        if satt.contains("gjenta") { felt["rep"] = gjenta }
        if satt.contains("sted") {
            if sted.isEmpty { felt["place"] = NSNull() } else { felt["place"] = sted }
            felt["geo"] = NSNull()
        }
        if satt.contains("tildelt") || (tildelt != nil && tolking?.tildeltId == nil) {
            if let p = tildelt { felt["assignee"] = p } else { felt["assignee"] = NSNull() }
        }
        if satt.contains("flagg") || (flagg && tolking?.flag != true) { felt["flag"] = flagg }
        let maal = satt.contains("liste") ? liste : (tolking?.listeVia == "tagg" || tolking?.listeVia == "navn" ? nil : liste)
        let tekst = tittel
        let under = underoppgaver + [nyUnder].filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        let valgene = felt
        Task {
            let ok = await store.leggTil(tekst, liste: maal, felt: valgene, underoppgaver: under)
            lagrer = false
            if ok { lukk() }
        }
    }

    /* ---------- Dato og tid (Oslo-tid) ---------- */

    static func dato(_ s: String) -> Date? {
        let d = s.split(separator: "-").compactMap { Int($0) }
        guard d.count == 3 else { return nil }
        var k = DateComponents()
        k.year = d[0]
        k.month = d[1]
        k.day = d[2]
        k.hour = 12
        return OsloDate.calendar.date(from: k)
    }

    static func klokke(_ s: String) -> Date? {
        let t = s.split(separator: ":").compactMap { Int($0) }
        guard t.count == 2 else { return nil }
        return OsloDate.calendar.date(bySettingHour: t[0], minute: t[1], second: 0, of: Date())
    }

    static func hm(_ d: Date) -> String {
        let k = OsloDate.calendar.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", k.hour ?? 0, k.minute ?? 0)
    }

    static func nesteHeleTime() -> Date {
        let naa = Date()
        let k = OsloDate.calendar.dateComponents([.hour], from: naa)
        return OsloDate.calendar.date(bySettingHour: min((k.hour ?? 8) + 1, 23), minute: 0, second: 0, of: naa) ?? naa
    }
}
