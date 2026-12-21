package no.skjold.core

import no.skjold.core.model.User
import no.skjold.core.session.Session
import org.junit.Assert.*
import org.junit.Test

class OfflineOwnerTest {
    private val first = Session(serverUrl = "https://media.a.test", enteredUrl = "https://media.a.test",
        serverId = "server", user = User("a", "bruker"), token = "økt")

    @Test fun kontobytte() {
        val owner = OfflineOwner.forSession(first)
        assertNotEquals("guest", owner.key)
        assertNotEquals(owner, OfflineOwner.forSession(first.copy(user = User("b", "bruker"))))
        assertNotEquals(owner, OfflineOwner.forSession(first.copy(enteredUrl = "https://media.b.test")))
        assertNotEquals(owner, OfflineOwner.forSession(first.copy(serverId = "ny")))
        assertNotEquals(owner, OfflineOwner.forSession(first.copy(token = null)))
        assertNotEquals(owner, OfflineOwner.forSession(first.copy(user = null)))
        assertEquals(owner, OfflineOwner.forSession(first.copy(token = "fornyet", serverUrl = "https://lokal.test")))
    }
}
