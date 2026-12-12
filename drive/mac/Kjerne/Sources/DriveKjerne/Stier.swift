import Foundation

/// Stier på serveren: relative til brukerens rot, starter med `/` (`/Dokumenter/rapport.pdf`).
public enum Stier {
    /// Siste del av stien. `/` gir tom tekst.
    public static func navn(_ sti: String) -> String {
        guard let i = sti.lastIndex(of: "/") else { return sti }
        return String(sti[sti.index(after: i)...])
    }

    /// Mappa stien ligger i. `/a` gir `/`, `/a/b` gir `/a`.
    public static func forelder(_ sti: String) -> String {
        guard let i = sti.lastIndex(of: "/"), i != sti.startIndex else { return "/" }
        return String(sti[..<i])
    }

    public static func sammen(_ mappe: String, _ navn: String) -> String {
        mappe == "/" || mappe.isEmpty ? "/\(navn)" : "\(mappe)/\(navn)"
    }

    /// Sant når `sti` er `mappe` selv eller ligger under den.
    public static func erUnder(_ sti: String, _ mappe: String) -> Bool {
        if mappe == "/" { return true }
        return sti == mappe || sti.hasPrefix(mappe + "/")
    }

    /// Bytter ut `fra` med `til` først i `sti` (når en mappe er flyttet).
    public static func flyttet(_ sti: String, fra: String, til: String) -> String {
        if sti == fra { return til }
        guard sti.hasPrefix(fra + "/") else { return sti }
        return til + sti.dropFirst(fra.count)
    }
}

/// Serveradressen slik brukeren skrev den → en adresse vi kan bruke. Samme regler som synkprogrammet (Rust).
public func normaliserAdresse(_ adresse: String) -> String {
    var a = adresse.trimmingCharacters(in: .whitespacesAndNewlines)
    while a.hasSuffix("/") { a.removeLast() }
    if a.hasPrefix("http://") || a.hasPrefix("https://") { return a }
    if a.hasPrefix("localhost") || a.hasPrefix("127.") || a.hasPrefix("192.168.") || a.hasPrefix("10.") {
        return "http://\(a)"
    }
    return "https://\(a)"
}

/// Filer som aldri sendes til serveren: systemfiler, låsefiler og midlertidige filer (samme liste som synkprogrammet).
public enum Ignorer {
    public static func navn(_ navn: String) -> Bool {
        if navn.isEmpty || navn == "." || navn == ".." { return true }
        let lav = navn.lowercased()
        let system: Set<String> = [".ds_store", "thumbs.db", "ehthumbs.db", "desktop.ini", ".localized", "icon\r",
                                   ".spotlight-v100", ".trashes", ".fseventsd", "$recycle.bin"]
        if system.contains(lav) { return true }
        // Office-låsefiler (~$rapport.docx), LibreOffice (.~lock.rapport.odt#) og AppleDouble (._rapport.pdf).
        if navn.hasPrefix("~$") || navn.hasPrefix(".~lock.") || navn.hasPrefix("._") { return true }
        for ending in [".tmp", ".temp", ".part", ".crdownload", ".download", ".swp", ".swx"] where lav.hasSuffix(ending) {
            return true
        }
        // Vim og Emacs: filnavn~ og #filnavn#.
        if navn.hasSuffix("~") || (navn.count > 1 && navn.hasPrefix("#") && navn.hasSuffix("#")) { return true }
        return false
    }
}

/// Prosentkoding for spørrestrenger: alt utenom A–Z, a–z, 0–9 og `-._~` kodes (også `+`, `&` og `/`).
public func prosentkod(_ s: String) -> String {
    var ut = ""
    for b in s.utf8 {
        switch b {
        case UInt8(ascii: "A")...UInt8(ascii: "Z"), UInt8(ascii: "a")...UInt8(ascii: "z"), UInt8(ascii: "0")...UInt8(ascii: "9"),
             UInt8(ascii: "-"), UInt8(ascii: "."), UInt8(ascii: "_"), UInt8(ascii: "~"):
            ut.append(Character(UnicodeScalar(b)))
        default:
            ut += String(format: "%%%02X", b)
        }
    }
    return ut
}
