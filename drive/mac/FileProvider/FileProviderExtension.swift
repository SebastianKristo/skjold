import DriveElement
import DriveKjerne
import FileProvider
import Foundation
import os
import UniformTypeIdentifiers

let logg = Logger(subsystem: "no.kristo.skjold.drive.mac", category: "fileprovider")

/// File Provider-utvidelsen: gjør Skjold Drive til en plassering i Finder (under «Steder», som iCloud Drive).
///
/// - Filene er plassholdere til de åpnes (`fetchContents`), og kan fjernes lokalt med «Fjern nedlasting».
/// - Lagring fra et program blir `modifyItem` med nytt innhold → opplasting med `If-Match` (etagen vi bygde på).
///   Er filen endret på serveren i mellomtiden, lagrer serveren vår versjon som konfliktkopi
///   («navn (konflikt fra <Mac> <dato>)»), og Finder får serverens versjon tilbake.
/// - Endringer fra serveren kommer gjennom arbeidssettet (`Arbeidssett`, `GET /api/changes`). Appen venter på dem
///   (`/api/changes/wait`) og vekker oss med `signalEnumerator(for: .workingSet)`.
final class FileProviderExtension: NSObject, NSFileProviderReplicatedExtension, NSFileProviderThumbnailing {
    let domain: NSFileProviderDomain
    let tilstand = Synktilstand()

    required init(domain: NSFileProviderDomain) {
        self.domain = domain
        super.init()
        // Ny konto eller annen server enn sist: glem katalogen og cursoren.
        let server = Kontolager.les()?.server
        if tilstand.server != server { tilstand.nullstill(server: server) }
    }

    func invalidate() {}

    var manager: NSFileProviderManager? { NSFileProviderManager(for: domain) }

    func klient() throws -> DriveApi {
        guard let a = Kontolager.api() else { throw NSFileProviderError(.notAuthenticated) }
        return a
    }

    /// Ber systemet hente endringene (f.eks. en konfliktkopi serveren nettopp laget).
    func vekkArbeidssettet() {
        manager?.signalEnumerator(for: .workingSet) { _ in }
    }

    func element(_ e: Entry) -> DriveItem {
        if e.erRot { return DriveItem.rot() }
        let k = tilstand.endre { (k: inout Katalog, _: inout Int64?) -> Katalog in
            k.husk(e)
            return k
        }
        return DriveItem(e, katalog: k)
    }

    /// Slår opp en fil eller mappe på serveren. Mapper vi bare kjenner stien til (`sti:/Bolig`) lages om de mangler.
    func hent(_ id: NSFileProviderItemIdentifier, _ api: DriveApi) async throws -> DriveItem {
        if id == .rootContainer { return DriveItem.rot() }
        let sid = Identifikator.server(id)
        if let sti = Stiid.sti(sid) {
            let e = (try? await api.info(sti: sti))
            let mappe = Entry(id: sid, name: Stier.navn(sti), path: sti, type: "folder", mtime: e?.mtime ?? 0, etag: e?.etag ?? "")
            return DriveItem(mappe, katalog: tilstand.katalog)
        }
        return element(try await api.info(id: sid))
    }

    // MARK: Oppslag og nedlasting

    func item(for identifier: NSFileProviderItemIdentifier, request: NSFileProviderRequest,
              completionHandler: @escaping (NSFileProviderItem?, Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: 1)
        Task {
            do {
                completionHandler(try await hent(identifier, try klient()), nil)
            } catch {
                completionHandler(nil, Finderfeil.fra(error))
            }
            p.completedUnitCount = 1
        }
        return p
    }

    func fetchContents(for itemIdentifier: NSFileProviderItemIdentifier, version requestedVersion: NSFileProviderItemVersion?,
                       request: NSFileProviderRequest,
                       completionHandler: @escaping (URL?, NSFileProviderItem?, Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: 1)
        Task {
            do {
                let api = try klient()
                let id = Identifikator.server(itemIdentifier)
                let mappe = try manager?.temporaryDirectoryURL() ?? FileManager.default.temporaryDirectory
                let fil = mappe.appendingPathComponent("skjold-\(UUID().uuidString)")
                try await api.lastNed(id: id, til: fil)
                // Metadata etter nedlastingen, så versjonen vi oppgir aldri er nyere enn innholdet.
                let element = element(try await api.info(id: id))
                completionHandler(fil, element, nil)
            } catch {
                logg.error("Nedlasting feilet: \(error.localizedDescription, privacy: .public)")
                completionHandler(nil, nil, Finderfeil.fra(error))
            }
            p.completedUnitCount = 1
        }
        return p
    }

    // MARK: Endringer fra Finder og programmene

