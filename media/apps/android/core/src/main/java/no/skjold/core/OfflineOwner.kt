package no.skjold.core

import java.security.MessageDigest
import no.skjold.core.session.Session

// Eldre filer uten eier må ikke arves av den første som logger inn.
data class OfflineOwner(val key: String) {
    init { require(key == "guest" || key.matches(Regex("[0-9a-f]{64}"))) }
    companion object {
        fun forSession(s: Session): OfflineOwner {
            val url = s.enteredUrl ?: s.serverUrl
            val user = s.user?.id
            if (!s.isLoggedIn || url.isNullOrBlank() || user.isNullOrBlank()) return OfflineOwner("guest")
            val id = listOf(url, s.serverId.orEmpty(), user).joinToString("") { "${it.length}:$it" }
            return OfflineOwner(MessageDigest.getInstance("SHA-256").digest(id.toByteArray()).joinToString("") { "%02x".format(it) })
        }
    }
}
