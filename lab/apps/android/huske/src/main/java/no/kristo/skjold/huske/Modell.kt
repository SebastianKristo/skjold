package no.kristo.skjold.huske

import no.kristo.skjold.huske.tolker.Bit
import no.kristo.skjold.huske.tolker.Endring
import no.kristo.skjold.huske.tolker.Feil
import no.kristo.skjold.huske.tolker.Geo
import no.kristo.skjold.huske.tolker.Ref
import no.kristo.skjold.huske.tolker.Tolking
import org.json.JSONArray
import org.json.JSONObject

/*
 * Modellen for Skjold Huske: det GET /api/huske og de andre kallene i lab/docs/huske-kontrakt.md sender. Klienten viser tekstene
 * serveren gir (dueText, repText, placeText, meterText, sharedText …) og regner ikke selv. Unntaket er tolkeren uten nett
 * (tolker/Tolker.kt) og de lokale varslene fra /plan.
 */

fun JSONObject.str(k: String): String? = if (isNull(k) || !has(k)) null else optString(k).takeIf { it.isNotEmpty() }
fun JSONArray?.objekter(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
fun JSONArray?.tekster(): List<String> = if (this == null) emptyList() else (0 until length()).mapNotNull { opt(it)?.toString()?.takeIf { s -> s.isNotEmpty() && s != "null" } }
fun JSONArray?.tall(): List<Long> = if (this == null) emptyList() else (0 until length()).mapNotNull { (opt(it) as? Number)?.toLong() ?: opt(it)?.toString()?.toLongOrNull() }

data class Under(val id: String, val n: String, val done: Boolean)

data class Oppgave(
    val id: Long,
    val title: String,
    val list: String?,
    val due: String?,
    val time: String?,
    val rep: String,
    val early: String,
    val flag: Boolean,
    val assignee: String?,
    val note: String?,
    val subs: List<Under>,
    val subsText: String?,
    val place: String?,
    val done: Boolean,
    val pos: Double?,
    val remindAt: String?,
    val snoozeUntil: String?,
    val dueText: String?,
    val dueState: String?,
    val repText: String?,
    val earlyText: String?,
    val placeText: String?,
    val sourceText: String?,
    val geo: JSONObject?,
    /** Lagt til uten nett: vises til serveren har svart. */
    val venter: Boolean = false,
) {
    companion object {
        fun fra(o: JSONObject): Oppgave = Oppgave(
            id = o.optLong("id"),
            title = o.str("title") ?: o.str("n") ?: "",
            list = o.str("list"),
            due = o.str("due"),
            time = o.str("time"),
            rep = o.str("rep") ?: "none",
            early = o.str("early") ?: "none",
            flag = o.optBoolean("flag"),
            assignee = o.str("assignee"),
            note = o.str("note"),
            subs = o.optJSONArray("subs").objekter().map { Under(it.optString("id"), it.optString("n"), it.optBoolean("done")) },
            subsText = o.str("subsText"),
            place = o.str("place"),
            done = o.optBoolean("done"),
            pos = if (o.isNull("pos")) null else o.optDouble("pos").takeIf { !it.isNaN() },
            remindAt = o.str("remindAt"),
            snoozeUntil = o.str("snoozeUntil"),
            dueText = o.str("dueText"),
            dueState = o.str("dueState"),
            repText = o.str("repText"),
            earlyText = o.str("earlyText"),
            placeText = o.str("placeText"),
            sourceText = o.str("sourceText"),
            geo = o.optJSONObject("geo"),
        )
    }
}

data class Medlem(val id: String, val userId: String?, val name: String, val color: String?, val role: String?)

data class Liste(
    val id: String,
    val name: String,
    val color: String?,
    val members: List<Medlem>,
    val open: Int,
    val done: Int,
    val meter: Int,
    val meterText: String,
    val sub: String,
    val sharedText: String?,
    val order: List<Long>,
    val doneIds: List<Long>,
    val mine: Boolean,
) {
    companion object {
        fun fra(o: JSONObject) = Liste(
            id = o.optString("id"),
            name = o.optString("name"),
            color = o.str("color"),
            members = o.optJSONArray("members").objekter().map { Medlem(it.optString("id"), it.str("userId"), it.optString("name"), it.str("color"), it.str("role")) },
            open = o.optInt("open"),
            done = o.optInt("done"),
            meter = o.optInt("meter").coerceIn(0, 5),
            meterText = o.optString("meterText"),
            sub = o.optString("sub"),
            sharedText = o.str("sharedText"),
            order = o.optJSONArray("order").tall(),
            doneIds = o.optJSONArray("doneIds").tall(),
            mine = o.optBoolean("mine", true),
        )
    }
}

data class Seksjon(val key: String, val title: String?, val tone: String?, val color: String?, val ids: List<Long>)
data class Smart(val id: String, val name: String, val description: String, val count: Int)
data class Gruppe(val id: String, val name: String, val collapsed: Boolean, val lists: List<String>)
data class Person(val id: String, val name: String, val username: String?)
data class Meg(val id: String, val name: String, val initials: String)

data class Oversikt(
    val today: String,
    val me: Meg,
    val hello: String,
    val smart: List<Smart>,
    val views: Map<String, List<Seksjon>>,
    val lists: List<Liste>,
    val groups: List<Gruppe>,
    val ungrouped: List<String>,
    val items: Map<Long, Oppgave>,
    val members: List<Person>,
    val defaultList: String?,
    val haText: String?,
) {
    fun liste(id: String?) = lists.find { it.id == id }

    companion object {
        fun fra(o: JSONObject): Oversikt {
            val v = o.optJSONObject("views") ?: JSONObject()
            val views = v.keys().asSequence().associateWith { k ->
                v.optJSONArray(k).objekter().map { Seksjon(it.optString("key"), it.str("title"), it.str("tone"), it.str("color"), it.optJSONArray("ids").tall()) }
            }
            val me = o.optJSONObject("me")
            return Oversikt(
                today = o.optString("today"),
                me = Meg(me?.optString("id") ?: "", me?.optString("name") ?: "", me?.optString("initials") ?: "?"),
                hello = o.optString("hello"),
                smart = o.optJSONArray("smart").objekter().map { Smart(it.optString("id"), it.optString("name"), it.optString("description"), it.optInt("count")) },
                views = views,
                lists = o.optJSONArray("lists").objekter().map { Liste.fra(it) },
                groups = o.optJSONArray("groups").objekter().map { Gruppe(it.optString("id"), it.optString("name"), it.optBoolean("collapsed"), it.optJSONArray("lists").tekster()) },
                ungrouped = o.optJSONArray("ungrouped").tekster(),
                items = o.optJSONArray("items").objekter().map { Oppgave.fra(it) }.associateBy { it.id },
                members = o.optJSONArray("members").objekter().map { Person(it.optString("id"), it.optString("name"), it.str("username")) },
                defaultList = o.str("defaultList"),
                haText = o.optJSONObject("ha")?.str("text"),
            )
        }
    }
}

data class Utsettvalg(val id: String, val label: String, val at: String?)

data class Innstillinger(
    val web: Boolean, val app: Boolean, val ha: Boolean, val haAvailable: Boolean,
    val allDayTime: String, val defaultEarly: String, val snoozeDefault: String, val eveningTime: String, val morningTime: String,
    val snoozeIds: List<String>, val earlyIds: List<String>,
) {
    companion object {
        fun fra(o: JSONObject): Innstillinger {
            val c = o.optJSONObject("channels") ?: JSONObject()
            return Innstillinger(c.optBoolean("web", true), c.optBoolean("app", true), c.optBoolean("ha"), o.optBoolean("haAvailable"),
                o.optString("allDayTime", "08:00"), o.optString("defaultEarly", "1h"), o.optString("snoozeDefault", "10m"),
                o.optString("eveningTime", "20:00"), o.optString("morningTime", "08:00"),
                o.optJSONArray("snoozeIds").tekster(), o.optJSONArray("earlyIds").tekster())
        }
    }
}

data class StedLagret(val id: String, val name: String, val lat: Double, val lon: Double, val radius: Int, val place: String?)

data class Geofence(val id: String, val taskId: Long, val title: String, val lat: Double, val lon: Double, val radius: Int, val on: String, val label: String?)

/** Ett lokalt varsel fra GET /api/huske/plan. */
data class Planlagt(val taskId: Long, val at: String, val title: String, val body: String, val tag: String, val url: String?, val snoozeDefault: String?)

/** Svaret fra /parse som [Tolking] (samme felt som tolkeren uten nett). */
fun tolkingFra(o: JSONObject): Tolking {
    val l = o.optJSONObject("list")
    val a = o.optJSONObject("assignee")
    val g = o.optJSONObject("geo")
    val e = o.optJSONObject("edit")
    val p = e?.optJSONObject("patch")
    return Tolking(
        title = o.optString("title"),
        due = o.str("due"), time = o.str("time"), rep = o.str("rep") ?: "none", early = o.str("early") ?: "none", flag = o.optBoolean("flag"),
        list = l?.let { Ref(it.optString("id"), it.optString("name"), it.str("via")) },
        assignee = a?.let { Ref(it.optString("id"), it.optString("name")) },
        place = o.str("place"),
        geo = g?.let { Geo(it.optDouble("lat"), it.optDouble("lon"), it.optInt("radius", 150), it.optString("on", "arrive"), it.optString("label")) },
        placeText = o.str("placeText"),
        items = o.optJSONArray("items").objekter().map { it.optString("title") },
        edit = p?.let { Endring(it.str("due"), it.str("time"), if (it.has("flag")) it.optBoolean("flag") else null, e.optString("text")) },
        chips = o.optJSONArray("chips").objekter().map { Bit(it.optString("kind"), it.optString("text")) },
        understood = o.optBoolean("understood"),
        errors = o.optJSONArray("errors").objekter().map { Feil(it.optString("field"), it.optString("message")) },
    )
}
