import SwiftUI
import Observation

/* ---------------- Skjold Huske: oppsettet ---------------- */
// Bygget med systemets egne komponenter, så appen føles som en innebygd påminnelsesapp på iOS 26:
// - iPhone: NavigationStack. Forsiden (HjemView) med kortene og «Mine lister», lista som ny side, detaljene som ark.
//   Valgfritt: listene som faner øverst (FanerView, Innstillinger → Visning).
// - iPad og Mac: NavigationSplitView med samme sidepanel, lista til høyre og detaljene i inspektøren.
// Den runde +-knappen nede til høyre åpner «Ny påminnelse» (NyPaminnelseView). Verktøylinjene er Liquid Glass på iOS 26.

/// Hvor en side i stakken går.
enum HuskeRute: Hashable {
    case utvalg(HuskeUtvalg)
    case sok
}

/// Arkene og hoppene som kan åpnes fra flere steder (verktøylinjene, menyene, +-knappen).
@MainActor
@Observable
final class HuskeArk {
    var ny = false
    var nyListe = false
    var innstillinger = false
    var grupper = false
    var appvelger = false
    var loggUt = false
    /// Søk på iPhone (åpner søkesiden i stakken). På iPad og Mac står søkefeltet i verktøylinja.
    var sok = false
}

/// Plasseringene i verktøylinja, som virker på iOS og macOS.
enum HuskePlassering {
    #if os(iOS)
    static let venstre: ToolbarItemPlacement = .topBarLeading
    static let hoyre: ToolbarItemPlacement = .topBarTrailing
    #else
    static let venstre: ToolbarItemPlacement = .navigation
    static let hoyre: ToolbarItemPlacement = .primaryAction
    #endif
}

struct HovedView: View {
    @Environment(HuskeStore.self) private var store
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var bredde
    #endif
    @AppStorage("huske.faner") private var faner = false
    @State private var ark = HuskeArk()
    @State private var nyListe = ""

    var body: some View {
        Group {
            #if os(macOS)
            Delt()
            #else
            if bredde == .compact {
                if faner { FanerView() } else { Stabel() }
            } else {
                Delt()
            }
            #endif
        }
        .environment(ark)
        .overlay(alignment: .bottom) {
            if let t = store.toast {
                HuskeToastView(toast: t)
                    .padding(.bottom, 96)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: store.toast)
        .sheet(isPresented: $ark.ny) {
            NyPaminnelseView()
                .environment(store)
                .environment(ark)
        }
        .sheet(isPresented: $ark.grupper) { GrupperView().environment(store) }
        .sheet(isPresented: $ark.innstillinger) { InnstillingerView().environment(store) }
        .sheet(isPresented: $ark.appvelger) {
            AppVelgerView()
                .environment(store)
                .presentationDetents([.medium, .large])
        }
        .alert("Ny liste", isPresented: $ark.nyListe) {
            TextField("Navn", text: $nyListe)
            Button("Avbryt", role: .cancel) { nyListe = "" }
            Button("Legg til") {
                store.nyListe(nyListe, gruppe: nil)
                nyListe = ""
            }
        }
        .confirmationDialog("Logge ut av Huske?", isPresented: $ark.loggUt, titleVisibility: .visible) {
            Button("Logg ut", role: .destructive) { store.loggUt() }
            Button("Avbryt", role: .cancel) {}
        } message: {
            Text("Påminnelsene ligger trygt på serveren. Varslene på denne enheten slås av til du logger inn igjen.")
        }
    }
}

/// Detaljene for oppgaven som er valgt, som binding for ark og inspektør.
private extension HuskeStore {
    var valgtBinding: Binding<HuskeValgtId?> {
        Binding(get: { self.valgtOppgave.map { HuskeValgtId(id: $0) } }, set: { self.valgtOppgave = $0?.id })
    }
}

struct HuskeValgtId: Identifiable, Hashable {
    let id: Int
}

/* ---------------- iPhone: stakken ---------------- */

private struct Stabel: View {
    @Environment(HuskeStore.self) private var store
    @Environment(HuskeArk.self) private var ark
    @State private var sti: [HuskeRute] = []

