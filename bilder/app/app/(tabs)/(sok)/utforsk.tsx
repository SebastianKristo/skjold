import { GlimtKnapp } from '../../../src/components/GlimtSok';
import { BackupProfil } from '../../../src/components/BackupProfil';
import { SymbolView } from 'expo-symbols';
import { useFarger } from '../../../src/Palett';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { Icon, type IconName } from '../../../src/components/Icon';
import { SearchIllustration } from '../../../src/components/Illustration';
import { androidOppsett, ipadOppsettMulig, useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { bucketsFrom, PhotoGrid, type GridBucket } from '../../../src/components/PhotoGrid';
import { FilterArk, FilterBrikker } from '../../../src/components/FilterBrikker';
import { Feilgrense } from '../../../src/components/Feilgrense';
import { nullstillFilter, useBibliotekFilter } from '../../../src/bibliotekFilter';
import { antallTekst, beskrivelse, erAktiv, filterValg, folgerDato, perDag, sorterTreff, sporring, treffPerManed, visFiltrert } from '../../../src/bibliotekFilterLogikk';
import { useTimeline } from '../../../src/timeline';
import { defaultActions, SelectionBar } from '../../../src/components/SelectionBar';
import { FaceAvatar } from '../../../src/components/SkjoldRing';
import { CoverTile } from '../../../src/components/Tiles';
import { AssetImage } from '../../../src/components/Thumb';
import { Button, Chip, Empty, ErrorView, Header, Loading, Section, T } from '../../../src/components/ui';
import { GlassKnapp } from '../../../src/components/visning/Kontroller';
import { count } from '../../../src/format';
import { useDebounced, useQuery } from '../../../src/hooks';
import { describeSearch, dateRangeLabel, type RecentSearch, type RecentSearchKind } from '../../../src/recentList';
import { forgetSearches, rememberSearch, useRecentSearches } from '../../../src/recentSearches';
import { filtersFromParams, hasSearch, onFocusSearchField, openSearch, paramsFromFilters } from '../../../src/search';
import { colors, fonts, WIDE } from '../../../src/theme';
import type { Asset, RecentKind, SearchFilters } from '../../../src/types';

/** Hint i søkefeltet. Smart søk (CLIP) forstår vanlige setninger. */
const HINTS = ['Soloppgang på stranden', 'Sort bil', 'Hund på stranda', 'Middag med venner', 'Fjell og blå himmel', 'Bursdagskake'];

const RECENT_ICON: Record<RecentSearchKind, IconName> = { text: 'search', screenshot: 'screenshot', person: 'person', place: 'pin', camera: 'camera', date: 'calendar' };

/**
 * Søk: feltet med smart søk, så brikkene for filter og sortering («Nyeste», «Nullstill», «Alle», «Bilder», «Videoer»,
 * «Skjermbilder» …; FilterBrikker), søkebrikkene (personer, sted, kamera, dato), ansiktene, nylige søk, snarveier og
 * «Nylig sett / redigert / delt». Søket står i adressen (/utforsk?q=…), så panelet, brikkene og feltet viser det samme.
 * Filter og sortering: med søkeord gjelder de for treffene. Uten søkeord, og med noe valgt, vises tidslinjen med
 * filteret (som brikkene på Hjem gjorde før). /utforsk?filtre=1 («⋯»-menyen på Hjem) åpner arket med alle valgene.
 */
import { useFold } from '../../../src/components/layout';
const android = Platform.OS === 'android';

export default function Search() {
  const colors = useFarger();
  const params = useLocalSearchParams<Record<string, string>>();
  const fromUrl = useMemo(() => filtersFromParams(params), [JSON.stringify(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(fromUrl.q ?? '');
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => setQ(fromUrl.q ?? ''), [fromUrl.q]);
  useEffect(() => onFocusSearchField(() => input.current?.focus()), []);
  const fv = useBibliotekFilter();
  const [filterArk, setFilterArk] = useState(false);
  useEffect(() => {
    if (params.filtre !== '1') return;
    setFilterArk(true);
    router.setParams({ filtre: undefined } as never);
  }, [params.filtre]);
  const ex = useQuery(() => api.explore(), []);
  const recent = useQuery(() => api.recentSummary(), []);
  const searches = useRecentSearches();
  const [alleSok, visAlleSok] = useState(false);
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const bottom = useBottomInset();
  const plass = useSidepanelPlass();
  const fold = useFold();
  const wide = fold || width - (ipadOppsettMulig ? 0 : plass) >= WIDE;
  // iPad: søket er i fullskjerm (skallet skjuler sidepanelet), med lukk-knapp ved feltet.
  // Web og Android: sidemenyen står ved siden av søket, som før.
  const ipad = ipadOppsettMulig && wide;
  const contentW = ipad || Platform.OS === 'web' ? width - plass - 32 : Math.min(plass ? width - plass : sidebar ? width - 318 : width, 1100) - 32;
  const lukk = () => (router.canGoBack() ? router.back() : router.navigate('/' as never));

  const dq = useDebounced(q.trim(), 350);
  const filters: SearchFilters = { ...fromUrl, q: dq || undefined };
  const urlParams = paramsFromFilters(filters);
  const key = JSON.stringify(urlParams);
  const searching = hasSearch(filters);
  const typeFilter = sporring(fv).filter;
  const results = useQuery(() => api.search(filters, { filter: typeFilter }), [key, typeFilter], searching);
  // Sortert på noe annet enn datoen de er tatt: alle treffene i én liste, uten måneder.
  const treff = useMemo(() => sorterTreff(results.data ?? [], fv.sortering), [results.data, fv.sortering]);
  // Månedsgrupper ville flyttet svake treff foran bilder med høyere likhet.
  const relevans = Boolean(dq && filters.searchType === 'smart' && fv.sortering === 'newest');
  const perManed = !relevans && treffPerManed(fv.sortering);
  const samletTreff = android && perManed && !!treff.length && !results.loading && !erAktiv(fv);
  const buckets = useMemo<GridBucket[]>(
    () => (perManed ? bucketsFrom(treff) : treff.length ? [{ key: 'treff', count: treff.length, assets: treff }] : []),
    [treff, perManed],
  );
  const lookup = (id: string) => treff.find((a) => a.id === id);
  // Filter uten søkeord: tidslinjen med filteret og sorteringen (hentes bare da).
  const filtrert = visFiltrert(fv, searching);
  const tl = useTimeline({ filtrert: true, aktiv: filtrert });
  const fvalg = filterValg(fv.filter);
  const personName = (id: string) => ex.data?.people.find((p) => p.id === id)?.name || 'Uten navn';

  // Husk søket når det har stått en liten stund (ikke hver bokstav).
  useEffect(() => {
    if (!searching) return;
    const t = setTimeout(() => rememberSearch(describeSearch(urlParams, personName)), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, searching, ex.data]);

  const clearAll = Object.fromEntries(Object.keys(params).map((k) => [k, undefined]));
  const set = (patch: Partial<SearchFilters>) => router.setParams({ ...clearAll, ...paramsFromFilters({ ...filters, ...patch }) } as never);
  const runRecent = (r: RecentSearch) => { setQ(r.params.q ?? ''); router.setParams({ ...clearAll, ...r.params } as never); input.current?.blur(); };
  const open = () => openSearch({ ...filters, q: q.trim() || undefined });
  const apneFiltre = () => { input.current?.blur(); setFilterArk(true); };
  const ekstra = Boolean(filters.favorite || filters.archived || filters.tag || urlParams.st);
  const valgt = erAktiv(fv) || Object.keys(urlParams).some((k) => k !== 'q');
  const people = (filters.person ?? '').split(',').filter(Boolean);
  const dateLabel = filters.from || filters.to ? dateRangeLabel(filters.from, filters.to) : null;
  const hint = HINTS[new Date().getDate() % HINTS.length];

  const web = Platform.OS === 'web' && !androidOppsett;
  const searchBar = web ? <section className="m3 explore">
    <h1>Søk</h1>
    <form onSubmit={e => {e.preventDefault(); set({q:q.trim() || undefined});}}>
      <GlimtKnapp tekst={q} />
      <input aria-label="Søk i bildene dine" placeholder="Fjell og blå himmel" value={q} onChange={e => setQ(e.target.value)} />
      {(valgt || q) && <button type="button" title="Nullstill søket" onClick={() => {setQ(''); router.setParams(clearAll as never); nullstillFilter();}}><i>close</i></button>}
      <button type="button" title="Flere filtre" onClick={open}><i>tune</i></button>
    </form>
    <FilterBrikker relevans={relevans} marg={16} onApne={apneFiltre} />
    <div className="chips">
      {[
        ['group',people.map(personName).join(' og ') || 'Personer'], ['location_on',filters.place || 'Sted'],
        ['photo_camera', filters.camera || 'Kamera'], ['calendar_today',dateLabel || 'Dato'],
        ['photo_library',filters.type === 'video' ? 'Videoer' : filters.type === 'image' ? 'Bilder' : filters.type === 'live' ? 'Levende bilder' : 'Medier'],
      ].map(([ikon,tekst]) => <button key={ikon} onClick={open}><i>{ikon}</i>{tekst}<i>expand_more</i></button>)}
    </div>
  </section> : (
    <View style={{ paddingBottom: 8 }}>
      <View style={[s.fieldRow, { paddingHorizontal: 16 }]}>
        <View style={[s.search, focused && s.searchOn, android && { backgroundColor: '#302e31', borderColor: focused ? '#ffb4a3' : 'transparent', borderWidth: 2 }]}>
          {android && (focused || searching) ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Avbryt søk" hitSlop={10}
              onPress={() => { input.current?.blur(); setQ(''); router.setParams(clearAll as never); }}>
              <Icon name="back" size={22} color={colors.text} />
            </Pressable>
          ) : android ? <Icon name="search" size={21} color="#ccc5c6" /> : <Icon name={filters.searchType && filters.searchType !== 'smart' ? 'search' : 'sparkle'} size={18} color={focused ? colors.accent : colors.dim} />}
          <TextInput
            ref={input}
            value={q}
            onChangeText={setQ}
            onFocus={() => setFocused(true)}
            // Litt senere, så et trykk på et nylig søk rekker å komme fram før lista byttes ut.
            onBlur={() => setTimeout(() => setFocused(false), 180)}
            placeholder={filters.searchType === 'filename' ? 'Søk i filnavn' : filters.searchType === 'description' ? 'Søk i beskrivelser' : filters.searchType === 'path' ? 'Søk i stier og mapper' : fold ? 'Søk i bildene dine' : wide ? hint : 'Søk i bilder og videoer'}
            placeholderTextColor={android ? '#ccc5c6' : colors.faint}
            keyboardAppearance="dark"
            returnKeyType="search"
            onSubmitEditing={() => set({ q: q.trim() || undefined })}
            autoFocus={ipad && !searching}
            style={s.input}
            accessibilityLabel="Søk i bildene dine"
          />
          {q ? <Pressable onPress={() => { setQ(''); set({ q: undefined }); }} hitSlop={8} accessibilityLabel="Tøm søket"><Icon name="close" size={17} color={colors.dim} /></Pressable> : null}
          <GlimtKnapp tekst={q} forbered={() => input.current?.blur()} />
          <Pressable onPress={wide ? open : apneFiltre} hitSlop={8} style={[s.filterBtn, android && { backgroundColor: '#57332c', width: fold ? 88 : 40, height: 40, borderRadius: 22, flexDirection: 'row', gap: 5 }]} accessibilityRole="button" accessibilityLabel="Flere filtre">
            <Icon name="sliders" size={17} color={valgt ? colors.gold : android ? '#ffb4a3' : colors.text} />
            {fold && <T size={12} color="#ffc7bb" weight="semibold">Filtre</T>}
          </Pressable>
        </View>
        {ipad ? (
          <GlassKnapp icon="close" label="Lukk søket" onPress={lukk} />
        ) : !android && (Platform.OS !== 'web' || wide) && (focused || searching) ? (
          <Pressable onPress={() => { input.current?.blur(); setQ(''); router.setParams(clearAll as never); }} hitSlop={6} accessibilityRole="button">
            <T size={14.5} weight="medium" color={colors.accent}>Avbryt</T>
          </Pressable>
        ) : null}
      </View>
      {/* På telefoner vises bare aktive valg. Alle filtrene ligger i arket. */}
      {wide ? <Feilgrense navn="Filterbrikker" stille><FilterBrikker relevans={relevans} marg={16} onApne={() => setFilterArk(true)} /></Feilgrense> : null}
      {(wide && !fold) || valgt ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: wide ? 0 : 10 }} keyboardShouldPersistTaps="handled">
          {!wide && erAktiv(fv) ? <Chip tonal={android} icon="sliders" label={beskrivelse(fv)} active onPress={apneFiltre} onClear={nullstillFilter} /> : null}
          {(wide && !fold) || people.length ? <Chip tonal={android} icon="people" label={people.length ? people.map(personName).join(' og ') : 'Personer'} active={people.length > 0} onPress={open} onClear={() => set({ person: undefined })} /> : null}
          {(wide && !fold) || filters.place ? <Chip tonal={android} icon="pin" label={filters.place ?? 'Sted'} active={Boolean(filters.place)} onPress={open} onClear={() => set({ place: undefined })} /> : null}
          {(wide && !fold) || filters.camera ? <Chip tonal={android} icon="camera" label={filters.camera ?? 'Kamera'} active={Boolean(filters.camera)} onPress={open} onClear={() => set({ camera: undefined })} /> : null}
          {(wide && !fold) || dateLabel ? <Chip tonal={android} icon="calendar" label={dateLabel ?? 'Dato'} active={Boolean(dateLabel)} onPress={open} onClear={() => set({ from: undefined, to: undefined })} /> : null}
          {(wide && !fold) || filters.type ? <Chip tonal={android} icon="image" label={filters.type === 'video' ? 'Videoer' : filters.type === 'image' ? 'Bilder' : filters.type === 'live' ? 'Levende bilder' : 'Medier'} active={Boolean(filters.type)} onPress={open} onClear={() => set({ type: '' })} /> : null}
          {!wide && ekstra ? <Chip tonal={android} label="Avansert søk" active onPress={open} onClear={() => set({ favorite: false, archived: false, tag: undefined, searchType: 'smart' })} /> : null}
        </ScrollView>
      ) : null}
    </View>
  );

  const plasser = fold ? Math.max(4, Math.floor(contentW / 74)) : contentW >= 350 ? 5 : 4;
  const ansikt = Math.min(56, Math.floor(contentW / plasser) - 12);
  const faces = ex.data?.people.slice(0, wide && !fold ? 12 : plasser) ?? [];
  const facesRow = faces.length ? (
    !wide || fold ? (
      <Section title="Personer" action="Vis alle" onAction={() => router.navigate('/personer' as never)} style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: faces.length === plasser ? 'space-between' : 'flex-start', gap: 6 }}>
          {faces.map((p) => (
            <Pressable key={p.id} onPress={() => { input.current?.blur(); router.setParams({ ...clearAll, person: p.id } as never); }}
              style={[s.face, { width: Math.floor((contentW - 6 * (plasser - 1)) / plasser) }]} accessibilityRole="button" accessibilityLabel={p.name || 'Uten navn'}>
              <FaceAvatar personId={p.id} size={ansikt} />
              <T size={12} numberOfLines={1} color={colors.text} style={{ maxWidth: '100%' }}>{p.name?.trim().split(/\s+/)[0] || 'Uten navn'}</T>
            </Pressable>
          ))}
        </View>
      </Section>
    ) : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[{ gap: 12, alignItems: 'center' }, ipad && { flexGrow: 1, justifyContent: 'space-between' }]} keyboardShouldPersistTaps="handled">
      {faces.map((p) => (
        <Pressable key={p.id} onPress={() => { input.current?.blur(); router.setParams({ ...clearAll, person: p.id } as never); }} style={s.face} accessibilityRole="button" accessibilityLabel={`Søk etter ${p.name || 'person uten navn'}`}>
          <FaceAvatar personId={p.id} size={52} />
          <T size={11} numberOfLines={1} color={colors.dim} style={{ maxWidth: 60 }}>{p.name || 'Uten navn'}</T>
        </Pressable>
      ))}
      <Pressable onPress={() => router.navigate('/personer' as never)} style={s.face} accessibilityRole="button" accessibilityLabel="Alle personer">
        <View style={s.moreFace}><Icon name="more" size={22} color={colors.text} strokeWidth={2.6} /></View>
        <T size={11} color={colors.dim}>Alle</T>
      </Pressable>
    </ScrollView>
  ) : null;

  const recentList = searches.length ? (
    <View>
      {searches.slice(0, wide ? 6 : alleSok ? searches.length : 3).map((r, i) => (
        <Pressable key={`${r.label}-${i}`} onPress={() => runRecent(r)} style={(st) => [s.recentRow, fold && { backgroundColor: colors.card, borderRadius: 22, paddingHorizontal: 14, marginBottom: 4 }, st.pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={`Søk igjen: ${r.label}`}>
          {r.kind === 'person' && r.params.person && !r.params.person.includes(',') ? (
            <FaceAvatar personId={r.params.person} size={26} />
          ) : (
            <View style={s.recentIcon}><Icon name={ipad ? 'clock' : RECENT_ICON[r.kind]} size={17} color={colors.dim} /></View>
          )}
          <T size={15} numberOfLines={1} style={{ flex: 1 }} weight={ipad ? 'medium' : 'regular'}>{r.label}</T>
          {!wide || ipad ? null : <Icon name="chevronRight" size={16} color={colors.faint} />}
        </Pressable>
      ))}
      {!wide && searches.length > 3 ? (
        <Pressable onPress={() => visAlleSok(!alleSok)} accessibilityRole="button" accessibilityState={{ expanded: alleSok }}
          style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <T size={13} weight="medium" color={colors.dim}>{alleSok ? 'Vis færre' : 'Vis alle søk'}</T>
          <Icon name={alleSok ? 'chevronUp' : 'chevronDown'} size={15} color={colors.dim} />
        </Pressable>
      ) : null}
    </View>
  ) : null;

  // Feltet er i fokus og tomt: illustrasjonen, et tips, ansiktene og de nylige søkene.
  const navn = ex.data?.people.find(p => p.name?.trim())?.name?.trim();
  const forslag = filters.searchType === 'smart' ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {['Sort bil', 'Hund på stranda', ...(navn ? [navn + ' foran et tre'] : [])].map((tekst, i) => (
        <Pressable key={tekst} accessibilityRole="button" onPress={() => {
          setQ(tekst); set({ q: tekst }); input.current?.blur();
        }} style={{ backgroundColor: colors.card2, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, flexDirection: 'row', gap: 6, alignItems: 'center', maxWidth: '100%' }}>
          {android && <SymbolView name={{ android: i === 0 ? 'directions_car' : i === 1 ? 'pets' : 'person' }} tintColor={colors.text} size={18} />}
          <T style={{ flexShrink: 1 }} size={android ? 12 : 14} weight="medium">{tekst}</T>
        </Pressable>
      ))}
    </View>
  ) : null;
  const focusView = (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
      <View style={{ maxWidth: 720, width: '100%', alignSelf: 'center', paddingHorizontal: 16, gap: 18 }}>
        <View style={[s.tip, android && { backgroundColor: '#353031', borderRadius: 24, borderWidth: 0, padding: 18 }]}>
          <Icon name="sparkle" size={20} color={colors.gold} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={14} weight="semibold">Beskriv det du leter etter</T>
            <T size={13} color={colors.dim}>Kombiner farge, motiv og sted. Gi noen et navn i Personer for å søke med navnet deres.</T>
          </View>
        </View>
        {forslag}
        {facesRow}
        {recentList ? (
          <View>
            <View style={s.sectionHead}>
              <T weight="semibold" size={17} style={{ flex: 1 }}>Nylige søk</T>
              <Pressable onPress={forgetSearches} hitSlop={8} accessibilityRole="button"><T size={13} weight="medium" color={colors.accent}>Tøm</T></Pressable>
            </View>
            {recentList}
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 18 }}>
            <SearchIllustration size={180} />
            <T size={16} weight="semibold">Søk i bildene og videoene dine</T>
            <T size={13} color={colors.dim} style={{ textAlign: 'center', maxWidth: 300 }}>Etter personer, steder, ting, kamera eller dato.</T>
          </View>
        )}
      </View>
    </ScrollView>
  );

  const tileW = (contentW - 2 * 10) / 3;
  const shortcuts: { icon: IconName; label: string; href: string }[] = [
    { icon: 'clock', label: 'Nylig tatt', href: '/nylig/tatt' },
    { icon: 'upload', label: 'Nylig lagt til', href: '/nylig/lagt-til' },
    { icon: 'video', label: 'Videoer', href: '/videoer' },
    { icon: 'heart', label: 'Favoritter', href: '/favoritter' },
  ];
  const recentTiles: { kind: RecentKind; label: string; href: string }[] = [
    { kind: 'viewed', label: 'Nylig sett', href: '/nylig/sett' },
    { kind: 'edited', label: 'Nylig redigert', href: '/nylig/redigert' },
    { kind: 'shared', label: 'Nylig delt', href: '/nylig/delt' },
  ];
  const nothing = ex.data && !ex.data.people.length && !ex.data.places.length && !ex.data.things.length && !searches.length;

  // iPad: tipset, ansiktene og de nylige søkene øverst (som når feltet er i fokus), så resten under.
  const tipsOgNylige = (
    <View style={{ paddingHorizontal: 16, gap: 18 }}>
      <View style={[s.tip, android && { backgroundColor: '#353031', borderRadius: 24, borderWidth: 0, padding: 18 }]}>
        <Icon name="sparkle" size={20} color={colors.gold} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={14} weight="semibold">Beskriv det du leter etter</T>
          <T size={13} color={colors.dim}>Kombiner farge, motiv og sted. Gi noen et navn i Personer for å søke med navnet deres.</T>
        </View>
      </View>
      {forslag}
      {facesRow}
      {recentList ? (
        <View>
          <View style={s.sectionHead}>
            <T weight="semibold" size={17} style={{ flex: 1 }}>Nylige søk</T>
            <Pressable onPress={forgetSearches} hitSlop={8} accessibilityRole="button"><T size={13} weight="medium" color={colors.accent}>Tøm</T></Pressable>
          </View>
          {recentList}
        </View>
      ) : null}
    </View>
  );

  const kort = (navn:string, cover:string | null | undefined, trykk:()=>void, antall?:number) =>
    <button key={navn} className="cover" onClick={trykk}>
      {cover && <img loading="lazy" alt="" src={api.fileUrl(cover,'preview')}/>}
      <strong>{navn}</strong>{antall != null && <small>{count(antall) + (antall === 1 ? ' bilde' : ' bilder')}</small>}
    </button>;
  const browse = web ? <section className="m3 bside treff">
    {ex.error && <ErrorView message={ex.error} onRetry={ex.reload}/>}
    {!!faces.length && <div className="faces">
      {faces.filter(p => !p.isHidden).map(p => <button key={p.id} onClick={() => set({person:p.id})}>
        <FaceAvatar personId={p.id} size={56}/><span>{p.name || 'Uten navn'}</span>
      </button>)}
      <button onClick={() => router.navigate('/personer' as never)}><i>more_horiz</i><span>Alle</span></button>
    </div>}
    {!!searches.length && <>
      <div className="line"><h3>Nylige søk</h3><button onClick={forgetSearches}>Tøm</button></div>
      <div className="historyList">{searches.slice(0,6).map((r,i) => <button key={i} onClick={() => runRecent(r)}>
        <i>history</i><span>{r.label}</span><i>chevron_right</i>
      </button>)}</div>
    </>}
    <div className="shortcuts">{shortcuts.map((x,i) => <button key={x.href} onClick={() => router.navigate(x.href as never)}>
      <i>{['schedule','upload','videocam','favorite'][i]}</i><span>{x.label}</span><i>chevron_right</i>
    </button>)}</div>
    <div className="line"><h3>Steder</h3><button onClick={() => router.navigate('/kart' as never)}><i>map</i>Vis kart</button></div>
    <div className="covers">{ex.data?.places.map(p => kort(p.city,p.cover,() => router.navigate(`/sted/${encodeURIComponent(p.city)}` as never),p.count))}</div>
    {!!ex.data?.motifs?.length && <><h3>Motiv og farge</h3><div className="covers">{ex.data.motifs.map(t => kort(t.label,t.cover,() => { setQ(t.label); set({q:t.label,searchType:'smart'}); }))}</div></>}
    {!!ex.data?.things.length && <><h3>Ting</h3><div className="covers">{ex.data.things.map(t => kort(t.label,t.cover,() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never),t.count))}</div></>}
    {!!ex.data?.tags.length && <div className="chips">{ex.data.tags.map(t => <button key={t.label} onClick={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)}>#{t.label}</button>)}</div>}
    <h3>Nylige</h3><div className="shortcuts">{recentTiles.map(t => <button key={t.href} onClick={() => router.navigate(t.href as never)}><i>history</i><span>{t.label}</span><i>chevron_right</i></button>)}</div>
  </section> : (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
      <View style={{ maxWidth: ipad || Platform.OS === 'web' ? undefined : 1100, width: '100%', alignSelf: 'center' }}>
        {ipad ? tipsOgNylige : null}
        {ex.loading && !ex.data ? <Loading /> : ex.error ? <ErrorView message={ex.error} onRetry={ex.reload} /> : nothing ? (
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40, paddingHorizontal: 24 }}>
            <SearchIllustration size={200} />
            <T size={17} weight="semibold">Ingenting å søke i ennå</T>
            <T size={13.5} color={colors.dim} style={{ textAlign: 'center', maxWidth: 320 }}>Når serveren har gått gjennom bildene, kan du søke etter personer, steder og ting her.</T>
          </View>
        ) : (
          <View style={{ paddingHorizontal: 16 }}>
            {!wide ? facesRow : !ipad ? <View style={{ marginTop: 10 }}>{facesRow}</View> : null}
            {recentList && !ipad ? (
              <Section title="Nylige søk" action="Tøm" onAction={forgetSearches}>{recentList}</Section>
            ) : null}
            {fold && <T weight="semibold" size={17} style={{ marginTop: 18 }}>Snarveier</T>}
            {!wide || fold || ipad ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: android ? 5 : 8, marginTop: 16, ...(android && { borderRadius: 26, overflow: 'hidden' as const }) }}>
                {shortcuts.map((x, i) => (
                  <Pressable key={x.href} onPress={() => router.navigate(x.href as never)} accessibilityRole="link"
                    style={({ pressed }) => [s.quick, android && { borderRadius: 8, minHeight: 59, backgroundColor: '#333134' }, { width: ipad && contentW >= 760 ? (contentW - 24) / 4 : (contentW - (android ? 5 : 8)) / 2, opacity: pressed ? 0.65 : 1 }]}>
                    <Icon name={x.icon} size={android ? 22 : 18} color={android ? ['#ffb4a3','#a5c8ff','#b3e3d3','#e2c4fc'][i] : [colors.mint, colors.blue, colors.violet, colors.sand][i]} />
                    <T size={13} weight="medium" style={{ flexShrink: 1 }}>{x.label}</T>
                  </Pressable>
                ))}
              </View>
            ) : <View style={[s.card, { marginTop: 22 }]}>
              {shortcuts.map((x, i) => (
                <Pressable key={x.href} onPress={() => router.navigate(x.href as never)} style={(st) => [s.shortcut, i < shortcuts.length - 1 && s.shortcutLine, st.pressed && { backgroundColor: colors.card2 }]} accessibilityRole="link">
                  <Icon name={x.icon} size={20} color={colors.text} />
                  <T size={15} style={{ flex: 1 }}>{x.label}</T>
                  <Icon name="chevronRight" size={16} color={colors.faint} />
                </Pressable>
              ))}
            </View>}
            <Section title={fold ? "Nylige bilder" : "Nylige"}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {recentTiles.map((x) => <RecentTile key={x.kind} label={x.label} assets={recent.data?.[x.kind] ?? []} width={ipad ? tileW : Math.min(tileW, 220)} onPress={() => router.navigate(x.href as never)} />)}
              </View>
            </Section>
            {ex.data?.places.length ? (
              <Section title="Steder" action="Se på kartet" onAction={() => router.navigate('/kart' as never)}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {ex.data.places.map((p) => (
                    <CoverTile key={p.city} cover={p.cover} title={p.city} subtitle={[p.country, `${count(p.count)} bilder`].filter(Boolean).join(' · ')} width={wide ? 200 : 150} height={(wide ? 200 : 150) * 0.75} icon="pin" onPress={() => router.navigate(`/sted/${encodeURIComponent(p.city)}` as never)} />
                  ))}
                </ScrollView>
              </Section>
            ) : null}
            {ex.data?.motifs?.length ? (
              <Section title={fold ? "Søkeforslag" : "Motiv og farge"}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {ex.data.motifs.map((t) => (
                    <CoverTile key={t.label} cover={t.cover} title={t.label} width={fold ? (contentW - 36) / 4 : wide ? 160 : 128} height={fold ? 80 : undefined} icon="tag"
                      onPress={() => { setQ(t.label); set({ q: t.label, searchType: 'smart' }); input.current?.blur(); }} />
                  ))}
                </ScrollView>
              </Section>
            ) : null}
            {ex.data?.things.length ? (
              <Section title="Ting">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  {ex.data.things.map((t) => (
                    <CoverTile key={t.label} cover={t.cover} title={t.label} subtitle={`${count(t.count)} bilder`} width={fold ? (contentW - 36) / 4 : wide ? 160 : 128} icon="tag" onPress={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)} />
                  ))}
                </ScrollView>
              </Section>
            ) : null}
            {ex.data?.tags.length ? (
              <Section title="Stikkord">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {ex.data.tags.map((t) => (
                    <Pressable key={t.label} onPress={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)} style={[s.tag, fold && { backgroundColor: '#57332c', borderWidth: 0 }]} accessibilityRole="link">
                      <T size={13} color={fold ? "#ffc7bb" : colors.accent}>#{t.label}</T>
                      {t.count ? <T size={11} mono color={colors.faint}>{t.count}</T> : null}
                    </Pressable>
                  ))}
                </View>
              </Section>
            ) : null}
          </View>
        )}
      </View>
    </ScrollView>
  );

  // Søkefeltet står fast øverst i alle visningene, så det ikke mister fokus når du begynner å skrive.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ maxWidth: ipad || Platform.OS === 'web' ? undefined : 1100, width: '100%', alignSelf: 'center', paddingTop: ipad ? 14 : 0 }}>
        {ipad || web ? null : <Header fane title="Søk" right={sidebar ? undefined : <BackupProfil size={38} />} />}
        {searchBar}
      </View>
      {/* Feil i treffene eller tidslinjen: meldingen står her, søkefeltet og brikkene virker. Nytt søk eller filter prøver igjen. */}
      <Feilgrense navn="Søk" nullstill={`${key}|${fv.filter}|${fv.sortering}|${focused}`}>
      {searching ? (
        <View style={{ flex: 1 }}>
          {!samletTreff && <T size={12.5} mono={!android} color={colors.dim} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {results.loading ? 'Søker …' : `${count(treff.length)} treff${erAktiv(fv) ? ` · ${beskrivelse(fv)}` : ''}`}
          </T>}
          <PhotoGrid
            treffTekst={samletTreff ? `${count(treff.length)} treff` : undefined}
            buckets={buckets}
            groupByDay={false}
            showMonths={perManed}
            scroller={perManed}
            emptyView={results.loading ? <Loading /> : results.error ? <ErrorView message={results.error} /> : (
              <Empty icon="search" title="Ingen treff" text="Prøv andre ord, eller fjern et filter.">
                {erAktiv(fv) ? <Button title="Nullstill" variant="secondary" small onPress={nullstillFilter} /> : null}
              </Empty>
            )}
          />
          <SelectionBar hentAlle={async () => treff.map(a => a.id)} actions={defaultActions(lookup)} />
        </View>
      ) : focused && !ipad ? focusView : filtrert ? (
        <View style={{ flex: 1 }}>
          <T size={12.5} mono color={colors.dim} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {tl.loading ? 'Henter …' : `${antallTekst(tl.buckets.reduce((n, b) => n + b.count, 0), fv, count)} · ${beskrivelse(fv)}`}
          </T>
          {tl.loading ? <Loading /> : tl.error && !tl.buckets.length ? <ErrorView message={tl.error} /> : (
            <PhotoGrid
              buckets={tl.buckets}
              lastVindu={tl.lastVindu}
              // Sortert på størrelse eller navn: ingen måneder og dager. «Sist lagt til»: måneden bildene kom inn.
              groupByDay={perDag(fv.sortering)}
              showMonths={folgerDato(fv.sortering)}
              scroller={folgerDato(fv.sortering)}
              emptyView={(
                <Empty icon={fvalg.ikon} title={fvalg.tom} text={fvalg.tomTekst}>
                  <Button title="Nullstill" variant="secondary" small onPress={nullstillFilter} />
                </Empty>
              )}
            />
          )}
          <SelectionBar hentAlle={tl.hentAlle} actions={defaultActions(tl.lookup)} />
        </View>
      ) : browse}
      </Feilgrense>
      <Feilgrense navn="Filterarket" stille><FilterArk motiv={Boolean(dq && filters.searchType === 'smart')} onDetaljer={wide ? undefined : open} apen={filterArk} onLukk={() => setFilterArk(false)} /></Feilgrense>
    </View>
  );
}

