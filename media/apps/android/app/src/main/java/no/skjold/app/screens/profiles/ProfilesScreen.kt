package no.skjold.app.screens.profiles

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Backspace
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.auth.OnboardingBackground
import no.skjold.app.screens.auth.OnboardingErrorRow
import no.skjold.app.screens.auth.OnboardingLogo
import no.skjold.app.screens.auth.OnboardingPrimaryButton
import no.skjold.app.screens.settings.FormBlock
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormPickerRow
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.FormSheet
import no.skjold.app.screens.settings.FormSheetHeader
import no.skjold.app.screens.settings.FormSwitchRow
import no.skjold.app.screens.settings.FormTextFieldRow
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.screens.settings.HeaderTextButton
import no.skjold.app.screens.settings.SkjoldLoading
import no.skjold.app.ui.components.ProfileAvatarView
import no.skjold.app.ui.components.parseHexColor
import no.skjold.app.ui.pressScale
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.SkjoldTheme
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.core.Skjold
import no.skjold.core.model.AgeLimits
import no.skjold.core.model.AvatarColors
import no.skjold.core.model.Profile
import no.skjold.core.model.ProfileAvatar
import no.skjold.core.ui.ProfilesViewModel

// «Hvem ser på?» som på iPhone og iPad (ProfilePickerView.swift): Skjold-merket øverst til venstre og ✕ til høyre,
// stor tittel, store runde avatarer (tre i bredden på telefon, én rad på nettbrett) med «BARN»-merke, lås for PIN og hvit
// ring rundt profilen som er i bruk, «Legg til profil» for administratorer, PIN-tastatur på selve siden og «Bytt server» /
// «Logg ut» nederst. Bakgrunnen er den samme som på oppsettet.

/**
 * [atStart] = vist som startsiden på en husstandsenhet (går rett videre når det ikke er noe å velge).
 */
