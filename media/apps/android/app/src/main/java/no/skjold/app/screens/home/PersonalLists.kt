package no.skjold.app.screens.home

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun PersonalLists(owner: String, selected: String?, select: (String?) -> Unit, navigator: Navigator) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("personal_lists", Context.MODE_PRIVATE) }
    var lists by remember {
        val json = JSONObject(prefs.getString(owner, null) ?: "{}")
        mutableStateOf(json.keys().asSequence().associateWith { name ->
            val ids = json.getJSONArray(name)
            List(ids.length()) { ids.getString(it) }
        })
    }
    fun save(updated: Map<String, List<String>>) {
        val json = JSONObject()
        updated.forEach { (name, ids) -> json.put(name, JSONArray(ids)) }
        prefs.edit().putString(owner, json.toString()).apply()
        lists = updated
    }
    if (selected != null) {
        EditList(lists[selected].orEmpty(), navigator) { save(lists + (selected to it)) }
        return
    }
    var creating by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf<String?>(null) }
    Button(onClick = { creating = true }) { Text("Ny liste") }
    Text("Listene lagres på denne enheten.", color = Skj.colors.secondaryLabel)
    LazyColumn(contentPadding = PaddingValues(bottom = bottomChromePadding())) {
        items(lists.keys.toList(), key = { it }) { name ->
            ListItem(headlineContent = { Text(name) }, supportingContent = { Text(lists[name].orEmpty().size.toString()) },
                modifier = Modifier.clickable { select(name) }, trailingContent = {
                    IconButton(onClick = { deleting = name }) { Icon(Icons.Rounded.Delete, "Slett $name") }
                })
        }
    }
    if (creating) {
        var text by rememberSaveable { mutableStateOf("") }
        val name = text.trim()
        val duplicate = lists.keys.any { it.equals(name, true) }
        AlertDialog(onDismissRequest = { creating = false }, title = { Text("Ny liste") },
            text = { OutlinedTextField(text, { text = it }, singleLine = true, isError = duplicate,
                label = { Text(if (duplicate) "Navnet er i bruk" else "Navn") }) },
            confirmButton = {
                TextButton(enabled = name.isNotEmpty() && !duplicate, onClick = {
                    save(lists + (name to emptyList()))
                    creating = false
                    select(name)
                }) { Text("Opprett") }
            }, dismissButton = { TextButton(onClick = { creating = false }) { Text("Avbryt") } })
    }
    deleting?.let { name ->
        AlertDialog(onDismissRequest = { deleting = null }, title = { Text("Slett «$name»?") },
            confirmButton = { TextButton(onClick = { save(lists - name); deleting = null }) { Text("Slett") } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("Avbryt") } })
    }
}

@Composable
private fun EditList(ids: List<String>, navigator: Navigator, save: (List<String>) -> Unit) {
    val repo = Skjold.graph.repo
    var editing by rememberSaveable { mutableStateOf(ids.isEmpty()) }
    var query by rememberSaveable { mutableStateOf("") }
    val loaded = remember { mutableStateMapOf<String, BaseItem>() }
    var fetching by remember { mutableStateOf(true) }
    BackHandler(editing) { editing = false }
    LaunchedEffect(ids) {
        fetching = true
        for (id in ids) {
            if (id in loaded) continue
            try {
                loaded[id] = repo.item(id)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Behold utilgjengelige ID-er slik at brukeren selv kan fjerne dem.
            }
        }
        fetching = false
    }
    TextButton(onClick = { editing = !editing; query = "" }) {
        Text(if (editing) "Ferdig med redigering" else "Legg til eller fjern titler")
    }
    if (!editing) {
        val items = ids.mapNotNull { loaded[it] }
        if (fetching && items.isEmpty()) LoadingBox()
        else {
            if (items.size < ids.size && !fetching) Text("Noen titler er ikke tilgjengelige.", color = Skj.colors.secondaryLabel)
            ListPosters(items, navigator)
        }
        return
    }
    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), singleLine = true,
        placeholder = { Text("Søk etter filmer og serier") })
    var results by remember(query) { mutableStateOf<List<BaseItem>>(emptyList()) }
    var failed by remember(query) { mutableStateOf(false) }
    LaunchedEffect(query) {
        delay(250)
        try {
            results = repo.items(ItemsQuery(types = listOf(ItemType.MOVIE, ItemType.SHOW),
                search = query.trim().ifEmpty { null })).items
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        }
    }
    if (failed) Text("Kunne ikke hente titlene.", color = Skj.colors.label)
    val matches = ids.filter { query.isBlank() || loaded[it]?.title?.contains(query.trim(), true) == true }
    val byId = results.associateBy { it.id }
    LazyColumn(contentPadding = PaddingValues(bottom = bottomChromePadding())) {
        items((matches + byId.keys).distinct(), key = { it }) { id ->
            val item = loaded[id] ?: byId[id]
            val checked = id in ids
            ListItem(headlineContent = { Text(item?.title ?: if (fetching) "Henter …" else "Utilgjengelig tittel") },
                supportingContent = { Text(item?.year?.toString().orEmpty()) },
                trailingContent = { Checkbox(checked, onCheckedChange = null) },
                modifier = Modifier.clickable {
                    if (checked) save(ids - id)
                    else if (item != null) {
                        loaded[id] = item
                        save(ids + id)
                    }
                })
        }
    }
}
