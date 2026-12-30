package no.kristo.skjold.tillit

import java.net.InetAddress
import java.net.Proxy
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLException
import javax.net.ssl.SSLPeerUnverifiedException
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.tls.HandshakeCertificates
import okhttp3.tls.HeldCertificate
import okio.ByteString.Companion.toByteString
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class TillitTest {
  private val servere = mutableListOf<MockWebServer>()
  @Before fun start() { Tillit.installer(); Tillit.fjern() }
  @After fun stopp() { Tillit.fjern(); servere.forEach { it.shutdown() } }

  private fun utsteder() = HeldCertificate.Builder().certificateAuthority(0).commonName("Prøve").build()
  private fun HeldCertificate.der() = certificate.encoded
  private fun HeldCertificate.pin() = "sha256:" + der().toByteString().sha256().hex()
  // Som Skjold OS: serveren sender bare sitt eget sertifikat, ikke utstederen.
  private fun server(ca: HeldCertificate, vararg navn: String): MockWebServer {
    val blad = HeldCertificate.Builder().signedBy(ca).apply { navn.forEach(::addSubjectAlternativeName) }.build()
    return MockWebServer().apply {
      useHttps(HandshakeCertificates.Builder().heldCertificate(blad).build().sslSocketFactory(), false)
      repeat(3) { enqueue(MockResponse().setBody("ok")) }
      start(); servere.add(this)
    }
  }
  /** En helt vanlig klient, slik expo-audio og de andre lager den. Alle navn peker hit. */
  private fun klient() = OkHttpClient.Builder().proxy(Proxy.NO_PROXY).dns(object : Dns {
    override fun lookup(hostname: String) = listOf(InetAddress.getByAddress(hostname, byteArrayOf(127, 0, 0, 1)))
  }).build()
  private fun hent(s: MockWebServer, vert: String, k: OkHttpClient = klient()) =
    k.newCall(Request.Builder().url("https://$vert:${s.port}/").header("Authorization", "Bearer x").build()).execute().use { it.body!!.string() }

  @Test fun laastVertGodtasMedRettUtsteder() {
    val ca = utsteder(); val s = server(ca, "skjold.local", "192.168.1.20")
    val k = klient() // laget før låsen settes
    assertThrows(SSLException::class.java) { hent(s, "skjold.local", k) }
    assertTrue(Tillit.sett(listOf("192.168.1.20", "skjold.local"), ca.der(), ca.pin()))
    assertEquals("ok", hent(s, "skjold.local", k))
    assertFalse(Tillit.avvist())
    Tillit.fjern()
    assertThrows(SSLException::class.java) { hent(s, "skjold.local") }
  }

  @Test fun annenUtstederStoppesFoerNoeSendes() {
    val ca = utsteder(); val falsk = server(utsteder(), "skjold.local")
    assertTrue(Tillit.sett(listOf("skjold.local"), ca.der(), ca.pin()))
    assertThrows(SSLException::class.java) { hent(falsk, "skjold.local") }
    assertEquals(0, falsk.requestCount)
    assertTrue(Tillit.avvist())
    assertFalse(Tillit.avvist())
  }

  @Test fun utstederenGjelderAldriAndreVerter() {
    val ca = utsteder(); val s = server(ca, "musikk.eksempel.no", "10.0.0.9")
    assertTrue(Tillit.sett(listOf("192.168.1.20"), ca.der(), ca.pin()))
    for (vert in listOf("musikk.eksempel.no", "10.0.0.9")) assertThrows(vert, SSLException::class.java) { hent(s, vert) }
    assertEquals(0, s.requestCount)
    assertFalse(Tillit.avvist())
  }

  @Test fun navnetIKontrolleresFortsatt() {
    val ca = utsteder(); val s = server(ca, "10.0.0.9")
    assertTrue(Tillit.sett(listOf("skjold.local"), ca.der(), ca.pin()))
    val feil = assertThrows(SSLException::class.java) { hent(s, "skjold.local") }
    assertTrue(feil.toString(), feil is SSLPeerUnverifiedException)
    assertEquals(0, s.requestCount)
  }

  @Test fun systemetsEgenKlientFoelgerOgsaaLaasen() {
    val ca = utsteder(); val s = server(ca, "localhost")
    assertTrue(Tillit.sett(listOf("skjold.local"), ca.der(), ca.pin()))
    val c = URL("https://localhost:${s.port}/").openConnection(Proxy.NO_PROXY) as HttpsURLConnection
    assertThrows(SSLException::class.java) { c.inputStream }
  }

  @Test fun bareLokaleVerterOgRettKjennemerke() {
    val ca = utsteder()
    for (v in listOf("musikk.eksempel.no", "8.8.8.8", "172.32.0.1", "192.168.1.999", "annen.local", "100.64.0.1", "")) assertFalse(v, Tillit.sett(listOf(v), ca.der(), ca.pin()))
    assertFalse(Tillit.sett(listOf("skjold.local", "eksempel.no"), ca.der(), ca.pin()))
    assertFalse(Tillit.sett(emptyList(), ca.der(), ca.pin()))
    assertFalse(Tillit.sett(listOf("skjold.local"), ca.der(), "sha256:" + "0".repeat(64)))
    assertFalse(Tillit.sett(listOf("skjold.local"), ByteArray(3), "sha256:" + ByteArray(3).toByteString().sha256().hex()))
    assertTrue(Tillit.sett(listOf("10.0.0.5", "172.16.0.1", "SKJOLD.local"), ca.der(), ca.pin().uppercase().replace("SHA256", "sha256")))
  }
}
