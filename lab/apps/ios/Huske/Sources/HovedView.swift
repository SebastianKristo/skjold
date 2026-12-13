import SwiftUI

/* ---------------- Skjold Huske: oppsettet i én, to eller tre kolonner ---------------- */
// - Én kolonne (iPhone, smal iPad): forsiden med de faste listene og listene, lista som ny side, detaljene som ark.
//   «Skriv som du snakker» ligger nederst.
// - To kolonner (iPad stående): sidepanel | oppgaver, detaljene som ark.
// - Tre kolonner (iPad liggende og Mac): sidepanel | oppgaver | detaljer (NavigationSplitView).

struct HovedView: View {
    @Environment(HuskeStore.self) private var store
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var bredde
    #endif

    var body: some View {
        GeometryReader { g in
            Group {
                #if os(macOS)
                TreKolonner()
                #else
                if bredde == .compact || g.size.width < 600 {
                    EnKolonne()
                } else if g.size.width < 1000 {
                    ToKolonner()
                } else {
                    TreKolonner()
                }
                #endif
            }
        }
        .overlay(alignment: .bottom) {
            if let t = store.toast {
                HuskeToastView(toast: t)
                    .padding(.bottom, 80)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: store.toast)
    }
}

/* ---------------- Én kolonne ---------------- */

private struct EnKolonne: View {
    @Environment(HuskeStore.self) private var store
    @State private var sti: [HuskeUtvalg] = []

    var body: some View {
        NavigationStack(path: $sti) {
            Forside { sti.append($0) }
                .navigationDestination(for: HuskeUtvalg.self) { u in
                    OppgaveListeView(utvalg: u)
                        .background(HuskeBakgrunn())
                        .onAppear { store.velg(u) }
                        .navigationTitle(store.tittel(u))
                        #if os(iOS)
                        .navigationBarTitleDisplayMode(.inline)
                        #endif
                }
        }
        .safeAreaInset(edge: .bottom) {
            SkrivFelt()
                .padding(.horizontal, DS.Space.md)
                .padding(.bottom, DS.Space.sm)
        }
        .sheet(item: Binding(get: { store.valgtOppgave.map { HuskeValgtId(id: $0) } }, set: { store.valgtOppgave = $0?.id })) { v in
            DetaljerView(oppgaveId: v.id) { store.valgtOppgave = nil }
                .presentationDetents([.medium, .large])
                .presentationBackground(.regularMaterial)
                .environment(store)
        }
    }
}

struct HuskeValgtId: Identifiable, Hashable {
    let id: Int
}

/// Forsiden på iPhone: tittel, hilsen, de faste listene og listene i gruppene.
private struct Forside: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    let apne: (HuskeUtvalg) -> Void

    init(apne: @escaping (HuskeUtvalg) -> Void) {
        self.apne = apne
    }

    @State private var visGrupper = false
    @State private var visInnstillinger = false
    @State private var nyListe = ""
    @State private var visNyListe = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Space.lg) {
                HStack {
                    HuskeMerke(hoyde: 16)
                    Spacer()
                    Button { visInnstillinger = true } label: {
                        HuskeAvatar(tekst: store.oversikt?.me?.initials ?? "?", storrelse: 30)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Innstillinger")
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text("Huske").font(HuskeSkrift.sora(34, .semibold, relativTil: .largeTitle)).foregroundStyle(HuskeFarge.f(.textPrimary, s))
                    if let h = store.oversikt?.hello {
                        Text(h.uppercased()).font(HuskeSkrift.mono(10.5)).tracking(1).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                    }
                    if store.utenNett {
                        Label("Uten nett", systemImage: "wifi.slash").font(HuskeSkrift.sora(12)).foregroundStyle(HuskeFarge.f(.textSecondary, s))
                    }
                }
                HuskeSmartRutenett(valgt: nil) { apne($0) }
                ListeOversikt(valgt: nil, apne: apne)
                HStack(spacing: DS.Space.lg) {
                    Button { visNyListe = true } label: { Label("Ny liste", systemImage: "plus") }
                    Button { visGrupper = true } label: { Label("Grupper", systemImage: "square.stack") }
                }
                .font(HuskeSkrift.sora(13))
                .foregroundStyle(HuskeFarge.f(.textSecondary, s))
                .buttonStyle(.plain)
                if let ha = store.oversikt?.ha?.text {
                    Label(ha, systemImage: "circle.fill").font(HuskeSkrift.mono(10)).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                }
            }
            .padding(.horizontal, DS.Space.lg)
            .padding(.bottom, 90)
        }
        .background(HuskeBakgrunn())
        .refreshable { await store.oppfrisk() }
        #if os(iOS)
        .toolbar(.hidden, for: .navigationBar)
        #endif
        .sheet(isPresented: $visGrupper) { GrupperView().environment(store) }
        .sheet(isPresented: $visInnstillinger) { InnstillingerView().environment(store) }
        .alert("Ny liste", isPresented: $visNyListe) {
            TextField("Navn", text: $nyListe)
            Button("Avbryt", role: .cancel) { nyListe = "" }
            Button("Lag") {
                store.nyListe(nyListe, gruppe: nil)
                nyListe = ""
            }
        }
    }
}

