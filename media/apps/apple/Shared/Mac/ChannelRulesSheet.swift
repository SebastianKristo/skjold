#if os(macOS)
import SwiftUI

struct ChannelRulesSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let saved: () -> Void
    struct Draft: Encodable, Equatable {
        var name = ""
        var logo = ""
        var number = ""
        var kind = "all"
        var collectionId = ""
        var genres: [String] = []
        var bulk = false
        var from = ""
        var to = ""
        var minimum = ""
        var selection = "all"
        var sort = "added"
    }
    struct Preview: Decodable {
        let name: String
        let count: Int
        let titles: [String]
    }
    @State private var draft = Draft()
    @State private var genres: [String] = []
    @State private var collections: [MacCollection] = []
    @State private var busy = false
    @State private var error = ""
    @State private var previews: [Preview] = []
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Automatiske kanaler").font(.title)
            Text("Utvalget oppdateres fra biblioteket når du åpner kanalene. Opptil 100 titler per kanal.")
                .foregroundStyle(.secondary)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        TextField(draft.bulk ? "Navneprefiks (valgfritt)" : "Kanalnavn", text: $draft.name)
                        TextField("Nummer", text: $draft.number).frame(width: 90)
                        TextField("Logo (1–4 tegn)", text: $draft.logo).frame(width: 130)
                    }
                    Picker("Kilde", selection: $draft.collectionId) {
                        Text("Hele biblioteket").tag("")
                        ForEach(collections) { Text($0.name).tag($0.id) }
                    }
                    Picker("Innhold", selection: $draft.kind) {
                        Text("Alt").tag("all"); Text("Filmer").tag("movie"); Text("Episoder").tag("episode")
                    }.pickerStyle(.segmented)
                    HStack {
                        TextField("Fra år", text: $draft.from)
                        TextField("Til år", text: $draft.to)
                        TextField("Minste vurdering 0–10", text: $draft.minimum)
                    }
                    Picker("Utvalg", selection: $draft.selection) {
                        Text("Alle").tag("all"); Text("Favoritter").tag("favorite"); Text("Usette").tag("unplayed")
                    }
                    Picker("Rekkefølge", selection: $draft.sort) {
                        Text("Sist lagt til").tag("added"); Text("Utgivelsesår").tag("year")
                        Text("Tittel").tag("title"); Text("Som i samlingen").tag("source")
                    }
                    Divider()
                    Toggle("Lag én kanal per valgt sjanger", isOn: $draft.bulk)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 145), alignment: .leading)]) {
                        ForEach(genres, id: \.self) { genre in
                            Toggle(genre, isOn: Binding(get: { draft.genres.contains(genre) }, set: { on in
                                if on { draft.genres.append(genre) } else { draft.genres.removeAll { $0 == genre } }
                            }))
                        }
                    }
                    ForEach(previews.indices, id: \.self) { i in
                        Text(previews[i].name + " · " + String(previews[i].count) + " titler").bold()
                        Text(previews[i].titles.joined(separator: "  •  ")).foregroundStyle(.secondary)
                    }
                }.padding(4)
            }.disabled(busy)
            if !error.isEmpty { Text(error).foregroundStyle(.red) }
            HStack {
                Button("Avbryt") { dismiss() }
                Spacer()
                if busy { ProgressView().controlSize(.small) }
                Button("Vis utvalg") { submit(false) }
                Button("Opprett") { submit(true) }.disabled(previews.isEmpty || previews.contains { $0.count == 0 })
            }.disabled(busy)
        }.padding(24).frame(width: 620, height: 550)
        .onChange(of: draft) { _, _ in previews = []; error = "" }
        .task {
            do {
                collections = try await model.api.macCollections().collections
                let movies = try await model.api.genres(type: "movie")
                let shows = try await model.api.genres(type: "show")
                genres = Set((movies + shows).map(\.name)).sorted()
            } catch { self.error = error.localizedDescription }
        }
    }
    private func submit(_ save: Bool) {
        busy = true
        error = ""
        Task {
            defer { busy = false }
            do {
                let path = "/api/me/channels/rules" + (save ? "" : "/preview")
                previews = try await model.api.send("POST", path, body: draft)
                if save { dismiss(); saved() }
            } catch { self.error = error.localizedDescription }
        }
    }
}
#endif
