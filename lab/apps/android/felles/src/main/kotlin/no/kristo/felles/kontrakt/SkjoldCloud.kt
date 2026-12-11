package no.kristo.felles.kontrakt

import org.json.JSONArray
import org.json.JSONObject

/*
 * Skjold Cloud for Innstillinger → Konto og sikkerhet (bare admin): GET /api/admin/cloud/status og POST …/status/report
 * (skjold-cloud-status.schema.json). Serveren lager tekstene (label, sistSendtTekst, kobletTekst, feil) i Oslo-tid og velger
 * ikonet; appen viser dem og regner ikke selv. Svaret har aldri hemmeligheter (ingen server_secret, nøkkel, serverId eller koder).
 */

/** Kontoen i Skjold Cloud. */
data class SkjoldCloudKonto(val navn: String, val epost: String)

/** En adresse som sendes til Skjold Cloud. type: «ute», «hjemme» eller «tailscale». */
data class SkjoldCloudAdresse(val type: String, val label: String, val url: String)

/** Skjoldlab eller Skjold Kalender. */
data class SkjoldCloudTjeneste(
    /** «lab» eller «kalender». */
    val hvem: String,
    val navn: String,
    val koblet: Boolean,
    /** koblet | feil | ikke-koblet | av | ulesbar */
    val tilstand: String,
    val label: String,
    /** ok | feil | av | venter */
    val ikon: String,
    val kobletTekst: String,
    val konto: SkjoldCloudKonto?,
    val adresser: List<SkjoldCloudAdresse>,
    val sistSendt: String?,
    val sistSendtTekst: String,
    val feil: String,
)

data class SkjoldCloudStatus(
    val koblet: Boolean,
    val kalender: Boolean,
    val label: String,
    val ikon: String,
    val beskrivelse: String,
    val kontoTekst: String,
    val tjenester: List<SkjoldCloudTjeneste>,
    val sistSendtTekst: String,
    val melding: String,
    val kanSende: Boolean,
    /** Stien på web der koblingen endres («Åpne i nettleseren» = serveradressen + webSti). */
    val webSti: String,
) {
    /** Adressen til siden på web for serveren [base]. */
    fun webUrl(base: String): String = base.trimEnd('/') + webSti

    companion object {
        val IKONER: List<String> = listOf("ok", "feil", "av", "venter")

        fun fra(tekst: String): SkjoldCloudStatus? = runCatching { fra(JSONObject(tekst)) }.getOrNull()

        fun fra(o: JSONObject): SkjoldCloudStatus? {
            val ta: JSONArray = o.optJSONArray("tjenester") ?: return null
            if (!o.has("koblet") || !o.has("webSti")) return null
            val tjenester = ArrayList<SkjoldCloudTjeneste>()
            for (i in 0 until ta.length()) {
                val t = ta.optJSONObject(i) ?: continue
                val adresser = ArrayList<SkjoldCloudAdresse>()
                val aa = t.optJSONArray("adresser") ?: JSONArray()
                for (j in 0 until aa.length()) {
                    val a = aa.optJSONObject(j) ?: continue
                    adresser.add(SkjoldCloudAdresse(a.optString("type"), a.optString("label"), a.optString("url")))
                }
                tjenester.add(
                    SkjoldCloudTjeneste(
                        hvem = t.optString("hvem"), navn = t.optString("navn"), koblet = t.optBoolean("koblet"), tilstand = t.optString("tilstand"),
                        label = t.optString("label"), ikon = t.optString("ikon", "venter"), kobletTekst = tekst(t, "kobletTekst"), konto = konto(t),
                        adresser = adresser, sistSendt = tekst(t, "sistSendt").ifBlank { null }, sistSendtTekst = tekst(t, "sistSendtTekst"),
                        feil = tekst(t, "feil"),
                    ),
                )
            }
            return SkjoldCloudStatus(
                koblet = o.optBoolean("koblet"), kalender = o.optBoolean("kalender", true), label = o.optString("label"),
                ikon = o.optString("ikon", "venter"), beskrivelse = tekst(o, "beskrivelse"), kontoTekst = tekst(o, "kontoTekst"),
                tjenester = tjenester, sistSendtTekst = tekst(o, "sistSendtTekst"), melding = tekst(o, "melding"),
                kanSende = o.optBoolean("kanSende"), webSti = o.optString("webSti"),
            )
        }

        private fun tekst(o: JSONObject, k: String): String = if (!o.has(k) || o.isNull(k)) "" else o.optString(k)

        private fun konto(o: JSONObject): SkjoldCloudKonto? {
            val k = o.optJSONObject("konto") ?: return null
            return SkjoldCloudKonto(tekst(k, "navn"), tekst(k, "epost"))
        }
    }
}
