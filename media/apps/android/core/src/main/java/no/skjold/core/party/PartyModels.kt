package no.skjold.core.party

import kotlinx.serialization.Serializable
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.ProfileAvatar

// «Se sammen» (docs/API.md › Se sammen): rom, koder og den delte tidslinjen.

object PartyMode {
    /** «Verten velger»: verten velger og styrer avspillingen. */
    const val HOST = "host"
    /** «Alle stemmer»: alle foreslår og stemmer, og alle kan styre avspillingen. */
    const val VOTE = "vote"
}

@Serializable
data class PartyItem(
    val id: String,
    val type: String = ItemType.MOVIE,
    val title: String = "",
    val year: Int? = null,
    val showId: String? = null,
    val showTitle: String? = null,
    val seasonNumber: Int? = null,
    val episodeNumber: Int? = null,
    /** Sekunder. */
    val runtime: Double? = null,
    val posterUrl: String? = null,
    val backdropUrl: String? = null,
    val thumbUrl: String? = null,
) {
    /** Serietittelen for episoder, ellers tittelen. */
    val displayTitle: String get() = if (type == ItemType.EPISODE) showTitle ?: title else title

    /** Som et vanlig kort, så bildehjelperne kan brukes. */
    fun toSummary() = ItemSummary(
        id = id, type = type, title = title, year = year, posterUrl = posterUrl, backdropUrl = backdropUrl, thumbUrl = thumbUrl,
        runtime = runtime, showId = showId, showTitle = showTitle, seasonNumber = seasonNumber, episodeNumber = episodeNumber,
    )
}

@Serializable
data class PartyMember(
    val id: String,
    val name: String = "",
    val avatarUrl: String? = null,
    val avatar: ProfileAvatar? = null,
    val isHost: Boolean = false,
    val online: Boolean = true,
)

@Serializable
data class PartyPlayback(
    val playing: Boolean = false,
    /** Sekunder, riktig ved servertid [at] (ms). */
    val position: Double = 0.0,
    val at: Long = 0,
    val rate: Double = 1.0,
    /** Øker ved hver endring. */
    val seq: Long = 0,
    val by: String? = null,
    /** start | play | pause | seek | sync | item */
    val action: String? = null,
)

@Serializable
data class PartySuggestion(
    val item: PartyItem,
    val by: String = "",
    val votes: List<String> = emptyList(),
    val mine: Boolean = false,
)

@Serializable
data class PartyRoom(
    val code: String,
    val mode: String = PartyMode.HOST,
    val hostId: String = "",
    /** Min bruker-ID. */
    val you: String = "",
    val isHost: Boolean = false,
    /** Får spille av, pause og spole. */
    val canControl: Boolean = false,
    val createdAt: String? = null,
    val members: List<PartyMember> = emptyList(),
    val item: PartyItem? = null,
    val started: Boolean = false,
    val playback: PartyPlayback = PartyPlayback(),
    val suggestions: List<PartySuggestion> = emptyList(),
    /** Stemmer som starter et forslag. */
    val majority: Int = 2,
    /** Servertid (ms). */
    val serverTime: Long = 0,
) {
    val isVote: Boolean get() = mode == PartyMode.VOTE
    val host: PartyMember? get() = members.firstOrNull { it.isHost }
}

@Serializable
data class PartyCreateRequest(val mode: String, val itemId: String? = null)

@Serializable
data class PartyItemRequest(val itemId: String?)

@Serializable
data class PartyStartRequest(val position: Double? = null)

@Serializable
data class PartyPlaybackRequest(val action: String, val position: Double, val playing: Boolean? = null)

@Serializable
data class PartyHostRequest(val userId: String)

@Serializable
data class PartyHeartbeat(val serverTime: Long = 0)

@Serializable
data class PartyOk(val ok: Boolean = true)

/** Koder: 8 tegn uten 0/O og 1/I/L. Serveren godtar små bokstaver, mellomrom og bindestrek. */
object PartyCode {
    const val LENGTH = 8
    const val ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

    /** «abcd-1234 » → «ABCD1234» (bare tegn fra alfabetet, høyst 8). */
    fun clean(input: String): String = input.uppercase().filter { it in ALPHABET }.take(LENGTH)

    fun isValid(code: String): Boolean = code.length == LENGTH && code.all { it in ALPHABET }

    /** «ABCD1234» → «ABCD 1234». */
    fun display(code: String): String = if (code.length == LENGTH) code.substring(0, 4) + " " + code.substring(4) else code

    /** En invitasjonslenke (`…/se-sammen/ABCD1234`, `skjold://party?code=…`) eller koden alene. */
    fun extract(text: String): String? {
        val trimmed = text.trim()
        val fromQuery = Regex("[?&]code=([^&#\\s]+)").find(trimmed)?.groupValues?.get(1)
        if (fromQuery != null) clean(fromQuery).takeIf(::isValid)?.let { return it }
        val last = trimmed.split('/', '?', '#').lastOrNull { it.isNotBlank() }.orEmpty()
        clean(last).takeIf { last.length >= LENGTH && isValid(it) }?.let { return it }
        return clean(trimmed).takeIf(::isValid)
    }

    /** Invitasjonen på nettet: `<server>/se-sammen/<kode>`. */
    fun inviteUrl(serverUrl: String?, code: String): String {
        val base = serverUrl?.trimEnd('/') ?: "https://media.eksempel.no"
        return "$base/se-sammen/$code"
    }
}
