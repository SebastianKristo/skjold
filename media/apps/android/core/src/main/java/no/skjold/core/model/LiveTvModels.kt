package no.skjold.core.model

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

// Direkte-TV (docs/DIREKTE-TV.md, API-et i docs/API.md § Direkte-TV og § Opptak). Alle felt har standardverdier, og
// ukjente felt ignoreres (SkjoldJson), så nye felt fra serveren – for eksempel kvalitet og gjentakelse på opptak – aldri
// gjør at lesingen feiler.

/** `liveTv` i `/api/system/info`: «Direkte-TV» vises bare når serveren har kanaler. */
@Serializable
data class LiveTvInfo(
    val channels: Int = 0,
    /** Opptak som feilet det siste døgnet. */
    val failedRecordings: Int = 0,
)

@Serializable
data class LiveProgram(
    val id: String = "",
    val channelId: String = "",
    val title: String = "",
    val episodeTitle: String? = null,
    val overview: String? = null,
    val start: String = "",
    val end: String = "",
    val genres: List<String> = emptyList(),
    val isNews: Boolean = false,
    val isKids: Boolean = false,
    val isSports: Boolean = false,
    val isMovie: Boolean = false,
    val isSeries: Boolean = false,
    val isLive: Boolean = false,
    val isRepeat: Boolean = false,
    val isPremiere: Boolean = false,
    /** Kanalen har ingen tablå: «<kanal> – direkte». */
    val placeholder: Boolean = false,
    val imageUrl: String? = null,
    /** Opptak: «program» (denne sendingen tas opp) eller «series» (serien tas opp). */
    val recording: String? = null,
) {
    val startMillis: Long get() = LiveTime.millis(start)
    val endMillis: Long get() = LiveTime.millis(end)

    fun isAiring(now: Long = System.currentTimeMillis()): Boolean = startMillis <= now && now < endMillis
    fun hasEnded(now: Long = System.currentTimeMillis()): Boolean = endMillis <= now

    /** 0…1 av sendetiden som har gått. */
    fun progress(now: Long = System.currentTimeMillis()): Float {
        val total = endMillis - startMillis
        if (total <= 0) return 0f
        return ((now - startMillis).toFloat() / total).coerceIn(0f, 1f)
    }

    /** «18:00–19:00» */
    val span: String get() = "${LiveTime.clock(startMillis)}–${LiveTime.clock(endMillis)}"

    /** Merkene i programdetaljene, som web. */
    val tags: List<String>
        get() = buildList {
            if (isNews) add("Nyheter")
            if (isKids) add("Barn")
            if (isSports) add("Sport")
            if (isMovie) add("Film")
            if (isLive) add("Direkte")
            if (isPremiere) add("Premiere")
            if (isRepeat) add("Reprise")
            genres.forEach { if (it !in this) add(it) }
        }

    /** Kan programmet tas opp (ikke barneprofiler, plassholdere eller programmer som er over)? */
    fun canRecord(isKid: Boolean): Boolean = !isKid && !placeholder && !hasEnded()
}

@Serializable
data class LiveChannel(
    val id: String = "",
    val number: Int? = null,
    val name: String = "",
    /** Kanalens egen logo (Skjolds bildeproxy); null = navnet på kanalfargen. */
    val logoUrl: String? = null,
    /** Bakgrunnen logoen vises på (#RRGGBB): lys brikke, kanalfargen eller logoens egen bakgrunn. */
    val logoBackground: String? = null,
    val color: String? = null,
    val skjoldId: String? = null,
    val geoLabel: String? = null,
    val kids: Boolean = false,
    val now: LiveProgram? = null,
    val next: LiveProgram? = null,
) {
    /** «1 NRK1» */
    val numberedName: String get() = listOfNotNull(number?.toString(), name).joinToString(" ")
}

@Serializable
data class LiveGuide(
    val from: String = "",
    val to: String = "",
    val channels: List<LiveChannel> = emptyList(),
    val programs: List<LiveProgram> = emptyList(),
)

@Serializable
data class LivePlayRequest(
    val quality: String,
    val direct: Boolean,
    val fallbackReason: String? = null,
)

@Serializable
data class LivePlayback(
    /** null ved direkte avspilling (ingen Jellyfin-økt å stoppe). */
    val sessionId: String? = null,
    val channelId: String = "",
    /** «direct» = kringkasterens HLS via Skjold; «remux»/«transcode» = Jellyfin. */
    val method: String = "transcode",
    val url: String = "",
) {
    val isDirect: Boolean get() = method == "direct"
}

// ---------------------------------------------------------------- opptak

