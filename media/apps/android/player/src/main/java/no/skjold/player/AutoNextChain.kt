package no.skjold.player

/** Hva kortet «Neste episode» gjør. */
enum class AutoNextMode {
    /** «Spill av om 10» med fyll som går; neste starter av seg selv ved 0. */
    COUNTDOWN,

    /** Tre episoder på rad har startet av seg selv: bare «Spill av neste», videoen stopper på slutten. */
    MANUAL,

    /** «Spill neste episode automatisk» er av (eller vi følger verten i «Se sammen»): bare «Spill av nå». */
    OFF,
}

/**
 * «Neste episode»: hvor mange episoder på rad som har startet av seg selv (nedtellingen nådde 0 uten at noen gjorde
 * noe). Samme regler som webklienten (`web/src/player/autoNext.ts`) og Apple (`AutoNextChain.swift`).
 *
 * Et objekt, så telleren lever mellom episodene og spillerskjermene i samme prosess. Den lagres ikke: en ny
 * app-start begynner på null.
 */
object AutoNextChain {
    /** Så mange episoder på rad kan starte av seg selv før spilleren venter på brukeren. */
    const val LIMIT = 3

    /** Sekunder kortet teller ned før neste episode starter. */
    const val COUNTDOWN_SECONDS = 10

    /** TV: så lenge etter at kortet kom blir et trykk på «Spill av» ignorert (knappen får fokus av seg selv). */
    const val TV_PRESS_GUARD_MS = 1_000L

    @Volatile
    var count = 0
        private set

    /** Episoden som starter av seg selv nå (så vi vet at den ikke ble startet av brukeren). */
    @Volatile
    private var pending: String? = null

    /** Brukeren gjorde noe (trykk, tast, fjernkontroll, pause, spoling, «Spill av nå»): telleren starter på nytt. */
    fun userActed() {
        count = 0
        pending = null
    }

    /** Nedtellingen nådde 0: [nextId] starter av seg selv. */
    fun autoAdvanced(nextId: String) {
        count++
        pending = nextId
    }

    /** Spilleren starter [itemId]. Var det ikke den som skulle starte av seg selv, startet brukeren noe selv. */
    fun itemStarted(itemId: String) {
        if (pending != itemId) count = 0
        pending = null
    }

    fun mode(autoPlayNext: Boolean, followsHost: Boolean): AutoNextMode = when {
        !autoPlayNext || followsHost -> AutoNextMode.OFF
        count >= LIMIT -> AutoNextMode.MANUAL
        else -> AutoNextMode.COUNTDOWN
    }
}
