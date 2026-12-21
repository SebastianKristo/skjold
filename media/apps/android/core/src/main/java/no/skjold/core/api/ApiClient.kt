package no.skjold.core.api

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import no.skjold.core.model.SystemInfo
import no.skjold.core.session.SessionStore
import okhttp3.Dispatcher
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

val SkjoldJson: Json = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    explicitNulls = false
    encodeDefaults = true
    isLenient = true
}

class ApiClient(private val session: SessionStore, userAgent: String) {

    /**
     * Lokal forbindelse (net/ServerRoutes.kt): gir en annen adresse til samme server etter en nettverksfeil, eller null.
     * Settes av SkjoldGraph. Kalles fra OkHttp-trådene.
     */
    @Volatile var failover: ((failedBase: String) -> String?)? = null

    /**
     * Brukt av Retrofit og nedlastingene. De andre klientene under ([imageHttp], [mediaHttp]) deler tilkoblingene
     * (samme pool) og innloggingen, men har hver sin kø. OkHttp slipper ellers bare 5 samtidige forespørsler per
     * server gjennom; for API-kallene hever vi det til 10, så en side med flere rader ikke venter på seg selv.
     */
    val okHttp: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .dispatcher(Dispatcher().apply {
            maxRequests = 64
            maxRequestsPerHost = 10
        })
        .addInterceptor(ServerInterceptor(session, userAgent) { failover })
        .build()

    /**
     * For bildene (Coil). Egen kø, så en vegg med plakater ikke stiller seg foran API-kallene (og omvendt).
     * Samme tilkoblinger og innlogging som [okHttp].
     */
    val imageHttp: OkHttpClient by lazy {
        okHttp.newBuilder()
            .dispatcher(Dispatcher().apply {
                maxRequests = 64
                maxRequestsPerHost = 8
            })
            .build()
    }

    /**
     * For avspillingen (Media3 sin OkHttpDataSource). Samme tilkoblinger og innlogging som [okHttp], men egen kø:
     * bilder (Coil) og API-kall skal ikke kunne la videosegmentene vente.
     */
    val mediaHttp: OkHttpClient by lazy {
        okHttp.newBuilder()
            .dispatcher(Dispatcher().apply {
                maxRequests = 64
                maxRequestsPerHost = 16
            })
            .build()
    }

    val api: SkjoldApi = Retrofit.Builder()
        .baseUrl("http://$PLACEHOLDER_HOST/")
        .client(okHttp)
        .addConverterFactory(SkjoldJson.asConverterFactory("application/json".toMediaType()))
        .build()
        .create(SkjoldApi::class.java)

    /** Checks a candidate server address before it is stored. */
    suspend fun probe(baseUrl: String): SystemInfo = withContext(Dispatchers.IO) {
        val url = baseUrl.trimEnd('/') + "/api/system/info"
        val client = okHttp.newBuilder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .callTimeout(8, TimeUnit.SECONDS)
            .build()
        client.newCall(Request.Builder().url(url).build()).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("HTTP ${resp.code}")
            val body = resp.body?.string() ?: throw IOException("Tomt svar")
            SkjoldJson.decodeFromString(SystemInfo.serializer(), body)
        }
    }

    companion object {
        const val PLACEHOLDER_HOST = "skjold.invalid"
    }
}

