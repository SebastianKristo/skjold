import SwiftUI

/* ---------------- Prompt 33: Kalender – feltet nederst («Spør Glimt eller skriv en avtale») og rød + ---------------- */
// Spørsmål gir kortet «SPØR GLIMT · «…» Enter ›». Ellers forhåndsvisning «GLIMT FORSTÅR» mens man skriver.
// Enter / pil legger til → toast «Glimt la til …» med Angre, tastaturet lukkes. Forslag når feltet er tomt og har fokus.

@MainActor
@Observable
final class KalComposerModel {
    static let shared: KalComposerModel = KalComposerModel()
    var text: String = "" {
        // Prompt 46: Glimt tolker teksten parallelt (400 ms etter siste tastetrykk).
        didSet { if text != oldValue { KalRask46Model.shared.typed(text) } }
    }
    var focused: Bool = false

    var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    var isQuestion: Bool { trimmed.count >= 3 && KalQuick.isQuestion(trimmed) }

    var parsed: KalParsed? {
        if trimmed.count < 3 || isQuestion { return nil }
        return KalQuick.parse(trimmed, defaultRem: KalStore.shared.defRem)
    }

    var any: Bool { isQuestion || parsed != nil }

    func submit() {
        let q: String = trimmed
        if q.isEmpty { return }
        if isQuestion {
            text = ""
            focused = false
            KalGlimtModel.shared.send(q)
            return
        }
        guard let p = parsed else { return }
        // Innlimt melding uten klokkeslett: ingen gjettet tid. Enter åpner skjemaet («Velg tid») til brukeren har valgt.
        if KalRask46Model.shared.needsChoice(q) {
            pickTime(p)
            return
        }
        // Prompt 46: tittel/sted fra Glimt (eller lokal rydding) og lagring via Glimt-motoren (module:'calendar').
        // (før feltet tømmes – å tømme feltet nullstiller Glimt-svaret)
        let day: String = KalRask46Model.shared.merged(p, text: q).p.day
        KalRask46Model.shared.submit(q, local: p)
        text = ""
        focused = false
        KalHaptic.done()
        let s: KalStore = KalStore.shared
        withAnimation(.easeOut(duration: 0.2)) { s.anchor = day }
    }

    /// «Velg tid»: Ny hendelse med tittel, sted, dag og notat fra meldingen, og et klokkeslett brukeren velger.
    func pickTime(_ p: KalParsed) {
        let r: KalRask46Model = KalRask46Model.shared
        let mg: (p: KalParsed, loc: String, address: String, glimt: Bool) = r.merged(p, text: trimmed)
        let note: String = r.meldingInfo(trimmed)?.note ?? ""
        r.allDayFor = ""
        r.edit(mg.p, loc: mg.address.isEmpty ? mg.loc : mg.loc + ", " + mg.address, note: note, pickTime: true)
    }
}

struct KalComposer: View {
    var showsAddButton = true
    @Environment(\.kal) private var t
    @MainActor private var m: KalComposerModel { KalComposerModel.shared }
    @FocusState private var focus: Bool

