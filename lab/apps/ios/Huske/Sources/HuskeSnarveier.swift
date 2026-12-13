import AppIntents
import Foundation

/* ---------------- Skjold Huske: Siri og Snarveier ---------------- */
// «Legg til i Huske»: teksten tolkes av serveren som i «Skriv som du snakker» (POST /api/huske/add). Uten nett havner den i køen.
// «Hva har jeg i Huske»: antallet i Nå og de første oppgavene, fra GET /api/huske.

struct LeggTilIHuske: AppIntent {
    static var title: LocalizedStringResource = "Legg til i Huske"
    static var description = IntentDescription("Lager en påminnelse fra det du sier, for eksempel «tannlege fredag kl 10».")

    @Parameter(title: "Hva skal du huske?", requestValueDialog: IntentDialog("Hva skal du huske?"))
    var tekst: String

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = HuskeStore.delt
        guard store.innlogget else { return .result(dialog: "Åpne Huske og logg inn først.") }
        let ok = await store.leggTil(tekst)
        if !ok { return .result(dialog: IntentDialog(stringLiteral: store.toast?.text ?? "Det gikk ikke.")) }
        let svar = [store.toast?.text, store.toast?.detail].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ". ")
        return .result(dialog: IntentDialog(stringLiteral: svar.isEmpty ? "Lagt til." : svar))
    }
}

struct HvaHarJegIHuske: AppIntent {
    static var title: LocalizedStringResource = "Hva har jeg i Huske"
    static var description = IntentDescription("Leser opp det som er forfalt og det som skal gjøres i dag.")

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = HuskeStore.delt
        guard store.innlogget else { return .result(dialog: "Åpne Huske og logg inn først.") }
        await store.oppfrisk()
        let oppgaver = store.seksjoner(.smart("na")).flatMap { $0.oppgaver }
        if oppgaver.isEmpty { return .result(dialog: "Du har ingenting nå.") }
        let titler = oppgaver.prefix(3).map { $0.title }.joined(separator: ", ")
        let antall = oppgaver.count == 1 ? "Du har én ting nå: " : "Du har \(oppgaver.count) ting nå: "
        return .result(dialog: IntentDialog(stringLiteral: antall + titler + "."))
    }
}

struct HuskeSnarveier: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: LeggTilIHuske(), phrases: ["Legg til i \(.applicationName)", "Husk noe i \(.applicationName)"],
                    shortTitle: "Legg til", systemImageName: "plus.circle")
        AppShortcut(intent: HvaHarJegIHuske(), phrases: ["Hva har jeg i \(.applicationName)", "Hva er nå i \(.applicationName)"],
                    shortTitle: "Nå", systemImageName: "sun.max")
    }
}
