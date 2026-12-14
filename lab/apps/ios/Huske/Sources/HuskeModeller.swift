import Foundation

/* ---------------- Skjold Huske: modellene fra API-kontrakten (lab/docs/huske-kontrakt.md) ---------------- */
// Appen viser tekstene serveren sender (dueText, repText, meterText …) og regner ikke selv. Dekodingen er tolerant:
// et felt med uventet type blir nil i stedet for at hele oversikten feiler.

extension KeyedDecodingContainer {
    /// Leser et valgfritt felt. Feil type eller manglende felt gir nil.
    func myk<T: Decodable>(_ type: T.Type, _ key: Key) -> T? {
        (try? decodeIfPresent(type, forKey: key)) ?? nil
    }
}

/// En nøkkel for vilkårlige JSON-felt (brukes av de tolerante dekoderne).
struct HuskeNokkel: CodingKey {
    var stringValue: String
    var intValue: Int? { nil }
    init(_ s: String) { stringValue = s }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { return nil }
}

/// Et tall som kan komme som tall eller tekst.
private func tall(_ c: KeyedDecodingContainer<HuskeNokkel>, _ k: String) -> Double? {
    if let d = c.myk(Double.self, HuskeNokkel(k)) { return d }
    if let s = c.myk(String.self, HuskeNokkel(k)) { return Double(s) }
    return nil
}

private func tekst(_ c: KeyedDecodingContainer<HuskeNokkel>, _ k: String) -> String? {
    c.myk(String.self, HuskeNokkel(k))
}

/* ---------------- Oppgaven ---------------- */

struct HuskeUnderoppgave: Codable, Hashable, Identifiable {
    var id: String
    var n: String
    var done: Bool
}

struct HuskeGeo: Codable, Hashable {
    var lat: Double
    var lon: Double
    var label: String?
    var radius: Double?
    var on: String?
}

struct HuskeOppgave: Decodable, Hashable, Identifiable {
    var id: Int
    var title: String
    var list: String?
    var due: String?
    var time: String?
    var rep: String
    var early: String
    var flag: Bool
    /// «Haster» (Gjøremål-feltet urgent). Vises i den faste lista Haster.
    var urgent: Bool
    var assignee: String?
    var note: String?
    var subs: [HuskeUnderoppgave]
    var subsText: String?
    var place: String?
    var geo: HuskeGeo?
    var done: Bool
    var doneAt: Double?
    var createdBy: String?
    var createdAtIso: String?
    var pos: Double?
    var remindAt: String?
    var snoozeUntil: String?
    var dueText: String?
    var dueState: String?
    var repText: String?
    var earlyText: String?
    var placeText: String?
    var sourceText: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        guard let i = tall(c, "id") else {
            throw DecodingError.dataCorruptedError(forKey: HuskeNokkel("id"), in: c, debugDescription: "Mangler id")
        }
        id = Int(i)
        title = tekst(c, "title") ?? tekst(c, "n") ?? ""
        list = tekst(c, "list")
        due = tekst(c, "due")
        time = tekst(c, "time")
        rep = tekst(c, "rep") ?? "none"
        early = tekst(c, "early") ?? "none"
        flag = c.myk(Bool.self, HuskeNokkel("flag")) ?? false
        urgent = c.myk(Bool.self, HuskeNokkel("urgent")) ?? false
        assignee = tekst(c, "assignee")
        note = tekst(c, "note")
        subs = c.myk([HuskeUnderoppgave].self, HuskeNokkel("subs")) ?? []
        subsText = tekst(c, "subsText")
        place = tekst(c, "place")
        geo = c.myk(HuskeGeo.self, HuskeNokkel("geo"))
        done = c.myk(Bool.self, HuskeNokkel("done")) ?? false
        doneAt = tall(c, "doneAt")
        createdBy = tekst(c, "createdBy")
        createdAtIso = tekst(c, "createdAtIso")
        pos = tall(c, "pos")
        remindAt = tekst(c, "remindAt")
        snoozeUntil = tekst(c, "snoozeUntil")
        dueText = tekst(c, "dueText")
        dueState = tekst(c, "dueState")
        repText = tekst(c, "repText")
        earlyText = tekst(c, "earlyText")
        placeText = tekst(c, "placeText")
        sourceText = tekst(c, "sourceText")
    }
}