@Serializable
data class LiveRecording(
    val id: String = "",
    val ruleId: String? = null,
    val kind: String = "program",
    val channelId: String = "",
    val channelName: String = "",
    val logoUrl: String? = null,
    val logoBackground: String? = null,
    val color: String? = null,
    val programId: String? = null,
    val title: String = "",
    val episodeTitle: String? = null,
    val start: String = "",
    val end: String = "",
    /** scheduled | recording | done | failed | cancelled */
    val status: String = "scheduled",
    val error: String? = null,
    val size: Double? = null,
    /** Episoden i biblioteket «Opptak» (spilles som en vanlig tittel). */
    val itemId: String? = null,
    val isRepeat: Boolean = false,
) {
    val startMillis: Long get() = LiveTime.millis(start)
    val endMillis: Long get() = LiveTime.millis(end)
    val statusText: String
        get() = when (status) {
            "scheduled" -> "Planlagt"
            "recording" -> "Tar opp nå"
            "done" -> "Ferdig"
            "failed" -> "Feilet"
            "cancelled" -> "Avbrutt"
            else -> status
        }

    /** «Ons 3. des. · 18:00–19:00» */
    val whenText: String get() = LiveTime.whenText(startMillis, endMillis)
}

@Serializable
data class LiveRecordingRule(
    val id: String = "",
    val channelId: String = "",
    val channelName: String? = null,
    val logoUrl: String? = null,
    val logoBackground: String? = null,
    val title: String = "",
    val newOnly: Boolean = false,
    val keepCount: Int? = null,
    val keepDays: Int? = null,
    val upcoming: Int = 0,
    val recorded: Int = 0,
) {
    /** «Bare nye · behold de siste 5 · 3 planlagt · 2 tatt opp» */
    val summary: String
        get() = buildList {
            if (newOnly) add("Bare nye")
            keepCount?.let { add("Behold de siste $it") }
            keepDays?.let { add("Slett etter $it dager") }
            add("$upcoming planlagt")
            add("$recorded tatt opp")
        }.joinToString(" · ")
}

@Serializable
data class LiveDisk(val free: Double = 0.0, val total: Double = 0.0, val used: Double = 0.0)

@Serializable
data class LiveDvrStatus(
    val disk: LiveDisk? = null,
    val recordingNow: Int = 0,
    val scheduled: Int = 0,
    val failedRecently: Int = 0,
)

@Serializable
data class LiveRecordingsOverview(
    val status: LiveDvrStatus = LiveDvrStatus(),
    val recordings: List<LiveRecording> = emptyList(),
    val rules: List<LiveRecordingRule> = emptyList(),
)

@Serializable
data class LiveRecordRequest(
    val programId: String,
    val series: Boolean? = null,
    val newOnly: Boolean? = null,
    val keepCount: Int? = null,
    val keepDays: Int? = null,
)

/** `POST /api/livetv/recordings` svarer `{ recording | rule, overview }`. */
@Serializable
data class LiveRecordingCreated(val overview: LiveRecordingsOverview = LiveRecordingsOverview())

// ---------------------------------------------------------------- tid

object LiveTime {
    private val nb = Locale.forLanguageTag("nb-NO")
    private val clockFormat = DateTimeFormatter.ofPattern("HH:mm", nb)
    private val dayFormat = DateTimeFormatter.ofPattern("EEE d. MMM", nb)
    private val shortDay = DateTimeFormatter.ofPattern("EEE d.", nb)
    private val longDay = DateTimeFormatter.ofPattern("EEEE d. MMMM", nb)

    fun millis(iso: String): Long = runCatching { Instant.parse(iso).toEpochMilli() }
        .recoverCatching { OffsetDateTime.parse(iso).toInstant().toEpochMilli() }
        .getOrDefault(0L)

    fun iso(millis: Long): String = Instant.ofEpochMilli(millis).truncatedTo(ChronoUnit.SECONDS).toString()

    private fun zoned(millis: Long) = Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault())

    fun clock(millis: Long): String = clockFormat.format(zoned(millis))

    fun cap(text: String): String = text.replaceFirstChar { it.titlecase(nb) }

    fun whenText(start: Long, end: Long): String = "${cap(dayFormat.format(zoned(start)))} · ${clock(start)}–${clock(end)}"

    /** «Onsdag 3. desember» */
    fun long(millis: Long): String = cap(longDay.format(zoned(millis)))

    /** Dagvelgeren i TV-guiden: «I dag», «I morgen», «Fre 5.» */
    fun dayLabel(index: Int, millis: Long): String = when (index) {
        0 -> "I dag"
        1 -> "I morgen"
        else -> cap(shortDay.format(zoned(millis)))
    }

    /** Midnatt [days] dager fra i dag (lokal tid). */
    fun dayStart(days: Int = 0): Long =
        java.time.LocalDate.now().plusDays(days.toLong()).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()

    /** «#RRGGBB» → ARGB, eller null. */
    fun argb(hex: String?): Long? {
        val h = hex?.removePrefix("#") ?: return null
        if (h.length != 6) return null
        return h.toLongOrNull(16)?.let { 0xFF000000L or it }
    }

    /** Tekstmerket når kanalen ikke har logo: «NRK1», ellers forbokstavene. */
    fun mark(name: String): String {
        val compact = name.replace(" ", "")
        if (compact.length <= 5) return compact.uppercase()
        val words = name.split(" ").filter { it.isNotBlank() }
        if (words.size > 1) return words.take(3).joinToString("") { it.first().toString() }.uppercase()
        return compact.take(4).uppercase()
    }
}