    var body: some View {
        VStack(spacing: 8) {
            if m.isQuestion { questionCard }
            if m.focused && m.trimmed.isEmpty { suggestions }
            if let p = m.parsed { KalPreview(p: p) }
            HStack(spacing: 8) {
                field
                if showsAddButton { plus }
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .padding(.bottom, 8)
        .background(t.bg)
        .overlay(alignment: .top) { Rectangle().fill(t.line2).frame(height: 1) }
        .animation(.easeOut(duration: 0.25), value: m.trimmed.isEmpty)
        .onChange(of: focus) { (_: Bool, v: Bool) in m.focused = v }
        .onChange(of: m.focused) { (_: Bool, v: Bool) in if focus != v { focus = v } }
    }

    private var field: some View {
        HStack(spacing: 8) {
            Button(action: {
                KalHaptic.tap()
                KalStore.shared.glimtOpen = true
            }) {
                KalSpark(size: 20, fast: m.any || KalGlimtModel.shared.thinking)
            }
            .buttonStyle(.plain)
            .frame(width: 30, height: 44)
            .accessibilityLabel("Åpne Glimt")
            TextField("Spør Glimt eller skriv en avtale", text: Binding(get: { m.text }, set: { (v: String) in m.text = v }))
                .font(KalFont.ui(16, .medium))
                .foregroundStyle(t.ink)
                // Prompt 47: ingen autofyll-forslag (telefonnummer o.l.) i skrivefeltet.
                .textContentType(nil)
                .keyboardType(.default)
                .focused($focus)
                .submitLabel(.done)
                .onSubmit { m.submit() }
            if m.any {
                Button(action: { m.submit() }) {
                    Image(systemName: "arrow.up").font(.system(size: 15, weight: .bold))
                        .foregroundStyle(t.bg)
                        .frame(width: 38, height: 38)
                        .background(Circle().fill(t.ink))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Send")
            }
        }
        .padding(.leading, 10)
        .padding(.trailing, 6)
        .frame(height: 50)
        .background(RoundedRectangle(cornerRadius: 25).fill(t.card))
        .overlay(RoundedRectangle(cornerRadius: 25).strokeBorder(t.line, lineWidth: 1))
    }

    private var plus: some View {
        Button(action: { KalStore.shared.openNew() }) {
            Image(systemName: "plus").font(.system(size: 20, weight: .heavy))
                .foregroundStyle(Color.white)
                .frame(width: 50, height: 50)
                .background(Circle().fill(KalTheme.brandRed))
                .shadow(color: t.red.opacity(0.35), radius: 3, y: 2)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Ny hendelse")
    }

    private var questionCard: some View {
        Button(action: { m.submit() }) {
            HStack(spacing: 10) {
                KalSpark(size: 22, fast: true)
                VStack(alignment: .leading, spacing: 1) {
                    Text("SPØR GLIMT").font(KalFont.mono(10)).tracking(1.4).foregroundStyle(t.acc)
                    Text(m.trimmed).font(KalFont.ui(14, .bold)).foregroundStyle(t.ink).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text("Enter ›").font(KalFont.ui(11.5)).foregroundStyle(t.mut2)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(RoundedRectangle(cornerRadius: 20).fill(t.card))
            .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(t.line, lineWidth: 1))
            .shadow(color: Color.black.opacity(0.10), radius: 15, y: 10)
        }
        .buttonStyle(.plain)
        .transition(.opacity.combined(with: .offset(y: 8)))
    }

    private var suggestions: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                ForEach(Array(KalGlimtModel.suggestions.prefix(4)), id: \.self) { (n: String) in
                    KalSuggestion(title: n, bg: t.card, height: 32) {
                        m.text = ""
                        m.focused = false
                        KalGlimtModel.shared.send(n)
                    }
                }
            }
        }
        .scrollIndicators(.hidden)
        .transition(.opacity)
    }
}

/// «GLIMT FORSTÅR»: tittel, dag, tid, varsel og kalender.
struct KalPreview: View {
    @Environment(\.kal) private var t
    let p0: KalParsed

    init(p: KalParsed) {
        p0 = p
    }

    var body: some View {
        // Prompt 46: Glimt-svaret (tittel, sted, kalender) slått sammen med den lokale tolkningen.
        let r: KalRask46Model = KalRask46Model.shared
        let mg: (p: KalParsed, loc: String, address: String, glimt: Bool) = r.merged(p0, text: KalComposerModel.shared.text)
        let p: KalParsed = mg.p
        let c: KalCal? = KalStore.shared.cal(p.cal)
        let d: Date = KalD.date(p.day)
        // Innlimt melding: notatet og om klokkeslettet mangler («tid ikke oppgitt» til brukeren har valgt).
        let text: String = KalComposerModel.shared.text
        let info: (note: String, missingTime: Bool, phone: String)? = r.meldingInfo(text)
        let choose: Bool = r.needsChoice(text)
        let when: String = KalD.dl(d) + (choose ? " · tid ikke oppgitt" : p.allDay ? " · hele dagen" : " · " + KalD.hm(p.s ?? 0) + "–" + KalD.hm(p.e ?? 0))
        let rem: String = (p.allDay ? (choose ? "Uten varsel" : "Heldags") : "Varsel " + KalD.remLabel(p.rem)) + " · " + (c?.name ?? "")
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("GLIMT FORSTÅR").font(KalFont.mono(10)).tracking(1.4).foregroundStyle(t.acc)
                KalRaskBadge46(glimt: mg.glimt, thinking: r.thinking)
                Spacer()
                HStack(spacing: 5) {
                    Circle().fill(t.calColor(c)).frame(width: 8, height: 8)
                    Text(c?.name ?? "").font(KalFont.ui(12, .bold)).foregroundStyle(t.calText(c))
                }
            }
            // Prompt 46: trykk på en verdi for å rette den før lagring (Ny hendelse, utfylt).
            Text(p.title).font(KalFont.serif(22)).foregroundStyle(t.ink)
                .onTapGesture { KalRask46Model.shared.edit(p, loc: mg.loc) }
                .accessibilityAddTraits(.isButton)
                .accessibilityHint("Rett før lagring")
            Text(when).font(KalFont.ui(13.5, .semibold)).foregroundStyle(t.ink)
                .onTapGesture { KalRask46Model.shared.edit(p, loc: mg.loc) }
                .accessibilityAddTraits(.isButton)
                .accessibilityHint("Rett før lagring")
            Text(rem).font(KalFont.ui(12.5)).foregroundStyle(t.mut)
            if !mg.loc.isEmpty { KalRaskPlace46(loc: mg.loc, address: mg.address) }
            if let info {
                Text("📝 " + (info.phone.isEmpty ? "" : "Tlf " + info.phone + " · ") + "meldingen legges i notatet")
                    .font(KalFont.ui(12)).foregroundStyle(t.mut).lineLimit(2)
            }
            if choose {
                // Ingen gjettet tid: brukeren velger hele dagen eller et klokkeslett før «Legg til».
                HStack {
                    Text("Tid ikke oppgitt").font(KalFont.ui(11.5)).foregroundStyle(t.mut2)
                    Spacer()
                    KalPill(title: "Hele dagen", filled: false, height: 34) {
                        withAnimation(.easeOut(duration: 0.2)) { r.allDayFor = text.trimmingCharacters(in: .whitespacesAndNewlines) }
                    }
                    KalPill(title: "Velg tid", height: 34) { KalComposerModel.shared.pickTime(p0) }
                }
                .padding(.top, 2)
            } else {
                HStack {
                    Text("Enter for å legge til").font(KalFont.ui(11.5)).foregroundStyle(t.mut2)
                    Spacer()
                    KalPill(title: "Legg til", height: 34) { KalComposerModel.shared.submit() }
                }
                .padding(.top, 2)
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(RoundedRectangle(cornerRadius: 20).fill(t.card))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(t.line, lineWidth: 1))
        .shadow(color: Color.black.opacity(0.10), radius: 15, y: 10)
        .transition(.opacity.combined(with: .offset(y: 8)))
    }
}
