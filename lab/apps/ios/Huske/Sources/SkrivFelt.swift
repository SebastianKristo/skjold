import SwiftUI

/* ---------------- Skjold Huske: «Skriv som du snakker» ---------------- */
// Brukes i den tomme raden nederst i lista (skriv rett inn), i arket «Ny påminnelse» og i «Endre med tekst» i detaljene.
// Mens du skriver, spør appen /api/huske/parse (120 ms etter siste tast) og viser hva den forsto («Huske forstår: fre 18. des
// · kl 10:00 · → Hjemme»). Uten nett tolker appen lokalt med den samme tolkeren, og oppgaven sendes når nettet er tilbake.

extension View {
    /// Tolker `tekst` 120 ms etter siste tast og legger svaret i `tolking` (og om det var tolkeren uten nett i `lokal`).
    func huskeTolk(_ tekst: String, tolking: Binding<HuskeTolking?>, lokal: Binding<Bool>) -> some View {
        modifier(HuskeTolkFolger(tekst: tekst, tolking: tolking, lokal: lokal))
    }
}

private struct HuskeTolkFolger: ViewModifier {
    let tekst: String
    @Binding var tolking: HuskeTolking?
    @Binding var lokal: Bool
    @Environment(HuskeStore.self) private var store

    func body(content: Content) -> some View {
        content.task(id: tekst) {
            let t = tekst
            guard !t.trimmingCharacters(in: .whitespaces).isEmpty else {
                tolking = nil
                return
            }
            try? await Task.sleep(nanoseconds: 120_000_000)
            if Task.isCancelled { return }
            let r = await store.tolk(t)
            if Task.isCancelled || t != tekst { return }
            tolking = r.tolking
            lokal = r.lokal
        }
    }
}

/// Linja med det tolkeren forsto: små kapsler med dato, tid, gjentakelse, liste, person og sted.
struct HuskeTolkeLinje: View {
    let tolking: HuskeTolking
    var lokal: Bool = false
    @Environment(\.colorScheme) private var s

    init(tolking: HuskeTolking, lokal: Bool = false) {
        self.tolking = tolking
        self.lokal = lokal
    }

    /// Har tolkeren noe å vise (mer enn tittelen)?
    static func harNoe(_ t: HuskeTolking?) -> Bool {
        guard let t else { return false }
        return !t.chips.filter { $0.kind != "title" }.isEmpty || !t.errors.isEmpty
    }

    var body: some View {
        let biter = tolking.chips.filter { $0.kind != "title" }
        HStack(spacing: 6) {
            Image(systemName: lokal ? "wifi.slash" : "sparkles")
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(HuskeFarge.gull)
                .accessibilityLabel(lokal ? "Tolket uten nett" : "Huske forstår")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(biter) { b in
                        Text(b.text)
                            .font(HuskeSkrift.mono(11))
                            .foregroundStyle(b.kind == "edit" ? HuskeFarge.paGull : Color.primary)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(b.kind == "edit" ? AnyShapeStyle(HuskeFarge.gull) : AnyShapeStyle(HuskeFarge.f(.surfaceChip, s)), in: Capsule())
                    }
                    ForEach(tolking.errors, id: \.self) { e in
                        Text(e).font(HuskeSkrift.mono(11)).foregroundStyle(HuskeFarge.f(.danger, s))
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Den tomme raden nederst i en liste: stiplet ring og et felt for å skrive en ny påminnelse rett inn. Enter lagrer og
/// gjør klar for den neste (POST /api/huske/add, med lista som er åpen).
struct HuskeNyRad: View {
    @Environment(HuskeStore.self) private var store
    @State private var tekst = ""
    @State private var tolking: HuskeTolking?
    @State private var lokal = false
    @State private var sender = false
    @FocusState private var fokus: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: DS.Space.md) {
                Circle()
                    .strokeBorder(Color.secondary.opacity(0.6), style: StrokeStyle(lineWidth: 1.6, dash: [2, 3]))
                    .frame(width: 22, height: 22)
                    .padding(.top, 1)
                    .accessibilityHidden(true)
                TextField("Ny påminnelse", text: $tekst, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(HuskeSkrift.sora(16, relativTil: .body))
                    .focused($fokus)
                    .submitLabel(.next)
                    .onSubmit(send)
                    .accessibilityHint("Skriv som du snakker, for eksempel tannlege fredag klokka ti")
                    .onChange(of: tekst) { _, ny in
                        // Linjeskift (Enter i feltet med flere linjer) lagrer.
                        if ny.contains("\n") {
                            tekst = ny.replacingOccurrences(of: "\n", with: "")
                            send()
                        }
                    }
                if sender { ProgressView().controlSize(.small) }
            }
            if HuskeTolkeLinje.harNoe(tolking), !tekst.isEmpty, let t = tolking {
                HuskeTolkeLinje(tolking: t, lokal: lokal)
                    .padding(.leading, 22 + DS.Space.md)
                    .transition(.opacity)
            }
        }
        .padding(.vertical, 6)
        .contentShape(Rectangle())
        .onTapGesture { fokus = true }
        .huskeTolk(tekst, tolking: $tolking, lokal: $lokal)
        .animation(.easeOut(duration: DS.Motion.fast), value: tolking)
    }

    private func send() {
        let t = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !sender else { return }
        sender = true
        Task {
            let ok = await store.leggTil(t)
            sender = false
            if ok {
                tekst = ""
                tolking = nil
                fokus = true
            }
        }
    }
}
