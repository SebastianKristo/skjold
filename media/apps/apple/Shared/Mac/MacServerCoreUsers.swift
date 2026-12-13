#if os(macOS)
import SwiftUI

// Server › Brukere og deling (web/src/pages/settings/UsersPage.tsx): brukerne på serveren (rolle, nytt passord,
// slett, legg til) og personene serveren er delt med i Skjold Cloud. Profildetaljer (bilde, barn, PIN) ligger under Profiler.

// MARK: - API

/// En bruker i `GET /api/users` (med feltene administrasjonen viser).
struct MSAUser: Decodable, Identifiable, Sendable {
    var id: String
    var username: String
    var displayName: String?
    var isAdmin: Bool
    var avatarUrl: String?
    var avatar: ProfileAvatar?
    var skjoldLinked: Bool
    var source: String?
    var createdAt: String?
    var lastSeenAt: String?
    var isKid: Bool
    var active: Bool?

    enum CodingKeys: String, CodingKey {
        case id, username, displayName, isAdmin, avatarUrl, avatar, skjoldLinked, source, createdAt, lastSeenAt, isKid, active
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (c.optional(.id) as FlexibleID?)?.stringValue ?? UUID().uuidString
        username = c.value(.username, "")
        displayName = c.optional(.displayName)
        isAdmin = c.value(.isAdmin, false)
        avatarUrl = c.optional(.avatarUrl)
        avatar = c.optional(.avatar)
        skjoldLinked = c.value(.skjoldLinked, false)
        source = c.optional(.source)
        createdAt = c.optional(.createdAt)
        lastSeenAt = c.optional(.lastSeenAt)
        isKid = c.value(.isKid, false)
        active = c.optional(.active)
    }

    var name: String { (displayName?.isEmpty == false ? displayName : nil) ?? username }
}

/// En person serveren er delt med i Skjold Cloud (`GET /api/cloud/members`).
struct MSACloudMember: Decodable, Identifiable, Sendable {
    var sub: String
    var name: String?
    var email: String?
    var role: String?
    var addedAt: String?
    var username: String?
    var avatarUrl: String?
    var isAdmin: Bool?
    var active: Bool?

    var id: String { sub }
    var label: String { [name, email, username].compactMap { $0 }.first { !$0.isEmpty } ?? sub }
}

struct MSACloudMembers: Decodable, Sendable {
    var syncedAt: String?
    var error: String?
    var members: [MSACloudMember]?
}

private struct MSANewUserBody: Encodable {
    var username: String
    var password: String
    var isAdmin: Bool
}

extension APIClient {
    func msaUsers() async throws -> [MSAUser] {
        let list: LenientList<MSAUser> = try await get("/api/users")
        return list.values
    }

    func msaPatchUser(_ id: String, _ patch: [String: MacJSON]) async throws {
        try await perform("PATCH", "/api/users/\(APIClient.pathComponent(id))", body: patch)
    }

    func msaCreateUser(username: String, password: String, isAdmin: Bool) async throws {
        try await perform("POST", "/api/users", body: MSANewUserBody(username: username, password: password, isAdmin: isAdmin))
    }

    func msaDeleteUser(_ id: String) async throws {
        try await perform("DELETE", "/api/users/\(APIClient.pathComponent(id))")
    }

    func msaCloudMembers() async throws -> MSACloudMembers {
        try await get("/api/cloud/members")
    }

    func msaCloudSyncMembers() async throws -> MSACloudMembers {
        try await send("POST", "/api/cloud/members/sync")
    }
}

// MARK: - Siden

