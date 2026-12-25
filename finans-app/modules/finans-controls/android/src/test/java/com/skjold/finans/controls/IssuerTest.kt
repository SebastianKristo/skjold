package com.skjold.finans.controls

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import okio.ByteString.Companion.toByteString
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test

class IssuerTest {
  private val servers = mutableListOf<MockWebServer>()
  @After fun stop() = servers.forEach { it.shutdown() }

  private fun authority() = HeldCertificate.Builder().certificateAuthority(0).commonName("Skjold OS test").build()
  private fun issuer(ca: HeldCertificate): Issuer {
    val der = ca.certificate.encoded.toByteString()
    return Issuer(der.base64(), "sha256:" + der.sha256().hex())
  }
  // Som Skjold OS: serveren sender bare sitt eget sertifikat, ikke utstederen.
  private fun serve(ca: HeldCertificate, name: String = "localhost"): MockWebServer {
    val leaf = HeldCertificate.Builder().signedBy(ca).addSubjectAlternativeName(name).build()
    return MockWebServer().apply {
      useHttps(HandshakeCertificates.Builder().heldCertificate(leaf).build().sslSocketFactory(), false)
      repeat(3) { enqueue(MockResponse().setBody("""{"id":"user"}""")) }
      start()
      servers.add(this)
    }
  }
  private fun MockWebServer.origin() = "https://localhost:$port"
  private fun status(work: () -> Unit) = assertThrows(Failure::class.java) { work() }.status

  @Test fun sameIssuerIsAccepted() {
    val ca = authority()
    val lab = Lab().lockedTo(issuer(ca))
    assertEquals("""{"id":"user"}""", lab.request(serve(ca).origin(), "/api/me", "skm_test"))
    // Serversertifikatet fornyes under samme utsteder.
    assertEquals("""{"id":"user"}""", lab.request(serve(ca).origin(), "/api/me", "skm_test"))
  }

  @Test fun otherIssuerIsStoppedBeforeAnythingIsSent() {
    val lab = Lab().lockedTo(issuer(authority()))
    val other = serve(authority())
    assertEquals("issuer", status { lab.request(other.origin(), "/api/me", "skm_test") })
    assertEquals("issuer", status { lab.plain(other.origin(), "/api/pair-claim", null, "{}") })
    assertEquals(0, other.requestCount)
  }

  @Test fun hostNameIsStillChecked() {
    val ca = authority()
    val wrong = serve(ca, "skjold.local")
    assertEquals("issuer", status { Lab().lockedTo(issuer(ca)).request(wrong.origin(), "/api/me", "skm_test") })
    assertEquals(0, wrong.requestCount)
  }

  @Test fun markMustBelongToTheCertificate() {
    val der = authority().certificate.encoded.toByteString()
    assertEquals("issuer", status { Issuer(der.base64(), "sha256:" + "0".repeat(64)) })
    assertEquals("invalid", status { Issuer("ikke base64!", "sha256:" + "0".repeat(64)) })
  }

  @Test fun unlockedClientKeepsTheOrdinaryCheck() {
    val unknown = serve(authority())
    assertThrows(javax.net.ssl.SSLException::class.java) { Lab().request(unknown.origin(), "/api/me", "skm_test") }
    assertEquals("invalid", status { Lab().plain(unknown.origin(), "/api/pair-start", null, "{}") })
    assertEquals(0, unknown.requestCount)
  }

  @Test fun plainKeepsTheStatusCode() {
    val ca = authority()
    val server = MockWebServer().apply {
      val leaf = HeldCertificate.Builder().signedBy(ca).addSubjectAlternativeName("localhost").build()
      useHttps(HandshakeCertificates.Builder().heldCertificate(leaf).build().sslSocketFactory(), false)
      enqueue(MockResponse().setResponseCode(202))
      enqueue(MockResponse().setResponseCode(302).setHeader("Location", "https://finans.eksempel.no/"))
      start()
      servers.add(this)
    }
    val lab = Lab().lockedTo(issuer(ca))
    assertEquals(202, JSONObject(lab.plain(server.origin(), "/api/pair-claim", null, "{}")).getInt("status"))
    assertEquals(302, JSONObject(lab.plain(server.origin(), "/api/me", "skm_test", null)).getInt("status"))
  }
}
