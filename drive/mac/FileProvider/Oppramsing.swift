import DriveElement
import DriveKjerne
import FileProvider
import Foundation

enum Anker {
    static func lag(_ cursor: Int64) -> NSFileProviderSyncAnchor {
        NSFileProviderSyncAnchor(rawValue: Data(String(cursor).utf8))
    }

    static func cursor(_ a: NSFileProviderSyncAnchor) -> Int64? {
        Int64(String(decoding: a.rawValue, as: UTF8.self))
    }
}

/// Innholdet i én mappe (`GET /api/files`). Endringer i mappa kommer gjennom arbeidssettet, så her er det ingen.
final class Mappeoppramser: NSObject, NSFileProviderEnumerator {
    let ext: FileProviderExtension
    let mappe: NSFileProviderItemIdentifier

    init(_ ext: FileProviderExtension, mappe: NSFileProviderItemIdentifier) {
        self.ext = ext
        self.mappe = mappe
        super.init()
    }

    func invalidate() {}

    func enumerateItems(for observer: NSFileProviderEnumerationObserver, startingAt page: NSFileProviderPage) {
        Task {
            do {
                let api = try ext.klient()
                let sid = Identifikator.server(mappe)
                let liste: Liste
                if let sti = Stiid.sti(sid) {
                    liste = try await api.liste(sti: sti)
                } else {
                    liste = try await api.liste(id: sid)
                }
                let elementer = ext.tilstand.endre { (k: inout Katalog, _: inout Int64?) -> [DriveItem] in
                    if let f = liste.folder, !f.erRot, Stiid.sti(sid) == nil { k.husk(f) }
                    for e in liste.entries { k.husk(e) }
                    let mappeId = sid
                    return liste.entries.map { DriveItem($0, forelderId: Stiid.sti(mappeId) == nil ? mappeId : k.forelder(for: $0)) }
                }
                observer.didEnumerate(elementer)
                observer.finishEnumerating(upTo: nil)
            } catch {
                observer.finishEnumeratingWithError(Finderfeil.fra(error))
            }
        }
    }

    func enumerateChanges(for observer: NSFileProviderChangeObserver, from anchor: NSFileProviderSyncAnchor) {
        observer.finishEnumeratingChanges(upTo: anchor, moreComing: false)
    }

    func currentSyncAnchor(completionHandler: @escaping (NSFileProviderSyncAnchor?) -> Void) {
        completionHandler(ext.tilstand.cursor.map(Anker.lag))
    }
}

/// Arbeidssettet: hele treet første gang (`/api/changes?cursor=0`), deretter bare endringene siden forrige cursor.
/// Systemet bruker det til å holde alt i Finder oppdatert, også filer som ikke er lastet ned.
final class Arbeidssett: NSObject, NSFileProviderEnumerator {
    let ext: FileProviderExtension

    init(_ ext: FileProviderExtension) {
        self.ext = ext
        super.init()
    }

    func invalidate() {}

    func enumerateItems(for observer: NSFileProviderEnumerationObserver, startingAt page: NSFileProviderPage) {
        Task {
            do {
                let api = try ext.klient()
                let svar = try await api.endringer(cursor: 0, grense: 5000)
                let elementer = ext.tilstand.endre { (k: inout Katalog, c: inout Int64?) -> [DriveItem] in
                    let plan = Endringsplan.lag(svar.changes, katalog: &k)
                    c = svar.cursor
                    return plan.oppdatert.map { DriveItem($0, katalog: k) }
                }
                var i = 0
                while i < elementer.count {
                    observer.didEnumerate(Array(elementer[i..<min(i + 500, elementer.count)]))
                    i += 500
                }
                observer.finishEnumerating(upTo: nil)
            } catch {
                observer.finishEnumeratingWithError(Finderfeil.fra(error))
            }
        }
    }

    func enumerateChanges(for observer: NSFileProviderChangeObserver, from anchor: NSFileProviderSyncAnchor) {
        Task {
            guard let fra = Anker.cursor(anchor) else {
                observer.finishEnumeratingWithError(NSFileProviderError(.syncAnchorExpired))
                return
            }
            do {
                let api = try ext.klient()
                let svar = try await api.endringer(cursor: fra)
                // Serveren kjente ikke cursoren (f.eks. gjenopprettet database): Finder må ramse opp alt på nytt.
                if svar.reset {
                    observer.finishEnumeratingWithError(NSFileProviderError(.syncAnchorExpired))
                    return
                }
                let (oppdatert, slettet) = ext.tilstand.endre { (k: inout Katalog, c: inout Int64?) -> ([DriveItem], [NSFileProviderItemIdentifier]) in
                    let plan = Endringsplan.lag(svar.changes, katalog: &k)
                    c = svar.cursor
                    return (plan.oppdatert.map { DriveItem($0, katalog: k) }, plan.slettet.map(Identifikator.finder))
                }
                if !oppdatert.isEmpty { observer.didUpdate(oppdatert) }
                if !slettet.isEmpty { observer.didDeleteItems(withIdentifiers: slettet) }
                observer.finishEnumeratingChanges(upTo: Anker.lag(svar.cursor), moreComing: svar.more)
            } catch {
                observer.finishEnumeratingWithError(Finderfeil.fra(error))
            }
        }
    }

    func currentSyncAnchor(completionHandler: @escaping (NSFileProviderSyncAnchor?) -> Void) {
        if let c = ext.tilstand.cursor {
            completionHandler(Anker.lag(c))
            return
        }
        Task {
            let c = try? await ext.klient().gjeldendeCursor()
            if let c { ext.tilstand.endre { (_: inout Katalog, cur: inout Int64?) -> Void in cur = c } }
            completionHandler(c.map(Anker.lag))
        }
    }
}