    var body: some View {
        NavigationStack(path: $sti) {
            HjemView(modus: .forside) { sti.append(.utvalg($0)) }
                .onAppear { if sti.isEmpty { store.utvalg = nil } }
                .navigationDestination(for: HuskeRute.self) { r in
                    switch r {
                    case .utvalg(let u):
                        OppgaveListeView(utvalg: u)
                            .onAppear { store.utvalg = u }
                    case .sok:
                        SokView()
                    }
                }
        }
        .overlay(alignment: .bottomTrailing) { HuskeNyKnapp() }
        .onChange(of: ark.sok) { _, ny in
            if ny {
                sti.append(.sok)
                ark.sok = false
            }
        }
        .onChange(of: store.navigerTil) { _, ny in
            if let u = ny {
                sti = [.utvalg(u)]
                store.navigerTil = nil
            }
        }
        .onChange(of: sti) { _, ny in
            if case .utvalg(let u)? = ny.last { store.velg(u) } else if ny.isEmpty { store.utvalg = nil }
        }
        .sheet(item: store.valgtBinding) { v in
            NavigationStack {
                DetaljerView(oppgaveId: v.id) { store.valgtOppgave = nil }
            }
            .presentationDetents([.medium, .large])
            .environment(store)
        }
    }
}

/* ---------------- iPad og Mac: sidepanel, liste og inspektør ---------------- */

private struct Delt: View {
    @Environment(HuskeStore.self) private var store
    @State private var sokTekst = ""

    var body: some View {
        NavigationSplitView {
            HjemView(modus: .sidepanel) { store.velg($0) }
                .navigationSplitViewColumnWidth(min: 300, ideal: 340, max: 420)
        } detail: {
            NavigationStack {
                Group {
                    if !sokTekst.trimmingCharacters(in: .whitespaces).isEmpty {
                        SokResultater(tekst: sokTekst)
                    } else if let u = store.utvalg {
                        OppgaveListeView(utvalg: u).id(u)
                    } else {
                        ContentUnavailableView("Velg en liste", systemImage: "checklist", description: Text("Velg en fast liste eller en av listene dine til venstre."))
                    }
                }
                .overlay(alignment: .bottomTrailing) {
                    #if os(iOS)
                    HuskeNyKnapp()
                    #endif
                }
                #if os(macOS)
                .toolbar {
                    ToolbarItem(placement: .primaryAction) { HuskeNyKnappMac() }
                }
                #endif
            }
        }
        .searchable(text: $sokTekst, prompt: "Søk i påminnelsene")
        .inspector(isPresented: Binding(get: { store.valgtOppgave != nil }, set: { if !$0 { store.valgtOppgave = nil } })) {
            NavigationStack {
                DetaljerView(oppgaveId: store.valgtOppgave ?? -1) { store.valgtOppgave = nil }
                    .id(store.valgtOppgave ?? -1)
            }
            .inspectorColumnWidth(min: 300, ideal: 360, max: 460)
        }
    }
}

/* ---------------- Den runde +-knappen ---------------- */

/// Flytende rund +-knapp nede til høyre (Liquid Glass i Skjold-gull på iOS 26).
struct HuskeNyKnapp: View {
    @Environment(HuskeArk.self) private var ark

    var body: some View {
        Button { ark.ny = true } label: {
            Image(systemName: "plus")
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(HuskeFarge.paGull)
                .frame(width: 44, height: 44)
        }
        .huskeHovedknapp()
        .buttonBorderShape(.circle)
        .tint(HuskeFarge.gull)
        .controlSize(.large)
        .padding(.trailing, DS.Space.lg)
        .padding(.bottom, DS.Space.sm)
        .keyboardShortcut("n", modifiers: .command)
        .accessibilityLabel("Ny påminnelse")
        .ignoresSafeArea(.keyboard)
    }
}

/// På Mac: «Ny påminnelse» i verktøylinja (⌘N).
struct HuskeNyKnappMac: View {
    @Environment(HuskeArk.self) private var ark

    var body: some View {
        Button { ark.ny = true } label: { Label("Ny påminnelse", systemImage: "plus") }
            .keyboardShortcut("n", modifiers: .command)
            .help("Ny påminnelse (⌘N)")
    }
}

/* ---------------- Søk ---------------- */

/// Søkesiden på iPhone: søkefeltet er aktivt med en gang.
struct SokView: View {
    @State private var tekst = ""
    @State private var aktiv = true

    var body: some View {
        SokResultater(tekst: tekst)
            .searchable(text: $tekst, isPresented: $aktiv, prompt: "Søk i påminnelsene")
            .navigationTitle("Søk")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
    }
}

/// Treffene: tittel, notat og underoppgaver, åpne først.
struct SokResultater: View {
    let tekst: String
    @Environment(HuskeStore.self) private var store

    var body: some View {
        let treff = store.sok(tekst)
        List {
            if !tekst.trimmingCharacters(in: .whitespaces).isEmpty && treff.isEmpty {
                ContentUnavailableView.search(text: tekst)
                    .listRowSeparator(.hidden)
            }
            ForEach(treff) { t in
                HuskeOppgaveRad(oppgave: t, visListe: true, valgt: store.valgtOppgave == t.id)
                    .huskeRadHandlinger(t)
            }
        }
        .listStyle(.plain)
    }
}
