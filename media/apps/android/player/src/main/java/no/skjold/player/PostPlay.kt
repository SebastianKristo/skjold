package no.skjold.player

import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.util.formatRuntime

/**
 * «Etter avspilling» på telefon og nettbrett (som Apple, `PostPlayView.swift`): når det er ca. 10 sekunder igjen av
 * episoden (eller filen er ferdig) tar en helside over spilleren. Videoen står på pause bak.
 *
 * [countdown]: sekunder igjen til neste episode starter av seg selv; null = ingen nedtelling (brukeren må trykke).
 */
data class PostPlayContent(
    val justPlayed: ItemSummary,
    val next: ItemSummary?,
    val nextOverview: String?,
    val countdown: Int?,
    val onDeck: List<ItemSummary>,
)

/** Tekstene på helsiden og i spillekøen (samme som Apple). */
object PostPlayText {
    /** «S3 • E1» for episoder, året for filmer. */
    fun code(item: ItemSummary): String {
        val parts = listOfNotNull(item.seasonNumber?.let { "S$it" }, item.episodeNumber?.let { "E$it" })
        if (parts.isNotEmpty()) return parts.joinToString(" • ")
        return item.year?.toString().orEmpty()
    }

    /** «S1 • E1 • Serie • 24 min» (episoder) eller «2019 • 1 t 52 min» (filmer). */
    fun onDeckLine(item: ItemSummary): String {
        val parts = mutableListOf<String>()
        if (item.type == ItemType.EPISODE) {
            item.seasonNumber?.let { parts += "S$it" }
            item.episodeNumber?.let { parts += "E$it" }
            item.showTitle?.takeIf { it.isNotEmpty() }?.let { parts += it }
        } else {
            item.year?.let { parts += it.toString() }
        }
        formatRuntime(item.runtime)?.let { parts += it }
        return parts.joinToString(" • ")
    }

    /** «Neste • 4» / «Neste» */
    fun nextHeader(countdown: Int?): String = countdown?.let { "Neste • $it" } ?: "Neste"

    /** «S3 • E1 • Serienavn» (kortene i spillekøen) */
    fun queueLine(item: ItemSummary): String =
        listOfNotNull(item.seasonNumber?.let { "S$it" }, item.episodeNumber?.let { "E$it" }, item.showTitle).joinToString(" • ")
}
