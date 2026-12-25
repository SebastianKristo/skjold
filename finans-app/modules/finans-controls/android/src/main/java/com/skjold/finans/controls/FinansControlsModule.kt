package com.skjold.finans.controls

import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import android.net.Uri
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.Executors
import org.json.JSONObject

class FinansControlsModule : Module() {
  private val unlocked = Lab()
  // Klienten økten bruker: låst til utstederen når økten har et kjennemerke, ellers vanlig kontroll.
  @Volatile private var lab = unlocked
  private var lockedPin: String? = null
  private fun lock(session: JSONObject?) {
    val pin = session?.optString("pin").orEmpty()
    if (pin == lockedPin.orEmpty()) return
    lab = if (pin.isEmpty()) unlocked else unlocked.lockedTo(Issuer(session!!.getString("der"), pin))
    lockedPin = pin
  }
  private val queue = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())
  private val store by lazy { SessionStore(requireNotNull(appContext.reactContext)) }
  private var pending: Pair<Attempt,Promise>? = null
  private var verified: String? = null

  private var observingFold = false
  private var foldJob: Job? = null

  private fun trackFold() {
    foldJob?.cancel()
    if (!observingFold) return
    val activity = appContext.currentActivity ?: return
    foldJob = CoroutineScope(Dispatchers.Main).launch {
      WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity).collect { info ->
        val feature = info.displayFeatures.filterIsInstance<FoldingFeature>().firstOrNull { it.isSeparating }
        val density = activity.resources.displayMetrics.density
        val vertical = feature?.orientation == FoldingFeature.Orientation.VERTICAL
        val bounds = feature?.bounds
        sendEvent("foldChange", mapOf(
          "vertical" to vertical,
          "start" to ((if (vertical) bounds?.left else bounds?.top) ?: 0) / density,
          "end" to ((if (vertical) bounds?.right else bounds?.bottom) ?: 0) / density
        ))
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("FinansControls")
    Function("widgetSnapshot") { text:String ->
      FinanceWidgets.save(requireNotNull(appContext.reactContext),text)
    }
    Events("labEvent", "foldChange")
    OnStartObserving("foldChange") {
      observingFold = true
      trackFold()
    }
    OnStopObserving("foldChange") {
      observingFold = false
      foldJob?.cancel()
    }
    OnActivityEntersBackground { foldJob?.cancel() }
    AsyncFunction("finance") { action:String, fields:Map<String,String>, promise:Promise ->
      if (action == "cancel" || action == "logout") lab.cancel()
      if (action == "cancel") promise.resolve("cancelled")
      else run(promise) { finance(action,fields,promise) }
    }
    OnNewIntent { intent ->
      val url = intent.dataString ?: return@OnNewIntent
      if (url.startsWith("com.skjold.finans:/skjold-login?")) main.post {
        val (auth,promise) = pending ?: return@post
        pending = null
        run(promise) {
          ensure(store.read() == null)
          login(auth.origin,lab.request(auth.origin,"/api/auth/token",body=auth.exchange(url)))
        }
      }
    }
    OnActivityEntersForeground {
      trackFold()
      val current = pending
      main.postDelayed({
        if (current != null && current === pending) {
          pending = null
          current.second.resolve("cancelled")
        }
      },600)
    }
    OnDestroy {
      foldJob?.cancel()
      lab.cancel()
      main.removeCallbacksAndMessages(null)
      pending = null
      queue.shutdownNow()
    }
  }

  private fun run(promise:Promise, work:()->String?) {
    queue.execute {
      val result = try { work() }
        catch (e: Failure) { e.status }
        catch (_: IllegalArgumentException) { "invalid" }
        catch (_: org.json.JSONException) { "invalid" }
        catch (_: java.security.GeneralSecurityException) { "storage" }
        catch (_: Exception) { "offline" }
      result?.let { promise.resolve(it) }
    }
  }

  private fun session(raw:String,origin:String):JSONObject {
    val data = JSONObject(raw)
    val id = data.getJSONObject("user").getString("id")
    ensure(id.isNotBlank() && data.getString("token").startsWith("fh_"),"denied")
    return JSONObject().put("origin",origin).put("user",JSONObject().put("id",id))
      .put("token",data.getString("token")).put("refresh",data.opt("refresh"))
  }

  private fun login(origin:String,raw:String):String {
    val item = session(raw,origin)
    try {
      lab.fetch("session", emptyMap(),item) { _,_ -> }
      store.save(item.toString())
      verified = item.getString("token")
      return "connected"
    } catch (e: Exception) {
      runCatching { lab.request(origin,"/finans/api/auth/logout",item.getString("token"),JSONObject()) }
      throw e
    }
  }

  private fun receipt(raw: String, page: Int): String {
    if (!raw.startsWith("data:application/pdf;")) {
      return JSONObject().put("uri", raw).put("pages", 1).toString()
    }
    val file = File.createTempFile("receipt", ".pdf", requireNotNull(appContext.reactContext).cacheDir)
    try {
      file.writeBytes(Base64.decode(raw.substringAfter(','), Base64.DEFAULT))
      ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
        file.delete()
        PdfRenderer(descriptor).use { renderer ->
          renderer.openPage(page).use { source ->
            val scale = 2400.0 / maxOf(source.width, source.height)
            val bitmap = Bitmap.createBitmap((source.width*scale).toInt(), (source.height*scale).toInt(), Bitmap.Config.ARGB_8888)
            try {
              bitmap.eraseColor(android.graphics.Color.WHITE)
              source.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              val bytes = ByteArrayOutputStream()
              bitmap.compress(Bitmap.CompressFormat.JPEG, 92, bytes)
              val uri = "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
              return JSONObject().put("uri",uri).put("pages",renderer.pageCount).toString()
            } finally { bitmap.recycle() }
          }
        }
      }
    } finally { file.delete() }
  }

  private fun finance(action:String,f:Map<String,String>,promise:Promise):String? {
    if (action == "uuid") return UUID.randomUUID().toString()
    // Ingen innebygd serveradresse. Brukeren velger sin egen installasjon.
    val chosen = f["origin"]?.let { server(it) }
    if (action == "discover") return lab.request(chosen ?: throw Failure("invalid"),"/api/discovery")
    if (action == "laast") {
      val issuer = Issuer(f["der"].orEmpty(), f["pin"].orEmpty())
      return unlocked.lockedTo(issuer).plain(chosen ?: throw Failure("invalid"),f["path"].orEmpty(),f["token"],f["body"])
    }
    val stored = store.read()?.let { JSONObject(it) }
    lock(stored)
    if (action == "sessionStatus") return if (stored == null) "none" else "stored"
    if (action == "origin") return stored?.getString("origin") ?: chosen.orEmpty()
    if (action == "studio") {
      val origin = chosen ?: throw Failure("invalid")
      val token = f["token"].orEmpty()
      val id = f["id"].orEmpty()
      ensure(stored == null && id.isNotBlank() && Regex("skm_[a-f0-9]{64}").matches(token))
      val session = JSONObject().put("origin",origin).put("token",token).put("user",JSONObject().put("id",id))
      if (f["pin"] != null) session.put("pin",f["pin"]).put("der",f["der"].orEmpty())
      lock(session)
      val me = JSONObject(lab.request(origin,"/api/me",token))
      ensure(me.getString("id") == id, "denied")
      store.save(session.toString())
      verified = token
      return "connected"
    }
    if (action == "skjold") {
      ensure(stored == null)
      val origin = chosen ?: throw Failure("invalid")
      ensure(lab.request(origin,"/api/discovery") == "ready","unsupported")
      val auth = Attempt(origin)
      main.post {
        val activity = appContext.currentActivity
        if (activity == null || pending != null) promise.resolve("cancelled")
        else {
          pending = auth to promise
          try {
            activity.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(auth.start.toString()))
              .addCategory(Intent.CATEGORY_BROWSABLE))
          } catch (_: Exception) {
            pending = null
            promise.resolve("unsupported")
          }
        }
      }
      return null
    }
    if (stored == null) return "none"
    val base = stored.getString("origin")
    val token = stored.getString("token")
    if (action == "logout") {
      verified = null
      store.save(null)
      return try {
        lab.request(base,"/finans/api/auth/logout",token,JSONObject())
        "none"
      } catch (_: Exception) { "revocation" }
    }
    ensure(action == "session" || verified == token,"denied")
    fun emit(event:String,data:String) {
      sendEvent("labEvent",mapOf("event" to event,"data" to data,"id" to f["id"].orEmpty()))
    }
    fun fetch(item: JSONObject): String {
      val raw = lab.fetch(action,f,item,::emit)
      return if (action == "receiptFile") receipt(raw,f["page"]?.toIntOrNull() ?: 0) else raw
    }
    try {
      try {
        val result = fetch(stored)
        verified = token
        return result
      } catch (e: Failure) {
        // An older server can return 401 for an unsupported mobile resource.
        // Ask the account route whether the login itself has ended before reporting missing access.
        val limited = action in setOf("topics","changeTopic","homePhoto","setHomePhoto","editTransaction","deleteTransaction","deleteReceipt","receiptFile")
        if (e.status == "expired" && limited) {
          val alive = try {
            lab.fetch("session",emptyMap(),stored,::emit)
            true
          } catch (check: Failure) {
            if (check.status != "expired") throw check
            false
          }
          if (alive) return "forbidden"
        }
        if (e.status != "expired" || stored.isNull("refresh")) throw e
        val raw = try {
          lab.request(base,"/api/auth/refresh",body=JSONObject().put("refresh",stored.getString("refresh")))
        } catch (failure: Failure) {
          if (failure.status == "denied") throw Failure("expired")
          throw failure
        }
        val fresh = session(raw,base).put("pin",stored.opt("pin")).put("der",stored.opt("der"))
        ensure(!fresh.isNull("refresh") &&
          fresh.getJSONObject("user").getString("id") == stored.getJSONObject("user").getString("id"),"expired")
        store.save(fresh.toString())
        verified = fresh.getString("token")
        return try { fetch(fresh) } catch (again: Failure) {
          if (again.status == "expired" && limited) "forbidden" else throw again
        }
      }
    } catch (e: Failure) {
      if (e.status == "expired") {
        verified = null
        store.save(null)
        emit("expired","{}")
      }
      throw e
    }
  }
}
