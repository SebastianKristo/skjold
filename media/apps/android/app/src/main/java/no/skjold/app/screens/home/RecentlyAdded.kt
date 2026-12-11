package no.skjold.app.screens.home

import no.skjold.core.Skjold
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery
import java.time.Instant
import java.time.OffsetDateTime

/** Ett kort i «Nylig lagt til i Serier»: en episode («S2 • E8») eller en hel sesong («Sesong 3»). */
data class RecentEntry(val item: ItemSummary, val line1: String?)

/**
 * «Nylig lagt til i Serier» som i iOS-appen (RecentlyAdded.shows): de nyeste episodene, samlet per sesong. Episoder i
 * samme sesong som ble lagt til innen et døgn fra hverandre blir ett sesongkort («Sesong 3», med antallet usette i
 * hjørnet); en enkelt episode blir et episodekort («S2 • E8»).
 */
object RecentlyAdded {
    suspend fun shows(limit: Int = 150): List<RecentEntry> {
        val page = Skjold.graph.repo.items(ItemsQuery(types = listOf(ItemType.EPISODE), sort = "added", order = "desc", limit = limit))
        return group(page.items)
    }

    fun group(episodes: List<ItemSummary>): List<RecentEntry> {
        class Batch(val episodes: MutableList<ItemSummary>, var oldest: Long?)
        val batches = mutableListOf<Batch>()
        val open = HashMap<String, Int>()
        for (episode in episodes) {
            val key = episode.seasonId ?: episode.showId ?: episode.id
            val added = millis(episode.addedAt)
            val index = open[key]
            val oldest = index?.let { batches[it].oldest }
            if (index != null && oldest != null && added != null && oldest - added < 86_400_000L) {
                batches[index].episodes.add(episode)
                batches[index].oldest = added
            } else {
                open[key] = batches.size
                batches.add(Batch(mutableListOf(episode), added))
            }
        }
        return batches.mapNotNull { batch ->
            val first = batch.episodes.firstOrNull() ?: return@mapNotNull null
            if (batch.episodes.size == 1 || first.seasonId == null) {
                val s = first.seasonNumber
                val e = first.episodeNumber
                val end = first.episodeEnd
                val code = if (s != null && e != null) {
                    if (end != null && end > e) "S$s • E$e–$end" else "S$s • E$e"
                } else null
                RecentEntry(first, code)
            } else {
                val unplayed = batch.episodes.count { !it.userData.played }
                val season = first.copy(
                    id = first.seasonId ?: first.id,
                    type = ItemType.SEASON,
                    title = first.showTitle ?: first.title,
                    episodeNumber = null,
                    episodeEnd = null,
                    unplayedCount = unplayed,
                    userData = first.userData.copy(played = unplayed == 0, position = 0.0, progress = 0.0),
                )
                RecentEntry(season, first.seasonNumber?.let { "Sesong $it" })
            }
        }
    }

    private fun millis(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(iso).toInstant().toEpochMilli() }.getOrNull()
    }
}