/* ---------------- Oversikten (GET /api/huske) ---------------- */

struct HuskeMeg: Decodable, Hashable {
    var id: String
    var name: String?
    var initials: String?
}

struct HuskeSmart: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var description: String?
    var icon: String?
    var count: Int
}

struct HuskeSeksjon: Decodable, Hashable, Identifiable {
    var key: String
    var title: String?
    var tone: String?
    var color: String?
    var ids: [Int]
    var id: String { key }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        key = tekst(c, "key") ?? UUID().uuidString
        title = tekst(c, "title")
        tone = tekst(c, "tone")
        color = tekst(c, "color")
        ids = (c.myk([Double].self, HuskeNokkel("ids")) ?? []).map { Int($0) }
    }
}

struct HuskeMedlem: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var color: String?
    var role: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tekst(c, "userId") ?? tekst(c, "id") ?? ""
        name = tekst(c, "name") ?? ""
        color = tekst(c, "color")
        role = tekst(c, "role")
    }

    init(id: String, name: String) {
        self.id = id
        self.name = name
    }

    var forbokstaver: String {
        let ord = name.split(separator: " ").prefix(2)
        let s = ord.compactMap { $0.first }.map { String($0) }.joined()
        return s.isEmpty ? "?" : s.uppercased()
    }
}

struct HuskeListe: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var color: String?
    var mine: Bool
    var members: [HuskeMedlem]
    var open: Int
    var done: Int
    var total: Int
    var meter: Int
    var meterText: String?
    var sub: String?
    var sharedText: String?
    var order: [Int]
    var doneIds: [Int]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tekst(c, "id") ?? ""
        name = tekst(c, "name") ?? ""
        color = tekst(c, "color")
        mine = c.myk(Bool.self, HuskeNokkel("mine")) ?? true
        members = c.myk([HuskeMedlem].self, HuskeNokkel("members")) ?? []
        open = Int(tall(c, "open") ?? 0)
        done = Int(tall(c, "done") ?? 0)
        total = Int(tall(c, "total") ?? 0)
        meter = Int(tall(c, "meter") ?? 0)
        meterText = tekst(c, "meterText")
        sub = tekst(c, "sub")
        sharedText = tekst(c, "sharedText")
        order = (c.myk([Double].self, HuskeNokkel("order")) ?? []).map { Int($0) }
        doneIds = (c.myk([Double].self, HuskeNokkel("doneIds")) ?? []).map { Int($0) }
    }
}

struct HuskeGruppe: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var collapsed: Bool
    var lists: [String]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tekst(c, "id") ?? ""
        name = tekst(c, "name") ?? ""
        collapsed = c.myk(Bool.self, HuskeNokkel("collapsed")) ?? false
        lists = c.myk([String].self, HuskeNokkel("lists")) ?? []
    }
}

struct HuskePerson: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var username: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tekst(c, "id") ?? ""
        name = tekst(c, "name") ?? ""
        username = tekst(c, "username")
    }
}

struct HuskeHA: Decodable, Hashable {
    var enabled: Bool?
    var text: String?
}

