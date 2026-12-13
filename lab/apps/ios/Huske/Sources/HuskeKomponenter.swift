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

/// Et kort for en fast liste (Nå, Fremover, Merket, Til meg, Alt, Gjort).
struct HuskeSmartKort: View {
    let smart: HuskeSmart
    let valgt: Bool
    let handling: () -> Void
    @Environment(\.colorScheme) private var s

    var body: some View {
        Button(action: handling) {
            VStack(alignment: .leading, spacing: DS.Space.sm) {
                HStack {
                    Image(systemName: HuskeFarge.smartSymbol(smart.id))
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(DS.onCategory)
                        .frame(width: 26, height: 26)
                        .background(HuskeFarge.smart(smart.id), in: Circle())
                    Spacer()
                    Text("\(smart.count)")
                        .font(HuskeSkrift.sora(20, .semibold, relativTil: .title3))
                        .foregroundStyle(valgt ? HuskeFarge.paGull : HuskeFarge.f(.textPrimary, s))
                        .monospacedDigit()
                }
                Text(smart.name)
                    .font(HuskeSkrift.sora(13, .semibold))
                    .foregroundStyle(valgt ? HuskeFarge.paGull : HuskeFarge.f(.textPrimary, s))
                    .lineLimit(1)
            }
            .padding(DS.Space.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                if valgt {
                    RoundedRectangle(cornerRadius: DS.Radius.lg, style: .continuous)
                        .fill(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .topLeading, endPoint: .bottomTrailing))
                }
            }
            .modifier(HuskeKortHvisIkke(valgt: valgt))
            .contentShape(RoundedRectangle(cornerRadius: DS.Radius.lg, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(smart.name + ", \(smart.count)")
        .accessibilityHint(smart.description ?? "")
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }
}

private struct HuskeKortHvisIkke: ViewModifier {
    let valgt: Bool
    @Environment(\.colorScheme) private var s
    @ViewBuilder func body(content: Content) -> some View {
        if valgt { content } else { content.huskeKort(s) }
    }
}

/// Rutenettet med de seks faste listene (to kolonner).
struct HuskeSmartRutenett: View {
    @Environment(HuskeStore.self) private var store
    var valgt: HuskeUtvalg?
    let velg: (HuskeUtvalg) -> Void

    init(valgt: HuskeUtvalg?, velg: @escaping (HuskeUtvalg) -> Void) {
        self.valgt = valgt
        self.velg = velg
    }

    var body: some View {
        let smart = store.oversikt?.smart ?? HuskeSmartRutenett.reserve
        LazyVGrid(columns: [GridItem(.flexible(), spacing: DS.Space.sm), GridItem(.flexible(), spacing: DS.Space.sm)], spacing: DS.Space.sm) {
            ForEach(smart) { sm in
                HuskeSmartKort(smart: sm, valgt: valgt == .smart(sm.id)) { velg(.smart(sm.id)) }
            }
        }
    }

    static var reserve: [HuskeSmart] {
        ["na", "fremover", "merket", "meg", "alt", "gjort"].map { HuskeSmart(id: $0, name: HuskeStore.smartNavn($0), description: nil, icon: $0, count: 0) }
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

/// En liste i sidepanelet eller på forsiden: farge, navn, medlemmer og antall åpne.
struct HuskeListeRad: View {
    let liste: HuskeListe
    var valgt: Bool = false
    @Environment(\.colorScheme) private var s

    init(liste: HuskeListe, valgt: Bool = false) {
        self.liste = liste
        self.valgt = valgt
    }

    var body: some View {
        HStack(spacing: DS.Space.sm) {
            RoundedRectangle(cornerRadius: 2.5, style: .continuous)
                .fill(HuskeFarge.liste(liste.color))
                .frame(width: 9, height: 9)
            Text(liste.name)
                .font(HuskeSkrift.sora(14, .semibold))
                .foregroundStyle(HuskeFarge.f(.textPrimary, s))
                .lineLimit(1)
            Spacer(minLength: DS.Space.sm)
            if liste.members.count > 1 { HuskeMedlemmer(medlemmer: liste.members, storrelse: 16) }
            Text("\(liste.open)")
                .font(HuskeSkrift.mono(11))
                .foregroundStyle(HuskeFarge.f(.textTertiary, s))
                .monospacedDigit()
        }
        .padding(.vertical, 6)
        .padding(.horizontal, DS.Space.sm)
        .background {
            if valgt { RoundedRectangle(cornerRadius: DS.Radius.sm, style: .continuous).fill(HuskeFarge.gull.opacity(0.16)) }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityValue(liste.sub ?? "\(liste.open) åpne")
    }
}

/// En oppgave i lista: rund avkrysning, tittel, linja med dato, gjentakelse, underoppgaver og liste, ansvarlig og gullstolpen.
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

    var body: some View {
        HStack(alignment: .top, spacing: DS.Space.md) {
            Button {
                store.veksleFerdig(oppgave)
            } label: {
                ZStack {
                    Circle().stroke(oppgave.done ? HuskeFarge.gull : HuskeFarge.f(.textTertiary, s), lineWidth: 1.5)
                    if oppgave.done {
                        Circle().fill(HuskeFarge.gull)
                        Image(systemName: "checkmark").font(.system(size: 10, weight: .heavy)).foregroundStyle(HuskeFarge.paGull)
                    }
                }
                .frame(width: 20, height: 20)
                .padding(.top, 1)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(oppgave.done ? "Marker som ikke gjort" : "Ferdig")

            VStack(alignment: .leading, spacing: 3) {
                Text(oppgave.title)
                    .font(HuskeSkrift.sora(14.5, .semibold))
                    .strikethrough(oppgave.done)
                    .foregroundStyle(oppgave.done ? HuskeFarge.f(.textTertiary, s) : HuskeFarge.f(.textPrimary, s))
                    .frame(maxWidth: .infinity, alignment: .leading)
                meta
            }
            HStack(alignment: .top, spacing: DS.Space.sm) {
                if let a = oppgave.assignee {
                    HuskeAvatar(tekst: initialer(store.person(a)?.name ?? a), farge: HuskeFarge.gull, storrelse: 18)
                }
                if oppgave.flag { HuskeGullstolpe().offset(y: -6) }
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, DS.Space.sm)
        .background {
            if valgt { RoundedRectangle(cornerRadius: DS.Radius.md, style: .continuous).fill(HuskeFarge.gull.opacity(0.14)) }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }

    private func initialer(_ navn: String) -> String {
        HuskeMedlem(id: "", name: navn).forbokstaver
    }

    @ViewBuilder private var meta: some View {
        let dueFarge: Color = oppgave.dueState == "over" ? HuskeFarge.f(.danger, s) : (oppgave.dueState == "today" ? HuskeFarge.gull : HuskeFarge.f(.textTertiary, s))
        let deler = metaDeler
        if !deler.isEmpty || oppgave.dueText != nil {
            HStack(spacing: DS.Space.sm) {
                if let d = oppgave.dueText {
                    Label(d, systemImage: "calendar").foregroundStyle(dueFarge)
                }
                if oppgave.snoozeUntil != nil {
                    Label("Utsatt", systemImage: "moon.zzz").foregroundStyle(HuskeFarge.f(.textTertiary, s))
                }
                ForEach(deler, id: \.tekst) { d in
                    Label(d.tekst, systemImage: d.ikon).foregroundStyle(d.farge ?? HuskeFarge.f(.textTertiary, s))
                }
            }
            .labelStyle(HuskeLitenEtikett())
            .font(HuskeSkrift.mono(10.5))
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
        if let r = oppgave.repText { d.append(MetaDel(tekst: r, ikon: "repeat", farge: nil)) }
        if let st = oppgave.subsText { d.append(MetaDel(tekst: st, ikon: "arrow.turn.down.right", farge: nil)) }
        if let p = oppgave.placeText { d.append(MetaDel(tekst: p, ikon: "mappin.and.ellipse", farge: nil)) }
        if oppgave.sourceText != nil && oppgave.dueText == nil && oppgave.repText == nil { d.append(MetaDel(tekst: "Glimt", ikon: "sparkle", farge: HuskeFarge.gull)) }
        if visListe, let l = store.liste(oppgave.list) { d.append(MetaDel(tekst: l.name, ikon: "square.fill", farge: HuskeFarge.liste(l.color))) }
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
