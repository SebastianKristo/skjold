package no.skjold.app.screens.detail

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Credit
import no.skjold.core.model.IdentifyResult
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemPatch
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.Quality
import no.skjold.core.model.SegmentInput
import no.skjold.core.model.SegmentType
import no.skjold.core.model.TravelPresets
import no.skjold.core.util.creditGroups
import no.skjold.core.util.displayRole
import no.skjold.core.util.episodeTitle
import no.skjold.core.util.formatClock
import no.skjold.core.util.parseClock

// Arkene på detaljsiden (Material 3 Expressive: `ModalBottomSheet` med tonal flate og store hjørner), med samme innhold
// og rekkefølge som arkene i iOS-appen: episodevelgeren, sesongvelgeren, rolleliste og stab, rediger metadata, rett
// treff, intro og rulletekst og kvalitetsvalget for nedlasting.

/** Arket: tittel i midten, valgfrie knapper til venstre (Avbryt) og høyre (Lagre / Ferdig), så innholdet. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ExpressiveSheet(
    title: String,
    onDismiss: () -> Unit,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    containerColor: Color = MaterialTheme.colorScheme.surfaceContainerLow,
    content: @Composable ColumnScope.() -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = containerColor,
        contentColor = MaterialTheme.colorScheme.onSurface,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp).heightIn(min = 48.dp)) {
            Box(Modifier.align(Alignment.CenterStart)) { leading?.invoke() }
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.align(Alignment.Center).padding(horizontal = 96.dp).semantics { heading() },
            )
            Box(Modifier.align(Alignment.CenterEnd)) { trailing?.invoke() }
        }
        Column(Modifier.fillMaxWidth().navigationBarsPadding().imePadding(), content = content)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun SheetLoading(height: Int = 160) {
    Box(Modifier.fillMaxWidth().height(height.dp), contentAlignment = Alignment.Center) {
        LoadingIndicator(color = MaterialTheme.colorScheme.primary)
    }
}

@Composable
private fun SectionCaption(text: String) {
    Text(
        text.uppercase(),
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 18.dp, bottom = 8.dp),
    )
}

@Composable
private fun SheetCard(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .padding(horizontal = 16.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        content = content,
    )
}

@Composable
private fun SheetField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    singleLine: Boolean = true,
    placeholder: String? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = if (placeholder != null) { { Text(placeholder) } } else null,
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 3,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = imeAction),
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            focusedLabelColor = MaterialTheme.colorScheme.primary,
            cursorColor = MaterialTheme.colorScheme.primary,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

// ---------------------------------------------------------------- nedlasting

/** «Last ned for reise – velg kvalitet»: Original / Høy / Middels / Liten først, så de andre. Trykk laster ned. */
@Composable
internal fun QualitySheet(message: String?, initial: String?, onDismiss: () -> Unit, onPick: (Quality) -> Unit) {
    var qualities by remember { mutableStateOf<List<Quality>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        runCatching { TravelPresets.order(Skjold.graph.repo.qualities()) }
            .onSuccess { qualities = it }
            .onFailure { error = it.userMessage() }
    }
    ExpressiveSheet("Last ned for reise", onDismiss) {
        Text(
            listOfNotNull("Velg kvalitet.", message).joinToString(" "),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp),
        )
        when {
            error != null -> Text(error ?: "", color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(24.dp))
            qualities.isEmpty() -> SheetLoading()
            else -> LazyColumn(Modifier.heightIn(max = 460.dp), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)) {
                items(qualities, key = { it.id }) { q ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { onPick(q) }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(q.label, style = MaterialTheme.typography.bodyLarge)
                            if (q.id == "original") {
                                Text(stringResource(R.string.quality_original_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        if (q.id == initial) Icon(Icons.Rounded.Check, "Standard", tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

// ---------------------------------------------------------------- rett treff

/** «Rett treff»: søk på TMDB med tittel og år; trykk på et treff henter metadata og bilder på nytt. */
@Composable
internal fun IdentifySheet(item: ItemDetail, onDismiss: () -> Unit, onPick: (IdentifyResult) -> Unit) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf(item.showTitle?.takeIf { item.type == ItemType.EPISODE } ?: item.title) }
    var year by remember { mutableStateOf(item.year?.toString().orEmpty()) }
    var results by remember { mutableStateOf<List<IdentifyResult>?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun search() {
        loading = true
        error = null
        scope.launch {
            try {
                results = Skjold.graph.repo.identifySearch(item.id, query.trim().ifEmpty { null }, year.toIntOrNull())
            } catch (e: Throwable) {
                error = e.userMessage()
            } finally {
                loading = false
            }
        }
    }
    LaunchedEffect(Unit) { search() }

    ExpressiveSheet(
        "Rett treff", onDismiss,
        leading = { TextButton(onClick = onDismiss) { Text("Avbryt") } },
    ) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            SheetCard {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SheetField(query, { query = it }, "Tittel", imeAction = ImeAction.Search)
                    SheetField(year, { year = it.filter(Char::isDigit).take(4) }, "År", keyboardType = KeyboardType.Number, imeAction = ImeAction.Search)
                    FilledTonalButton(onClick = { search() }, enabled = !loading && query.isNotBlank(), modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.Search, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Søk på TMDB")
                    }
                }
            }
            Text(
                "Velg riktig treff for å hente metadata og bilder på nytt.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
            SectionCaption("Treff")
            when {
                loading -> SheetLoading(120)
                error != null -> Text(error ?: "", color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(horizontal = 20.dp))
                results.isNullOrEmpty() -> Text(
                    "Ingen treff. Prøv uten år eller med originaltittelen.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 20.dp),
                )
                else -> SheetCard {
                    results.orEmpty().forEachIndexed { index, r ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable { onPick(r); onDismiss() }
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            SkjoldImage(r.posterUrl, null, Modifier.size(width = 48.dp, height = 72.dp).clip(RoundedCornerShape(8.dp)))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(r.title + (r.year?.let { " ($it)" } ?: ""), style = MaterialTheme.typography.titleSmall)
                                Text("TMDB ${r.tmdbId}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                r.overview?.takeIf { it.isNotBlank() }?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        if (index < results.orEmpty().lastIndex) HorizontalDivider(Modifier.padding(start = 72.dp), color = MaterialTheme.colorScheme.outlineVariant)
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

// ---------------------------------------------------------------- intro og rulletekst

private class EditableSegment(type: String, start: String, end: String) {
    var type by mutableStateOf(type)
    var start by mutableStateOf(start)
    var end by mutableStateOf(end)
}

/** «Intro og rulletekst»: tider for intro, rulletekst og de andre segmentene (PUT /api/items/:id/segments). */
@Composable
internal fun SegmentsSheet(item: ItemDetail, onDismiss: () -> Unit, onSaved: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val rows = remember { mutableStateListOf<EditableSegment>() }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val savedText = stringResource(R.string.segments_saved)
    val labels = mapOf(
        SegmentType.INTRO to segmentLabel(SegmentType.INTRO),
        SegmentType.CREDITS to segmentLabel(SegmentType.CREDITS),
        SegmentType.RECAP to segmentLabel(SegmentType.RECAP),
        SegmentType.PREVIEW to segmentLabel(SegmentType.PREVIEW),
        SegmentType.COMMERCIAL to segmentLabel(SegmentType.COMMERCIAL),
    )

    LaunchedEffect(Unit) {
        val segments = runCatching { Skjold.graph.repo.segments(item.id) }.getOrNull() ?: item.segments
        rows.clear()
        segments.forEach { rows += EditableSegment(it.type, formatClock(it.start), formatClock(it.end)) }
        loading = false
    }

    fun save() {
        val parsed = mutableListOf<SegmentInput>()
        for (r in rows) {
            if (r.start.isBlank() && r.end.isBlank()) continue
            val s = parseClock(r.start)
            val e = parseClock(r.end)
            if (s == null || e == null || e <= s) {
                error = "Ugyldig tid for ${labels[r.type] ?: r.type}. Slutt må være etter start."
                return
            }
            parsed += SegmentInput(r.type, s, e)
        }
        saving = true
        error = null
        scope.launch {
            try {
                Skjold.graph.repo.saveSegments(item.id, parsed)
                onSaved(savedText)
                onDismiss()
            } catch (e: Throwable) {
                error = e.userMessage()
            } finally {
                saving = false
            }
        }
    }

    ExpressiveSheet(
        "Intro og rulletekst", onDismiss,
        leading = { TextButton(onClick = onDismiss) { Text("Avbryt") } },
        trailing = { TextButton(onClick = { save() }, enabled = !loading && !saving) { Text("Lagre", fontWeight = FontWeight.SemiBold) } },
    ) {
        if (loading) {
            SheetLoading()
        } else {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    "Angi tider som m:ss eller t:mm:ss (desimaler tillatt). Lagrede tider erstatter manuelle segmenter for " +
                        (if (item.type == ItemType.MOVIE) "denne filmen." else "denne episoden."),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                )
                rows.forEachIndexed { index, row ->
                    Spacer(Modifier.height(10.dp))
                    SheetCard {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Type", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                                Box {
                                    var open by remember { mutableStateOf(false) }
                                    TextButton(onClick = { open = true }) {
                                        Text(labels[row.type] ?: row.type)
                                        Icon(Icons.Rounded.UnfoldMore, null, Modifier.size(18.dp))
                                    }
                                    ExpressiveMenu(open, { open = false }) {
                                        labels.forEach { (type, label) ->
                                            MenuItem(label, null, checked = row.type == type) { row.type = type; open = false }
                                        }
                                    }
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                SheetField(row.start, { row.start = it }, "Start", Modifier.weight(1f), placeholder = "0:45")
                                SheetField(row.end, { row.end = it }, "Slutt", Modifier.weight(1f), placeholder = "1:30")
                            }
                            TextButton(onClick = { rows.removeAt(index) }, colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) {
                                Icon(Icons.Rounded.Delete, null, Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Fjern")
                            }
                        }
                    }
                }
                Row(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FilledTonalButton(onClick = { rows += EditableSegment(SegmentType.INTRO, "", "") }) {
                        Icon(Icons.Rounded.Add, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Legg til intro")
                    }
                    FilledTonalButton(onClick = { rows += EditableSegment(SegmentType.CREDITS, "", "") }) {
                        Icon(Icons.Rounded.Add, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Legg til rulletekst")
                    }
                }
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 20.dp))
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

// ---------------------------------------------------------------- rediger metadata

/**
 * «Rediger metadata»: Generelt (tittel, sorteringstittel, år, aldersgrense, sjangre) og Tekst (slagord, handling).
 * Bare feltene du endrer sendes; serveren låser dem.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MetadataEditSheet(item: ItemDetail, vm: DetailViewModel, onDismiss: () -> Unit) {
    var title by remember { mutableStateOf(item.title) }
    var sortTitle by remember { mutableStateOf("") }
    var year by remember { mutableStateOf(item.year?.toString().orEmpty()) }
    var age by remember { mutableStateOf(item.officialRating.orEmpty()) }
    var genres by remember { mutableStateOf(item.genres.joinToString(", ")) }
    var tagline by remember { mutableStateOf(item.tagline.orEmpty()) }
    var overview by remember { mutableStateOf(item.overview.orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun patch(): ItemPatch {
        val genreList = genres.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        return ItemPatch(
            title = title.trim().takeIf { it.isNotEmpty() && it != item.title },
            sortTitle = sortTitle.trim().takeIf { it.isNotEmpty() },
            year = year.toIntOrNull()?.takeIf { it != item.year },
            officialRating = age.trim().takeIf { it != item.officialRating.orEmpty() },
            genres = genreList.takeIf { it != item.genres },
            tagline = tagline.trim().takeIf { it != item.tagline.orEmpty() },
            overview = overview.trim().takeIf { it != item.overview.orEmpty() },
        )
    }

    ExpressiveSheet(
        "Rediger metadata", onDismiss,
        leading = { TextButton(onClick = onDismiss) { Text("Avbryt") } },
        trailing = {
            TextButton(
                enabled = !saving && title.isNotBlank(),
                onClick = {
                    val p = patch()
                    if (p == ItemPatch()) {
                        onDismiss()
                    } else {
                        saving = true
                        error = null
                        vm.updateMetadata(p, "Metadata er oppdatert.", onSaved = onDismiss, onError = { saving = false; error = it })
                    }
                },
            ) { Text("Lagre", fontWeight = FontWeight.SemiBold) }
        },
    ) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            SectionCaption("Generelt")
            SheetCard {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SheetField(title, { title = it }, "Tittel")
                    SheetField(sortTitle, { sortTitle = it }, "Sorteringstittel")
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        SheetField(year, { year = it.filter(Char::isDigit).take(4) }, "År", Modifier.weight(1f), keyboardType = KeyboardType.Number)
                        SheetField(age, { age = it }, "Aldersgrense", Modifier.weight(1f))
                    }
                    SheetField(genres, { genres = it }, "Sjangre (kommaseparert)")
                }
            }
            SectionCaption("Tekst")
            SheetCard {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SheetField(tagline, { tagline = it }, "Slagord")
                    SheetField(overview, { overview = it }, "Handling", singleLine = false, imeAction = ImeAction.Default)
                }
            }
            if (item.lockedFields.isNotEmpty()) {
                SectionCaption("Låste felt")
                FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item.lockedFields.forEach { field ->
                        Row(
                            Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHighest).padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Rounded.Lock, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(field, style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
            Text(
                "Felt du endrer manuelt blir låst og overskrives ikke ved oppdatering.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
            )
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(horizontal = 20.dp)) }
            Spacer(Modifier.height(16.dp))
        }
    }
}

// ---------------------------------------------------------------- rolleliste og stab

/** Hele rollelisten: «Skuespillere» og «Bak kamera» (nettbrett: bak kamera først), runde portretter 44. */
@Composable
internal fun CreditsListSheet(item: ItemDetail, onDismiss: () -> Unit, onPerson: (String) -> Unit) {
    val (behind, actors) = item.creditGroups()
    val tablet = LocalConfiguration.current.screenWidthDp >= 600
    val sections = if (tablet) listOf("Bak kamera" to behind, "Skuespillere" to actors) else listOf("Skuespillere" to actors, "Bak kamera" to behind)
    ExpressiveSheet(
        "Rolleliste og stab", onDismiss,
        trailing = { TextButton(onClick = onDismiss) { Text("Ferdig", fontWeight = FontWeight.SemiBold) } },
    ) {
        LazyColumn(Modifier.fillMaxHeight(0.85f), contentPadding = PaddingValues(bottom = 16.dp)) {
            sections.filter { it.second.isNotEmpty() }.forEach { (title, list) ->
                item("h-$title") { SectionCaption(title) }
                items(list.distinctBy { it.personId + "|" + it.role }, key = { "$title-${it.personId}|${it.role}" }) { credit -> CreditRow(credit) { onPerson(credit.personId) } }
            }
        }
    }
}

@Composable
private fun CreditRow(credit: Credit, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        SkjoldImage(Img.person(credit.profileUrl, 160), null, Modifier.size(44.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHighest))
        Column(Modifier.weight(1f)) {
            Text(credit.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            credit.displayRole().takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

// ---------------------------------------------------------------- sesongvelgeren

/** Sesongene i serien (plakat, tittel, antall episoder, hake ved den du står på) og «Gå til serie». */
@Composable
internal fun SeasonPickerSheet(detail: ItemDetail, onDismiss: () -> Unit, onPick: (ItemSummary) -> Unit, onShow: () -> Unit) {
    val showId = detail.showId
    var seasons by remember { mutableStateOf<List<ItemSummary>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(attempt) {
        failed = false
        if (showId == null) { seasons = emptyList(); return@LaunchedEffect }
        runCatching { Skjold.graph.repo.cachedChildren(showId) ?: Skjold.graph.repo.children(showId) }.onSuccess { seasons = it }.onFailure { failed = true }
    }
    val current = if (detail.type == ItemType.SEASON) detail.id else detail.seasonId
    ExpressiveSheet(detail.showTitle ?: "Sesonger", onDismiss) {
        when {
            failed -> RetryBox("Fikk ikke hentet sesongene.") { attempt++ }
            seasons == null -> SheetLoading()
            else -> LazyColumn(Modifier.heightIn(max = 520.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)) {
                items(seasons.orEmpty(), key = { it.id }) { s ->
                    val selected = s.id == current
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (selected) Color.White.copy(alpha = 0.08f) else Color.Transparent)
                            .clickable { onPick(s) }
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        SkjoldImage(Img.poster(s, 200), null, Modifier.size(width = 58.dp, height = 87.dp).clip(RoundedCornerShape(6.dp)))
                        Column(Modifier.weight(1f)) {
                            Text(seasonTitle(s.title), style = MaterialTheme.typography.titleMedium)
                            s.childCount?.let { Text(if (it == 1) "1 episode" else "$it episoder", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                        if (selected) Icon(Icons.Rounded.Check, "Valgt", tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
        if (showId != null) {
            Button(onClick = onShow, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp)) { Text("Gå til serie") }
        }
    }
}

@Composable
private fun RetryBox(text: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant)
        FilledTonalButton(onClick = onRetry) { Text("Prøv igjen") }
    }
}

// ---------------------------------------------------------------- episodevelgeren

/**
 * Episodevelgeren (episodesiden): serienavnet øverst, sesongene som brikker, episodene (119 × 67 med «✓ E1»,
 * tittel, dato og omtale), den du står på markert, og «Gå til sesong N» / «Gå til serien» nederst.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EpisodePickerSheet(detail: ItemDetail, onDismiss: () -> Unit, onOpen: (String) -> Unit) {
    val showId = detail.showId
    var seasons by remember { mutableStateOf<List<ItemSummary>>(emptyList()) }
    var seasonId by remember { mutableStateOf(detail.seasonId) }
    var episodes by remember { mutableStateOf<List<ItemSummary>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    val listState = rememberLazyListState()
    LaunchedEffect(showId) {
        if (showId != null) seasons = runCatching { Skjold.graph.repo.cachedChildren(showId) ?: Skjold.graph.repo.children(showId) }.getOrDefault(emptyList())
    }
    LaunchedEffect(seasonId, attempt) {
        failed = false
        episodes = null
        val id = seasonId ?: return@LaunchedEffect
        // Ferske episoder fra bufferen (detaljsiden hentet dem nettopp) vises med en gang.
        runCatching { Skjold.graph.repo.cachedChildren(id) ?: Skjold.graph.repo.children(id) }
            .onSuccess { list ->
                episodes = list
                val index = list.indexOfFirst { it.id == detail.id }
                if (index > 0) listState.scrollToItem(index)
            }
            .onFailure { failed = true }
    }
    val tablet = LocalConfiguration.current.screenWidthDp >= 600
    ExpressiveSheet(
        detail.showTitle ?: detail.title, onDismiss,
        containerColor = if (tablet) MaterialTheme.colorScheme.surfaceContainerLow else Color.Black,
    ) {
        if (seasons.size > 1) {
            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(bottom = 8.dp)) {
                items(seasons, key = { it.id }) { s ->
                    FilterChip(
                        selected = s.id == seasonId,
                        onClick = { seasonId = s.id },
                        label = { Text(seasonTitle(s.title)) },
                        shape = CircleShape,
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                    )
                }
            }
        }
        Box(Modifier.fillMaxWidth().heightIn(min = 200.dp).fillMaxHeight(0.7f)) {
            when {
                failed -> RetryBox("Fikk ikke hentet episodene.") { attempt++ }
                episodes == null -> SheetLoading()
                episodes.orEmpty().isEmpty() -> Text(
                    "Ingen episoder i denne sesongen.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.align(Alignment.Center),
                )
                else -> LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)) {
                    itemsIndexed(episodes.orEmpty(), key = { _, it -> it.id }) { _, ep ->
                        EpisodePickerRow(ep, current = ep.id == detail.id) { onOpen(ep.id) }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val season = seasons.firstOrNull { it.id == seasonId }
            val id = seasonId
            if (id != null) {
                FilledTonalButton(onClick = { onOpen(id) }, modifier = Modifier.weight(1f)) {
                    Text(season?.seasonNumber?.let { "Gå til sesong $it" } ?: "Gå til sesongen", maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (showId != null) {
                Button(onClick = { onOpen(showId) }, modifier = Modifier.weight(1f)) { Text("Gå til serien", maxLines = 1) }
            }
        }
    }
}

@Composable
private fun EpisodePickerRow(ep: ItemSummary, current: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(if (current) Color.White.copy(alpha = 0.08f) else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        Box(Modifier.size(119.dp, 67.dp).clip(RoundedCornerShape(6.dp))) {
            SkjoldImage(Img.thumb(ep, 400), null, Modifier.fillMaxSize())
            EpisodeCodeBox(ep, pad = false, radius = 6.dp, modifier = Modifier.align(Alignment.TopEnd))
            if (ep.userData.isResumable) {
                PlexProgress(ep.userData.progress, Plex.phoneYellow, 6.dp, Modifier.align(Alignment.BottomCenter).padding(4.dp))
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(ep.episodeTitle(), style = sys(15f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            shortDate(ep.premiereDate)?.let { Text(it, style = sys(13f, FontWeight.SemiBold), color = White60) }
            ep.overview?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = sys(13f), color = White60, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
