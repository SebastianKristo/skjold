package no.skjold.core.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import no.skjold.core.api.isNetworkError
import no.skjold.core.api.userMessage

sealed interface Async<out T> {
    data object Loading : Async<Nothing>
    data class Success<T>(val value: T) : Async<T>
    data class Failure(val message: String, val offline: Boolean) : Async<Nothing>
}

/**
 * Generic "load something and keep it across navigation" ViewModel used by simple screens.
 *
 * Lasteren får høyst [timeoutMs]. Svarer ikke serveren innen da, vises en norsk feil med «Prøv igjen» i stedet for en
 * spinner som går for alltid. Alle feil (også rare JSON-svar) blir til [Async.Failure], aldri et krasj.
 */
class AsyncViewModel<T>(
    private val timeoutMs: Long = DEFAULT_TIMEOUT_MS,
    // Sist, så `AsyncViewModel { … }` (TV-appen) fortsatt virker
    private val loader: suspend () -> T,
) : ViewModel() {
    private val _state = MutableStateFlow<Async<T>>(Async.Loading)
    val state: StateFlow<Async<T>> = _state.asStateFlow()
    private var job: Job? = null
    private var loadedAt = 0L
    /** Når lastingen som ga dataene som vises, startet (endringer etter dette er kanskje ikke med). */
    private var loadStartedAt = 0L

    init {
        reload()
    }

    /** @param silent keep showing the old value while reloading. */
    fun reload(silent: Boolean = false) {
        // En stille omlasting («nytt i biblioteket» hvert 30. sekund) skal ikke avbryte en første lasting som pågår.
        // Før startet den lastingen på nytt hver gang, og på en treg server (Jellyfin som skanner) ble Hjem aldri ferdig.
        if (silent && _state.value !is Async.Success && job?.isActive == true) return
        job?.cancel()
        job = viewModelScope.launch {
            val startedAt = System.currentTimeMillis()
            if (!silent || _state.value !is Async.Success) _state.value = Async.Loading
            _state.value = try {
                // withTimeoutOrNull, ikke withTimeout: TimeoutCancellationException er en CancellationException og
                // ville blitt kastet videre under, så skjermen hadde stått og lastet for alltid.
                var done = false
                val value = withTimeoutOrNull(timeoutMs) { loader().also { done = true } }
                if (!done) {
                    if (silent && _state.value is Async.Success) return@launch
                    Async.Failure(TIMEOUT_MESSAGE, offline = true)
                } else {
                    @Suppress("UNCHECKED_CAST")
                    Async.Success(value as T).also {
                        loadedAt = System.currentTimeMillis()
                        loadStartedAt = startedAt
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (silent && _state.value is Async.Success) return@launch
                Async.Failure(e.userMessage(), e.isNetworkError())
            }
        }
    }

    fun refreshIfOlderThan(ms: Long) {
        if (loadedAt != 0L && System.currentTimeMillis() - loadedAt > ms) reload(silent = true)
    }

    /**
     * Last på nytt i stillhet når dataene er eldre enn [ms], eller når noe er endret siden lastingen startet
     * ([changedAt], f.eks. fremdrift fra spilleren eller «Merk som sett»).
     */
    fun refreshIfStale(ms: Long, changedAt: Long) {
        if (loadedAt == 0L) return
        if (System.currentTimeMillis() - loadedAt > ms || changedAt >= loadStartedAt) reload(silent = true)
    }

    fun update(transform: (T) -> T) {
        val s = _state.value
        if (s is Async.Success) _state.value = Async.Success(transform(s.value))
    }

    companion object {
        /** Høyst så lenge en skjerm venter på serveren før den viser feil. */
        const val DEFAULT_TIMEOUT_MS = 30_000L
        const val TIMEOUT_MESSAGE = "Serveren svarte ikke i tide. Sjekk at den kjører, og prøv igjen."
    }
}
