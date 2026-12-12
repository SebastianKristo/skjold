import DriveKjerne
import FileProvider
import Foundation
import UniformTypeIdentifiers

/// Id-ene Finder bruker ↔ id-ene på serveren. Rotmappa er `root` på serveren og `.rootContainer` i Finder.
public enum Identifikator {
    public static func finder(_ serverId: String) -> NSFileProviderItemIdentifier {
        serverId == rotId || serverId.isEmpty ? .rootContainer : NSFileProviderItemIdentifier(serverId)
    }

    public static func server(_ id: NSFileProviderItemIdentifier) -> String {
        id == .rootContainer ? rotId : id.rawValue
    }
}

/// En fil eller mappe i Skjold Drive slik Finder ser den.
public final class DriveItem: NSObject, NSFileProviderItem {
    public let entry: Entry
    private let forelder: NSFileProviderItemIdentifier

    /// `forelderId` er serverens id for mappa (`root`, en id eller `sti:/…`); se `Katalog.forelder(for:)`.
    public init(_ entry: Entry, forelderId: String) {
        self.entry = entry
        self.forelder = entry.erRot ? .rootContainer : Identifikator.finder(forelderId)
        super.init()
    }

    public convenience init(_ entry: Entry, katalog: Katalog) {
        self.init(entry, forelderId: katalog.forelder(for: entry))
    }

    /// Rotmappa («Skjold Drive» i Finder).
    public static func rot(_ entry: Entry? = nil) -> DriveItem {
        DriveItem(entry ?? Entry(id: rotId, name: Felles.domeneNavn, path: "/", type: "folder"), forelderId: rotId)
    }

    public var itemIdentifier: NSFileProviderItemIdentifier {
        entry.erRot ? .rootContainer : Identifikator.finder(entry.id)
    }

    public var parentItemIdentifier: NSFileProviderItemIdentifier { forelder }

    public var filename: String {
        if entry.erRot { return Felles.domeneNavn }
        return entry.name.isEmpty ? Stier.navn(entry.path) : entry.name
    }

    public var contentType: UTType {
        if entry.erMappe { return .folder }
        let ext = (filename as NSString).pathExtension
        if !ext.isEmpty, let t = UTType(filenameExtension: ext) { return t }
        if let m = entry.mime, let t = UTType(mimeType: m) { return t }
        return .data
    }

    public var documentSize: NSNumber? {
        entry.erMappe ? nil : NSNumber(value: entry.size)
    }

    public var contentModificationDate: Date? {
        entry.mtime > 0 ? Dato.dato(ms: entry.mtime) : nil
    }

    public var creationDate: Date? {
        (entry.createdAt ?? 0) > 0 ? Dato.dato(ms: entry.createdAt!) : contentModificationDate
    }

    /// Innholdsversjonen er etagen (sha256 av innholdet), så Finder bare laster ned på nytt når innholdet er endret.
    /// Metadataversjonen tar med navn, mappe og tid.
    public var itemVersion: NSFileProviderItemVersion {
        let innhold = entry.erMappe ? Data("mappe".utf8) : Data(entry.etag.utf8)
        let meta = Data("\(filename)|\(forelder.rawValue)|\(entry.mtime)|\(entry.etag)".utf8)
        return NSFileProviderItemVersion(contentVersion: innhold, metadataVersion: meta)
    }

    public var capabilities: NSFileProviderItemCapabilities {
        if entry.erRot { return [.allowsReading, .allowsAddingSubItems, .allowsContentEnumerating] }
        var c: NSFileProviderItemCapabilities = [.allowsReading, .allowsRenaming, .allowsReparenting, .allowsDeleting]
        if entry.erMappe {
            c.formUnion([.allowsAddingSubItems, .allowsContentEnumerating])
        } else {
            c.formUnion([.allowsWriting, .allowsEvicting])
        }
        return c
    }

    public var isShared: Bool { entry.shared || entry.eier != nil }

    public override var description: String {
        "DriveItem(\(entry.id) \(entry.path))"
    }
}

/// Feil fra API-et → feil Finder forstår.
public enum Finderfeil {
    public static func fra(_ feil: Error) -> Error {
        if feil is CancellationError { return CocoaError(.userCancelled) }
        guard let a = feil as? ApiFeil else { return feil }
        switch a {
        case .uautorisert: return NSFileProviderError(.notAuthenticated)
        case .ikkeFunnet: return NSFileProviderError(.noSuchItem)
        case .finnes: return NSFileProviderError(.filenameCollision)
        case .fullt: return NSFileProviderError(.insufficientQuota)
        case .nett: return NSFileProviderError(.serverUnreachable)
        case .konflikt: return NSFileProviderError(.cannotSynchronize)
        case .status(let s, _) where s >= 500 || s == 429: return NSFileProviderError(.serverUnreachable)
        default: return NSError(domain: NSCocoaErrorDomain, code: NSFileWriteUnknownError,
                                userInfo: [NSLocalizedDescriptionKey: a.localizedDescription])
        }
    }
}