struct HuskeOversikt: Decodable {
    var today: String
    var me: HuskeMeg?
    var hello: String?
    var smart: [HuskeSmart]
    var views: [String: [HuskeSeksjon]]
    var lists: [HuskeListe]
    var groups: [HuskeGruppe]
    var ungrouped: [String]
    var items: [HuskeOppgave]
    var members: [HuskePerson]
    var defaultList: String?
    var ha: HuskeHA?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        today = tekst(c, "today") ?? OsloDate.today()
        me = c.myk(HuskeMeg.self, HuskeNokkel("me"))
        hello = tekst(c, "hello")
        smart = c.myk([HuskeSmart].self, HuskeNokkel("smart")) ?? []
        views = c.myk([String: [HuskeSeksjon]].self, HuskeNokkel("views")) ?? [:]
        lists = c.myk([HuskeListe].self, HuskeNokkel("lists")) ?? []
        groups = c.myk([HuskeGruppe].self, HuskeNokkel("groups")) ?? []
        ungrouped = c.myk([String].self, HuskeNokkel("ungrouped")) ?? []
        // Én ødelagt oppgave skal ikke ta med seg resten.
        let rå = c.myk([HuskeKanskje<HuskeOppgave>].self, HuskeNokkel("items")) ?? []
        items = rå.compactMap { $0.verdi }
        members = c.myk([HuskePerson].self, HuskeNokkel("members")) ?? []
        defaultList = tekst(c, "defaultList")
        ha = c.myk(HuskeHA.self, HuskeNokkel("ha"))
    }
}

/// Dekoder ett element, eller nil når det ikke lar seg lese.
struct HuskeKanskje<T: Decodable>: Decodable {
    var verdi: T?
    init(from decoder: Decoder) throws {
        verdi = try? T(from: decoder)
    }
}

/* ---------------- Skriv som du snakker (/parse og /add) ---------------- */

struct HuskeBit: Decodable, Hashable, Identifiable {
    var kind: String
    var text: String
    var id: String { kind + ":" + text }
}

struct HuskeTolking: Decodable, Hashable {
    var title: String
    var due: String?
    var time: String?
    var understood: Bool
    var chips: [HuskeBit]
    var editText: String?
    var errors: [String]
    // Resten av tolkingen («Endre med tekst» og «Ny påminnelse» bruker dem). Samme form fra serveren og tolkeren uten nett.
    var rep: String
    var early: String
    var flag: Bool
    var listeId: String?
    /// Hvordan lista ble funnet: tagg (#handle), navn («på handlelista»), aktiv eller standard.
    var listeVia: String?
    var tildeltId: String?
    var place: String?
    var geo: HuskeGeo?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        title = tekst(c, "title") ?? ""
        due = tekst(c, "due")
        time = tekst(c, "time")
        understood = c.myk(Bool.self, HuskeNokkel("understood")) ?? false
        chips = c.myk([HuskeBit].self, HuskeNokkel("chips")) ?? []
        struct Endring: Decodable { var text: String? }
        editText = c.myk(Endring.self, HuskeNokkel("edit"))?.text
        struct Feil: Decodable { var message: String? }
        errors = (c.myk([Feil].self, HuskeNokkel("errors")) ?? []).compactMap { $0.message }
        rep = tekst(c, "rep") ?? "none"
        early = tekst(c, "early") ?? "none"
        flag = c.myk(Bool.self, HuskeNokkel("flag")) ?? false
        struct Liste: Decodable { var id: String?; var via: String? }
        let l = c.myk(Liste.self, HuskeNokkel("list"))
        listeId = l?.id
        listeVia = l?.via
        struct Person: Decodable { var id: String? }
        tildeltId = c.myk(Person.self, HuskeNokkel("assignee"))?.id
        place = tekst(c, "place")
        geo = c.myk(HuskeGeo.self, HuskeNokkel("geo"))
    }
}

struct HuskeToast: Decodable, Hashable {
    var text: String
    var detail: String?
}

struct HuskeLagtTil: Decodable {
    var items: [HuskeOppgave]
    var toast: HuskeToast?
    var edited: Bool?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        items = (c.myk([HuskeKanskje<HuskeOppgave>].self, HuskeNokkel("items")) ?? []).compactMap { $0.verdi }
        edited = c.myk(Bool.self, HuskeNokkel("edited"))
        if let t = c.myk(HuskeToast.self, HuskeNokkel("toast")) {
            toast = t
        } else if let s = tekst(c, "toast") {
            toast = HuskeToast(text: s, detail: nil)
        }
    }
}

