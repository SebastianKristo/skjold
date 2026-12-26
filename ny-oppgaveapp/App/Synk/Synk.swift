import Foundation
import Network
import Observation
import SwiftData

/// Holder oppgavene like på telefonen og serveren. Alt lagres på telefonen først, og endringene venter i en varig kø.
///
/// Appen skriver til oppgavene som før. `fang` sammenligner dem med det serveren sist fikk vite, og legger forskjellen i køen.
/// Derfor kan ingen endring gå tapt om appen lukkes før køen er skrevet: forskjellen er der fortsatt neste gang.
@MainActor
@Observable
final class Synk {
    enum Tilstand: Equatable { case venter, synker, oppdatert, frakoblet, opptatt, utloept, mangler, nektet }

    private(set) var tilstand = Tilstand.venter
    private(set) var ventende = 0
    /// Navnet serveren oppgir for brukeren.
    private(set) var navn = ""

    let lager: ModelContainer
    private let kall: Huskekall
    private let klient: String
    private let bruker: String?
    /// Kalles når oppgavene på telefonen er endret av serveren.
    @ObservationIgnored var endret: () -> Void = {}
    @ObservationIgnored var utloept: () -> Void = {}
    @ObservationIgnored var beskjed: (String) -> Void = { _ in }

    @ObservationIgnored private var poster: [String: Synkpost] = [:]
    @ObservationIgnored private var lokale: [String: Felter] = [:]
    @ObservationIgnored private var ko: [Synkendring] = []
    @ObservationIgnored private var aktiv: Task<Void, Never>?
    @ObservationIgnored private var enTil = false
    @ObservationIgnored private var stoppet = false
    @ObservationIgnored private var forsok = 0
    @ObservationIgnored private var jobber: [Task<Void, Never>] = []
    @ObservationIgnored private var snartJobb: Task<Void, Never>?
    @ObservationIgnored private var igjenJobb: Task<Void, Never>?
    @ObservationIgnored private let nettvakt = NWPathMonitor()

    private var k: ModelContext { lager.mainContext }

    init(lager: ModelContainer, kall: Huskekall, klient: String, bruker: String?) {
        self.lager = lager
        self.kall = kall
        self.klient = klient
        self.bruker = bruker
        lesKo()
    }

    private func lesKo() {
        poster = Dictionary(((try? k.fetch(FetchDescriptor<Synkpost>())) ?? []).map { ($0.nokkel, $0) }, uniquingKeysWith: { a, _ in a })
        ko = (try? k.fetch(FetchDescriptor<Synkendring>(sortBy: [SortDescriptor(\.nr)]))) ?? []
        lokale = [:]
        ventende = ko.count
    }

    private var status: Synktilstand {
        if let s = try? k.fetch(FetchDescriptor<Synktilstand>()).first { return s }
        let s = Synktilstand()
        k.insert(s)
        return s
    }

