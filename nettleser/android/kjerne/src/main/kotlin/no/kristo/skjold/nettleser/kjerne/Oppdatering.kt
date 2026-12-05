package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/**
 * `versjon.json` i utgivelsen «nettleser-android-latest» (lages av .github/workflows/nettleser-android.yml):
 * `{ "versjonskode": 3637089, "versjon": "1.0.3637089", "apk": "https://…/SkjoldBifrost.apk", "sha256": "…" }`.
 */
data class Versjonsinfo(val versjonskode: Long, val versjon: String, val apk: String, val sha256: String) {
    fun erNyereEnn(installert: Long): Boolean = versjonskode > installert

    companion object {
        const val ADRESSE = "https://github.com/SebastianKristo/skjold/releases/download/nettleser-android-latest/versjon.json"

        private val hex = Regex("^[0-9a-f]{64}$")

        /** null hvis fila mangler noe eller ser feil ut (da tilbys ingen oppdatering). */
        fun les(tekst: String): Versjonsinfo? = try {
            val o = Innhold.json.parseToJsonElement(tekst) as? JsonObject
            val kode = (o?.get("versjonskode") as? JsonPrimitive)?.longOrNull
            val versjon = (o?.get("versjon") as? JsonPrimitive)?.contentOrNull
            val apk = (o?.get("apk") as? JsonPrimitive)?.contentOrNull
            val sha = (o?.get("sha256") as? JsonPrimitive)?.contentOrNull?.lowercase()
            if (kode == null || kode <= 0 || versjon.isNullOrBlank() || apk == null || !apk.startsWith("https://") || sha == null || !hex.matches(sha)) null
            else Versjonsinfo(kode, versjon, apk, sha)
        } catch (e: Exception) {
            null
        }
    }
}