    func createItem(basedOn itemTemplate: NSFileProviderItem, fields: NSFileProviderItemFields, contents url: URL?,
                    options: NSFileProviderCreateItemOptions = [], request: NSFileProviderRequest,
                    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: 1)
        let navn = itemTemplate.filename
        // Systemfiler, låsefiler og midlertidige filer blir bare liggende på Macen.
        if Ignorer.navn(navn) {
            completionHandler(nil, [], false, NSFileProviderError(.excludedFromSync))
            return p
        }
        Task {
            do {
                let api = try klient()
                let mal = Mal.lag(forelder: Identifikator.server(itemTemplate.parentItemIdentifier), navn: navn)
                let e: Entry
                if itemTemplate.contentType == UTType.folder {
                    e = try await api.lagMappe(mal)
                } else if itemTemplate.contentType == UTType.symbolicLink {
                    throw NSError(domain: NSCocoaErrorDomain, code: NSFeatureUnsupportedError,
                                  userInfo: [NSLocalizedDescriptionKey: "Skjold Drive kan ikke lagre snarveier (symlenker)."])
                } else {
                    let fil = try url ?? tomFil()
                    let mtime = Dato.ms(itemTemplate.contentModificationDate.flatMap { $0 } ?? Date())
                    do {
                        e = try await api.lastOpp(fil: fil, til: mal, mtime: mtime, nyFil: true)
                    } catch ApiFeil.konflikt {
                        // Navnet er tatt på serveren (laget et annet sted samtidig): lagre som konfliktkopi.
                        e = try await api.lastOpp(fil: fil, til: mal, mtime: mtime, ifMatch: "\"ny\"", konfliktkopi: true)
                        vekkArbeidssettet()
                    }
                }
                completionHandler(element(e), [], false, nil)
            } catch {
                logg.error("Kunne ikke lage \(navn, privacy: .private): \(error.localizedDescription, privacy: .public)")
                completionHandler(nil, [], false, Finderfeil.fra(error))
            }
            p.completedUnitCount = 1
        }
        return p
    }

    func modifyItem(_ item: NSFileProviderItem, baseVersion version: NSFileProviderItemVersion,
                    changedFields: NSFileProviderItemFields, contents newContents: URL?,
                    options: NSFileProviderModifyItemOptions = [], request: NSFileProviderRequest,
                    completionHandler: @escaping (NSFileProviderItem?, NSFileProviderItemFields, Bool, Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: 1)
        Task {
            do {
                let api = try klient()
                let id = Identifikator.server(item.itemIdentifier)
                let mal = Mal.lag(forelder: Identifikator.server(item.parentItemIdentifier), navn: item.filename)
                var e: Entry?
                var hentInnhold = false

                if changedFields.contains(.filename) || changedFields.contains(.parentItemIdentifier) {
                    e = try await api.flytt(id: id, til: mal)
                }

                if changedFields.contains(.contents), let fil = newContents {
                    let grunnlag = String(decoding: version.contentVersion, as: UTF8.self)
                    let mtime = Dato.ms(item.contentModificationDate.flatMap { $0 } ?? Date())
                    do {
                        let ny = try await api.lastOpp(fil: fil, til: mal, mtime: mtime, ifMatch: grunnlag, konfliktkopi: true)
                        if ny.id == id {
                            e = ny
                        } else {
                            // Konflikt: vår versjon ligger nå som kopi ved siden av. Finder får serverens versjon.
                            logg.notice("Konflikt: lagret som kopi")
                            e = try await api.info(id: id)
                            hentInnhold = true
                            vekkArbeidssettet()
                        }
                    } catch ApiFeil.konflikt {
                        // Filen er slettet på serveren mens den var åpen her: lagre innholdet som en ny fil.
                        _ = try await api.lastOpp(fil: fil, til: mal, mtime: mtime)
                        vekkArbeidssettet()
                        throw NSFileProviderError(.noSuchItem)
                    }
                }

                let ut: DriveItem
                if let e {
                    ut = element(e)
                } else {
                    ut = try await hent(item.itemIdentifier, api)
                }
                completionHandler(ut, [], hentInnhold, nil)
            } catch {
                logg.error("Endring feilet: \(error.localizedDescription, privacy: .public)")
                completionHandler(nil, [], false, Finderfeil.fra(error))
            }
            p.completedUnitCount = 1
        }
        return p
    }

    func deleteItem(identifier: NSFileProviderItemIdentifier, baseVersion version: NSFileProviderItemVersion,
                    options: NSFileProviderDeleteItemOptions = [], request: NSFileProviderRequest,
                    completionHandler: @escaping (Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: 1)
        Task {
            do {
                let id = Identifikator.server(identifier)
                // Til serverens papirkurv (kan hentes tilbake i Skjold Drive på nett).
                if Stiid.sti(id) == nil { try await klient().slett(id: id) }
                tilstand.endre { (k: inout Katalog, _: inout Int64?) -> Void in _ = k.fjern(id: id) }
                completionHandler(nil)
            } catch {
                completionHandler(Finderfeil.fra(error))
            }
            p.completedUnitCount = 1
        }
        return p
    }

    // MARK: Oppramsing

    func enumerator(for containerItemIdentifier: NSFileProviderItemIdentifier,
                    request: NSFileProviderRequest) throws -> NSFileProviderEnumerator {
        if containerItemIdentifier == .workingSet { return Arbeidssett(self) }
        if containerItemIdentifier == .trashContainer { throw NSFileProviderError(.noSuchItem) }
        return Mappeoppramser(self, mappe: containerItemIdentifier)
    }

    // MARK: Miniatyrer

    func fetchThumbnails(for itemIdentifiers: [NSFileProviderItemIdentifier], requestedSize size: CGSize,
                         perThumbnailCompletionHandler: @escaping (NSFileProviderItemIdentifier, Data?, Error?) -> Void,
                         completionHandler: @escaping (Error?) -> Void) -> Progress {
        let p = Progress(totalUnitCount: Int64(itemIdentifiers.count))
        Task {
            guard let api = try? klient() else {
                completionHandler(NSFileProviderError(.notAuthenticated))
                return
            }
            let storrelse = Int(max(size.width, size.height))
            for id in itemIdentifiers {
                if p.isCancelled { break }
                do {
                    let data = try await api.miniatyr(id: Identifikator.server(id), storrelse: storrelse)
                    perThumbnailCompletionHandler(id, data, nil)
                } catch {
                    perThumbnailCompletionHandler(id, nil, nil)
                }
                p.completedUnitCount += 1
            }
            completionHandler(nil)
        }
        return p
    }

    func tomFil() throws -> URL {
        let u = (try manager?.temporaryDirectoryURL() ?? FileManager.default.temporaryDirectory)
            .appendingPathComponent("skjold-tom-\(UUID().uuidString)")
        try Data().write(to: u)
        return u
    }
}