/// Gruppene med listene sine (forsiden og sidepanelet). En oppgave kan slippes på en liste for å flytte den dit.
struct ListeOversikt: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    var valgt: HuskeUtvalg?
    let apne: (HuskeUtvalg) -> Void

    init(valgt: HuskeUtvalg?, apne: @escaping (HuskeUtvalg) -> Void) {
        self.valgt = valgt
        self.apne = apne
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            ForEach(store.gruppert) { del in
                VStack(alignment: .leading, spacing: 2) {
                    if let g = del.gruppe {
                        Button { store.veksleGruppe(g) } label: {
                            HStack(spacing: 4) {
                                Text(g.name.uppercased()).font(HuskeSkrift.mono(10)).tracking(1.2)
                                Image(systemName: g.collapsed ? "chevron.right" : "chevron.down").font(.system(size: 8, weight: .bold))
                                Spacer()
                            }
                            .foregroundStyle(HuskeFarge.f(.textTertiary, s))
                            .padding(.horizontal, DS.Space.sm)
                            .padding(.top, DS.Space.sm)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(g.name + (g.collapsed ? ", lukket" : ", åpen"))
                    } else if store.gruppert.count > 1 {
                        Text("UTEN GRUPPE").font(HuskeSkrift.mono(10)).tracking(1.2).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                            .padding(.horizontal, DS.Space.sm).padding(.top, DS.Space.sm)
                    }
                    if !(del.gruppe?.collapsed ?? false) {
                        ForEach(del.lister) { l in
                            Button { apne(.liste(l.id)) } label: {
                                HuskeListeRad(liste: l, valgt: valgt == .liste(l.id))
                            }
                            .buttonStyle(.plain)
                            .dropDestination(for: String.self) { ider, _ in
                                for i in ider.compactMap({ Int($0) }) { store.flytt(i, tilListe: l.id) }
                                return true
                            }
                            .contextMenu { ListeMeny(liste: l) }
                        }
                    }
                }
            }
        }
    }
}

/// Menyen for en liste: flytt til gruppe, gi nytt navn, del og slett.
struct ListeMeny: View {
    let liste: HuskeListe
    @Environment(HuskeStore.self) private var store

    init(liste: HuskeListe) {
        self.liste = liste
    }

    var body: some View {
        Menu {
            ForEach(store.oversikt?.groups ?? []) { g in
                Button(g.name) { store.flyttListe(liste.id, tilGruppe: g.id) }
            }
            Button("Uten gruppe") { store.flyttListe(liste.id, tilGruppe: nil) }
        } label: { Label("Flytt til gruppe", systemImage: "square.stack") }
        if liste.mine {
            Button(role: .destructive) {
                store.utfor { try await $0.slettListe(liste.id); return "Slettet «" + liste.name + "»" }
            } label: { Label("Slett lista", systemImage: "trash") }
        } else {
            Button(role: .destructive) {
                store.utfor { try await $0.forlatListe(liste.id); return "Du har forlatt «" + liste.name + "»" }
            } label: { Label("Forlat lista", systemImage: "rectangle.portrait.and.arrow.right") }
        }
    }
}

