import SwiftUI

/* ---------------- Skjold Huske: små byggeklosser ---------------- */

/// Stolpemåleren ved listenavnet: fem stolper som henger fra en felles topp (som Skjold-merket). `fylt` (0–5) er andelen gjort
/// fra serveren (`meter`), og teksten (`meterText`) leses opp.
struct HuskeStolpemaler: View {
    let fylt: Int
    var tekst: String?
    var farge: Color = HuskeFarge.gull
    var hoyde: CGFloat = 14
    @Environment(\.colorScheme) private var s

    init(fylt: Int, tekst: String? = nil, farge: Color = HuskeFarge.gull, hoyde: CGFloat = 14) {
        self.fylt = fylt
        self.tekst = tekst
        self.farge = farge
        self.hoyde = hoyde
    }

    var body: some View {
        let hoyder: [CGFloat] = [0.5, 0.75, 1, 0.75, 0.5]
        HStack(alignment: .top, spacing: hoyde * 0.12) {
            ForEach(0..<5, id: \.self) { i in
                Capsule()
                    .fill(i < fylt ? farge : HuskeFarge.f(.textTertiary, s).opacity(0.35))
                    .frame(width: hoyde * 0.19, height: hoyde * hoyder[i])
            }
        }
        .frame(height: hoyde, alignment: .top)
        .accessibilityElement()
        .accessibilityLabel(tekst ?? "\(fylt) av 5")
    }
}

/// Gullstolpen: hengemerket på en merket oppgave (en gull stolpe som henger fra toppen av raden).
struct HuskeGullstolpe: View {
    var body: some View {
        UnevenRoundedRectangle(cornerRadii: .init(topLeading: 0, bottomLeading: 3, bottomTrailing: 3, topTrailing: 0), style: .continuous)
            .fill(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .top, endPoint: .bottom))
            .frame(width: 5, height: 16)
            .accessibilityLabel("Merket")
    }
}

/// Et kort for en fast liste (I dag, Planlagt, Alle, Flagget, Haster, Fullført, Tildelt meg): farget flate med symbol,
/// antall og navn, som på forsiden i systemets påminnelser, men i Skjold-fargene.
struct HuskeSmartKort: View {
    let smart: HuskeSmart
    let valgt: Bool
    let handling: () -> Void

    var body: some View {
        let paa = HuskeFarge.paSmart(smart.id)
        Button(action: handling) {
            VStack(alignment: .leading, spacing: DS.Space.sm) {
                HStack(alignment: .top) {
                    Image(systemName: HuskeFarge.smartSymbol(smart.id))
                        .font(.system(size: 22, weight: .semibold))
                        .frame(height: 28)
                    Spacer()
                    // Fullført viser ikke antall (det vokser bare).
                    if smart.id != "gjort" {
                        Text("\(smart.count)")
                            .font(HuskeSkrift.sora(28, .semibold, relativTil: .title))
                            .monospacedDigit()
                            .contentTransition(.numericText())
                    }
                }
                Text(smart.name)
                    .font(HuskeSkrift.sora(16, .semibold, relativTil: .headline))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(paa)
            .padding(.horizontal, DS.Space.md)
            .padding(.vertical, DS.Space.md - 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(HuskeFarge.smartFyll(smart.id), in: RoundedRectangle(cornerRadius: DS.Radius.lg + 4, style: .continuous))
            .overlay {
                if valgt {
                    RoundedRectangle(cornerRadius: DS.Radius.lg + 4, style: .continuous).strokeBorder(paa.opacity(0.9), lineWidth: 2.5)
                }
            }
            .contentShape(RoundedRectangle(cornerRadius: DS.Radius.lg + 4, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(smart.name + (smart.id == "gjort" ? "" : ", \(smart.count)"))
        .accessibilityHint(smart.description ?? "")
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }
}

/// Rutenettet med de faste listene (to kolonner).
struct HuskeSmartRutenett: View {
    @Environment(HuskeStore.self) private var store
    var valgt: HuskeUtvalg?
    let velg: (HuskeUtvalg) -> Void

    init(valgt: HuskeUtvalg?, velg: @escaping (HuskeUtvalg) -> Void) {
        self.valgt = valgt
        self.velg = velg
    }

    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: DS.Space.sm + 2), GridItem(.flexible(), spacing: DS.Space.sm + 2)], spacing: DS.Space.sm + 2) {
            ForEach(store.smartLister) { sm in
                HuskeSmartKort(smart: sm, valgt: valgt == .smart(sm.id)) { velg(.smart(sm.id)) }
                    .dropDestination(for: String.self) { ider, _ in
                        // Slipp en oppgave på Flagget eller Haster for å merke den.
                        let oppgaver = ider.compactMap { Int($0) }.compactMap { store.oppgave($0) }
                        switch sm.id {
                        case "merket": for t in oppgaver where !t.flag { store.veksleMerket(t) }
                        case "haster": for t in oppgaver where !t.urgent { store.veksleHaster(t) }
                        default: return false
                        }
                        return !oppgaver.isEmpty
                    }
            }
        }
    }
}

/// Det runde ikonet for en liste: listefargen med et symbol.
struct HuskeListeIkon: View {
    let farge: Color
    var storrelse: CGFloat = 30

