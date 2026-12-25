package com.skjold.finans.controls

import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

private const val SERVER = "https://finans.eksempel.no"

class LabTest {
  @Test fun callback() {
    val auth = Attempt(SERVER)
    val state = auth.start.queryParameter("state")
    val callback = "com.skjold.finans:/skjold-login?state=$state&code=demo"
    assertEquals("demo",auth.exchange(callback).getString("code"))
    assertThrows(Failure::class.java) { auth.exchange(callback) }
    assertThrows(Failure::class.java) { Attempt(SERVER).exchange(callback) }
    assertThrows(Failure::class.java) { Attempt(SERVER).exchange("other:/skjold-login?code=foo") }
  }

  @Test fun origins() {
    assertEquals(SERVER,server("$SERVER/"))
    for (url in listOf("http://example.org","https://foo@example.org","https://example.org/a","https://example.org?redirect=x")) {
      assertThrows(Failure::class.java) { server(url) }
    }
  }

  @Test fun sync() {
    val item = JSONObject("""{"origin":"$SERVER","token":"fh_example","user":{"id":"user"}}""")
    val client = OkHttpClient.Builder().addInterceptor { chain ->
      val req = chain.request()
      assertEquals("Bearer fh_example",req.header("Authorization"))
      val raw = when (req.url.encodedPath) {
        "/api/me" -> """{"id":"user"}"""
        "/finans/api/transactions" -> {
          assertEquals("x&y",req.url.queryParameter("cursor"))
          """{"transactions":[]}"""
        }
        else -> error("Unknown route")
      }
      Response.Builder().request(req).code(200).protocol(Protocol.HTTP_1_1).message("OK").body(raw.toResponseBody()).build()
    }.build()
    val lab = Lab(client)
    assertEquals("connected",lab.fetch("session",emptyMap(),item){_,_->})
    assertEquals("""{"transactions":[]}""",lab.fetch("transactions",mapOf("cursor" to "x&y"),item){_,_->})
    item.getJSONObject("user").put("id","different")
    assertEquals("expired",assertThrows(Failure::class.java) {lab.fetch("session",emptyMap(),item){_,_->}}.status)
  }
}
