package no.skjold.player

import no.skjold.core.model.ItemType

/**
 * Tittelen i spilleren er lenker (eierens ønske 2.12.2026): serienavnet (eller filmnavnet) åpner serien (filmen),
 * «S3» åpner sesongen, og «E9» og episodenavnet åpner episoden. Samme regel som web (web/src/player/titleLinks.ts) og Apple-appene.
 *
 * [label] er teksten som vises, [itemId] siden som åpnes (null når vi ikke vet hvor den er) og [target] hva siden er
 * («serien Doc») – TalkBack sier «Åpne serien Doc», og «Gå til»-panelet på TV viser «Serien Doc».
 */
data class TitleLink(val label: String, val itemId: String?, val target: String) {
    val accessibilityLabel: String get() = "Åpne $target"
    val menuTitle: String get() = target.replaceFirstChar { it.uppercaseChar() }
}

data class TitleLinks(val title: TitleLink, val season: TitleLink?, val episode: TitleLink?) {
    /** Delene som kan åpnes, i rekkefølgen de står. */
    val all: List<TitleLink> get() = listOfNotNull(title, season, episode).filter { it.itemId != null }
}

/** Lenkene i tittelfeltet. Filmer (og alt som ikke er episoder) har bare navnet. Null før avspillingen er lastet. */
fun PlayerUiState.titleLinks(): TitleLinks? {
    val id = itemId ?: return null
    if (itemType != ItemType.EPISODE) {
        val name = itemTitle.ifBlank { title }.ifBlank { return null }
        val target = if (itemType == ItemType.MOVIE) "filmen $name" else name
        return TitleLinks(TitleLink(name, id, target), null, null)
    }
    val show = showTitle ?: title.ifBlank { itemTitle }
    return TitleLinks(
        title = TitleLink(show, showId, "serien $show"),
        season = seasonNumber?.let { TitleLink("S$it", seasonId, "sesong $it") },
        episode = episodeNumber?.let { TitleLink("E$it", id, "episode $it") },
    )
}
