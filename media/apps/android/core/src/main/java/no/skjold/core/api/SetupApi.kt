package no.skjold.core.api

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import okhttp3.MediaType.Companion.toMediaType
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Query

/**
 * Endepunktene oppsettveiviseren bruker (docs/API.md, bare for administratorer): serverinnstillingene, grafikkbrikkene
 * ffmpeg fant, bibliotekene, mappevelgeren og den lokale adressen. Egen fil, så resten av appen ikke berøres.
 * Innstillingene er rå JSON: felt kan mangle, og vi sender bare det som er endret.
 */
interface SetupApi {
    @GET("api/settings")
    suspend fun settings(): JsonObject

    /** Bare endrede felt. Svaret er alle innstillingene (hemmelige felt maskert). */
    @PATCH("api/settings")
    suspend fun patchSettings(@Body body: JsonObject): JsonObject

    @GET("api/admin/system")
    suspend fun adminSystem(): AdminSystemInfo

    @GET("api/admin/libraries")
    suspend fun adminLibraries(): AdminLibraries

    /** Nytt bibliotek; skanningen starter av seg selv. Svaret er biblioteket. */
    @POST("api/libraries")
    suspend fun createLibrary(@Body body: NewLibraryRequest): JsonObject

    /** Mappene på serveren. Uten [path]: startmappen. */
    @GET("api/fs")
    suspend fun folders(@Query("path") path: String?): FsListing

    @GET("api/admin/local-address")
    suspend fun localAddress(): LocalAddressInfo
}

/** Det veiviseren trenger fra `GET /api/admin/system`. */
@Serializable
data class AdminSystemInfo(val capabilities: EncoderCapabilities? = null)

@Serializable
data class EncoderCapabilities(
    val ready: Boolean = false,
    val encoders: Encoders = Encoders(),
    val renderDevices: List<String> = emptyList(),
)

@Serializable
data class Encoders(
    val vaapi: Boolean = false,
    val qsv: Boolean = false,
    val nvenc: Boolean = false,
    val videotoolbox: Boolean = false,
    val libx264: Boolean = false,
)

@Serializable
data class AdminLibraries(val libraries: List<AdminLibrary> = emptyList())

/** Et bibliotek: `type` er `movies` eller `shows`. */
@Serializable
data class AdminLibrary(
    val id: String = "",
    val name: String = "",
    val type: String = "movies",
    val paths: List<String> = emptyList(),
)

@Serializable
data class NewLibraryRequest(val name: String, val type: String, val paths: List<String>)

/** Én mappe i mappevelgeren: stien, mappen over (null øverst) og undermappene. */
@Serializable
data class FsListing(val path: String = "", val parent: String? = null, val dirs: List<String> = emptyList())

@Serializable
data class LocalAddressInfo(val url: String? = null, val urls: List<String> = emptyList())

/** [SetupApi] på samme OkHttp-klient som resten (serveradresse, innlogging, lokal forbindelse). */
object SetupEndpoints {
    @Volatile private var cached: Pair<ApiClient, SetupApi>? = null

    fun of(client: ApiClient): SetupApi {
        cached?.let { (owner, api) -> if (owner === client) return api }
        val api = Retrofit.Builder()
            .baseUrl("http://${ApiClient.PLACEHOLDER_HOST}/")
            .client(client.okHttp)
            .addConverterFactory(SkjoldJson.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(SetupApi::class.java)
        cached = client to api
        return api
    }
}
