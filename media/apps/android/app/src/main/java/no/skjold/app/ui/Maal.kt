package no.skjold.app.ui

/** MÅLEBYGG, skal ikke flettes: deler av tegningen som kan slås av ved oppstart (`am start … --es maal plass,merke`). */
object Maal {
    @Volatile var av: Set<String> = emptySet()
    fun uten(navn: String): Boolean = navn in av
}