@Composable
fun ProfilesScreen(atStart: Boolean, navigator: Navigator) {
    val vm: ProfilesViewModel = viewModel(key = "profiles") { ProfilesViewModel() }
    val state by vm.state.collectAsStateWithLifecycle()
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var adding by remember { mutableStateOf(false) }
    val tablet = LocalConfiguration.current.screenWidthDp >= 600
    val avatarSize = if (tablet) 150.dp else 104.dp

    LaunchedEffect(state.switchedTo) {
        if (state.switchedTo != null) {
            vm.consumeSwitched()
            navigator.toHome()
        }
    }
    // Som startside: ingenting å velge (én profil / ikke lenger husstandsenhet) → rett videre.
    LaunchedEffect(state.loading, state.profiles.size, session.householdDevice) {
        if (atStart && !state.loading && (session.householdDevice == false || (state.error == null && state.profiles.size <= 1))) {
            navigator.toHome()
        }
    }
    fun close() {
        if (atStart) navigator.toHome() else navigator.back()
    }

    val user = session.user
    val signedIn = user?.let { "Innlogget som ${it.displayName}" + if (session.isAdmin) " · administrator" else "" }.orEmpty()

    SkjoldTheme("dark") {
        Box(Modifier.fillMaxSize().background(Brand.background)) {
            OnboardingBackground(warm = false)
            Column(
                Modifier
                    .fillMaxSize()
                    .systemBarsPadding()
                    .padding(horizontal = 26.dp, vertical = 24.dp),
            ) {
                // Toppen: merket og ✕
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    OnboardingLogo()
                    Spacer(Modifier.weight(1f))
                    if (user != null) HeaderIconButton(Icons.Rounded.Close, "Lukk", { close() })
                }
                Column(
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Spacer(Modifier.height(20.dp))
                    val target = state.pinFor
                    AnimatedContent(
                        targetState = target,
                        transitionSpec = {
                            (fadeIn() + scaleIn(initialScale = 0.96f, animationSpec = spring(dampingRatio = 0.8f))) togetherWith fadeOut()
                        },
                        contentKey = { it?.id },
                        label = "pin",
                    ) { pinProfile ->
                        if (pinProfile != null) {
                            PinPad(
                                profile = pinProfile,
                                error = state.pinError,
                                busy = state.switching == pinProfile.id,
                                onSubmit = { vm.submitPin(it) },
                                onCancel = { vm.cancelPin() },
                            )
                        } else {
                            Column(
                                Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(26.dp),
                            ) {
                                Text(
                                    stringResource(R.string.who_is_watching),
                                    fontFamily = SoraFamily,
                                    fontSize = 34.sp,
                                    lineHeight = 40.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color.White,
                                    textAlign = TextAlign.Center,
                                )
                                when {
                                    state.loading -> SkjoldLoading(color = Color.White)
                                    state.error != null && state.profiles.isEmpty() -> Column(
                                        Modifier.widthIn(max = 420.dp),
                                        verticalArrangement = Arrangement.spacedBy(16.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                    ) {
                                        OnboardingErrorRow(state.error ?: "")
                                        OnboardingPrimaryButton(stringResource(R.string.retry), onClick = { vm.load() })
                                        if (atStart) {
                                            ProfileCapsule(stringResource(R.string.profiles_continue), null) { navigator.toHome() }
                                        }
                                    }
                                    state.profiles.isEmpty() -> {
                                        // Ingen profiler for husstanden: bare den som er logget inn.
                                        ProfileTileView(
                                            name = user?.displayName ?: "Meg",
                                            size = avatarSize,
                                            current = true,
                                            onClick = { close() },
                                        ) {
                                            ProfileAvatarView(user?.displayName ?: "S", user?.avatarUrl, user?.avatar, size = avatarSize)
                                        }
                                        Text(
                                            "Profiler for husstanden er ikke slått på for denne enheten.",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = Color.White.copy(alpha = 0.7f),
                                            textAlign = TextAlign.Center,
                                        )
                                    }
                                    else -> ProfileTiles(
                                        profiles = state.profiles,
                                        tablet = tablet,
                                        avatarSize = avatarSize,
                                        busyId = state.switching.takeIf { state.pinFor == null },
                                        canAdd = session.isAdmin,
                                        onSelect = { vm.select(it) },
                                        onAdd = { adding = true },
                                    )
                                }
                                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    state.error?.takeIf { state.profiles.isNotEmpty() }?.let { OnboardingErrorRow(it) }
                                    if (signedIn.isNotEmpty()) {
                                        Text(signedIn, fontFamily = PlexMonoFamily, fontSize = 12.sp, color = Color.White.copy(alpha = 0.5f), textAlign = TextAlign.Center)
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(20.dp))
                }
                // Nederst: «Bytt server» og «Logg ut»
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(18.dp, Alignment.CenterHorizontally),
                ) {
                    ProfileCapsule("Bytt server", Icons.Rounded.Dns) {
                        scope.launch {
                            graph.session.forgetServer()
                            navigator.toConnect()
                        }
                    }
                    ProfileCapsule("Logg ut", Icons.AutoMirrored.Rounded.Logout) {
                        scope.launch {
                            graph.repo.logout()
                            navigator.toLogin()
                        }
                    }
                }
            }
        }

        if (adding) {
            NewProfileSheet(
                onDismiss = { adding = false },
                onCreate = { name, avatar, kid, rating, pin, done -> vm.create(name, avatar, kid, rating, pin, done) },
            )
        }
    }
}

/** Tre i bredden på telefon (iOS `LazyVGrid`), én sentrert rad på nettbrett (rulles når den ikke får plass). */
@Composable
private fun ProfileTiles(
    profiles: List<Profile>,
    tablet: Boolean,
    avatarSize: Dp,
    busyId: String?,
    canAdd: Boolean,
    onSelect: (Profile) -> Unit,
    onAdd: () -> Unit,
) {
    val tiles: List<@Composable () -> Unit> = profiles.map { p ->
        @Composable {
            ProfileTileView(
                name = p.name,
                size = avatarSize,
                current = p.active,
                enabled = busyId == null,
                description = listOfNotNull(p.name, "barneprofil".takeIf { p.isKid }, "krever PIN".takeIf { p.hasPin }, "valgt".takeIf { p.active })
                    .joinToString(", "),
                onClick = { onSelect(p) },
            ) {
                Box(Modifier.size(avatarSize)) {
                    ProfileAvatarView(p.name, p.avatarUrl, p.avatar, size = avatarSize)
                    if (busyId == p.id) {
                        Box(Modifier.matchParentSizeCircle(avatarSize), contentAlignment = Alignment.Center) {
                            SkjoldLoading(size = avatarSize * 0.36f, color = Color.White)
                        }
                    }
                    if (p.hasPin) {
                        Box(
                            Modifier
                                .align(Alignment.TopEnd)
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.65f))
                                .padding(avatarSize * 0.06f),
                        ) {
                            Icon(Icons.Rounded.Lock, null, tint = Color.White, modifier = Modifier.size(avatarSize * 0.12f))
                        }
                    }
                    if (p.isKid) {
                        Text(
                            "BARN",
                            fontFamily = PlexMonoFamily,
                            fontWeight = FontWeight.Medium,
                            fontSize = (avatarSize.value * 0.09f).sp,
                            letterSpacing = 1.sp,
                            color = Color.Black,
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .offset(y = avatarSize * 0.06f)
                                .clip(CircleShape)
                                .background(Brand.goldLight)
                                .padding(horizontal = avatarSize * 0.07f, vertical = avatarSize * 0.025f),
                        )
                    }
                }
            }
        }
    } + if (canAdd) {
        listOf<@Composable () -> Unit>(
            {
                ProfileTileView(name = stringResource(R.string.add_profile), size = avatarSize, current = false, onClick = onAdd) {
                    Box(
                        Modifier
                            .size(avatarSize)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.06f))
                            .border(1.dp, Color.White.copy(alpha = 0.18f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = Color.White, modifier = Modifier.size(avatarSize * 0.32f))
                    }
                }
            },
        )
    } else emptyList()

    if (tablet) {
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 30.dp, horizontal = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(21.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.Top,
        ) { tiles.forEach { it() } }
    } else {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(26.dp)) {
            tiles.chunked(3).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(18.dp), verticalAlignment = Alignment.Top) {
                    row.forEach { tile -> Box(Modifier.weight(1f), contentAlignment = Alignment.TopCenter) { tile() } }
                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

private fun Modifier.matchParentSizeCircle(size: Dp): Modifier = this.size(size).clip(CircleShape).background(Color.Black.copy(alpha = 0.45f))

/** Avatar med navnet under; hvit ring rundt profilen som er i bruk (iOS `ProfileTileLabel`). */
@Composable
private fun ProfileTileView(
    name: String,
    size: Dp,
    current: Boolean,
    onClick: () -> Unit,
    enabled: Boolean = true,
    description: String? = null,
    art: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    Column(
        Modifier
            .pressScale(interaction)
            .clickable(interactionSource = interaction, indication = null, enabled = enabled, onClick = onClick)
            .then(if (description != null) Modifier.semantics { contentDescription = description } else Modifier),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(size * 0.12f),
    ) {
        Box(
            Modifier
                .size(size + 18.dp)
                .border(4.dp, Color.White.copy(alpha = if (current) 0.95f else 0f), CircleShape),
            contentAlignment = Alignment.Center,
        ) { art() }
        Text(
            name,
            fontFamily = SoraFamily,
            fontSize = 17.sp,
            fontWeight = FontWeight.SemiBold,
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = size * 1.2f),
        )
    }
}