/// Svaret fra /snooze og /complete: {item, toast} der toast er tekst.
struct HuskeHandlingSvar: Decodable {
    var toast: String?
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        toast = tekst(c, "toast") ?? c.myk(HuskeToast.self, HuskeNokkel("toast"))?.text
    }
}

/* ---------------- Utsett ---------------- */

struct HuskeUtsettValg: Decodable, Hashable, Identifiable {
    var id: String
    var label: String
    var at: String?
}

struct HuskeUtsettListe: Decodable {
    var options: [HuskeUtsettValg]
    var standard: String?
    var short: [String]?
    enum CodingKeys: String, CodingKey { case options, short, standard = "default" }
}

/* ---------------- Påminnelsene (/plan) og varselet ---------------- */

struct HuskePlanPunkt: Decodable, Hashable {
    var taskId: Int
    var at: String
    var title: String
    var body: String?
    var tag: String?
    var listId: String?
    var snoozeDefault: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        taskId = Int(tall(c, "taskId") ?? 0)
        at = tekst(c, "at") ?? ""
        title = tekst(c, "title") ?? ""
        body = tekst(c, "body")
        tag = tekst(c, "tag")
        listId = tekst(c, "listId")
        struct Utsett: Decodable { var standard: String?; enum CodingKeys: String, CodingKey { case standard = "default" } }
        snoozeDefault = c.myk(Utsett.self, HuskeNokkel("snooze"))?.standard
    }
}

struct HuskePlan: Decodable {
    var items: [HuskePlanPunkt]
}

/// Ett varsel fra køen (GET /api/notify/pending) eller fra /geofences/hit.
struct HuskeVarsel: Decodable, Hashable {
    var id: Int?
    var title: String
    var body: String?
    var tag: String?
    var category: String?
    var taskId: Int?
    var kind: String?
    var snoozeDefault: String?
    var actionToken: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tall(c, "id").map { Int($0) }
        title = tekst(c, "title") ?? "Skjold Huske"
        body = tekst(c, "body")
        tag = tekst(c, "tag")
        category = tekst(c, "category")
        struct Innhold: Decodable {
            var kind: String?
            var taskId: Double?
            var actionToken: String?
            struct Utsett: Decodable { var standard: String?; enum CodingKeys: String, CodingKey { case standard = "default" } }
            var snooze: Utsett?
        }
        let d = c.myk(Innhold.self, HuskeNokkel("data"))
        kind = d?.kind
        taskId = d?.taskId.map { Int($0) }
        actionToken = d?.actionToken
        snoozeDefault = d?.snooze?.standard
    }
}

struct HuskeVarselKo: Decodable {
    var items: [HuskeVarsel]
    var cursor: Int?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        items = (c.myk([HuskeKanskje<HuskeVarsel>].self, HuskeNokkel("items")) ?? []).compactMap { $0.verdi }
        cursor = tall(c, "cursor").map { Int($0) }
    }
}

/* ---------------- Steder og geofencer ---------------- */

struct HuskeSted: Decodable, Hashable, Identifiable {
    var id: String
    var name: String
    var lat: Double
    var lon: Double
    var radius: Double?
    var place: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        id = tekst(c, "id") ?? tall(c, "id").map { String(Int($0)) } ?? UUID().uuidString
        name = tekst(c, "name") ?? ""
        lat = tall(c, "lat") ?? 0
        lon = tall(c, "lon") ?? 0
        radius = tall(c, "radius")
        place = tekst(c, "place")
    }
}

struct HuskeSteder: Decodable {
    var places: [HuskeSted]
}

struct HuskeGeofence: Decodable, Hashable, Identifiable {
    var id: String
    var taskId: Int
    var title: String
    var lat: Double
    var lon: Double
    var radius: Double
    var on: String
    var label: String?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        taskId = Int(tall(c, "taskId") ?? 0)
        id = tekst(c, "id") ?? "t\(taskId)"
        title = tekst(c, "title") ?? ""
        lat = tall(c, "lat") ?? 0
        lon = tall(c, "lon") ?? 0
        radius = tall(c, "radius") ?? 150
        on = tekst(c, "on") ?? "arrive"
        label = tekst(c, "label")
    }
}

