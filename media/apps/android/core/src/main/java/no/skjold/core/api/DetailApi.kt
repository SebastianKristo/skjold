package no.skjold.core.api

import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemExtra
import no.skjold.core.model.ItemPatch
import no.skjold.core.model.PersonPage
import no.skjold.core.model.UserRatingBody
import no.skjold.core.model.UserRatingResponse
import okhttp3.MediaType.Companion.toMediaType
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.PUT
import retrofit2.http.Path

/**
 * Endepunktene detaljsiden og personsiden bruker i tillegg til [SkjoldApi]: trailere og ekstra, brukerens vurdering,
 * «Rediger metadata» og hele personsiden. Egen fil, så de andre delene av appen ikke berøres.
 */
interface DetailApi {
    @GET("api/items/{id}/extras")
    suspend fun extras(@Path("id") id: String): List<ItemExtra>

    @GET("api/items/{id}/rating")
    suspend fun userRating(@Path("id") id: String): UserRatingResponse

    @PUT("api/items/{id}/rating")
    suspend fun setUserRating(@Path("id") id: String, @Body body: UserRatingBody): UserRatingResponse

    @PATCH("api/items/{id}")
    suspend fun updateItem(@Path("id") id: String, @Body patch: ItemPatch): ItemDetail

    @GET("api/people/{id}")
    suspend fun personPage(@Path("id") id: String): PersonPage
}

/** [DetailApi] på samme OkHttp-klient som resten (serveradresse, innlogging, lokal forbindelse). */
object DetailEndpoints {
    @Volatile private var cached: Pair<ApiClient, DetailApi>? = null

    fun of(client: ApiClient): DetailApi {
        cached?.let { (owner, api) -> if (owner === client) return api }
        val api = Retrofit.Builder()
            .baseUrl("http://${ApiClient.PLACEHOLDER_HOST}/")
            .client(client.okHttp)
            .addConverterFactory(SkjoldJson.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(DetailApi::class.java)
        cached = client to api
        return api
    }
}
