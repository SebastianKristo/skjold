package no.skjold.core.party

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import no.skjold.core.SkjoldGraph
import no.skjold.core.model.ItemType

/**
 * Rommet denne enheten er med i (ett om gangen, som en fane på nettet). Strømmen holdes åpen mens du blar videre,
 * så du blir i rommet etter at avspilleren er lukket – til «Forlat rommet», rommet avsluttes eller du blir fjernet.
 */
class PartyManager internal constructor(private val graph: SkjoldGraph) {
    private val api get() = graph.api
    private val _active = MutableStateFlow<PartySession?>(null)
    val active: StateFlow<PartySession?> = _active.asStateFlow()

    init {
        // Logget ut / byttet profil: rommet hører til den forrige brukeren.
        graph.appScope.launch {
            graph.session.state.map { it.token }.distinctUntilChanged().collect { token ->
                val s = _active.value
                if (s != null && token == null) drop(s, null)
            }
        }
    }

    /** Rommet med denne koden hvis vi allerede er med i det. */
    fun session(code: String): PartySession? = _active.value?.takeIf { it.code == code }

    /** Rom jeg er med i på serveren (for «Du er med i rommet …»). */
    suspend fun mine(): List<PartyRoom> = runCatching { api.parties() }.getOrDefault(emptyList())

    /** Åpner et nytt rom (eventuelt med en tittel) og gjør det til enhetens rom. */
    suspend fun create(mode: String, itemId: String? = null): PartySession =
        enter(api.createParty(PartyCreateRequest(mode, itemId)))

    /** Blir med (eller er allerede med) og gjør rommet til enhetens rom. */
    suspend fun join(code: String): PartySession {
        val clean = PartyCode.clean(code)
        session(clean)?.let { s ->
            if (s.state.value.closed == null && s.state.value.error == null) {
                runCatching { s.apply(api.joinParty(clean)) }
                return s
            }
        }
        return enter(api.joinParty(clean))
    }

    private fun enter(room: PartyRoom): PartySession {
        val current = _active.value
        if (current != null && current.code == room.code && current.state.value.closed == null && current.state.value.error == null) {
            current.apply(room)
            return current
        }
        if (current != null) {
            // Ett rom om gangen: forlat det forrige.
            current.stop()
            graph.appScope.launch { runCatching { api.leaveParty(current.code) } }
        }
        val session = PartySession(room.code, graph, graph.appScope) { gone -> if (_active.value === gone) _active.value = null }
        session.apply(room)
        _active.value = session
        session.start()
        return session
    }

    /** «Forlat rommet». */
    suspend fun leave(session: PartySession) {
        runCatching { api.leaveParty(session.code) }
        drop(session, "Du har forlatt rommet")
    }

    /** «Avslutt for alle» (bare verten). Kaster feilen videre så skjermen kan vise den. */
    suspend fun end(session: PartySession) {
        api.endParty(session.code)
        drop(session, "Verten avsluttet visningen")
    }

    private fun drop(session: PartySession, reason: String?) {
        session.stop(reason ?: "Du er ikke lenger med i rommet")
        if (_active.value === session) _active.value = null
    }

    /**
     * «Se sammen» med [itemId] fra en detaljside: er du vert, vises den i rommet ditt; i et «Alle stemmer»-rom foreslås
     * den; ellers åpnes et nytt rom («Verten velger»).
     */
    suspend fun watchTogether(itemId: String, type: String): PartySession {
        val target = playableFor(itemId, type) ?: throw IllegalStateException("Fant ingen episode å se")
        val current = _active.value
        val room = current?.state?.value?.room
        return when {
            current != null && room != null && room.isVote -> current.also { it.suggest(target) }
            current != null && room != null && room.isHost -> current.also { it.setItem(target) }
            else -> create(PartyMode.HOST, target)
        }
    }

    /** Film eller episode å se for et kort: serier og sesonger bruker neste episode. */
    suspend fun playableFor(id: String, type: String): String? {
        if (type == ItemType.MOVIE || type == ItemType.EPISODE) return id
        val detail = api.item(id)
        detail.nextUp?.let { return it.id }
        val children = api.children(id)
        return children.firstOrNull { it.type == ItemType.EPISODE }?.id
            ?: children.firstOrNull()?.let { season -> api.children(season.id).firstOrNull { it.type == ItemType.EPISODE }?.id }
    }

    /** Adressen venner kan åpne (nettadressen utenfra når serveren har en). */
    fun inviteUrl(code: String): String {
        val s = graph.session.current
        return PartyCode.inviteUrl(s.remoteUrl ?: s.serverUrl, code)
    }
}
