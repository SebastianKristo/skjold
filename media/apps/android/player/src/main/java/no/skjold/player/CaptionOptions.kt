package no.skjold.player

import androidx.compose.runtime.mutableStateMapOf
import no.skjold.core.Skjold

object CaptionOptions {
    val fields = linkedMapOf(
        "Skrift" to listOf("Standard", "Antikva", "Fast bredde"),
        "Tekststørrelse" to listOf("Normal", "Liten", "Stor", "Ekstra stor"),
        "Tekstfarge" to listOf("Hvit", "Gul", "Lyseblå"),
        "Plassering" to listOf("Nederst", "Litt høyere", "Øverst")
    )
    private val values = mutableStateMapOf<String,String>()
    private val prefs get() = Skjold.graph.context.getSharedPreferences("captions",0)
    private fun key(name:String) = Skjold.graph.session.current.user?.id.orEmpty() + ":" + name
    fun current(name:String) = values[key(name)] ?: prefs.getString(key(name),null) ?: fields.getValue(name).first()
    fun save(name:String, value:String) {
        values[key(name)] = value
        prefs.edit().putString(key(name),value).apply()
    }
}
