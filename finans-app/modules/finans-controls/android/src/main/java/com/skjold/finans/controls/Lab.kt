package com.skjold.finans.controls

import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okio.ByteString.Companion.toByteString
import okio.ByteString.Companion.encodeUtf8
import org.json.JSONObject
import java.security.SecureRandom
import java.util.concurrent.TimeUnit

const val DEFAULT_SERVER = "https://finans.skjold-lab.com"
private const val REDIRECT = "com.skjold.finans:/skjold-login"
private const val CLIENT = "skjoldfinans"
class Failure(val status: String): Exception()
fun ensure(valid: Boolean, status: String = "invalid") {
  if (!valid) throw Failure(status)
}

fun server(url: String): String {
  val parsed = url.toHttpUrl()
  ensure(parsed.isHttps && parsed.encodedPath == "/" && parsed.query == null &&
    parsed.fragment == null && parsed.username.isEmpty() && parsed.password.isEmpty() &&
    url.removeSuffix("/") == parsed.toString().dropLast(1))
  return parsed.toString().dropLast(1)
}

class Attempt(val origin: String) {
  private fun random() = ByteArray(32).also { SecureRandom().nextBytes(it) }
    .toByteString().base64Url().trimEnd('=')
  private val verifier = random()
  private val state = random()
  private var used = false
  val start = "$origin/api/auth/skjold/start".toHttpUrl().newBuilder()
    .addQueryParameter("client", CLIENT).addQueryParameter("redirect", REDIRECT)
    .addQueryParameter("state", state).addQueryParameter("cc_method","S256")
    .addQueryParameter("cc",verifier.encodeUtf8().sha256().base64Url().trimEnd('=')).build()

  fun exchange(url: String): JSONObject {
    ensure(!used)
    used = true
    ensure(url.substringBefore('?') == REDIRECT && '#' !in url)
    val fields = ("https://localhost/?" + url.substringAfter('?')).toHttpUrl()
    ensure(fields.querySize == fields.queryParameterNames.size && fields.queryParameter("state") == state)
    if ("error" in fields.queryParameterNames) throw Failure("cancelled")
    val code = fields.queryParameter("code")
    ensure(!code.isNullOrBlank())
    return JSONObject(mapOf("client" to CLIENT, "redirect" to REDIRECT,
      "code" to code, "code_verifier" to verifier, "device" to "Skjold Finans Android"))
  }
}

