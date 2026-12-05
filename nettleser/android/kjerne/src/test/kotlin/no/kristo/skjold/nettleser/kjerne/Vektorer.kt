package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.int

/** Testvektorene fra Node (lag-testvektorer.mjs). */
object Vektorer {
    val alle: JsonObject by lazy {
        val tekst = Vektorer::class.java.getResource("/testvektorer.json")!!.readText()
        Innhold.json.parseToJsonElement(tekst).jsonObject
    }

    fun hex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

    fun JsonElement.str(navn: String) = jsonObject[navn]!!.jsonPrimitive.content
    fun JsonElement.heltall(navn: String) = jsonObject[navn]!!.jsonPrimitive.int
    fun JsonElement.liste(navn: String) = jsonObject[navn]!!.jsonArray

    fun bokmerker(e: JsonElement): List<Bokmerke> = e.jsonArray.map { Innhold.bokmerkeFraJson(it)!! }
    fun historikk(e: JsonElement): List<Historikkpost> =
        Innhold.historikkFraJson(JsonObject(mapOf("poster" to e)).toString())
}
