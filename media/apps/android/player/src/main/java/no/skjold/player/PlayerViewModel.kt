package no.skjold.player

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import no.skjold.core.Skjold

/** Owns the [PlayerController] (and thus the ExoPlayer) for the lifetime of a player screen. */
class PlayerViewModel(application: Application) : AndroidViewModel(application) {
    val controller = PlayerController(application, viewModelScope)

    private var loadedKey: String? = null

    private val _party = MutableStateFlow<PartySync?>(null)
    /** «Se sammen»: rommet spilleren følger (null = vanlig avspilling). */
    val party: StateFlow<PartySync?> = _party.asStateFlow()

    /** Loads once per (item, start, offline) – safe to call from composition effects. */
    fun loadOnce(itemId: String, startPosition: Double?, offline: Boolean) {
        val key = "$itemId|$startPosition|$offline"
        if (loadedKey == key) return
        loadedKey = key
        controller.load(itemId, startPosition, offline)
    }

    /**
     * Følg «Se sammen»-rommet med [code] (enheten må være med i det, se [no.skjold.core.party.PartyManager]).
     * Null eller et rom vi ikke er med i: slutt å følge.
     */
    fun followParty(code: String?) {
        val current = _party.value
        val session = code?.let { Skjold.graph.party.session(it) }
        if (current != null && current.session === session) return
        current?.stop()
        _party.value = session?.let { PartySync(controller, it, viewModelScope).also(PartySync::start) }
    }

    override fun onCleared() {
        _party.value?.stop()
        controller.release()
    }
}
