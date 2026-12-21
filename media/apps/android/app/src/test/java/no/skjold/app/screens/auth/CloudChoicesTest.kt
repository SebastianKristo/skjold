package no.skjold.app.screens.auth

import org.junit.Assert.*
import org.junit.Test

class CloudChoicesTest {
    @Test fun methodsPreserveChoiceAndReturnToMedia() {
        for (method in listOf("skjold", "qr", "passord", "passkey", "reset")) {
            val url = discoveryUrl(method, "state-1", "eksempel.no")
            assertEquals("hjem.eksempel.no", url.host)
            assertEquals("/finn-tjeneste", url.encodedPath)
            assertEquals("media", url.queryParameter("tjeneste"))
            assertEquals("skjoldmedia://finn", url.queryParameter("redirect_uri"))
            assertEquals("state-1", url.queryParameter("state"))
            assertEquals(method.takeUnless { it == "skjold" }, url.queryParameter("login_hint"))
        }
    }

    @Test fun onlyAcceptHttpsServersWithoutCredentials() {
        assertEquals("https://media.example.org:7979/path", discoveredServer("https://media.example.org:7979/path/"))
        listOf(null, "http://local", "https://u:p@example.org", "https://example.org?x", "file:///x")
            .forEach { assertNull(discoveredServer(it)) }
    }
}