    var body: some View {
        Image(systemName: "list.bullet")
            .font(.system(size: storrelse * 0.45, weight: .bold))
            .foregroundStyle(DS.onCategory)
            .frame(width: storrelse, height: storrelse)
            .background(farge, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Medlemmene på en delt liste som små avatarer oppå hverandre.
struct HuskeMedlemmer: View {
    let medlemmer: [HuskeMedlem]
    var storrelse: CGFloat = 18
    @Environment(\.colorScheme) private var s

    init(medlemmer: [HuskeMedlem], storrelse: CGFloat = 18) {
        self.medlemmer = medlemmer
        self.storrelse = storrelse
    }

    var body: some View {
        HStack(spacing: -storrelse * 0.3) {
            ForEach(medlemmer.prefix(4)) { m in
                HuskeAvatar(tekst: m.forbokstaver, farge: m.color.flatMap { HuskeFarge.fraServer($0) } ?? HuskeFarge.gull, storrelse: storrelse)
                    .overlay { Circle().stroke(HuskeFarge.f(.surface, s), lineWidth: 1.5) }
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Delt med " + medlemmer.map { $0.name }.joined(separator: ", "))
    }
}

/// En liste under «Mine lister»: rundt ikon i listefargen, navn, medlemmer og antall åpne.
struct HuskeListeRad: View {
    let liste: HuskeListe
    var valgt: Bool = false

    init(liste: HuskeListe, valgt: Bool = false) {
        self.liste = liste
        self.valgt = valgt
    }

    var body: some View {
        HStack(spacing: DS.Space.md) {
            HuskeListeIkon(farge: HuskeFarge.liste(liste.color))
            Text(liste.name)
                .font(HuskeSkrift.sora(16, relativTil: .body))
                .foregroundStyle(.primary)
                .lineLimit(1)
            Spacer(minLength: DS.Space.sm)
            if liste.members.count > 1 { HuskeMedlemmer(medlemmer: liste.members, storrelse: 20) }
            Text("\(liste.open)")
                .font(HuskeSkrift.sora(16, relativTil: .body))
                .foregroundStyle(.secondary)
                .monospacedDigit()
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityValue(liste.sub ?? "\(liste.open) åpne")
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }
}

/// Den runde avkrysningsringen. Fullført: fylt i listefargen med en hake.
struct HuskeRing: View {
    let ferdig: Bool
    var farge: Color = HuskeFarge.gull
    var storrelse: CGFloat = 22

    var body: some View {
        ZStack {
            Circle().strokeBorder(ferdig ? farge : Color.secondary.opacity(0.6), lineWidth: 1.6)
            if ferdig {
                Circle().fill(farge).padding(3.5)
            }
        }
        .frame(width: storrelse, height: storrelse)
        .contentShape(Circle())
    }
}

/// En påminnelse i lista: ring, tittel, notat, dato (rød når den er forfalt), gjentakelse, sted, underoppgaver og liste,
/// og til høyre hvem som har den, Haster og gullbåndet (Flagget).
struct HuskeOppgaveRad: View {
    let oppgave: HuskeOppgave
    var visListe: Bool = false
    var valgt: Bool = false
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s

    init(oppgave: HuskeOppgave, visListe: Bool = false, valgt: Bool = false) {
        self.oppgave = oppgave
        self.visListe = visListe
        self.valgt = valgt
    }

    private var listefarge: Color { HuskeFarge.liste(store.liste(oppgave.list)?.color) }

    var body: some View {
        HStack(alignment: .top, spacing: DS.Space.md) {
            Button {
                store.veksleFerdig(oppgave)
            } label: {
                HuskeRing(ferdig: oppgave.done, farge: listefarge)
                    .padding(.top, 1)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(oppgave.done ? "Marker som ikke fullført" : "Fullført")

            VStack(alignment: .leading, spacing: 3) {
                Text(oppgave.title)
                    .font(HuskeSkrift.sora(16, relativTil: .body))
                    .foregroundStyle(oppgave.done ? Color.secondary : Color.primary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let n = oppgave.note, !n.isEmpty {
                    Text(n)
                        .font(HuskeSkrift.sora(13.5, relativTil: .subheadline))
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                if let d = oppgave.dueText {
                    HStack(spacing: 4) {
                        Text(d)
                        if oppgave.rep != "none" { Image(systemName: "repeat").imageScale(.small) }
                    }
                    .font(HuskeSkrift.sora(14.5, oppgave.dueState == "over" ? .semibold : .regular, relativTil: .subheadline))
                    .foregroundStyle(oppgave.dueState == "over" && !oppgave.done ? HuskeFarge.f(.danger, s) : Color.secondary)
                }
                meta
            }
            HStack(alignment: .top, spacing: DS.Space.sm) {
                if let a = oppgave.assignee {
                    HuskeAvatar(tekst: initialer(store.person(a)?.name ?? a), farge: HuskeFarge.gull, storrelse: 20)
                }
                if oppgave.urgent {
                    Image(systemName: "exclamationmark.2")
                        .font(.system(size: 13, weight: .heavy))
                        .foregroundStyle(HuskeFarge.f(.danger, s))
                        .accessibilityLabel("Haster")
                }
                if oppgave.flag {
                    Image(systemName: "bookmark.fill")
                        .font(.system(size: 14))
                        .foregroundStyle(HuskeFarge.gull)
                        .accessibilityLabel("Flagget")
                }
            }
            .padding(.top, 2)
        }
        .padding(.vertical, 6)
        .contentShape(Rectangle())
        .listRowBackground(valgt ? HuskeFarge.gull.opacity(0.14) : nil)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }

    private func initialer(_ navn: String) -> String {
        HuskeMedlem(id: "", name: navn).forbokstaver
    }

    @ViewBuilder private var meta: some View {
        let deler = metaDeler
        if !deler.isEmpty || oppgave.snoozeUntil != nil {
            HStack(spacing: DS.Space.sm) {
                if oppgave.snoozeUntil != nil {
                    Label("Utsatt", systemImage: "moon.zzz")
                }
                ForEach(deler, id: \.tekst) { d in
                    Label(d.tekst, systemImage: d.ikon).foregroundStyle(d.farge ?? Color.secondary)
                }
            }
            .labelStyle(HuskeLitenEtikett())
            .font(HuskeSkrift.sora(12.5, relativTil: .footnote))
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
    }

    private struct MetaDel {
        var tekst: String
        var ikon: String
        var farge: Color?
    }

    private var metaDeler: [MetaDel] {
        var d: [MetaDel] = []
        if let r = oppgave.repText, oppgave.dueText == nil { d.append(MetaDel(tekst: r, ikon: "repeat", farge: nil)) }
        if let st = oppgave.subsText { d.append(MetaDel(tekst: st, ikon: "checklist", farge: nil)) }
        if let p = oppgave.placeText { d.append(MetaDel(tekst: p, ikon: "location.fill", farge: nil)) }
        if oppgave.sourceText != nil && oppgave.dueText == nil && oppgave.repText == nil { d.append(MetaDel(tekst: "Glimt", ikon: "sparkle", farge: HuskeFarge.gull)) }
        if visListe, let l = store.liste(oppgave.list) { d.append(MetaDel(tekst: l.name, ikon: "circle.fill", farge: HuskeFarge.liste(l.color))) }
        return d
    }
}

/// Liten etikett: ikon og tekst tett sammen.
struct HuskeLitenEtikett: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon.imageScale(.small)
            configuration.title
        }
    }
}

/// Meldingen nederst («Lagt i Hjemme · fre 18. des 10:00»).
struct HuskeToastView: View {
    let toast: HuskeToast
    @Environment(\.colorScheme) private var s

    init(toast: HuskeToast) {
        self.toast = toast
    }

    var body: some View {
        HStack(spacing: DS.Space.sm) {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(HuskeFarge.gull)
            VStack(alignment: .leading, spacing: 1) {
                Text(toast.text).font(HuskeSkrift.sora(13.5, .semibold))
                if let d = toast.detail, !d.isEmpty { Text(d).font(HuskeSkrift.mono(10.5)).foregroundStyle(HuskeFarge.f(.textSecondary, s)) }
            }
        }
        .foregroundStyle(HuskeFarge.f(.textPrimary, s))
        .padding(.horizontal, DS.Space.lg)
        .padding(.vertical, DS.Space.md)
        .huskeGlass(Capsule())
        .accessibilityElement(children: .combine)
    }
}