/** Kapselknapp nederst og på PIN-siden (iOS `ProfileCapsuleButtonStyle`): tonal kapsel med ikon og hvit tekst. */
@Composable
private fun ProfileCapsule(text: String, icon: androidx.compose.ui.graphics.vector.ImageVector?, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    Row(
        Modifier
            .heightIn(min = 46.dp)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.85f))
            .border(1.dp, Color.White.copy(alpha = 0.1f), CircleShape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon?.let { Icon(it, null, tint = Color.White, modifier = Modifier.size(20.dp)) }
        Text(text, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}

// ---------------------------------------------------------------- PIN

/** PIN-tastaturet på siden (iOS `PinPadView`): avatar, «Skriv inn PIN for X», fire prikker og runde taster. */
@Composable
private fun PinPad(profile: Profile, error: String?, busy: Boolean, onSubmit: (String) -> Unit, onCancel: () -> Unit) {
    var pin by remember(profile.id) { mutableStateOf("") }
    LaunchedEffect(error) { if (error != null) pin = "" }
    fun digit(d: String) {
        if (busy || pin.length >= 4) return
        pin += d
        if (pin.length == 4) onSubmit(pin)
    }
    val key = 74.dp
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        ProfileAvatarView(profile.name, profile.avatarUrl, profile.avatar, size = 62.dp)
        Text(
            "Skriv inn PIN for ${profile.name}",
            fontFamily = SoraFamily,
            fontSize = 20.sp,
            fontWeight = FontWeight.SemiBold,
            color = Color.White,
            textAlign = TextAlign.Center,
        )
        Box(contentAlignment = Alignment.Center) {
            Row(
                Modifier.semantics { contentDescription = "${pin.length} av 4 sifre" },
                horizontalArrangement = Arrangement.spacedBy(key * 0.28f),
            ) {
                repeat(4) { i ->
                    Box(
                        Modifier
                            .size(key * 0.2f)
                            .clip(CircleShape)
                            .background(if (i < pin.length) Color.White else Color.White.copy(alpha = 0.18f)),
                    )
                }
            }
        }
        if (busy) SkjoldLoading(size = 28.dp, color = Color.White)
        error?.let { OnboardingErrorRow(it) }
        Column(verticalArrangement = Arrangement.spacedBy(key * 0.22f)) {
            listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf("x", "0", "<")).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(key * 0.3f)) {
                    row.forEach { k ->
                        PinKey(k, key, enabled = !busy) {
                            when (k) {
                                "x" -> onCancel()
                                "<" -> if (pin.isNotEmpty()) pin = pin.dropLast(1)
                                else -> digit(k)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PinKey(key: String, size: Dp, enabled: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    Box(
        Modifier
            .size(size)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.7f))
            .border(1.dp, Color.White.copy(alpha = 0.08f), CircleShape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        when (key) {
            "<" -> Icon(Icons.AutoMirrored.Rounded.Backspace, contentDescription = stringResource(R.string.pin_delete), tint = Color.White)
            "x" -> Icon(Icons.Rounded.Close, contentDescription = stringResource(R.string.cancel), tint = Color.White)
            else -> Text(key, fontFamily = SoraFamily, fontSize = (size.value * 0.36f).sp, color = Color.White)
        }
    }
}

// ---------------------------------------------------------------- ny profil

/** Administrator: «Ny profil» som ark (iOS `NewProfileSheet`): navn, avatar (emoji og farge), barneprofil og PIN. */
@Composable
private fun NewProfileSheet(
    onDismiss: () -> Unit,
    onCreate: (String, ProfileAvatar, Boolean, String?, String?, (String?) -> Unit) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var emoji by remember { mutableStateOf(AvatarColors.emojis.first()) }
    var color by remember { mutableStateOf(AvatarColors.all.first()) }
    var kid by remember { mutableStateOf(false) }
    var rating by remember { mutableStateOf("9") }
    var pin by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val canSave = !busy && name.isNotBlank() && (pin.isEmpty() || pin.length == 4)

    FormSheet(onDismiss = onDismiss) { close ->
        FormSheetHeader(
            "Ny profil",
            leading = { HeaderTextButton("Avbryt", close) },
            trailing = {
                HeaderTextButton(if (busy) "Lagrer …" else "Lagre", {
                    busy = true
                    error = null
                    onCreate(name.trim(), ProfileAvatar("emoji", emoji, color), kid, if (kid) rating else null, pin.ifBlank { null }) { err ->
                        busy = false
                        if (err == null) close() else error = err
                    }
                }, emphasized = true, enabled = canSave)
            },
        )
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 32.dp)
                .widthIn(max = FormMetrics.maxWidth),
        ) {
            FormSection {
                FormBlock {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        ProfileAvatarView(name.ifBlank { "?" }, null, ProfileAvatar("emoji", emoji, color), size = 96.dp)
                    }
                }
                FormTextFieldRow(name, { name = it.take(24) }, "Navn", capitalization = KeyboardCapitalization.Words)
            }
            FormSection("Avatar") {
                FormBlock(contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp)) {
                    Row(
                        Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        AvatarColors.emojis.forEach { e ->
                            Box(
                                Modifier
                                    .size(52.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = if (e == emoji) 0.22f else 0.06f))
                                    .clickable { emoji = e },
                                contentAlignment = Alignment.Center,
                            ) { Text(e, fontSize = 28.sp) }
                        }
                    }
                }
                FormBlock(contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 12.dp)) {
                    Row(
                        Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        AvatarColors.all.forEach { hex ->
                            Box(
                                Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(parseHexColor(hex) ?: Brand.gold)
                                    .border(3.dp, if (hex == color) Color.White else Color.Transparent, CircleShape)
                                    .clickable { color = hex }
                                    .semantics { contentDescription = "Farge $hex" },
                            )
                        }
                    }
                }
            }
            FormSection(footer = "Barneprofiler ser bare filmer og serier innenfor aldersgrensen.") {
                FormSwitchRow(stringResource(R.string.profile_kid), kid, { kid = it })
                if (kid) {
                    FormPickerRow(stringResource(R.string.profile_age_limit), AgeLimits.all.map { it to AgeLimits.label(it) }, rating, { rating = it })
                }
            }
            FormSection(
                footer = error ?: "Med PIN må koden skrives inn før profilen kan brukes på denne enheten.",
                footerColor = if (error != null) MaterialTheme.colorScheme.error else null,
            ) {
                FormTextFieldRow(
                    pin,
                    { v -> pin = v.filter { it.isDigit() }.take(4) },
                    "PIN (4 sifre, valgfritt)",
                    password = true,
                    keyboardType = KeyboardType.NumberPassword,
                )
            }
        }
    }
}