private class ServerInterceptor(
    private val session: SessionStore,
    private val userAgent: String,
    private val failover: () -> ((String) -> String?)?,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val owner = original.tag(no.skjold.core.OfflineOwner::class.java)
        val current = session.current
        if (owner != null && (owner.key == "guest" || owner != no.skjold.core.OfflineOwner.forSession(current))) {
            throw java.io.IOException("Kontoen er byttet")
        }
        val base: HttpUrl? = current.serverUrl?.toHttpUrlOrNull()
        return try {
            send(chain, original, base, current.token)
        } catch (e: IOException) {
            // Nettverksfeil (ikke HTTP-feil) på et API-kall: sjekk rutene og prøv én gang til på en annen adresse til
            // samme server (f.eks. den lokale når internett er nede). Spilleren og bildene har ferdige URL-er og prøves
            // ikke på nytt her.
            if (original.url.host != ApiClient.PLACEHOLDER_HOST || base == null || chain.call().isCanceled()) throw e
            if (original.method != "GET" && !neverReachedServer(e)) throw e
            val next = runCatching { failover()?.invoke(base.toString()) }.getOrNull()?.toHttpUrlOrNull() ?: throw e
            if (next.host == base.host && next.port == base.port && next.scheme == base.scheme) throw e
            if (session.current.token != current.token) throw e
            send(chain, original, next, current.token)
        }
    }

    /** Feil der forespørselen aldri nådde serveren – da er det trygt å sende en POST/PUT/DELETE på nytt. */
    private fun neverReachedServer(e: IOException): Boolean = e is java.net.ConnectException ||
        e is java.net.UnknownHostException || e is java.net.NoRouteToHostException ||
        e is javax.net.ssl.SSLHandshakeException ||
        (e is java.net.SocketTimeoutException && e.message?.contains("connect", ignoreCase = true) == true)

    private fun send(chain: Interceptor.Chain, original: Request, base: HttpUrl?, token: String?): Response {
        var request = original

        if (request.url.host == ApiClient.PLACEHOLDER_HOST) {
            if (base == null) throw IOException("Ingen server er valgt")
            val prefix = base.encodedPath.trimEnd('/')
            val newUrl = base.newBuilder()
                .encodedPath(prefix + request.url.encodedPath)
                .encodedQuery(request.url.encodedQuery)
                .build()
            request = request.newBuilder().url(newUrl).build()
        }

        val builder = request.newBuilder()
        if (request.header("User-Agent") == null) builder.header("User-Agent", userAgent)
        if (token != null && base != null && request.header("Authorization") == null &&
            request.url.host == base.host && request.url.port == base.port
        ) {
            builder.header("Authorization", "Bearer $token")
        }
        val response = chain.proceed(builder.build())
        // A wrong profile PIN (`POST /api/profiles/:id/switch` → 401 { error: "pin" }) or a non-household device asking
        // for `/api/profiles` must not sign the device out – nor may a request that still carried the token of the
        // profile we just switched away from (the server invalidates it on switch).
        val path = request.url.encodedPath
        if (response.code == 401 && token != null && token == session.current.token && base != null && request.url.host == base.host &&
            !path.endsWith("/auth/login") && !path.contains("/api/profiles")
        ) {
            session.notifyUnauthorized()
        }
        return response
    }
}

/** Human readable (Norwegian) error message for UI. */
fun Throwable.userMessage(): String = when (this) {
    is HttpException -> {
        val body = runCatching { response()?.errorBody()?.string() }.getOrNull()
        val serverMessage = body?.let {
            runCatching {
                val obj = SkjoldJson.parseToJsonElement(it).jsonObject
                (obj["error"] ?: obj["message"])?.jsonPrimitive?.content
            }.getOrNull()
        }
        when {
            serverMessage != null -> serverMessage
            code() == 401 -> "Feil brukernavn eller passord"
            code() == 403 -> "Du har ikke tilgang til dette"
            code() == 404 -> "Fant ikke innholdet"
            else -> "Serverfeil (${code()})"
        }
    }
    is IOException -> "Kunne ikke nå serveren. Sjekk nettverket."
    // Et svar appen ikke kan lese (felt som mangler eller har feil type): forklar det i stedet for teknisk tekst.
    is kotlinx.serialization.SerializationException ->
        "Serveren sendte et svar appen ikke forstår. Oppdater appen og serveren, og prøv igjen."
    else -> message ?: "Noe gikk galt"
}

fun Throwable.isNetworkError(): Boolean = this is IOException
