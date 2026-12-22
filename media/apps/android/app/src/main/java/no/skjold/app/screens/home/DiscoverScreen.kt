package no.skjold.app.screens.home

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.*
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery

private enum class ListTab(val title: String) {
    Favorites("Favoritter"), Lists("Lister"), Recommended("Anbefalt")
}

@Composable
fun DiscoverScreen(navigator: Navigator) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val owner = "${session.serverId ?: session.enteredUrl ?: session.serverUrl}|${session.user?.id}"
    key(owner) {
        var tab by rememberSaveable { mutableStateOf(ListTab.Favorites) }
        var selected by rememberSaveable { mutableStateOf<String?>(null) }
        BackHandler(selected != null) { selected = null }
        Column(Modifier.fillMaxSize().skjoldCanvas().statusBarsPadding().imePadding()
            .padding(horizontal = 16.dp).padding(top = 8.dp)) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                FilledTonalIconButton(
                    onClick = { if (selected == null) navigator.back() else selected = null },
                    modifier = Modifier.align(Alignment.CenterStart),
                    colors = IconButtonDefaults.filledTonalIconButtonColors(
                        containerColor = Skj.colors.label.copy(alpha = 0.14f), contentColor = Skj.colors.label),
                ) {
                    if (selected == null) Icon(Icons.Rounded.Close, "Lukk")
                    else Icon(Icons.Rounded.ChevronLeft, "Tilbake")
                }
                Text(selected ?: "Mine lister", Modifier.padding(horizontal = 52.dp),
                    fontWeight = FontWeight.Bold, fontSize = 18.sp, color = Skj.colors.label,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (selected == null) {
                MediaTabs(ListTab.entries.map { it.title }, tab.ordinal, { tab = ListTab.entries[it] },
                    Modifier.padding(top = 8.dp, bottom = 14.dp))
            }
            if (tab == ListTab.Lists) {
                PersonalLists(owner, selected, { selected = it }, navigator)
            } else {
                key(tab) { LibraryList(tab, navigator) }
            }
        }
    }
}

private val types = listOf(ItemType.MOVIE, ItemType.SHOW)
internal enum class ListSort(val title: String) { Added("Lagt til"), Title("Tittel"), Year("År"), Rating("Vurdering") }

internal fun filterTitles(items: List<ItemSummary>, type: String?, played: Boolean?, sort: ListSort): List<ItemSummary> {
    val filtered = items.filter { (type == null || it.type == type) && (played == null || it.userData.played == played) }
    return when (sort) {
        ListSort.Added -> filtered.sortedByDescending { it.addedAt }
        ListSort.Title -> filtered.sortedBy { it.title.lowercase() }
        ListSort.Year -> filtered.sortedByDescending { it.year }
        ListSort.Rating -> filtered.sortedByDescending { it.rating }
    }
}

private suspend fun loadTitles(tab: ListTab): List<ItemSummary> {
    val repo = Skjold.graph.repo
    if (tab == ListTab.Recommended) {
        return types.flatMap { repo.libraryRows(it) }.flatMap { it.items }.filter { it.type in types }.distinctBy { it.id }
    }
    val result = mutableListOf<ItemSummary>()
    while (true) {
        val page = repo.items(ItemsQuery(types = types, favorite = true, offset = result.size))
        result.addAll(page.items)
        if (page.items.isEmpty() || result.size >= page.total) break
    }
    return result.distinctBy { it.id }
}

@Composable
private fun LibraryList(tab: ListTab, navigator: Navigator) {
    var items by remember { mutableStateOf<List<ItemSummary>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    val version by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    LaunchedEffect(version, attempt) {
        error = null
        try {
            items = loadTitles(tab)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }
    var kind by rememberSaveable { mutableIntStateOf(0) }
    var watched by rememberSaveable { mutableIntStateOf(0) }
    var sort by rememberSaveable { mutableStateOf(ListSort.Added) }
    val visible = remember(items, kind, watched, sort) {
        filterTitles(items.orEmpty(), types.getOrNull(kind - 1), listOf(null, false, true)[watched], sort)
    }
    Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Choice(listOf("Filmer og serier", "Filmer", "Serier"), kind) { kind = it }
            Choice(listOf("Alle", "Usett", "Sett"), watched, Icons.Rounded.FilterList) { watched = it }
            Choice(ListSort.entries.map { it.title }, sort.ordinal, Icons.Rounded.SwapVert) { sort = ListSort.entries[it] }
        }
        Text(if (items == null) "–" else visible.size.toString(),
            Modifier.padding(start = 4.dp).background(Color.Black.copy(alpha = 0.65f), CircleShape)
                .padding(horizontal = 10.dp, vertical = 5.dp), color = Color.White, fontSize = 13.sp)
    }
    when {
        error != null -> ErrorBox(error.orEmpty(), onRetry = { attempt++ })
        items == null -> LoadingBox(Modifier.fillMaxSize())
        tab == ListTab.Favorites && items.isNullOrEmpty() -> EmptyState("Ingen favoritter",
            "Trykk på bokmerket på en film eller serie for å legge den til.", Icons.Rounded.BookmarkBorder)
        visible.isEmpty() -> EmptyState("Ingen treff", "Prøv et annet filter.", Icons.Rounded.FilterList)
        else -> key(kind, watched, sort) { ListPosters(visible, navigator) }
    }
}

@Composable
private fun Choice(labels: List<String>, index: Int, icon: ImageVector? = null, select: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Surface(onClick = { open = true }, shape = CircleShape, color = Skj.colors.label.copy(alpha = 0.12f)) {
            Row(Modifier.padding(horizontal = 9.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                if (icon != null) Icon(icon, null, Modifier.size(17.dp).padding(end = 2.dp), tint = Skj.colors.label)
                Text(labels[index], fontWeight = FontWeight.Bold, color = Skj.colors.label, fontSize = 13.sp, lineHeight = 18.sp)
            }
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            labels.forEachIndexed { i, text ->
                DropdownMenuItem(text = { Text(text) }, onClick = { select(i); open = false },
                    trailingIcon = { if (i == index) Icon(Icons.Rounded.Check, null) })
            }
        }
    }
}

@Composable
internal fun ListPosters(titles: List<BaseItem>, navigator: Navigator) {
    LazyVerticalGrid(
        columns = if (Skj.tablet) GridCells.Adaptive(112.dp) else GridCells.Fixed(3),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        contentPadding = PaddingValues(bottom = bottomChromePadding()),
    ) {
        items(titles, key = { it.id }) { item ->
            SiloPosterCard(item, onClick = { navigator.detail(item.id) }, width = null, topStart = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    (item as? ItemSummary)?.badges.orEmpty().take(3).forEach { badge ->
                        Text(badge.uppercase(), Modifier.background(Color.Black.copy(alpha = 0.62f), CircleShape)
                            .padding(horizontal = 6.dp, vertical = 2.dp), color = Color.White, fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace, lineHeight = 12.sp, maxLines = 1)
                    }
                }
            })
        }
    }
}