/** «Nylig sett» o.l.: fire små bilder i en rute, og navnet under. */
function RecentTile({ label, assets, width, onPress }: { label: string; assets: Asset[]; width: number; onPress: () => void }) {
  const cell = (width - 2) / 2;
  const hoyde = Math.min(width, 220);
  return (
    <Pressable onPress={onPress} style={(st) => [{ width, gap: 6 }, st.pressed && { opacity: 0.7 }]} accessibilityRole="link" accessibilityLabel={label}>
      <View style={[s.mosaic, { width, height: hoyde }]}>
        {assets.length ? assets.slice(0, 4).map((a) => (
          <View key={a.id} style={{ width: cell, height: (hoyde - 2) / 2 }}><AssetImage id={a.id} thumbhash={a.thumbhash} /></View>
        )) : <View style={s.mosaicEmpty}><Icon name="image" size={24} color={colors.faint} /></View>}
      </View>
      <T size={13} weight="medium" numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingLeft: 16, paddingRight: 6, borderRadius: 24, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  searchOn: { borderColor: 'rgba(224,112,90,0.55)' },
  input: { flex: 1, minWidth:0, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15.5, outlineStyle: 'none' } as never,
  filterBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card3 },
  face: { alignItems: 'center', gap: 5, width: 60 },
  moreFace: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  tip: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, marginTop: 6 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 48 },
  recentIcon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  quick: { minHeight: 52, borderRadius: 16, backgroundColor: colors.card2, paddingHorizontal: 12, flexDirection: 'row', gap: 8, alignItems: 'center' },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, paddingHorizontal: 16 },
  shortcutLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  mosaic: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card2 },
  mosaicEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(224,112,90,0.4)', backgroundColor: colors.card },
});
