import Foundation

/// Hvilken id som ligger på hvilken sti, for alt Finder kjenner. Trengs fordi `delete`-linjer fra eldre servere
/// bare har stien, og fordi bolig-mapper (lånt fra en annen bruker) har en `parent_id` som ikke finnes i vårt tre.
public struct Katalog: Codable, Equatable, Sendable {
    private var stiTilId: [String: String] = [:]
    private var idTilSti: [String: String] = [:]

    public init() {}

    public var antall: Int { idTilSti.count }

    public func id(for sti: String) -> String? {
        sti == "/" ? rotId : stiTilId[sti]
    }

    public func sti(for id: String) -> String? {
        id == rotId ? "/" : idTilSti[id]
    }

    /// Husk at `id` ligger på `sti` (glemmer det som lå der før, begge veier).
    public mutating func sett(id: String, sti: String) {
        guard !id.isEmpty, id != rotId, sti != "/" else { return }
        if let gammel = idTilSti[id], gammel != sti, stiTilId[gammel] == id { stiTilId[gammel] = nil }
        if let annen = stiTilId[sti], annen != id { idTilSti[annen] = nil }
        idTilSti[id] = sti
        stiTilId[sti] = id
    }

    public mutating func husk(_ e: Entry) {
        sett(id: e.id, sti: e.path)
    }

    /// En mappe er flyttet: alt under `fra` flyttes til `til`.
    public mutating func flytt(fra: String, til: String) {
        guard fra != til, fra != "/" else { return }
        let berort = stiTilId.filter { Stier.erUnder($0.key, fra) }
        for (sti, _) in berort { stiTilId[sti] = nil }
        for (sti, id) in berort {
            let ny = Stier.flyttet(sti, fra: fra, til: til)
            idTilSti[id] = ny
            stiTilId[ny] = id
        }
    }

    /// Glemmer stien og alt under den. Gir id-ene som ble glemt.
    @discardableResult
    public mutating func fjern(sti: String) -> [String] {
        guard sti != "/" else { return [] }
        let berort = stiTilId.filter { Stier.erUnder($0.key, sti) }
        for (s, id) in berort {
            stiTilId[s] = nil
            idTilSti[id] = nil
        }
        return berort.sorted { $0.key < $1.key }.map(\.value)
    }

    /// Glemmer id-en og alt under den. Gir id-ene som ble glemt (også `id` selv).
    @discardableResult
    public mutating func fjern(id: String) -> [String] {
        guard let sti = idTilSti[id] else { return [id] }
        var ut = fjern(sti: sti)
        if !ut.contains(id) { ut.insert(id, at: 0) }
        return ut
    }

    /// Mappa en fil ligger i, som id: stien først (det er den som stemmer for bolig-mapper), så `parent_id`.
    /// Ukjent mappe blir `sti:<sti>`, som utvidelsen slår opp med stien.
    public func forelder(for e: Entry) -> String {
        let mappe = Stier.forelder(e.path)
        if mappe == "/" { return rotId }
        if let id = stiTilId[mappe] { return id }
        if let p = e.parentId, !p.isEmpty, e.eier == nil { return p }
        return Stiid.lag(mappe)
    }
}

/// Id for en mappe vi bare kjenner stien til (`sti:/Bolig`).
public enum Stiid {
    public static let prefiks = "sti:"

    public static func lag(_ sti: String) -> String { prefiks + sti }

    public static func sti(_ id: String) -> String? {
        id.hasPrefix(prefiks) ? String(id.dropFirst(prefiks.count)) : nil
    }
}

/// Det Finder skal få vite etter en runde med `GET /api/changes`.
public struct Endringsplan: Equatable, Sendable {
    /// Filer og mapper som er nye eller endret, i rekkefølgen de kom (mapper før det som ligger i dem).
    public var oppdatert: [Entry] = []
    /// Id-er som er borte.
    public var slettet: [String] = []

    public init(oppdatert: [Entry] = [], slettet: [String] = []) {
        self.oppdatert = oppdatert
        self.slettet = slettet
    }

    /// Går gjennom endringene i rekkefølge og holder katalogen oppdatert underveis.
    /// - `upsert` og `move` med `entry`: filen er ny, endret eller flyttet. Flyttes en mappe, flyttes alt under den i
    ///   katalogen (Finder flytter innholdet selv, siden id-ene er de samme).
    /// - `delete`: id-en (fra `file_id`, ellers katalogen) og alt under den er borte.
    /// - Linjer uten `entry` (filen er borte senere) hopper vi over; en senere `delete` tar seg av dem.
    public static func lag(_ endringer: [Endring], katalog: inout Katalog) -> Endringsplan {
        var oppdatert: [String: Entry] = [:]
        var rekkefolge: [String] = []
        var slettet: [String] = []
        var slettetSett = Set<String>()

        func oppdater(_ e: Entry) {
            guard !e.id.isEmpty, !e.erRot else { return }
            katalog.husk(e)
            if oppdatert[e.id] == nil { rekkefolge.append(e.id) }
            oppdatert[e.id] = e
            if slettetSett.remove(e.id) != nil { slettet.removeAll { $0 == e.id } }
        }

        func slett(_ id: String) {
            if oppdatert.removeValue(forKey: id) != nil { rekkefolge.removeAll { $0 == id } }
            if slettetSett.insert(id).inserted { slettet.append(id) }
        }

        for c in endringer {
            switch c.op {
            case "move":
                if let fra = c.fromPath { katalog.flytt(fra: fra, til: c.path) }
                if let e = c.entry { oppdater(e) }
            case "delete":
                // Med file_id stoler vi på id-en (stien kan være tatt av en ny fil). Uten den: stien.
                let borte: [String]
                if let id = c.fileId, !id.isEmpty {
                    borte = katalog.fjern(id: id)
                } else {
                    borte = katalog.fjern(sti: c.path)
                }
                for id in borte where id != rotId { slett(id) }
            default:
                if let e = c.entry { oppdater(e) }
            }
        }
        return Endringsplan(oppdatert: rekkefolge.compactMap { oppdatert[$0] }, slettet: slettet)
    }
}
