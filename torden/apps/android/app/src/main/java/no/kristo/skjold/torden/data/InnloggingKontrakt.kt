package no.kristo.skjold.torden.data

import java.net.URI

/* ---------------- Skjold Torden: innloggingskontrakten ----------------
   Funksjonene, tilstandene og feilene fra Skjold-OS/Studio/INNLOGGING.md. Ren Kotlin uten Android, farger eller tekster,
   så testene kan låse funksjonene uavhengig av utseendet (app/src/test). Endres kontrakten, endres det her og i
   Innloggingslag.kt, ikke i skjermene. */

private typealias P = SkjoldPlassholder

object InnloggingKontrakt {
    /** Kontraktversjonen appen følger. */
    const val VERSJON = "0.4"

    /** F1–F9 er felles for alle Skjold-apper. V1–V3 gjelder bare noen. */
    enum class Funksjon { F1, F2, F3, F4, F5, F6, F7, F8, F9, V1, V2, V3 }

    enum class Sted { I_APPEN, SYSTEMVINDU, MANGLER, GJELDER_IKKE }

    /** Hvor funksjonen skjer i dag, og hvilken rute den kaller. */
    class Stotte(val sted: Sted, val rute: String)

    /** En tom rute i plassholderfilen betyr at funksjonen mangler. */
    private fun systemvindu(rute: String, metode: String) =
        if (rute.isEmpty()) Stotte(Sted.MANGLER, "") else Stotte(Sted.SYSTEMVINDU, "GET <Skjold Cloud>$rute med metode=$metode, så <egen server>/api/auth/skjold/start og app-token")

    val funksjoner: Map<Funksjon, Stotte> = mapOf(
        Funksjon.F1 to Stotte(Sted.I_APPEN, "paring: ${P.PAR_START}, ${P.PAR_HENT}, så ${P.TJENESTE_OPPSTART} på appens tjeneste"),
        Funksjon.F2 to systemvindu(P.RUTE_F2, "passkey"),
        Funksjon.F3 to systemvindu(P.RUTE_F3, "qr"),
        Funksjon.F4 to systemvindu(P.RUTE_F4, "passord"),
        Funksjon.F5 to Stotte(Sted.I_APPEN, "ingen rute: domenet lagres i appen og i det delte lageret"),
        Funksjon.F6 to systemvindu(P.RUTE_F6, "registrer"),
        Funksjon.F7 to systemvindu(P.RUTE_F7, "reset"),
        Funksjon.F8 to Stotte(Sted.I_APPEN, "GET <egen server>/api/oppstart"),
        Funksjon.F9 to Stotte(if (P.RUTE_F9.isEmpty()) Sted.MANGLER else Sted.I_APPEN, "DELETE ${P.RUTE_F9}, POST <egen server>/api/logg-ut"),
        Funksjon.V1 to Stotte(Sted.I_APPEN, "GET <egen server>/api/oppstart, POST /api/logg-inn, POST /api/oppsett, POST|GET|DELETE /api/oppsett/skjold"),
        Funksjon.V2 to Stotte(Sted.I_APPEN, "ingen rute: været hentes i appen"),
        Funksjon.V3 to Stotte(Sted.GJELDER_IKKE, ""),
    )

    enum class Tilstand { INGEN_SERVER, KLAR, VENTER_PA_GODKJENNING, KREVER_ENGANGSKODE, INNLOGGET, UTLOGGET }

    enum class Feil { AVSLATT, UTLOPT, FEIL_KODE, INGEN_KONTAKT, IKKE_TILGANG, FOR_MANGE_FORSOK, UGYLDIG_ADRESSE, UGYLDIG_SVAR, LAGRING_FEILET, UKJENT_UTSTEDER }

    /** Svaret fra pair-start. 0 betyr at nettet sviktet. */
    fun parstartfeil(status: Int): Feil = when (status) {
        400, 403 -> Feil.IKKE_TILGANG
        429 -> Feil.FOR_MANGE_FORSOK
        0, in 500..599 -> Feil.INGEN_KONTAKT
        else -> Feil.UGYLDIG_SVAR
    }

    /** Svaret fra pair-claim før 180 sekunder er gått. Appen teller tiden selv og gir «utløpt» etterpå. */
    fun parclaimfeil(status: Int): Feil = when (status) {
        401 -> Feil.UTLOPT
        404 -> Feil.AVSLATT
        403 -> Feil.IKKE_TILGANG
        429 -> Feil.FOR_MANGE_FORSOK
        0, in 500..599 -> Feil.INGEN_KONTAKT
        else -> Feil.UGYLDIG_SVAR
    }

    /** Svaret fra appens egen server. 0 betyr at nettet sviktet. */
    fun serverfeil(status: Int): Feil = when (status) {
        403 -> Feil.IKKE_TILGANG
        408, 410 -> Feil.UTLOPT
        429 -> Feil.FOR_MANGE_FORSOK
        0, in 500..599 -> Feil.INGEN_KONTAKT
        else -> Feil.AVSLATT
    }

    /**
     * Rydder Skjold-domenet brukeren skrev (F5): domenet til Skjold OS-installasjonen brukeren hører til.
     * Gir «vert» eller «vert:port», eller null når det er ugyldig. Bare HTTPS, uten bruker, sti, spørring eller fragment.
     */
    fun skjoldDomene(inn: String): String? {
        val tekst = inn.trim()
        if (tekst.isEmpty() || tekst.length > 160 || tekst.contains('\\') || tekst.contains('%') || tekst.any { it.isWhitespace() }) return null
        val uri = try { URI(if (tekst.contains("://")) tekst else "https://$tekst") } catch (_: Exception) { return null }
        if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) return null
        if (uri.rawPath !in listOf(null, "", "/")) return null
        if (uri.port != -1 && uri.port !in 1..65535) return null
        return uri.rawAuthority
    }

    /** Verten i en adresse til egen server, uten protokoll, port og sti. */
    fun vert(adresse: String): String {
        var t = adresse.trim().lowercase().substringAfter("://").substringBefore('/')
        t = t.substringAfterLast('@')
        if (t.startsWith("[")) return t.substringAfter('[').substringBefore(']')
        return if (t.count { it == ':' } == 1) t.substringBefore(':') else t
    }

    /** Egen server (V1) kan bruke HTTP bare på lokalnettet. */
    fun erLokalnett(vert: String): Boolean {
        val v = vert.lowercase()
        if (v == "localhost" || v == "::1" || v.endsWith(".local") || v.endsWith(".lan") || v.endsWith(".home.arpa")) return true
        if (v.startsWith("fe80:") || v.startsWith("fc") && v.contains(':') || v.startsWith("fd") && v.contains(':')) return true
        val deler = v.split('.').map { it.toIntOrNull() }
        if (deler.size == 4 && deler.all { it != null && it in 0..255 }) {
            val (a, b) = deler[0]!! to deler[1]!!
            return a == 10 || a == 127 || (a == 172 && b in 16..31) || (a == 192 && b == 168) || (a == 169 && b == 254)
        }
        // Et navn uten punktum er en maskin på samme nett.
        return v.isNotEmpty() && !v.contains('.') && !v.contains(':')
    }
}
