package no.skjold.core.model

import kotlinx.serialization.Serializable

// Detaljsiden og personsiden (docs/API.md «Trailere og ekstramateriale», «Personsiden», `PATCH /api/items/:id`).
// Alle felt har standardverdier, så eldre servere uten feltene fungerer som før.

/** «Trailere og ekstra» (`GET /api/items/:id/extras`), trailerne først. */
@Serializable
data class ItemExtra(
    val id: String,
    val title: String = "",
    val kind: String = "other",
    val runtime: Double? = null,
    val thumbUrl: String? = null,
) {
    val kindLabel: String
        get() = when (kind) {
            "trailer" -> "Trailer"
            "behindTheScenes" -> "Bak kulissene"
            "deletedScene" -> "Slettet scene"
            "featurette" -> "Featurette"
            "interview" -> "Intervju"
            "short" -> "Kortfilm"
            else -> "Ekstra"
        }
}

/** Brukerens egen vurdering (1–10; klientene viser 1–5 stjerner). */
@Serializable
data class UserRatingResponse(val rating: Double? = null)

/** 0 fjerner vurderingen (serveren godtar null eller 0; null sendes ikke med `explicitNulls = false`). */
@Serializable
data class UserRatingBody(val rating: Int)

/** «Rediger metadata»: bare feltene som er endret sendes (de blir låst på serveren). */
@Serializable
data class ItemPatch(
    val title: String? = null,
    val sortTitle: String? = null,
    val year: Int? = null,
    val overview: String? = null,
    val tagline: String? = null,
    val genres: List<String>? = null,
    val officialRating: String? = null,
)

@Serializable
data class PersonLink(val kind: String = "web", val url: String = "")

/** Et bibliotek personen finnes i («Mediebiblioteker»). */
@Serializable
data class PersonLibrary(val id: String, val name: String = "", val type: String = "movies", val count: Int = 0)

/** «Kjent for»: kjente titler fra TMDB, også titler som ikke finnes på serveren. */
@Serializable
data class PersonKnownFor(
    val tmdbId: Long = 0,
    val mediaType: String = "movie",
    val title: String = "",
    val year: Int? = null,
    val posterUrl: String? = null,
    val episodeCount: Int? = null,
    val seasonCount: Int? = null,
    val itemId: String? = null,
    val item: ItemSummary? = null,
)

/** «Utvalgte videoer». */
@Serializable
data class PersonExtra(
    val id: String,
    val title: String = "",
    val kind: String = "other",
    val runtime: Double? = null,
    val thumbUrl: String? = null,
    val premiereDate: String? = null,
    val parentId: String = "",
    val parentTitle: String = "",
)

/** Én linje i «Filmografi». kind: acting | self | crew. */
@Serializable
data class FilmographyEntry(
    val tmdbId: Long? = null,
    val mediaType: String = "movie",
    val title: String = "",
    val year: Int? = null,
    val date: String? = null,
    val kind: String = "acting",
    val role: String? = null,
    val department: String? = null,
    val episodeCount: Int? = null,
    val itemId: String? = null,
)

/** Hele personsiden (`GET /api/people/:id`). */
@Serializable
data class PersonPage(
    val id: String,
    val name: String = "",
    val profileUrl: String? = null,
    val knownFor: String? = null,
    val biography: String? = null,
    val birthday: String? = null,
    val deathday: String? = null,
    val placeOfBirth: String? = null,
    val jobs: List<String> = emptyList(),
    val links: List<PersonLink> = emptyList(),
    val serverName: String? = null,
    val items: List<ItemSummary> = emptyList(),
    val libraries: List<PersonLibrary> = emptyList(),
    val knownForTitles: List<PersonKnownFor> = emptyList(),
    val watched: List<ItemSummary> = emptyList(),
    val extras: List<PersonExtra> = emptyList(),
    val filmography: List<FilmographyEntry> = emptyList(),
)
