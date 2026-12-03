package no.skjold.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// «Medieinfo»: GET /api/items/{id}/mediainfo (docs/API.md › Medieinfo). Ukjente felt er null fra serveren.

@Serializable
data class MediaInfoVideo(
    val index: Int? = null,
    val displayTitle: String = "",
    val codec: String? = null,
    val title: String? = null,
    val bitrate: Long? = null,
    val bitDepth: Int? = null,
    val chromaLocation: String? = null,
    val chromaSubsampling: String? = null,
    val codedWidth: Int? = null,
    val codedHeight: Int? = null,
    val colorPrimaries: String? = null,
    val colorRange: String? = null,
    val colorSpace: String? = null,
    val colorTransfer: String? = null,
    val frameRate: Double? = null,
    val width: Int? = null,
    val height: Int? = null,
    val level: String? = null,
    val profile: String? = null,
    val refFrames: Int? = null,
    /** "progressive" eller "interlaced" */
    val scanType: String? = null,
    val hdr: String? = null,
    val pixelFormat: String? = null,
    val aspectRatio: String? = null,
    @SerialName("default") val isDefault: Boolean = false,
)

@Serializable
data class MediaInfoAudio(
    val index: Int? = null,
    val displayTitle: String = "",
    val codec: String? = null,
    val title: String? = null,
    val channels: Int? = null,
    val channelLayout: String? = null,
    val bitrate: Long? = null,
    val bitDepth: Int? = null,
    val language: String? = null,
    val languageCode: String? = null,
    val profile: String? = null,
    val sampleRate: Int? = null,
    @SerialName("default") val isDefault: Boolean = false,
    val forced: Boolean = false,
)

@Serializable
data class MediaInfoSubtitle(
    val index: Int? = null,
    val displayTitle: String = "",
    val codec: String? = null,
    val format: String? = null,
    val title: String? = null,
    val language: String? = null,
    val languageCode: String? = null,
    val hearingImpaired: Boolean = false,
    val forced: Boolean = false,
    @SerialName("default") val isDefault: Boolean = false,
    val external: Boolean = false,
    val textBased: Boolean = false,
    /** "embedded", "external", "downloaded" eller "uploaded" */
    val source: String? = null,
    val provider: String? = null,
    val path: String? = null,
)

@Serializable
data class MediaInfoFile(
    val id: String = "",
    val name: String? = null,
    val edition: String? = null,
    val path: String = "",
    val fileName: String = "",
    val size: Long? = null,
    val container: String? = null,
    val duration: Double? = null,
    val bitrate: Long? = null,
    val width: Int? = null,
    val height: Int? = null,
    val aspectRatio: Double? = null,
    val videoResolution: String? = null,
    val videoFrameRate: String? = null,
    val videoCodec: String? = null,
    val videoProfile: String? = null,
    val audioCodec: String? = null,
    val audioChannels: String? = null,
    val audioProfile: String? = null,
    val video: List<MediaInfoVideo> = emptyList(),
    val audio: List<MediaInfoAudio> = emptyList(),
    val subtitles: List<MediaInfoSubtitle> = emptyList(),
)

@Serializable
data class MediaInfoEpisode(
    val id: String = "",
    val title: String = "",
    val seasonNumber: Int? = null,
    val episodeNumber: Int? = null,
    val fileCount: Int = 0,
    val size: Long? = null,
    val videoResolution: String? = null,
)

@Serializable
data class MediaInfo(
    val id: String = "",
    /** movie, show, season, episode eller other */
    val type: String = "other",
    val title: String = "",
    val showTitle: String? = null,
    val seasonNumber: Int? = null,
    val episodeNumber: Int? = null,
    val files: List<MediaInfoFile> = emptyList(),
    /** Bare for serier og sesonger: episodene, hver med lenke til sin egen medieinfo. */
    val episodes: List<MediaInfoEpisode>? = null,
    /** Admin, og «Tillat sletting av media» er på. */
    val canDelete: Boolean = false,
)
