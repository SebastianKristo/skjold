import { BackupProfil } from '../../../../src/components/BackupProfil';
import { MaterialHandling } from '../../../../src/components/MaterialHandling';
import { useFarger } from '../../../../src/Palett';
import { useEffect, useState } from 'react';
import { Platform, FlatList, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { router } from 'expo-router';
import { api } from '../../../../src/api';
import { createAlbum } from '../../../../src/actions';
import { ALBUM_FILTERS, ALBUM_SORTS, albumSubtitle, filterAlbums, type AlbumFilter, type AlbumSort } from '../../../../src/albumList';
import { Icon } from '../../../../src/components/Icon';
import { androidOppsett, ipadOppsettMulig, useBottomInset, useMarg, useSidebarLayout, useSidepanelPlass } from '../../../../src/components/layout';
import { AssetImage } from '../../../../src/components/Thumb';
import { Button, Empty, ErrorView, Header, IconButton, Loading, T } from '../../../../src/components/ui';
import { useQuery } from '../../../../src/hooks';
import { getJson, setJson } from '../../../../src/storage';
import { colors, fonts } from '../../../../src/theme';
import type { Album } from '../../../../src/types';

const android = Platform.OS === 'android';
const KEY = 'bilder.album-visning';

/**
 * Album-fanen: søkefelt, «Alle / Delt med meg / Mine album», sortering («Sist brukte» …) og en bryter mellom liste
 * (stort omslag, navn, «233 elementer · Eier») og rutenett.
 */
export default function Albums() {
  const colors = useFarger();
  const q = useQuery(() => api.albums(), []);
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<AlbumFilter>('all');
  const [sort, setSort] = useState<AlbumSort>('recent');
  const [grid, setGrid] = useState(true);
  const [sortOpen, setSortOpen] = useState(false);

  // Husk visningen (liste eller rutenett) og sorteringen.
  useEffect(() => {
    getJson<{ grid?: boolean; sort?: AlbumSort }>(KEY, {}).then((v) => { if (v.grid !== undefined) setGrid(v.grid); if (v.sort) setSort(v.sort); }).catch(() => undefined);
  }, []);
  const save = (patch: { grid?: boolean; sort?: AlbumSort }) => void setJson(KEY, { grid, sort, ...patch } as never);

  // iPad: sidepanelet sier selv hvor mye plass det tar. Web og Android: den faste sidemenyen.
  const marg = useMarg();
  const avail = Math.min((plass || ipadOppsettMulig ? width - plass : sidebar ? width - 318 : width) - 2 * marg, Platform.OS === 'web' ? width : 1100);
  const cols = grid ? Math.max(2, Math.floor(avail / 180)) : Math.max(1, Math.floor(avail / 440));
  const tileW = (avail - (cols - 1) * 14) / cols;
  const list = filterAlbums(q.data ?? [], { q: text, filter, sort });
  const sortLabel = ALBUM_SORTS.find((x) => x.value === sort)!.label;

  const bytt = () => { setGrid(!grid); save({ grid: !grid }); };
  const byttLabel = grid ? 'Vis som liste' : 'Vis som rutenett';
  const head = (
    <View style={{ gap: 12, paddingBottom: 12, zIndex: 5 }}>
      <View style={[s.search, android && { height: 52, borderRadius: 26, borderWidth: 0 }]}>
        <Icon name="search" size={18} color={android ? colors.text : colors.dim} />
        <TextInput value={text} onChangeText={setText} placeholder="Søk i albumene" placeholderTextColor={android ? '#ccc4c6' : colors.faint} keyboardAppearance="dark" style={s.input} accessibilityLabel="Søk i albumene" />
        {text ? <Pressable onPress={() => setText('')} hitSlop={8} accessibilityLabel="Tøm"><Icon name="close" size={16} color={android ? colors.text : colors.dim} /></Pressable> : null}
      </View>
      <View style={[s.segment, android && { backgroundColor: 'transparent', borderWidth: 0, padding: 0, gap: 3, width: '100%', maxWidth: 440 }]} accessibilityRole="tablist">
        {ALBUM_FILTERS.map((f, i) => {
          const on = f.value === filter;
          return (
            <Pressable key={f.value} onPress={() => setFilter(f.value)} style={[s.segItem, android ? {
              height: 44, paddingHorizontal: 6, flexGrow: 1, flexShrink: 1, flexDirection: 'row', gap: 4,
              backgroundColor: on ? '#733626' : '#343235', borderRadius: on ? 24 : 7,
              ...(i === 0 && { borderTopLeftRadius: 24, borderBottomLeftRadius: 24 }),
              ...(i === ALBUM_FILTERS.length - 1 && { borderTopRightRadius: 24, borderBottomRightRadius: 24 }),
            } : on && { backgroundColor: colors.accent }]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              {android && on && <Icon name="check" size={17} color="#ffdbd2" />}
              <T numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }} size={android ? 13 : 13.5} weight={on ? 'semibold' : 'medium'} color={on ? android ? '#ffdbd2' : colors.bgDeep : colors.text}>{f.label}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={s.tools}>
        <View>
          <Pressable onPress={() => setSortOpen(!sortOpen)} style={[s.sortBtn, android && { backgroundColor: '#343235', height: 44, paddingHorizontal: 14, borderRadius: 22 }]} accessibilityRole="button" accessibilityLabel={`Sortering: ${sortLabel}`}>
            <Icon name="sort" size={16} color={android ? colors.text : colors.dim} />
            <T size={13.5} weight="medium" color={android ? colors.text : colors.dim}>{sortLabel}</T>
            <Icon name="chevronDown" size={14} color={colors.dim} />
          </Pressable>
          {sortOpen ? (
            <View style={[s.menu, android && {top: 48}]}>
              {ALBUM_SORTS.map((o) => (
                <Pressable key={o.value} onPress={() => { setSort(o.value); save({ sort: o.value }); setSortOpen(false); }} style={(st) => [s.menuItem, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: colors.card3 }]} accessibilityRole="menuitem">
                  <T size={14} style={{ flex: 1 }}>{o.label}</T>
                  {o.value === sort ? <Icon name="check" size={16} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1 }} />
        {android ? <MaterialHandling ikon={grid ? 'view_list' : 'grid_view'} label={byttLabel} onPress={bytt} />
          : <IconButton icon={grid ? 'list' : 'grid'} label={byttLabel} size={20} onPress={bytt} />}
      </View>
    </View>
  );

  const visNytt = grid && filter === 'all' && !text.trim();
  const kort = visNytt ? [null, ...list] : list;
  const web = Platform.OS === 'web' && !androidOppsett;
  if (web) return <section className="m3 bside albums">
    <div className="line"><h1>Album</h1><button title="Nytt album" onClick={() => void createAlbum()}><i>add</i></button></div>
    <label><i>search</i><input type="search" aria-label="Søk i albumene" placeholder="Søk i albumene" value={text} onChange={e => setText(e.target.value)}/></label>
    <div className="tabs">{ALBUM_FILTERS.map(f => <button key={f.value} aria-pressed={filter === f.value}
      className={filter === f.value ? 'chosen' : ''} onClick={() => setFilter(f.value)}>{f.label}</button>)}</div>
    <div className="line">
      <button data-a="sortAlbum" onClick={() => setSortOpen(!sortOpen)}><i>swap_vert</i>{sortLabel}<i>expand_more</i></button>
      <button title={byttLabel} onClick={bytt}><i>{grid ? 'format_list_bulleted' : 'grid_view'}</i></button>
    </div>
    {sortOpen && <div className="chips">{ALBUM_SORTS.map(o => <button key={o.value} aria-pressed={o.value === sort}
      onClick={() => {setSort(o.value); save({sort:o.value}); setSortOpen(false);}}>{o.label}</button>)}</div>}
    {q.loading && !q.data ? <Loading/> : q.error ? <ErrorView message={q.error} onRetry={q.reload}/> :
      <div id="albumGrid" className={grid ? '' : 'rows'}>
        {!kort.length && <p>Ingen album passer.</p>}
        {kort.map(a => <button key={a?.id ?? 'nytt'} onClick={() => a ? router.push(`/album/${encodeURIComponent(a.id)}` as never) : void createAlbum()}>
          <span className="square">{a?.coverAssetId ? <img alt="" loading="lazy" src={api.fileUrl(a.coverAssetId,'preview')}/> : <i>{a ? 'photo_album' : 'add'}</i>}</span>
          <span><strong>{a?.name ?? 'Nytt album'}</strong>{a && <small>{a.count} {a.count === 1 ? 'element' : 'elementer'} {a.ownerName}</small>}</span>
        </button>)}
      </div>}
  </section>;
  const rows: (Album | null)[][] = [];
  for (let i = 0; i < kort.length; i += cols) rows.push(kort.slice(i, i + cols));

  return (
    <View style={{ flex: 1 }}>
      <Header fane title="Album" right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {android ? <MaterialHandling ikon="add" label="Nytt album" onPress={() => void createAlbum()} /> : <IconButton icon="plus" label="Nytt album" onPress={() => void createAlbum()} />}
          {!sidebar && <BackupProfil size={38} />}
        </View>
      } />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length && !visNytt ? (
        <Empty icon="album" title="Ingen album ennå" text="Samle bilder fra en tur, en fest eller et prosjekt i et album, og del det med andre.">
          <Button title="Lag det første albumet" icon="plus" onPress={() => void createAlbum()} style={{ marginTop: 8 }} />
        </Empty>
      ) : (
        <FlatList
          data={rows}
          key={`${grid}-${cols}`}
          keyExtractor={(r) => r.map((a) => a?.id ?? 'nytt').join()}
          ListHeaderComponent={head}
          ListHeaderComponentStyle={{ zIndex: 5 }}
          contentContainerStyle={{ paddingHorizontal: marg, paddingBottom: bottom + 24, maxWidth: Platform.OS === 'web' ? undefined : 1100 + 2 * marg, width: '100%' }}
          ListEmptyComponent={<T size={14} color={colors.dim} style={{ paddingVertical: 30, textAlign: 'center' }}>{filter === 'shared' && !text ? 'Ingen har delt album med deg ennå.' : 'Ingen album passer.'}</T>}
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', gap: 14, marginBottom: grid ? 24 : 4 }}>
              {item.map((a) => grid ? (
                <Pressable key={a?.id ?? 'nytt'} accessibilityRole="button"
                  onPress={() => a ? router.push(`/album/${encodeURIComponent(a.id)}` as never) : void createAlbum()}
                  style={{ width: tileW }}>
                  <View style={{ width: tileW, height: tileW, borderRadius: tileW * 0.155, borderCurve: 'continuous',
                    overflow: 'hidden', backgroundColor: a ? '#404044' : android ? '#3d302f' : '#29292c', alignItems: 'center', justifyContent: 'center' }}>
                    {a?.coverAssetId ? <AssetImage id={a.coverAssetId} kind="preview" /> : !a ? android ? (
                      <View style={{ width: 56, height: 56, borderRadius: 19, backgroundColor: '#ffb4a3', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="plus" size={26} color="#561e10" />
                      </View>
                    ) : <Icon name="plus" size={22} color={colors.text} /> : null}
                  </View>
                  <T size={14} weight="semibold" numberOfLines={1} style={{ marginHorizontal: 8, marginTop: 9 }}>{a?.name ?? 'Nytt album'}</T>
                  {a ? <T size={12} color={colors.silver} numberOfLines={1} style={{ marginHorizontal: 8, marginTop: 3 }}>{albumSubtitle(a)}</T> : null}
                </Pressable>
              ) : a ? (
                <AlbumRow key={a.id} album={a} width={tileW} />
              ) : null)}
            </View>
          )}
        />
      )}
    </View>
  );
}

function AlbumRow({ album: a, width }: { album: Album; width: number }) {
  return (
    <Pressable onPress={() => router.push(`/album/${encodeURIComponent(a.id)}` as never)} style={(st) => [s.row, { width }, st.pressed && { opacity: 0.7 }, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card }]} accessibilityRole="button" accessibilityLabel={`${a.name}, ${albumSubtitle(a)}`}>
      <View style={s.cover}>
        {a.coverAssetId ? <AssetImage id={a.coverAssetId} /> : <View style={s.noCover}><Icon name="album" size={26} color={colors.faint} /></View>}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T size={16} weight="semibold" numberOfLines={1}>{a.name}</T>
        <T size={12.5} color={colors.dim} numberOfLines={1}>{albumSubtitle(a)}</T>
      </View>
      {a.shared ? <Icon name="people" size={17} color={colors.faint} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 14, borderRadius: 23, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  segment: { flexDirection: 'row', alignSelf: 'flex-start', padding: 3, gap: 2, borderRadius: 20, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  segItem: { height: 32, paddingHorizontal: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', marginTop: -2 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34 },
  menu: {
    position: 'absolute', top: 38, left: 0, width: 210, padding: 6, borderRadius: 14, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.lineStrong, zIndex: 30,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6, paddingRight: 6, borderRadius: 14 },
  cover: { width: 76, height: 76, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card2 },
  noCover: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
