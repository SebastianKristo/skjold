package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/**
 * Innholdet i blokkene (før kryptering), som i nettleser/docs/KONTRAKT.md:
 *
 * - `bokmerker`: `{ v: 1, poster: [{ sti: ["Verktøylinje", "Mappe"], tittel, url, lagt }] }`
 * - `historikk`: `{ v: 1, poster: [{ url, tittel, t }] }`
 * - `faner-<enhet>`: `{ v: 1, navn, t, faner: [{ tittel, url }] }`
 *
 * JSON leses tolerant: felt som mangler eller har feil type, får en tom standardverdi.
 */
data class Bokmerke(val sti: List<String>, val tittel: String, val url: String, val lagt: Long = 0)

data class Historikkpost(val url: String, val tittel: String, val t: Long)

data class Fane(val tittel: String, val url: String)

data class Faneblokk(val navn: String, val t: Long, val faner: List<Fane>)

/** Fanene på en annen enhet, slik startsiden viser dem. */
data class AndreFaner(val enhet: String, val navn: String, val t: Long, val faner: List<Fane>)

object Innhold {
    val json = Json { ignoreUnknownKeys = true }

    /** Rotmappene, med samme navn på alle enheter. Nye bokmerker på Android legges i «Andre» (som «mobile» i Firefox). */
    val ROTER = listOf("Verktøylinje", "Meny", "Andre")
    const val STANDARD_ROT = "Andre"

    // ---------- små hjelpere ----------

    private fun JsonElement?.tekst(): String = (this as? JsonPrimitive)?.contentOrNull ?: ""
    private fun JsonElement?.tall(): Long {
        val p = this as? JsonPrimitive ?: return 0
        if (p.isString) return 0
        return p.longOrNull ?: p.doubleOrNull?.let { Math.round(it) } ?: 0
    }
    private fun JsonElement?.liste(): List<JsonElement> = (this as? JsonArray) ?: emptyList()
    private fun les(tekst: String): JsonObject = json.parseToJsonElement(tekst).jsonObject

    // ---------- bokmerker ----------

    fun bokmerkeTilJson(p: Bokmerke): JsonObject = buildJsonObject {
        putJsonArray("sti") { p.sti.forEach { add(it) } }
        put("tittel", p.tittel)
        put("url", p.url)
        put("lagt", p.lagt)
    }

    fun bokmerkeFraJson(e: JsonElement): Bokmerke? {
        val o = e as? JsonObject ?: return null
        val url = o["url"].tekst()
        if (url.isEmpty()) return null
        return Bokmerke(o["sti"].liste().map { it.tekst() }, o["tittel"].tekst(), url, o["lagt"].tall())
    }

    fun bokmerkerTilJson(poster: List<Bokmerke>): String = buildJsonObject {
        put("v", 1)
        putJsonArray("poster") { poster.forEach { add(bokmerkeTilJson(it)) } }
    }.toString()

    fun bokmerkerFraJson(tekst: String): List<Bokmerke> = les(tekst)["poster"].liste().mapNotNull { bokmerkeFraJson(it) }

    // ---------- historikk ----------

    fun historikkTilJson(poster: List<Historikkpost>): String = buildJsonObject {
        put("v", 1)
        putJsonArray("poster") {
            poster.forEach { p -> addJsonObject { put("url", p.url); put("tittel", p.tittel); put("t", p.t) } }
        }
    }.toString()

    fun historikkFraJson(tekst: String): List<Historikkpost> = les(tekst)["poster"].liste().mapNotNull { e ->
        val o = e as? JsonObject ?: return@mapNotNull null
        val url = o["url"].tekst()
        if (url.isEmpty()) null else Historikkpost(url, o["tittel"].tekst(), o["t"].tall())
    }

    // ---------- faner ----------

    fun fanerTilJson(b: Faneblokk): String = buildJsonObject {
        put("v", 1)
        put("navn", b.navn)
        put("t", b.t)
        putJsonArray("faner") { b.faner.forEach { f -> addJsonObject { put("tittel", f.tittel); put("url", f.url) } } }
    }.toString()

    fun fanerFraJson(tekst: String): Faneblokk {
        val o = les(tekst)
        val faner = o["faner"].liste().mapNotNull { e ->
            val f = e as? JsonObject ?: return@mapNotNull null
            val url = f["url"].tekst()
            if (url.isEmpty()) null else Fane(f["tittel"].tekst(), url)
        }
        return Faneblokk(o["navn"].tekst(), o["t"].tall(), faner)
    }

    // ---------- lister lokalt (filene i appen) ----------

    fun bokmerkelisteTilJson(poster: List<Bokmerke>): String = JsonArray(poster.map { bokmerkeTilJson(it) }).toString()
    fun bokmerkelisteFraJson(tekst: String): List<Bokmerke> =
        json.parseToJsonElement(tekst).jsonArray.mapNotNull { bokmerkeFraJson(it) }
}