struct MSAUsersPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var users: [MSAUser]?
    @State private var error: String?
    @State private var adding = false
    @State private var passwordFor: MSAUser?
    @State private var deleting: MSAUser?

    var body: some View {
        MacSettingsPageLayout(page: .brukere) {
            Button { adding = true } label: {
                Label("Legg til bruker", systemImage: "plus")
            }
            .buttonStyle(.webPrimary)
        } content: {
            if let library = forLibrary {
                // «Gi tilgang …» fra «⋮» på et bibliotek i sidepanelet
                MacSettingsGroup {
                    MSANote(text: Text("Alle brukerne på serveren har tilgang til «\(library.name)». Tilgang per bibliotek finnes ikke ennå – barn og andre i husstanden begrenses med aldersgrense under Profiler. Legg til en bruker for å gi noen tilgang.")) {
                        Button("Lukk") { router.settingsQuery = nil }.buttonStyle(.webSmallGhost)
                    }
                }
            }
            if let error, users == nil {
                MSAErrorBox(message: error) { Task { await load() } }
            } else if let users {
                MacSettingsGroup(title: "Brukere", description: "Administratorer kan endre innstillinger, biblioteker og brukere.",
                                 aside: "\(users.count)") {
                    ForEach(users) { user in row(user) }
                }
            } else {
                WebLoader()
            }
            MSACloudMembersSection()
        }
        .task { await load() }
        .onDisappear {
            if router.settingsQuery?.page == .brukere { router.settingsQuery = nil }
        }
        .sheet(isPresented: $adding) {
            MSANewUserSheet(onClose: { adding = false }, onDone: {
                adding = false
                Task { await load() }
            })
            .environment(model)
            .environment(router)
        }
        .sheet(item: $passwordFor) { user in
            MSAPasswordSheet(user: user) { passwordFor = nil }
                .environment(model)
                .environment(router)
        }
        .confirmationDialog(deleting.map { "Slette brukeren «\($0.username)»?" } ?? "",
                            isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { user in
            Button("Slett", role: .destructive) {
                Task { await act("Brukeren er slettet") { try await model.api.msaDeleteUser(user.id) } }
            }
            Button("Avbryt", role: .cancel) {}
        } message: { _ in
            Text("Historikken slettes også.")
        }
    }

    /// Biblioteket «Gi tilgang …» gjelder (`?bibliotek=<id>`).
    private var forLibrary: Library? {
        guard let query = router.settingsQuery, query.page == .brukere,
              let id = query.items.first(where: { $0.name == "bibliotek" })?.value else { return nil }
        return shell.libraries?.first { $0.id == id }
    }

    private func row(_ user: MSAUser) -> some View {
        let isMe = user.id == model.user?.id
        let ring = user.skjoldLinked || user.source == "skjold"
        let detail = "sist sett \(user.lastSeenAt != nil ? MacAgo.text(user.lastSeenAt) : "aldri")"
            + (user.createdAt.map { " · opprettet \(MSAFormat.dateTime($0))" } ?? "")
        return HStack(alignment: .center, spacing: 16) {
            SkjoldRing(on: ring, size: 40) { inner in
                ProfileAvatarView(name: user.name, avatarUrl: user.avatarUrl, avatar: user.avatar, size: inner)
            }
            .help(ring ? "Koblet til en Skjold-konto" : "")
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(user.name).font(.web(WebUI.fsBody, .medium)).lineLimit(1)
                    if isMe { Text("(deg)").font(.web(WebUI.fsBody)).foregroundStyle(WebUI.text3) }
                    if user.skjoldLinked { MSAPill(text: "Skjold", systemImage: "shield", tone: .gold) }
                    if user.active == false { MacAPill(text: "Deaktivert", tone: .red) }
                }
                (Text(user.username).font(.webMono(WebUI.fsSmall)) + Text(" · \(detail)"))
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .textSelection(.enabled)
            }
            Spacer(minLength: 0)
            HStack(spacing: 8) {
                if user.isKid {
                    MacAPill(text: "Barneprofil", tone: .green)
                } else {
                    WebSelect(label: "Rolle for \(user.username)",
                              value: Binding(get: { user.isAdmin ? "admin" : "user" }, set: { role in
                                  guard (role == "admin") != user.isAdmin else { return }
                                  Task {
                                      await act(role == "admin" ? "Er nå administrator" : "Er ikke lenger administrator") {
                                          try await model.api.msaPatchUser(user.id, ["isAdmin": .bool(role == "admin")])
                                      }
                                  }
                              }),
                              options: [("admin", "Administrator"), ("user", "Bruker")],
                              minWidth: 170)
                        .disabled(isMe)
                }
                Button("Nytt passord") { passwordFor = user }.buttonStyle(.webSmallGhost)
                if !isMe {
                    WebIconButton(systemImage: "trash", label: "Slett \(user.username)", size: 32, iconSize: 14) { deleting = user }
                }
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .frame(minHeight: 64)
    }

    private func load() async {
        do {
            users = try await model.api.msaUsers()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func act(_ ok: String, _ work: () async throws -> Void) async {
        do {
            try await work()
            router.show(ok, tone: .success)
            await load()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Deling med Skjold Cloud

struct MSACloudMembersSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var status: MSACloudStatus?
    @State private var members: MSACloudMembers?
    @State private var membersError: String?
    @State private var busy = false

    var body: some View {
        Group {
            if let status {
                if status.paired != true {
                    MacSettingsGroup(title: "Deling med Skjold Cloud") {
                        MacSettingsRow(title: "Del serveren med familie og venner",
                                       detail: "Koble serveren til Skjold Cloud. Personer du deler med, får en bruker her automatisk.") {
                            Button("Koble til Skjold Cloud") { router.go(.settings(.fjerntilgang)) }.buttonStyle(.web)
                        }
                    }
                } else {
                    paired
                }
            }
        }
        .task {
            status = try? await model.api.msaCloudStatus()
            if status?.paired == true { await loadMembers() }
        }
    }

    private var paired: some View {
        MSASection(title: "Deling med Skjold Cloud",
                   description: Text("Del serveren på [hjem.skjold-lab.com/cloud](https://hjem.skjold-lab.com/cloud), så får personene en bruker her automatisk. Fjernes de der, deaktiveres brukeren her.")) {
            Button { Task { await syncNow() } } label: {
                Label(busy ? "Oppdaterer …" : "Oppdater", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.webSmall)
            .disabled(busy)
        } content: {
            if let membersError, members == nil {
                MacSettingsEmpty(title: "Kunne ikke hente medlemmene", message: membersError)
            } else if let members {
                if let error = members.error {
                    MSARow("Feil fra Skjold Cloud", error: error)
                }
                if (members.members ?? []).isEmpty {
                    MacSettingsEmpty(title: members.syncedAt != nil ? "Ingen er delt med serveren ennå" : "Medlemslisten er ikke tilgjengelig ennå")
                } else {
                    ForEach(members.members ?? []) { member in memberRow(member) }
                }
                if let synced = members.syncedAt {
                    MacSettingsRow(title: "Sist synkronisert", detail: MacRelative.text(synced))
                }
            } else {
                MacSettingsEmpty(title: "Laster …")
            }
        }
    }

    private func memberRow(_ member: MSACloudMember) -> some View {
        let active = member.active != false
        let detail = [member.email, member.username.map { "bruker \($0)" }, member.addedAt.flatMap { MacRelative.text($0) }.map { "lagt til \($0)" }]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        let role = member.role ?? "member"
        return MacSettingsMediaRow(leading: {
            ProfileAvatarView(name: member.label, avatarUrl: member.avatarUrl, avatar: nil, size: 36)
        }, title: {
            HStack(spacing: 6) {
                Text(member.label)
                if !active { MacAPill(text: "Deaktivert") }
            }
        }, detail: detail.isEmpty ? nil : detail, control: {
            MacAPill(text: role == "owner" ? "Eier" : role == "admin" ? "Administrator" : "Medlem", tone: role == "owner" ? .gold : .plain)
            if member.isAdmin == true && role == "member" { MacAPill(text: "Admin her") }
        })
        .opacity(active ? 1 : 0.55)
    }

    private func loadMembers() async {
        do {
            members = try await model.api.msaCloudMembers()
            membersError = nil
        } catch is CancellationError {
        } catch {
            membersError = error.localizedDescription
        }
    }

    private func syncNow() async {
        busy = true
        defer { busy = false }
        do {
            members = try await model.api.msaCloudSyncMembers()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Legg til bruker (Sheet på web)

struct MSANewUserSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let onClose: () -> Void
    let onDone: () -> Void
    @State private var username = ""
    @State private var password = ""
    @State private var isAdmin = false
    @State private var busy = false

    private var ok: Bool { !username.trimmingCharacters(in: .whitespaces).isEmpty && password.count >= 4 }

    var body: some View {
        WebDialog("Legg til bruker", width: 460, onClose: onClose) {
            WebFieldGroup(label: "Brukernavn") {
                WebTextField(label: "Brukernavn", text: $username, width: nil)
            }
            WebFieldGroup(label: "Passord", hint: "Minst 4 tegn.") {
                WebTextField(label: "Passord", text: $password, secure: true, width: nil,
                             onSubmit: { if ok { Task { await save() } } })
            }
            MacSettingsGroup {
                MacSettingsRow(title: "Administrator", detail: "Kan endre innstillinger, biblioteker og brukere.") {
                    WebSwitch(isOn: $isAdmin, label: "Administrator")
                }
            }
        } footer: {
            Button("Avbryt", action: onClose).buttonStyle(.web)
            Button("Opprett") { Task { await save() } }
                .buttonStyle(.webPrimary)
                .disabled(busy || !ok)
                .keyboardShortcut(.defaultAction)
        }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        let name = username.trimmingCharacters(in: .whitespaces)
        do {
            try await model.api.msaCreateUser(username: name, password: password, isAdmin: isAdmin)
            router.show("Brukeren «\(name)» er opprettet", tone: .success)
            onDone()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Nytt passord

struct MSAPasswordSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let user: MSAUser
    let onClose: () -> Void
    @State private var password = ""

    var body: some View {
        WebDialog("Nytt passord for \(user.name)", width: 460, onClose: onClose) {
            WebFieldGroup(label: "Nytt passord", hint: "Minst 4 tegn. Brukeren logges ut på alle andre enheter.") {
                WebTextField(label: "Nytt passord", text: $password, secure: true, width: nil,
                             onSubmit: { if password.count >= 4 { Task { await save() } } })
            }
        } footer: {
            Button("Avbryt", action: onClose).buttonStyle(.web)
            Button("Lagre") { Task { await save() } }
                .buttonStyle(.webPrimary)
                .disabled(password.count < 4)
                .keyboardShortcut(.defaultAction)
        }
    }

    private func save() async {
        do {
            try await model.api.msaPatchUser(user.id, ["password": .string(password)])
            router.show("Passordet er endret – andre enheter er logget ut", tone: .success)
            onClose()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}
#endif