class Lab(private val client: OkHttpClient = OkHttpClient.Builder()
    .followRedirects(false).followSslRedirects(false).readTimeout(60,TimeUnit.SECONDS).build()) {
  @Volatile private var stream: Call? = null
  fun cancel() { stream?.cancel() }

  fun request(origin:String, path:String, token:String? = null, body:JSONObject? = null,
              events:((String,String)->Unit)? = null, binary:Boolean = false, delete:Boolean = false, verb:String = "POST"):String {
    val req = Request.Builder().url(server(origin) + path)
    if (token != null) req.header("Authorization","Bearer $token")
    if (delete) req.delete()
    if (body != null) req.method(verb, body.toString().toRequestBody("application/json".toMediaType()))
    if (events != null) req.header("Accept","text/event-stream")
    val call = client.newCall(req.build())
    if (events != null) stream = call
    try {
      call.execute().use { r ->
        if (path == "/finans/api/auth/token" && r.code == 429) return "wait"
        val response = r.body ?: throw Failure("offline")
        if (path == "/finans/api/auth/token" && r.peekBody(4096).string().let {
          runCatching { JSONObject(it).optBoolean("needsTotp") }.getOrDefault(false)
        }) return "totp"
        if (!r.isSuccessful) throw Failure(when(r.code) {
          400 -> "denied"
          401 -> "expired"
          403 -> "forbidden"
          409 -> "confirm"
          else -> "offline"
        })
        if (path == "/api/discovery") {
          val d = JSONObject(response.string())
          ensure(d.optString("app") == "homelab" && d.has("api"))
          if (!d.optBoolean("skjoldInnlogging")) return "disabled"
          return if (r.header("X-Skjold-Finans") == "1") "ready" else "unsupported"
        }
        if (binary) {
          val type = response.contentType().toString().substringBefore(';')
          val avatar = path == "/api/me/avatar"
          ensure(type in listOf("image/png","image/jpeg","image/webp") || (!avatar && type == "application/pdf"))
          val limit = (if (avatar) 2L else 32L)*1024*1024
          ensure(!response.source().request(limit+1))
          val bytes = response.source().readByteString()
          ensure(bytes.size > 0)
          return "data:$type;base64,"+bytes.base64()
        }
        if (events == null) return response.string()
        ensure(response.contentType()?.subtype == "event-stream")
        var event = ""
        val data = mutableListOf<String>()
        while (!call.isCanceled()) {
          val line = response.source().readUtf8Line() ?: throw Failure("offline")
          when {
            line.startsWith("event:") -> event = line.drop(6).trim()
            line.startsWith("data:") -> data.add(line.drop(5).removePrefix(" "))
            line.isEmpty() -> {
              if (data.isNotEmpty()) {
                val value = data.joinToString("\n")
                events(event,value)
                if (event == "done") return value
                if (event == "error") throw Failure("denied")
              }
              data.clear()
              event = ""
            }
          }
        }
        throw Failure("cancelled")
      }
    } finally {
      if (events != null) stream = null
    }
  }

  fun fetch(action:String, f:Map<String,String>, session:JSONObject, emit:(String,String)->Unit):String {
    val origin = session.getString("origin")
    val token = session.getString("token")
    when(action) {
      "session", "profile" -> {
        val me = JSONObject(request(origin,"/api/me",token))
        ensure(me.getString("id") == session.getJSONObject("user").getString("id"),"expired")
        if (action == "session") return "connected"
        val profile = JSONObject().put("name",me.optString("displayName",me.optString("name",me.optString("username"))))
        if (me.optString("avatarUrl").startsWith("/api/me/avatar")) {
          runCatching { request(origin,"/api/me/avatar",token,binary=true) }.onSuccess { profile.put("photo",it) }
        }
        return profile.toString()
      }
      "deleteHome", "leaveHome" -> {
        val id = f["folderId"]?.toLongOrNull()?.takeIf { it > 0 } ?: throw Failure("invalid")
        val path = "/finans/api/folders/$id"
        if (action == "deleteHome") return request(origin,path,token,delete=true)
        val member = f["memberId"]?.toLongOrNull()?.takeIf { it > 0 } ?: throw Failure("invalid")
        return request(origin,"$path/members/$member",token,delete=true)
      }
      "homePhoto", "setHomePhoto" -> {
        val id = f["folderId"]?.toLongOrNull()?.takeIf { it > 0 } ?: throw Failure("invalid")
        val path = "/finans/api/folders/$id/bg"
        if (action == "homePhoto") return request(origin,path,token,binary=true)
        val image = f["image"] ?: throw Failure("invalid")
        return request(origin,path,token,JSONObject().put("image",image),verb="PUT")
      }
      "editTransaction", "deleteTransaction" -> {
        val id = f["id"]?.toLongOrNull()?.takeIf { it > 0 } ?: throw Failure("invalid")
        val path = "/finans/api/transactions/$id"
        if (action == "deleteTransaction") return request(origin,path,token,delete=true)
        return request(origin,path,token,JSONObject(f["patch"] ?: throw Failure("invalid")),verb="PATCH")
      }
      "deleteReceipt" -> {
        val id = f["receiptId"].orEmpty()
        ensure(id.matches(Regex("[a-zA-Z0-9_-]{1,128}")))
        return request(origin,"/finans/api/receipts/$id",token,delete=true)
      }
      "receiptFile" -> {
        val id = f["receiptId"].orEmpty()
        ensure(id.matches(Regex("[a-zA-Z0-9_-]{1,128}")))
        return request(origin,"/finans/api/receipts/$id/file",token,binary=true)
      }
      "transactions" -> {
        val url = "$origin/finans/api/transactions?limit=500".toHttpUrl().newBuilder()
        f["cursor"]?.let { url.addQueryParameter("cursor",it) }
        return request(origin,url.build().toString().removePrefix(origin),token)
      }
      "logo" -> {
        ensure(f["country"] in listOf("NO","SE") && f["name"].orEmpty().length in 1..60)
        return request(origin,"/finans/api/merchants/logo/flash",token,JSONObject(f))
      }
      "topics" -> return request(origin,"/finans/api/receipt-topics",token)
      "changeTopic" -> return request(origin,"/finans/api/receipt-topics",token,JSONObject(f))
      "bootstrap","overview","folders" -> return request(origin,"/finans/api/$action",token)
      "models" -> return request(origin,"/api/chat/models",token)
      "calendars" -> return request(origin,"/api/kalender/calendars",token)
      else -> {
        val path = when(action) {
          "receipt" -> "/finans/api/search/ask"
          "calendar" -> "/api/glimt/agent"
          "chat" -> "/api/chat/send"
          else -> throw Failure("invalid")
        }
        return request(origin,path,token,JSONObject(f.getValue("body")),if(action=="chat") emit else null)
      }
    }
  }
}
