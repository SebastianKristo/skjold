import SwiftUI

// Begge iOS-målene bygger Kalender/Sources. Demoen har ingen referanse til konto,
// nettverk, nøkkelring eller appgruppe. Hver presentasjon får nye eksempeldata.
struct FjordDemoMeny: View {
    @Environment(\.openURL) private var apne
    var hub = false
    var openServer: (() -> Void)? = nil
    var saveCalendarDomain: ((String) -> Bool)? = nil
    @State private var vis = false
    @State private var endre = false
    @State private var feil = false
    @State private var domene = ""

    var body: some View {
        Menu {
            Button("Velg Skjold-domene") {
                domene = SkjoldInstallasjon.domene
                endre = true
            }
            if let openServer {
                Button(action: openServer) { Label("Server", systemImage: "gearshape") }
            }
            Button("Be om konto") {
                let d = SkjoldInstallasjon.domene
                if d.isEmpty { endre = true }
                else if let lenke = URL(string: "https://hjem." + d + "/inn?soknad=1") {
                    apne(lenke)
                }
            }
            Button { vis = true } label: {
                Label("Prøv demo", systemImage: "play.circle")
            }
        } label: {
            if hub {
                Label("Meny", systemImage: "ellipsis.circle")
                    .font(.headline)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(.regularMaterial, in: Capsule())
            } else {
                FjordMenyikon().accessibilityLabel("Meny")
            }
        }
        .alert("Ditt Skjold-domene", isPresented: $endre) {
            TextField("eksempel.no", text: $domene)
            Button("Avbryt", role: .cancel) {}
            Button("Lagre") { feil = !(saveCalendarDomain?(domene) ?? SkjoldInstallasjon.lagre(domene)) }
        } message: {
            Text("Bruk hoveddomenet uten https://. Appen legger selv til tjenestenavnet.")
        }
        .alert("Kunne ikke lagre domenet", isPresented: $feil) {
            Button("OK", role: .cancel) {}
        }
        .sheet(isPresented: $vis) {
            FjordDemo(hub: hub)
        }
    }
}

private struct FjordMenyikon: View {
    var body: some View {
        let icon = VStack(spacing: 5.5) {
            Capsule().frame(width: 15, height: 1.8)
            Capsule().frame(width: 15, height: 1.8)
        }
        .foregroundStyle(.white)
        .frame(width: 44, height: 44)
        .contentShape(Circle())

        if #available(iOS 26.0, *) {
            icon.glassEffect(.regular.interactive(), in: Circle())
                .environment(\.colorScheme, .dark)
        } else {
            icon.background(.white.opacity(0.10), in: Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.22)))
        }
    }
}

private struct EksempelAvtale: Identifiable {
    let id = UUID()
    var navn: String
    var dato: Date
    var sted: String
}

private struct FjordDemo: View {
    let hub: Bool
    @Environment(\.dismiss) private var lukk
    @State private var dag = Date()
    @State private var avtaler = [
        EksempelAvtale(navn: "Planlegg helgetur", dato: Calendar.current.date(bySettingHour: 10, minute: 0, second: 0, of: .now) ?? .now, sted: "Biblioteket"),
        EksempelAvtale(navn: "Kajakkurs", dato: Calendar.current.date(bySettingHour: 17, minute: 30, second: 0, of: .now) ?? .now, sted: "Brygga"),
        EksempelAvtale(navn: "Frokost på hytta", dato: Calendar.current.date(byAdding: .day, value: 1, to: .now) ?? .now, sted: "Fjellstua")
    ]
    @State private var valgt: EksempelAvtale?
    @State private var side = 0
    @State private var oppgaver = ["Pakke sekken", "Kjøpe turmat", "Hente kajakk"]
    @State private var ferdig: Set<String> = ["Pakke sekken"]
    @State private var utgifter = [("Transport", 450), ("Mat", 620), ("Utstyr", 850)]
    @State private var post = ""
    @State private var belop = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Fiktive data. Endringer forsvinner når du lukker demoen. Synkronisering og tilkoblede tjenester krever egen server.")
                        .font(.subheadline).foregroundStyle(.secondary)
                    if hub {
                        Picker("Modul", selection: $side) {
                            Text("Kalender").tag(0)
                            Text("Oppgaver").tag(1)
                            Text("Økonomi").tag(2)
                        }.pickerStyle(.segmented)
                    }
                }
                if side == 0 {
                    kalender
                } else if side == 1 {
                    Section("Før turen") {
                        ForEach(oppgaver, id: \.self) { navn in
                            Button {
                                if !ferdig.insert(navn).inserted { ferdig.remove(navn) }
                            } label: {
                                Label(navn, systemImage: ferdig.contains(navn) ? "checkmark.circle.fill" : "circle")
                            }
                        }
                        ProgressView(value: Double(ferdig.count), total: Double(oppgaver.count))
                    }
                } else {
                    budsjett
                }
            }
            .navigationTitle(hub ? "SkjoldHub · Demo" : "Kalender · Demo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Avslutt demo") { lukk() } }
            .sheet(item: $valgt) { avtale in
                DemoRedigering(avtale: avtale) { ny in
                    avtaler.removeAll { $0.id == avtale.id }
                    if let ny { avtaler.append(ny); dag = ny.dato }
                    valgt = nil
                }
            }
        }
    }

    private var kalender: some View {
        Group {
            DatePicker("Velg dag", selection: $dag, displayedComponents: .date)
                .datePickerStyle(.graphical)
            Section(dag.formatted(date: .long, time: .omitted)) {
                ForEach(avtaler.filter { Calendar.current.isDate($0.dato, inSameDayAs: dag) }.sorted { $0.dato < $1.dato }) { avtale in
                    Button { valgt = avtale } label: {
                        HStack {
                            Text(avtale.dato, style: .time).monospacedDigit()
                            VStack(alignment: .leading) {
                                Text(avtale.navn).bold()
                                Text(avtale.sted).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                Button { valgt = EksempelAvtale(navn: "", dato: dag, sted: "") } label: {
                    Label("Ny avtale", systemImage: "plus.circle.fill")
                }
                Button("I dag") { dag = .now }
            }
        }
    }

    private var budsjett: some View {
        Section("Turbudsjett") {
            ForEach(utgifter.indices, id: \.self) { i in
                LabeledContent(utgifter[i].0, value: "\(utgifter[i].1) kr")
            }.onDelete { utgifter.remove(atOffsets: $0) }
            LabeledContent("Til sammen", value: "\(utgifter.reduce(0) { $0 + $1.1 }) kr").bold()
            TextField("Utgift", text: $post)
            TextField("Kroner", text: $belop).keyboardType(.numberPad)
            Button("Legg til") {
                if let verdi = Int(belop), (1...999999).contains(verdi) {
                    utgifter.append((post, verdi))
                    post = ""
                    belop = ""
                }
            }.disabled(post.isEmpty || !(1...999999).contains(Int(belop) ?? 0))
        }
    }
}

private struct DemoRedigering: View {
    @State var avtale: EksempelAvtale
    let lagre: (EksempelAvtale?) -> Void
    @Environment(\.dismiss) private var lukk
    var body: some View {
        NavigationStack {
            Form {
                TextField("Tittel", text: $avtale.navn)
                TextField("Sted", text: $avtale.sted)
                DatePicker("Tid", selection: $avtale.dato)
                Button("Slett avtalen", role: .destructive) { lagre(nil) }
            }
            .navigationTitle("Avtale i demoen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Avbryt") { lukk() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Lagre") { lagre(avtale) }
                        .disabled(avtale.navn.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}