    private func innboksen() -> Liste? { try? k.fetch(FetchDescriptor<Liste>(predicate: #Predicate { $0.erInnboks })).first }

    private func lagre() throws {
        do { try k.save() } catch {
            k.rollback()
            lesKo()
            throw error
        }
        if ventende != ko.count { ventende = ko.count }
    }

    // MARK: Når det synkes

    func start() {
        jobber.append(Task { [weak self] in
            while !Task.isCancelled {
                await self?.naa()
                try? await Task.sleep(for: .seconds(60))
            }
        })
        jobber.append(Task { [weak self, kall] in
            var pause = 2.0
            while !Task.isCancelled {
                let fra = Date.now
                await kall.sanntid { [weak self] in await self?.snart(.milliseconds(120)) }
                pause = Date.now.timeIntervalSince(fra) > 30 ? 2 : min(300, pause * 2)
                try? await Task.sleep(for: .seconds(pause))
            }
        })
        nettvakt.pathUpdateHandler = { [weak self] vei in
            guard vei.status == .satisfied else { return }
            Task { @MainActor [weak self] in
                guard let self, self.tilstand == .frakoblet else { return }
                self.forsok = 0
                self.snart(.milliseconds(300))
            }
        }
        nettvakt.start(queue: .main)
    }

    /// Stopper for godt. Sene svar forkastes. Køen blir liggende i lageret.
    func stopp() {
        stoppet = true
        nettvakt.cancel()
        jobber.forEach { $0.cancel() }
        snartJobb?.cancel()
        igjenJobb?.cancel()
        aktiv?.cancel()
    }

    func snart(_ om: Duration = .milliseconds(350)) {
        guard !stoppet else { return }
        snartJobb?.cancel()
        snartJobb = Task { [weak self] in
            try? await Task.sleep(for: om)
            guard !Task.isCancelled else { return }
            await self?.naa()
        }
    }

    /// Høyst én runde om gangen, og én som venter.
    func naa() async {
        guard !stoppet, tilstand != .utloept, tilstand != .mangler else { return }
        if let aktiv {
            enTil = true
            await aktiv.value
            return
        }
        igjenJobb?.cancel()
        let jobb = Task {
            repeat {
                self.enTil = false
                await self.runde()
            } while self.enTil && !self.stoppet && self.tilstand == .oppdatert
        }
        aktiv = jobb
        await jobb.value
        aktiv = nil
    }

    /// Etter at brukeren har logget inn på nytt, eller vil prøve igjen.
    func provIgjen() {
        tilstand = .venter
        forsok = 0
        snart(.zero)
    }

    private func runde() async {
        if tilstand != .oppdatert { tilstand = .synker }
        do {
            try fang()
            try await send()
            try await hent()
            // Første gang blir innboksen kjent her, og da kan resten sendes.
            try fang()
            if !ko.isEmpty { try await send() }
            guard !stoppet else { return }
            forsok = 0
            tilstand = .oppdatert
            await hentVedlegg()
        } catch is CancellationError {
        } catch {
            guard !stoppet else { return }
            switch error as? Tjenestefeil {
            case .utloept: tilstand = .utloept; utloept(); return
            case .mangler: tilstand = .mangler; return
            case .nektet: tilstand = .nektet
            // For mange kall på kort tid. Køen beholdes og sendes senere.
            case .status(429, _): tilstand = .opptatt
            default: tilstand = .frakoblet
            }
            forsok += 1
            let vent = tilstand == .nektet ? 300 : tilstand == .opptatt ? Double.random(in: 60...75) : min(300, 2 * pow(2, Double(min(forsok, 8)))) * Double.random(in: 0.8...1.2)
            igjenJobb = Task { [weak self] in
                try? await Task.sleep(for: .seconds(vent))
                guard !Task.isCancelled else { return }
                await self?.naa()
            }
        }
    }

    private func gyldig() throws { if stoppet || Task.isCancelled { throw CancellationError() } }

    // MARK: Fange endringer

    private func lokal(_ p: Synkpost) -> Felter {
        if let f = lokale[p.nokkel] { return f }
        let f = Felter(data: p.lokal)
        lokale[p.nokkel] = f
        return f
    }

    private func settLokal(_ p: Synkpost, _ f: Felter) {
        lokale[p.nokkel] = f
        p.lokal = f.data
    }

    private func leggIKo(_ nokkel: String, _ e: Endring) throws {
        let p = Synkendring(nr: (ko.last?.nr ?? 0) + 1, nokkel: nokkel, data: try JSONEncoder().encode(e))
        k.insert(p)
        ko.append(p)
    }

    private func les(_ e: Synkendring) -> Endring? { try? JSONDecoder().decode(Endring.self, from: e.data) }

    /// Feltene som venter på å bli sendt for en post.
    private func iKo(_ nokkel: String) -> (felt: Felter, slett: Bool, finnes: Bool) {
        var felt: Felter = [:], slett = false, finnes = false
        for e in ko where e.nokkel == nokkel {
            guard let x = les(e) else { continue }
            finnes = true
            slett = x.slett
            if x.slett { felt = [:] } else { felt.merge(x.set ?? [:]) { _, ny in ny } }
        }
        return (felt, slett, finnes)
    }

    /// Legger alt som er endret siden sist, i køen.
    func fang() throws {
        // Før første henting er innboksen på serveren ukjent. Ingenting går tapt av å vente.
        guard !stoppet, let innboks = innboksen(), innboks.fjernId != nil else { return }
        var finnes = Set<String>()

        func endring(_ slag: Slag, _ id: String, _ f: Felter) throws {
            let n = slag.nokkel(id)
            finnes.insert(n)
            guard let p = poster[n] else {
                let p = Synkpost(nokkel: n)
                k.insert(p)
                poster[n] = p
                p.ventet = f.data
                settLokal(p, f)
                try leggIKo(n, Endring(slag: slag, id: id, set: f, opplast: slag == .file))
                return
            }
            if p.borte {
                // Slettet av andre. Brukeren velger om den skal beholdes.
                if p.konflikt != nil { return }
                p.borte = false
                p.ventet = f.data
                settLokal(p, f)
                try leggIKo(n, Endring(slag: slag, id: id, set: f, revive: true))
                return
            }
            let sist = lokal(p)
            guard f != sist else { return }
            var sendt = Felter(data: p.ventet)
            var nye = f.filter { sist[$0.key] != $0.value }
            if p.feil != nil {
                // Prøv også det serveren avviste sist.
                nye = f.filter { sendt[$0.key] != $0.value }
                p.feil = nil
                p.feilfelt = ""
            }
            settLokal(p, f)
            guard !nye.isEmpty else { return }
            let kjent = !p.server.isEmpty || iKo(n).finnes
            var foer: Felter? = kjent ? nye.reduce(into: Felter()) { $0[$1.key] = sendt[$1.key] ?? .tom } : nil
            sendt.merge(nye) { _, ny in ny }
            p.ventet = sendt.data
            if let siste = ko.last, siste.nokkel == n, !siste.forsoekt, var e = les(siste), !e.slett, !e.opplast {
                if var was = e.was {
                    was.merge(foer ?? [:]) { gammel, _ in gammel }
                    e.was = was
                }
                e.set = (e.set ?? [:]).merging(nye) { _, ny in ny }
                siste.data = try JSONEncoder().encode(e)
                return
            }
            if !kjent { nye = f; foer = nil }
            try leggIKo(n, Endring(slag: slag, id: id, base: p.server.isEmpty ? nil : p.rev, set: nye, was: foer))
        }

        let oppgaver = try k.fetch(FetchDescriptor<Oppgave>())
        let levende = oppgaver.filter { $0.slettet == nil && $0.liste?.slettet == nil && !$0.tittel.trimmet.isEmpty }
        for m in try k.fetch(FetchDescriptor<Mappe>()) where m.slettet == nil && !m.navn.trimmet.isEmpty { try endring(.folder, m.fjern, Feltkart.felt(m)) }
        for l in try k.fetch(FetchDescriptor<Liste>()) where l.slettet == nil && !l.navn.trimmet.isEmpty { try endring(.list, l.fjern, Feltkart.felt(l)) }
        for o in levende { try endring(.task, o.fjern, Feltkart.felt(o, innboks: innboks.fjern)) }
        for o in levende {
            for x in o.kommentarer ?? [] where !x.tekst.trimmet.isEmpty { try endring(.comment, x.fjern, Feltkart.felt(x)) }
            for b in o.bilder ?? [] where !b.mangler || poster[Slag.file.nokkel(b.fjern)] != nil { try endring(.file, b.fjern, Feltkart.felt(b)) }
        }
        for s in try k.fetch(FetchDescriptor<Smartliste>()) where !s.navn.trimmet.isEmpty { try endring(.smart, s.fjern, Feltkart.felt(s)) }

        // En oppgave med tom tittel er ikke slettet. Den venter til tittelen er skrevet.
        for o in oppgaver where o.slettet == nil && o.liste?.slettet == nil { finnes.insert(Slag.task.nokkel(o.fjern)) }

        let borte = poster.values.filter { !$0.borte && !finnes.contains($0.nokkel) }
        for slag in Slag.allCases.reversed() {
            for p in borte {
                guard let d = Slag.del(p.nokkel), d.slag == slag else { continue }
                // Serveren tar kommentarer og vedlegg med oppgaven, også når slettingen angres.
                if slag == .comment || slag == .file {
                    guard let t = Felter(data: p.ventet).hent("task").streng, finnes.contains(Slag.task.nokkel(t)) else { continue }
                }
                let bare = ko.filter { $0.nokkel == p.nokkel }
                if p.server.isEmpty, bare.allSatisfy({ !$0.forsoekt }) {
                    // Den kom aldri til serveren.
                    for e in bare { k.delete(e) }
                    ko.removeAll { $0.nokkel == p.nokkel }
                    fjernPost(p)
                    continue
                }
                p.borte = true
                p.konflikt = nil
                p.feil = nil
                try leggIKo(p.nokkel, Endring(slag: slag, id: d.id, base: p.server.isEmpty ? nil : p.rev, slett: true))
            }
        }
        if k.hasChanges { try lagre() }
    }

    private func fjernPost(_ p: Synkpost) {
        poster[p.nokkel] = nil
        lokale[p.nokkel] = nil
        k.delete(p)
    }

    // MARK: Sende

    private func send() async throws {
        var maks = 200
        while let forste = ko.first {
            try gyldig()
            guard let e = les(forste) else {
                k.delete(forste)
                ko.removeFirst()
                continue
            }
            if e.opplast {
                try await lastOpp(forste, e)
                continue
            }
            let bunke = Array(ko.prefix(maks).prefix { les($0)?.opplast == false })
            for b in bunke { b.forsoekt = true }
            try lagre()
            let kropp = Verdi.objekt(["client": .tekst(klient), "ops": .liste(bunke.compactMap { b in les(b)?.op(b.op) })])
            let svar: Sendesvar
            do {
                let data = try await kall.send(Plassholder.synk, metode: "POST", kropp: JSONEncoder().encode(kropp), frist: 30)
                try gyldig()
                guard let s = try? JSONDecoder().decode(Sendesvar.self, from: data) else { throw Tjenestefeil.nett }
                svar = s
            } catch Tjenestefeil.status(let kode, let tekst) where [400, 413, 422].contains(kode) {
                try gyldig()
                // Finn den ene som er feil, så resten av køen ikke stopper.
                if bunke.count > 1 { maks = max(1, bunke.count / 4); continue }
                svar = Sendesvar(results: [.init(op: bunke[0].op, status: "invalid", error: tekst)])
            }
            let kjente = Set(bunke.map(\.op))
            guard svar.results.contains(where: { $0.op.map(kjente.contains) ?? false }) else { throw Tjenestefeil.nett }
            // Ta med det brukeren gjorde mens vi ventet, før serverens verdier skrives inn.
            try fang()
            try behandle(svar.results)
        }
    }

    private func lastOpp(_ p: Synkendring, _ e: Endring) async throws {
        let bilde = try k.fetch(FetchDescriptor<Bilde>()).first { $0.fjern == e.id }
        p.forsoekt = true
        try lagre()
        guard let bilde, !bilde.mangler, let oppgave = e.set?.hent("task").streng else {
            try behandle([.init(op: p.op, status: "invalid", error: "Filen finnes ikke på denne telefonen.")])
            return
        }
        var c = URLComponents()
        c.queryItems = [.init(name: "task", value: oppgave), .init(name: "name", value: e.set?.hent("name").streng ?? "Vedlegg")]
        let sok = (c.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B")
        do {
            struct Svar: Decodable { var item: Felter }
            let data = try await kall.send(Plassholder.filer + e.id + "?" + sok, metode: "PUT", kropp: bilde.data, type: "application/octet-stream", frist: 120)
            try gyldig()
            guard let s = try? JSONDecoder().decode(Svar.self, from: data) else { throw Tjenestefeil.nett }
            try fang()
            try behandle([.init(op: p.op, status: "ok", item: s.item)])
        } catch Tjenestefeil.status(let kode, let tekst) where (400..<500).contains(kode) && ![408, 429].contains(kode) {
            try gyldig()
            try behandle([.init(op: p.op, status: "invalid", error: tekst)])
        } catch Tjenestefeil.mangler {
            // 404 betyr her at oppgaven er borte, ikke at synken mangler.
            try gyldig()
            try behandle([.init(op: p.op, status: "invalid", error: "Oppgaven finnes ikke lenger på serveren.")])
        }
    }

    private func behandle(_ resultater: [Sendesvar.Resultat]) throws {
        var kart = try Kart(k)
        for r in resultater {
            guard let i = ko.firstIndex(where: { $0.op == r.op }), let e = les(ko[i]) else { continue }
            let nokkel = ko[i].nokkel
            k.delete(ko[i])
            ko.remove(at: i)
            guard let p = poster[nokkel] else { continue }
            switch r.status {
            case "ok":
                if e.slett {
                    p.server = Data()
                } else if let item = r.item { taImot(item, &kart) }
            case "conflict":
                let felt = (r.fields ?? [:]).filter { n, v in
                    // Plasseringen, og etiketter i en annen rekkefølge, er ikke noe å spørre om.
                    !["pos", "doneAt"].contains(n) && !(n == "tags" && Set(v.mine.rekke.compactMap(\.streng)) == Set(v.theirs.rekke.compactMap(\.streng)))
                }
                if let item = r.item { taImot(item, &kart) }
                if !felt.isEmpty {
                    var alle = konflikter(p)
                    alle.merge(felt) { _, ny in ny }
                    p.konflikt = try JSONEncoder().encode(alle)
                }
            case "changed":
                p.borte = false
                if let item = r.item { taImot(item, &kart) }
                beskjed("«\(r.item?.hent("title").streng ?? r.item?.hent("name").streng ?? "Posten")» ble ikke slettet, fordi den er endret et annet sted.")
            case "gone":
                if e.slett { p.server = Data(); break }
                if [.task, .list].contains(e.slag), kart.finnes(nokkel) {
                    p.borte = true
                    p.konflikt = Data("{}".utf8)
                } else {
                    kart.slett(nokkel, k)
                    fjernPost(p)
                }
            default:
                if e.slett {
                    // Hent alt på nytt, så posten kommer tilbake hvis den fortsatt finnes.
                    fjernPost(p)
                    status.rev = 0
                } else {
                    p.feil = r.error ?? "Serveren godtok ikke endringen."
                    let felt = Set(p.feilfelt.split(separator: ",").map(String.init)).union((e.set ?? [:]).keys)
                    p.feilfelt = felt.sorted().joined(separator: ",")
                    let venter = iKo(nokkel).felt
                    p.ventet = Felter(data: p.server).merging(venter) { _, ny in ny }.data
                }
            }
        }
        try lagre()
        endret()
    }

    // MARK: Hente

    private func hent() async throws {
        let siden = status.rev
        var fra = siden, sider: [Synksvar] = []
        repeat {
            let data = try await kall.send(Plassholder.synk + "?since=\(fra)&limit=500")
            try gyldig()
            guard let s = try? JSONDecoder().decode(Synksvar.self, from: data) else { throw Tjenestefeil.nett }
            // En annen bruker betyr at økten er byttet. Da blandes ingenting.
            if let bruker, let u = s.user, u.id != bruker { throw Tjenestefeil.utloept }
            sider.append(s)
            if s.rev == fra { break }
            fra = s.rev
        } while sider.last?.more == true
        guard let siste = sider.last else { return }
        try fang()
        try motta(sider, rev: siste.rev, full: sider.contains { $0.full == true })
    }

    private func motta(_ sider: [Synksvar], rev: Int, full: Bool) throws {
        let siste = sider[sider.count - 1]
        if let n = siste.user?.name, navn != n { navn = n }
        let tilstand = status
        if let id = siste.inbox {
            let innboks = Lager.innboks(i: k)
            if innboks.fjernId != id { innboks.fjernId = id }
        }
        var kart = try Kart(k)
        // Den siste utgaven av hver post gjelder.
        var nyeste: [String: Felter] = [:]
        for f in sider.flatMap(\.items) {
            if let s = f.hent("kind").streng.flatMap(Slag.init(rawValue:)), let id = f.hent("id").streng { nyeste[s.nokkel(id)] = f }
        }
        for slag in Slag.allCases {
            for (n, f) in nyeste where Slag.del(n)?.slag == slag { taImot(f, &kart) }
        }

        var borte = sider.flatMap { $0.gone ?? [] }.compactMap { g in Slag(rawValue: g.kind).map { $0.nokkel(g.id) } }.filter { nyeste[$0] == nil }
        if full { borte += poster.values.filter { !$0.server.isEmpty && !$0.borte && nyeste[$0.nokkel] == nil }.map(\.nokkel) }
        if let lister = siste.lists {
            let har = Set(lister)
            borte += poster.values.filter { p in
                guard let d = Slag.del(p.nokkel), d.slag == .list, !p.server.isEmpty, !p.borte else { return false }
                return !har.contains(d.id) && nyeste[p.nokkel] == nil
            }.map(\.nokkel)
        }
        for slag in Slag.allCases.reversed() where slag != .list {
            for n in Set(borte) where Slag.del(n)?.slag == slag { fjernLokalt(n, &kart) }
        }
        for n in Set(borte) where Slag.del(n)?.slag == .list {
            guard let l = kart.lister[Slag.del(n)?.id ?? ""], !l.erInnboks else { continue }
            // Oppgavene som er igjen, er ikke lenger våre. De som venter på å bli sendt, beholdes.
            for o in l.oppgaver ?? [] { fjernLokalt(Slag.task.nokkel(o.fjern), &kart) }
            k.processPendingChanges()
            if (l.oppgaver ?? []).allSatisfy(\.isDeleted) { fjernLokalt(n, &kart) }
        }
        if tilstand.rev != rev { tilstand.rev = rev }
        tilstand.sist = .now
        try lagre()
        endret()
    }

    /// Fjerner en post som ikke lenger finnes på serveren, hvis ikke telefonen har endringer som ikke er sendt.
    private func fjernLokalt(_ n: String, _ kart: inout Kart) {
        // Det brukeren selv har slettet, ligger til appen starter på nytt, så det kan angres.
        guard let p = poster[n], !p.borte else { return }
        if p.feil != nil || iKo(n).finnes { return }
        if p.konflikt != nil, kart.finnes(n) {
            p.borte = true
            p.konflikt = Data("{}".utf8)
            return
        }
        kart.slett(n, k)
        fjernPost(p)
    }

    /// Skriver en post fra serveren inn, uten å røre felt som venter i køen eller som serveren har avvist.
    private func taImot(_ f: Felter, _ kart: inout Kart) {
        guard let slag = f.hent("kind").streng.flatMap(Slag.init(rawValue:)), let id = f.hent("id").streng else { return }
        let n = slag.nokkel(id), venter = iKo(n)
        let p = poster[n] ?? {
            let p = Synkpost(nokkel: n)
            k.insert(p)
            poster[n] = p
            return p
        }()
        p.rev = f.hent("rev").heltall ?? p.rev
        p.server = f.data
        p.ventet = f.merging(venter.felt) { _, ny in ny }.data
        if venter.slett { return }
        p.borte = false
        let vern = Set(venter.felt.keys).union(p.feilfelt.split(separator: ",").map(String.init))
        settLokal(p, kart.bruk(f, slag, id, vern: vern, k))
        // En konflikt er løst når begge sider er like.
        let igjen = konflikter(p).filter { f.hent($0.key) != $0.value.mine }
        if p.konflikt != nil { p.konflikt = igjen.isEmpty ? nil : try? JSONEncoder().encode(igjen) }
    }

    private func hentVedlegg() async {
        let mangler = ((try? k.fetch(FetchDescriptor<Bilde>(predicate: #Predicate { $0.mangler }))) ?? []).map(\.fjern)
        for id in mangler.prefix(40) {
            guard !stoppet, let data = try? await kall.send(Plassholder.filer + id, frist: 60), !stoppet else { return }
            guard let b = try? k.fetch(FetchDescriptor<Bilde>()).first(where: { $0.fjern == id }) else { continue }
            b.data = data
            b.stoerrelse = data.count
            b.mangler = false
            guard (try? lagre()) != nil else { return }
            endret()
        }
    }

    // MARK: Det brukeren må ta stilling til

    private func konflikter(_ p: Synkpost) -> [String: Sendesvar.Konflikt] {
        p.konflikt.flatMap { try? JSONDecoder().decode([String: Sendesvar.Konflikt].self, from: $0) } ?? [:]
    }

    enum Sak: Equatable {
        case konflikt([String: Sendesvar.Konflikt])
        case slettetAvAndre
        case avvist(String)
    }

    /// Leses på nytt når synken har endret noe.
    func sak(_ slag: Slag, _ id: String) -> Sak? {
        _ = ventende
        guard let p = poster[slag.nokkel(id)] else { return nil }
        if p.borte && p.konflikt != nil { return .slettetAvAndre }
        if let f = p.feil { return .avvist(f) }
        let alle = konflikter(p)
        return alle.isEmpty ? nil : .konflikt(alle)
    }

    var saker: [String] { poster.values.filter { $0.konflikt != nil || $0.feil != nil }.map(\.nokkel).sorted() }

    /// Bruker verdien fra telefonen i stedet for serverens.
    func brukMin(_ slag: Slag, _ id: String) throws {
        guard let p = poster[slag.nokkel(id)] else { return }
        let mine = konflikter(p).mapValues(\.mine)
        p.konflikt = nil
        var kart = try Kart(k)
        kart.sett(mine, slag, id, k)
        try fang()
        try lagre()
        endret()
        snart(.zero)
    }

    func brukServerens(_ slag: Slag, _ id: String) throws {
        poster[slag.nokkel(id)]?.konflikt = nil
        try lagre()
        endret()
    }

    /// Beholder en post som er slettet av andre.
    func behold(_ slag: Slag, _ id: String) throws {
        guard let p = poster[slag.nokkel(id)] else { return }
        p.konflikt = nil
        // Kommer listen også tilbake? Oppgaver i en slettet liste havner i innboksen.
        try fang()
        try lagre()
        snart(.zero)
    }

    func slettOgsaaHer(_ slag: Slag, _ id: String) throws {
        let n = slag.nokkel(id)
        guard let p = poster[n] else { return }
        var kart = try Kart(k)
        kart.slett(n, k)
        fjernPost(p)
        try lagre()
        endret()
    }

    /// Prøver det serveren avviste, en gang til.
    func provAvvistIgjen(_ slag: Slag, _ id: String) throws {
        guard let p = poster[slag.nokkel(id)], p.feil != nil else { return }
        // En tom «sist sett» gjør at alt som avviker fra serveren, sendes på nytt.
        settLokal(p, [:])
        try fang()
        try lagre()
        snart(.zero)
    }

    // MARK: Oppgaver fra gjestemodus

    /// Sann når serveren har bekreftet posten, og ingenting venter eller er avvist.
    func erBekreftet(_ slag: Slag, _ id: String) -> Bool {
        let n = slag.nokkel(id)
        guard let p = poster[n] else { return false }
        return !p.server.isEmpty && p.feil == nil && !iKo(n).finnes
    }
}

/// Oppslag på ID-ene serveren bruker.
@MainActor
struct Kart {
    var mapper: [String: Mappe], lister: [String: Liste], oppgaver: [String: Oppgave]
    var kommentarer: [String: Kommentar], bilder: [String: Bilde], smarte: [String: Smartliste]
    let innboks: Liste?

    init(_ k: ModelContext) throws {
        func alle<T: PersistentModel>(_ t: T.Type, _ id: (T) -> String) throws -> [String: T] {
            Dictionary(try k.fetch(FetchDescriptor<T>()).map { (id($0), $0) }, uniquingKeysWith: { a, _ in a })
        }
        mapper = try alle(Mappe.self) { $0.fjern }
        lister = try alle(Liste.self) { $0.fjern }
        oppgaver = try alle(Oppgave.self) { $0.fjern }
        kommentarer = try alle(Kommentar.self) { $0.fjern }
        bilder = try alle(Bilde.self) { $0.fjern }
        smarte = try alle(Smartliste.self) { $0.fjern }
        innboks = lister.values.first { $0.erInnboks }
    }

    func finnes(_ nokkel: String) -> Bool {
        guard let d = Slag.del(nokkel) else { return false }
        return switch d.slag {
        case .folder: mapper[d.id] != nil
        case .list: lister[d.id] != nil
        case .task: oppgaver[d.id] != nil
        case .comment: kommentarer[d.id] != nil
        case .file: bilder[d.id] != nil
        case .smart: smarte[d.id] != nil
        }
    }

    mutating func slett(_ nokkel: String, _ k: ModelContext) {
        guard let d = Slag.del(nokkel) else { return }
        switch d.slag {
        case .folder: if let m = mapper.removeValue(forKey: d.id) { for l in m.lister ?? [] { l.mappe = nil }; k.delete(m) }
        case .list: if let l = lister.removeValue(forKey: d.id) { k.delete(l) }
        case .task: if let o = oppgaver.removeValue(forKey: d.id) { k.delete(o) }
        case .comment: if let x = kommentarer.removeValue(forKey: d.id) { x.oppgave = nil; k.delete(x) }
        case .file: if let b = bilder.removeValue(forKey: d.id) { b.oppgave = nil; k.delete(b) }
        case .smart: if let s = smarte.removeValue(forKey: d.id) { k.delete(s) }
        }
    }

    /// Skriver feltene som er ulike, og gir tilbake posten slik telefonen nå ser den.
    mutating func bruk(_ f: Felter, _ slag: Slag, _ id: String, vern: Set<String>, _ k: ModelContext) -> Felter {
        lag(slag, id, k)
        let naa = felt(slag, id) ?? [:]
        // Innboksen heter det samme på telefonen uansett hva serveren kaller den.
        let gyldige = slag == .list && lister[id]?.erInnboks == true ? ["sections"] : slag.felt
        let velg = gyldige.filter { !vern.contains($0) && f[$0] != nil && f[$0] != naa[$0] }
        skriv(f, velg, slag, id, k)
        return felt(slag, id) ?? [:]
    }

    mutating func sett(_ f: Felter, _ slag: Slag, _ id: String, _ k: ModelContext) {
        guard finnes(slag.nokkel(id)), var alt = felt(slag, id) else { return }
        alt.merge(f) { _, ny in ny }
        skriv(alt, Set(f.keys), slag, id, k)
    }

    private func skriv(_ f: Felter, _ velg: Set<String>, _ slag: Slag, _ id: String, _ k: ModelContext) {
        switch slag {
        case .folder: if let x = mapper[id] { x.slettet = nil; Feltkart.bruk(f, velg, paa: x) }
        case .list: if let x = lister[id] { x.slettet = nil; Feltkart.bruk(f, velg, paa: x, mapper: mapper, i: k) }
        case .task: if let x = oppgaver[id] { x.slettet = nil; Feltkart.bruk(f, velg, paa: x, lister: lister, innboks: innboks, i: k) }
        case .comment: if let x = kommentarer[id] { Feltkart.bruk(f, velg, paa: x, oppgaver: oppgaver) }
        case .file: if let x = bilder[id] { Feltkart.bruk(f, velg, paa: x, oppgaver: oppgaver) }
        case .smart: if let x = smarte[id] { Feltkart.bruk(f, velg, paa: x) }
        }
    }

    private mutating func lag(_ slag: Slag, _ id: String, _ k: ModelContext) {
        guard !finnes(slag.nokkel(id)) else { return }
        let lokal = FjernID.lokal(id)
        switch slag {
        case .folder:
            let x = Mappe(navn: ""); x.id = lokal; x.fjernId = id; k.insert(x); mapper[id] = x
        case .list:
            let x = Liste(navn: "", ikon: "list.bullet"); x.id = lokal; x.fjernId = id; k.insert(x); lister[id] = x
        case .task:
            let x = Oppgave(tittel: ""); x.id = lokal; x.fjernId = id; k.insert(x); oppgaver[id] = x
        case .comment:
            let x = Kommentar(id: lokal, tekst: ""); x.fjernId = id; k.insert(x); kommentarer[id] = x
        case .file:
            let x = Bilde(id: lokal, data: Data(), rekkefoelge: Date.now.timeIntervalSince1970); x.fjernId = id; x.mangler = true; k.insert(x); bilder[id] = x
        case .smart:
            let x = Smartliste(navn: "", regler: SmartRegler()); x.id = lokal; x.fjernId = id; k.insert(x); smarte[id] = x
        }
    }

    private func felt(_ slag: Slag, _ id: String) -> Felter? {
        switch slag {
        case .folder: mapper[id].map(Feltkart.felt)
        case .list: lister[id].map(Feltkart.felt)
        case .task: oppgaver[id].map { Feltkart.felt($0, innboks: innboks?.fjern ?? "inbox") }
        case .comment: kommentarer[id].map(Feltkart.felt)
        case .file: bilder[id].map(Feltkart.felt)
        case .smart: smarte[id].map(Feltkart.felt)
        }
    }
}