struct HuskeGeofenceListe: Decodable {
    var items: [HuskeGeofence]
}

struct HuskeTreffSvar: Decodable {
    var notification: HuskeVarsel?
}

/* ---------------- Innstillinger ---------------- */

struct HuskeInnstillinger: Decodable, Hashable {
    var defaultEarly: String?
    var snoozeDefault: String?
    var allDayTime: String?
    var eveningTime: String?
    var morningTime: String?
    var app: Bool?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: HuskeNokkel.self)
        defaultEarly = tekst(c, "defaultEarly")
        snoozeDefault = tekst(c, "snoozeDefault")
        allDayTime = tekst(c, "allDayTime")
        eveningTime = tekst(c, "eveningTime")
        morningTime = tekst(c, "morningTime")
        struct Kanaler: Decodable { var app: Bool? }
        app = c.myk(Kanaler.self, HuskeNokkel("channels"))?.app
    }
}

/* ---------------- Faste valg (samme id-er som serveren) ---------------- */

struct HuskeValgPunkt: Hashable, Identifiable {
    var id: String
    var navn: String
    init(_ id: String, _ navn: String) {
        self.id = id
        self.navn = navn
    }
}

enum HuskeValg {
    static let gjentakelse: [HuskeValgPunkt] = [
        HuskeValgPunkt("none", "Gjentas ikke"), HuskeValgPunkt("daily", "Hver dag"), HuskeValgPunkt("weekdays", "Hverdager"),
        HuskeValgPunkt("weekly", "Hver uke"), HuskeValgPunkt("biweekly", "Annenhver uke"), HuskeValgPunkt("monthly", "Hver måned"),
        HuskeValgPunkt("yearly", "Hvert år"),
    ]
    static let varsel: [HuskeValgPunkt] = [
        HuskeValgPunkt("none", "Når tiden kommer"), HuskeValgPunkt("5m", "5 min før"), HuskeValgPunkt("15m", "15 min før"),
        HuskeValgPunkt("30m", "30 min før"), HuskeValgPunkt("1h", "1 time før"), HuskeValgPunkt("1d", "1 dag før"),
        HuskeValgPunkt("2d", "2 dager før"), HuskeValgPunkt("1w", "1 uke før"),
    ]
    static let sted: [HuskeValgPunkt] = [
        HuskeValgPunkt("", "Ingen"), HuskeValgPunkt("home", "Når du kommer hjem"), HuskeValgPunkt("leave", "Når du drar hjemmefra"),
        HuskeValgPunkt("work", "Når du kommer til jobben"), HuskeValgPunkt("cabin", "Når du kommer til hytta"),
        HuskeValgPunkt("store", "Når du er ved butikken"),
    ]
    /// Typene et lagret sted kan ha (place i /api/huske/places).
    static let stedType: [HuskeValgPunkt] = [
        HuskeValgPunkt("home", "Hjemme"), HuskeValgPunkt("work", "Jobben"), HuskeValgPunkt("cabin", "Hytta"),
        HuskeValgPunkt("store", "Butikken"), HuskeValgPunkt("", "Annet sted"),
    ]
    /// Standardvalgene for Utsett når serveren ikke har svart ennå (samme id-er som /snooze-options).
    static let utsettReserve: [HuskeValgPunkt] = [
        HuskeValgPunkt("10m", "10 min"), HuskeValgPunkt("1h", "1 time"), HuskeValgPunkt("kveld", "I kveld"), HuskeValgPunkt("morgen", "I morgen"),
    ]

    static func navn(_ liste: [HuskeValgPunkt], _ id: String?) -> String {
        liste.first { $0.id == (id ?? "") }?.navn ?? (liste.first?.navn ?? "")
    }
}
