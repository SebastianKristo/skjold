package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * Innloggingslaget i Torget etter Skjold-OS/Studio/INNLOGGING.md (kontraktversjon [VERSJON]).
 *
 * Laget gjør alle kall mot Skjold og gir skjermene en tilstand og en feil. Det har ingen farger, tekster eller
 * oppsett. Skjermene kaller bare dette laget og gjør ingen nettverkskall selv. Når Skjold endrer en funksjon, endres
 * den her (og i [Paring]) uten at skjermene røres.
 *
 * Koder, bevis, tilgang, passord og e-postadresser logges aldri.
 */
class Innlogging(
    private val lager: Lager,
    private val nett: Nett,
    private val omraade: CoroutineScope,
    /** Monoton klokke i millisekunder. */
    private val klokke: () -> Long,
    private val pause: suspend (Long) -> Unit = { delay(it) },
) {
    /** Funksjonene i kontraktens punkt 3. */
    enum class Funksjon { F1, F2, F3, F4, F5, F6, F7, F8, F9, V1, V2, V3 }

    /** Hvor en funksjon gjennomføres i Torget i dag. */
    enum class Sted { I_APPEN, I_NETTLESER, MANGLER, GJELDER_IKKE }

    data class Plass(val sted: Sted, val rute: String)

    /** Tilstandene i kontraktens punkt 7. */
    sealed interface Tilstand {
        data object IngenServer : Tilstand
        data class Klar(val domene: String) : Tilstand

        /** Koden skal skrives i Skjold OS. [utloper] er på samme klokke som laget fikk. */
        /**
         * [kjennemerke] er serverens kjennemerke til sammenligning med det Skjold OS viser ved koden. Null på
         * offentlig adresse og når serveren ikke har egen utsteder.
         */
        data class Venter(val domene: String, val kode: String, val utloper: Long, val godkjenning: String, val kjennemerke: String? = null) : Tilstand
        /** F4 Passord og tofaktor. Brukes ikke før Skjold har ruter for det. */
        data class KreverEngangskode(val domene: String) : Tilstand
        data class Innlogget(val domene: String) : Tilstand
        data object Utlogget : Tilstand
    }

    /**
     * Feilene i kontraktens punkt 7. «Avbrutt» er ikke en feil: laget går stille tilbake til klar. FEIL_UTSTEDER:
     * serveren på den lokale adressen har en annen sertifikatutsteder enn den brukeren godkjente. Da sendes ingenting.
     */
    enum class Feil { AVSLAATT, UTLOPT, FEIL_KODE, INGEN_KONTAKT, IKKE_TILGANG, FOR_MANGE_FORSOK, UGYLDIG_ADRESSE, UGYLDIG_SVAR, LAGRING, FEIL_UTSTEDER }

    /** Det sikre lageret på enheten. Adressene er adressen til Skjold OS, slik [Paring.opphav] gir den. */
    interface Lager {
        /** Skjold-domenet brukeren har valgt (F5), også før innlogging. */
        var valgt: String?

        /**
         * Henter domenet de andre Skjold-appene på enheten deler, når det er nyere enn [valgt]. Kan ta tid, fordi de
         * andre appene må svare. Kalles bare herfra, aldri når appen starter.
         */
        suspend fun hentDelt()

        /** Domenet det finnes en lagret tilgang for, eller null. */
        val server: String?
        fun tilgang(): String?

        /** Kjennemerket til utstederen Torget er låst til på en lokal adresse, eller null. Deles aldri med andre apper. */
        val laas: String?
        fun lagre(opphav: String, tilgang: String, laas: String?)
        fun glem()
    }

    /** Svaret på et kall. [status] er 0 når serveren ikke kunne nås, og [FEIL_UTSTEDER] når låsen ikke stemte. */
    data class Svar(val status: Int, val kropp: String = "") {
        companion object {
            /** Sertifikatkjeden endte ikke i utstederen brukeren godkjente. Ingenting ble sendt. */
            const val FEIL_UTSTEDER = -1
        }
    }

    /**
     * Nettverket. Bare HTTPS mot domenet brukeren har valgt, uten omdirigering og alltid med vanlig
     * sertifikatkontroll. Med [laas] må kjeden i tillegg ende i utstederen med det kjennemerket.
     */
    interface Nett {
        suspend fun send(adresse: String, kropp: String, laas: String?): Svar
        suspend fun slett(adresse: String, tilgang: String, laas: String?): Svar

        /** Henter en liten, åpen fil (utstedersertifikatet). Null når den ikke kunne hentes. */
        suspend fun hent(adresse: String): ByteArray?
    }

    private val _tilstand = MutableStateFlow(les())
    val tilstand: StateFlow<Tilstand> = _tilstand

    private val _feil = MutableStateFlow<Feil?>(null)
    val feil: StateFlow<Feil?> = _feil

    private val _arbeider = MutableStateFlow(false)

    /** Sann mens laget venter på første svar fra serveren. */
    val arbeider: StateFlow<Boolean> = _arbeider

    private var jobb: Job? = null

    private fun les(): Tilstand {
        lager.server?.let { return Tilstand.Innlogget(Paring.vert(it)) }
        return lager.valgt?.let { Tilstand.Klar(Paring.vert(it)) } ?: Tilstand.IngenServer
    }

    /** Skjold-domenet til visning («sky.example.org»), eller null. Følger tilstanden og slår ikke opp i lageret. */
    val domene: String?
        get() = when (val t = _tilstand.value) {
            is Tilstand.Klar -> t.domene
            is Tilstand.Venter -> t.domene
            is Tilstand.KreverEngangskode -> t.domene
            is Tilstand.Innlogget -> t.domene
            Tilstand.IngenServer, Tilstand.Utlogget -> null
        }

    /**
     * Leser lageret på nytt, for eksempel når innloggingen åpnes. Da kommer et domene som er satt i en annen
     * Skjold-app med, og «utlogget» blir til «klar» når domenet fortsatt er kjent.
     */
    suspend fun oppfrisk() {
        if (jobb?.isActive == true) return
        // Vis det enheten alt vet med en gang. Det delte domenet kan komme litt senere.
        _tilstand.value = les()
        if (lager.server == null) lager.hentDelt()
        if (jobb?.isActive != true) _tilstand.value = les()
    }

    fun nullstillFeil() {
        _feil.value = null
    }

    /**
     * F5 Finn eller bytt server. Adressene regnes ut fra domenet i [Plassholder]. Et nytt domene
     * sletter tilgangen til det gamle fra enheten.
     */
    fun velgDomene(tekst: String): Boolean {
        val opphav = Paring.opphav(tekst)
        if (opphav == null) {
            _feil.value = Feil.UGYLDIG_ADRESSE
            return false
        }
        avbryt()
        if (lager.server != null && lager.server != opphav) glemMedTilbakekalling()
        lager.valgt = opphav
        _feil.value = null
        _tilstand.value = les()
        return true
    }

    /**
     * F1 Logg inn med Skjold: paring (kontraktens punkt 7). Laget ber om en kode, går til [Tilstand.Venter] og spør
     * serveren til brukeren har godkjent koden i Skjold OS, koden er utløpt eller noen avbryter.
     */
    fun loggInn(): Job? {
        if (jobb?.isActive == true) return jobb
        val opphav = lager.valgt ?: run {
            _tilstand.value = Tilstand.IngenServer
            return null
        }
        _feil.value = null
        _arbeider.value = true
        return omraade.launch {
            try {
                val forste = nett.send(Paring.startAdresse(opphav), Paring.startKropp(), null)
                val start = if (forste.status == 200) Paring.lesStart(forste.kropp) else null
                if (start == null) {
                    _feil.value = if (forste.status == 200) Feil.UGYLDIG_SVAR else startfeil(forste.status)
                    return@launch
                }
                val utloper = klokke() + Paring.VARIGHET_MS
                // Lokal adresse med egen utsteder: Torget regner selv ut kjennemerket fra utstedersertifikatet og
                // viser det sammen med koden. Resten av paringen er låst til den utstederen.
                val laas = if (Paring.lokal(opphav)) Kjennemerke.lesTillit(forste.kropp) else null
                if (laas != null && nett.hent(Paring.utsteder(opphav))?.let(Kjennemerke::fraFil) != laas) {
                    _feil.value = Feil.UGYLDIG_SVAR
                    return@launch
                }
                _arbeider.value = false
                _tilstand.value = Tilstand.Venter(Paring.vert(opphav), start.kode, utloper, Paring.godkjenning(opphav, start.ref), laas?.let(Kjennemerke::kort))
                while (klokke() < utloper) {
                    pause(Paring.VENT_MS)
                    val svar = nett.send(Paring.hentAdresse(opphav), Paring.hentKropp(start), laas)
                    when (svar.status) {
                        200 -> {
                            val tilgang = Paring.lesTilgang(svar.kropp)
                            when {
                                // Feil form, eller en tilgang utstedt til en annen app enn Torget.
                                tilgang == null -> _feil.value = Feil.UGYLDIG_SVAR
                                // Serveren oppgir et annet kjennemerke enn det brukeren så ved koden.
                                laas != null && Kjennemerke.lesTillit(svar.kropp).let { it != null && it != laas } -> _feil.value = Feil.UGYLDIG_SVAR
                                runCatching { lager.lagre(opphav, tilgang, laas) }.isFailure -> _feil.value = Feil.LAGRING
                            }
                            return@launch
                        }
                        401 -> { _feil.value = Feil.UTLOPT; return@launch }
                        403, 404 -> { _feil.value = Feil.AVSLAATT; return@launch }
                        429 -> { _feil.value = Feil.FOR_MANGE_FORSOK; return@launch }
                        Svar.FEIL_UTSTEDER -> { _feil.value = Feil.FEIL_UTSTEDER; return@launch }
                        // 202: venter på godkjenning. Alt annet: uten nett mens nettleseren er framme. Prøv igjen.
                        else -> Unit
                    }
                }
                _feil.value = Feil.UTLOPT
            } finally {
                _arbeider.value = false
                _tilstand.value = les()
            }
        }.also { jobb = it }
    }

    /** Avbryter en innlogging som venter. */
    fun avbryt() {
        jobb?.cancel()
        jobb = null
    }

    /** F8: bruk en annen konto på samme Skjold-domene. */
    fun brukAnnenKonto() {
        val opphav = lager.valgt
        avbryt()
        glemMedTilbakekalling()
        lager.valgt = opphav
        _feil.value = null
        _tilstand.value = les()
    }

    /** F9 Logg ut: tilgangen slettes fra enheten med en gang og trekkes tilbake på serveren. */
    fun loggUt() {
        val opphav = lager.valgt
        avbryt()
        glemMedTilbakekalling()
        // Domenet er ikke hemmelig og beholdes, så brukeren slipper å skrive det igjen.
        lager.valgt = opphav
        _feil.value = null
        _tilstand.value = Tilstand.Utlogget
    }

    /** F6 Opprett konto og F7 Glemt passord skjer i Skjold OS i nettleseren til Skjold har endepunkter for dem. */
    fun opprettKonto(): String? = lager.valgt?.let(Paring::opprettKonto)

    fun glemtPassord(): String? = lager.valgt?.let(Paring::glemtPassord)

    /** Skjold OS i nettleseren uten paring, for servere som ikke kjenner Torget ennå. */
    fun nettleser(): String? = lager.valgt?.let(Paring::nettleser)

    private fun glemMedTilbakekalling() {
        val opphav = lager.server
        val tilgang = if (opphav != null) lager.tilgang() else null
        val laas = lager.laas?.takeIf { opphav != null && Paring.lokal(opphav) }
        lager.glem()
        // Uten nett blir tilgangen stående på serveren. Brukeren kan trekke den tilbake under Mine enheter i Skjold OS.
        // Stemmer ikke utstederen lenger, sendes ingenting, og brukeren får vite det.
        if (opphav != null && tilgang != null) omraade.launch {
            if (nett.slett(Paring.tilbakekalling(opphav), tilgang, laas).status == Svar.FEIL_UTSTEDER) _feil.value = Feil.FEIL_UTSTEDER
        }
    }

    companion object {
        const val VERSJON = "0.4"

        /** Svaret på forespørselen om en kode, som feil. 400 betyr at serveren ikke har Torget som tjeneste. */
        fun startfeil(status: Int): Feil = when (status) {
            400, 403 -> Feil.IKKE_TILGANG
            429 -> Feil.FOR_MANGE_FORSOK
            else -> Feil.INGEN_KONTAKT
        }

        /** Hvor hver funksjon i kontrakten ligger i Torget i dag, og hvilken rute den kaller. */
        val KART: Map<Funksjon, Plass> = mapOf(
            Funksjon.F1 to Plass(Sted.I_APPEN, "POST ${Plassholder.PARING_START}, POST ${Plassholder.PARING_HENT}; koden godkjennes i nettleseren på ${Plassholder.godkjenning("<ref>")}"),
            Funksjon.F2 to iAppen(Plassholder.F2_PASSNOKKEL),
            Funksjon.F3 to iAppen(Plassholder.F3_QR),
            Funksjon.F4 to iAppen(Plassholder.F4_PASSORD),
            Funksjon.F5 to Plass(Sted.I_APPEN, "ingen (domenet lagres på enheten og deles med Skjold-appene)"),
            Funksjon.F6 to konto(Plassholder.F6_OPPRETT_KONTO),
            Funksjon.F7 to konto(Plassholder.F7_GLEMT_PASSORD),
            Funksjon.F8 to Plass(Sted.I_APPEN, "ingen (lagret domene og tilgang)"),
            Funksjon.F9 to Plass(Sted.I_APPEN, "DELETE ${Plassholder.F9_LOGG_UT}"),
            Funksjon.V1 to Plass(Sted.GJELDER_IKKE, "Torget har ingen egen server"),
            Funksjon.V2 to Plass(Sted.I_APPEN, "ingen (katalogen virker uten konto)"),
            Funksjon.V3 to Plass(Sted.GJELDER_IKKE, "ingen demo på Android"),
        )

        /** En tom plassholder betyr at funksjonen mangler. */
        private fun iAppen(rute: String?) = if (rute == null) Plass(Sted.MANGLER, "tom plassholder") else Plass(Sted.I_APPEN, rute)

        private fun konto(rute: String?) = when {
            rute == null -> Plass(Sted.MANGLER, "tom plassholder")
            Plassholder.KONTO_I_APPEN -> Plass(Sted.I_APPEN, rute)
            else -> Plass(Sted.I_NETTLESER, "GET $rute på Skjold OS")
        }
    }
}