/* ---------------- Sidepanelet (to og tre kolonner) ---------------- */

struct Sidepanel: View {
    @Environment(HuskeStore.self) private var store
    @Environment(\.colorScheme) private var s
    @State private var visGrupper = false
    @State private var visInnstillinger = false
    @State private var visNyListe = false
    @State private var nyListe = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Space.lg) {
                HStack(spacing: DS.Space.sm) {
                    HuskeMerke(hoyde: 14)
                    Text("Huske").font(HuskeSkrift.sora(15, .semibold))
                    Text("SKJOLD").font(HuskeSkrift.mono(9)).tracking(1.5).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                    Spacer()
                    Button { visInnstillinger = true } label: { HuskeAvatar(tekst: store.oversikt?.me?.initials ?? "?", storrelse: 26) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Innstillinger")
                }
                HuskeSmartRutenett(valgt: store.utvalg) { store.velg($0) }
                ListeOversikt(valgt: store.utvalg) { store.velg($0) }
                HStack(spacing: DS.Space.lg) {
                    Button { visNyListe = true } label: { Label("Ny liste", systemImage: "plus") }
                    Button { visGrupper = true } label: { Label("Grupper", systemImage: "square.stack") }
                }
                .font(HuskeSkrift.sora(13))
                .foregroundStyle(HuskeFarge.f(.textSecondary, s))
                .buttonStyle(.plain)
                if let ha = store.oversikt?.ha?.text {
                    Label(ha, systemImage: "circle.fill").font(HuskeSkrift.mono(10)).foregroundStyle(HuskeFarge.f(.textTertiary, s))
                }
            }
            .padding(DS.Space.md)
        }
        .background(HuskeBakgrunn())
        .sheet(isPresented: $visGrupper) { GrupperView().environment(store) }
        .sheet(isPresented: $visInnstillinger) { InnstillingerView().environment(store) }
        .alert("Ny liste", isPresented: $visNyListe) {
            TextField("Navn", text: $nyListe)
            Button("Avbryt", role: .cancel) { nyListe = "" }
            Button("Lag") {
                store.nyListe(nyListe, gruppe: nil)
                nyListe = ""
            }
        }
    }
}

private struct OppgaverKolonne: View {
    @Environment(HuskeStore.self) private var store

    var body: some View {
        Group {
            if let u = store.utvalg {
                OppgaveListeView(utvalg: u, skrivOverst: true)
            } else {
                Text("Velg en liste").foregroundStyle(.secondary).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background(HuskeBakgrunn())
    }
}

private struct ToKolonner: View {
    @Environment(HuskeStore.self) private var store

    var body: some View {
        NavigationSplitView {
            Sidepanel()
                .navigationSplitViewColumnWidth(min: 280, ideal: 320, max: 380)
        } detail: {
            OppgaverKolonne()
        }
        .sheet(item: Binding(get: { store.valgtOppgave.map { HuskeValgtId(id: $0) } }, set: { store.valgtOppgave = $0?.id })) { v in
            DetaljerView(oppgaveId: v.id) { store.valgtOppgave = nil }
                .presentationDetents([.large])
                .environment(store)
        }
    }
}

private struct TreKolonner: View {
    @Environment(HuskeStore.self) private var store

    var body: some View {
        NavigationSplitView {
            Sidepanel()
                .navigationSplitViewColumnWidth(min: 260, ideal: 300, max: 360)
        } content: {
            OppgaverKolonne()
                .navigationSplitViewColumnWidth(min: 360, ideal: 460)
        } detail: {
            Group {
                if let id = store.valgtOppgave {
                    DetaljerView(oppgaveId: id)
                        .id(id)
                } else {
                    DetaljerView(oppgaveId: -1)
                }
            }
            .background(HuskeBakgrunn())
            .navigationSplitViewColumnWidth(min: 300, ideal: 360, max: 460)
        }
    }
}
