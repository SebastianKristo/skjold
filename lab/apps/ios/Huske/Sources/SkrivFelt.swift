import SwiftUI

/* ---------------- Skjold Huske: «Skriv som du snakker» ---------------- */
// Feltet nederst (iPhone) eller øverst i lista (iPad og Mac). Mens du skriver, spør appen /api/huske/parse (120 ms etter siste
// tast) og viser hva den forsto («Glimt forstår: fre 18. des · kl 10:00 · → Hjemme»). Uten nett tolker appen lokalt med den
// samme tolkeren, og oppgaven sendes når nettet er tilbake. Enter eller «+» lagrer med /api/huske/add.

struct SkrivFelt: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @State private var tekst = ""
    @State private var tolking: HuskeTolking?
    @State private var lokal = false
    @State private var sender = false
    @FocusState private var fokus: Bool

    var plassholder: String

    init(plassholder: String = "Ny oppgave, f.eks. «melk i morgen»") {
        self.plassholder = plassholder
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            if let t = tolking, !tekst.isEmpty, !t.chips.isEmpty {
                forstaar(t)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
            }
            HStack(spacing: DS.Space.sm) {
                Image(systemName: "sparkles")
                    .foregroundStyle(HuskeFarge.gull)
                    .accessibilityHidden(true)
                TextField(plassholder, text: $tekst)
                    .textFieldStyle(.plain)
                    .font(HuskeSkrift.sora(14.5))
                    .focused($fokus)
                    .submitLabel(.done)
                    .onSubmit(send)
                    .accessibilityLabel("Ny oppgave")
                    .accessibilityHint("Skriv som du snakker, for eksempel tannlege fredag klokka ti")
                Button(action: send) {
                    Image(systemName: sender ? "hourglass" : "plus")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(HuskeFarge.paGull)
                        .frame(width: 30, height: 30)
                        .background(LinearGradient(colors: [DS.SkjoldKonto.fillStart, DS.SkjoldKonto.fillEnd], startPoint: .topLeading, endPoint: .bottomTrailing), in: Circle())
                }
                .buttonStyle(.plain)
                .disabled(tekst.trimmingCharacters(in: .whitespaces).isEmpty || sender)
                .accessibilityLabel("Legg til")
            }
            .padding(.leading, DS.Space.md)
            .padding(.trailing, 6)
            .frame(minHeight: 44)
            .huskeGlass(Capsule(), interaktiv: true)
        }
        .animation(.easeOut(duration: DS.Motion.fast), value: tolking)
        .task(id: tekst) {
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

    private func forstaar(_ t: HuskeTolking) -> some View {
        let biter = t.chips.filter { $0.kind != "title" }
        return HStack(spacing: 6) {
            Text(lokal ? "Uten nett:" : "Glimt forstår:")
                .font(HuskeSkrift.mono(10.5))
                .foregroundStyle(HuskeFarge.f(.textTertiary, s))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(biter) { b in
                        Text(b.text)
                            .font(HuskeSkrift.mono(10.5))
                            .foregroundStyle(b.kind == "edit" ? HuskeFarge.paGull : HuskeFarge.f(.textPrimary, s))
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(b.kind == "edit" ? AnyShapeStyle(HuskeFarge.gull) : AnyShapeStyle(HuskeFarge.f(.surfaceChip, s)), in: Capsule())
                    }
                    ForEach(t.errors, id: \.self) { e in
                        Text(e).font(HuskeSkrift.mono(10.5)).foregroundStyle(HuskeFarge.f(.danger, s))
                    }
                }
            }
        }
        .padding(.horizontal, DS.Space.sm)
        .accessibilityElement(children: .combine)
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
            }
        }
    }
}
