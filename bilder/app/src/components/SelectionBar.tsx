import { Pressable } from './Trykk';
import { useCallback, useState, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as A from '../actions';
import { moveToFolderAction } from '../avlukket';
import { count } from '../format';
import { select, toast, useSelection } from '../store';
import { colors } from '../theme';
import type { Asset } from '../types';
import { Icon, type IconName } from './Icon';
import { androidOppsett, ipadOppsettMulig, useSidebarLayout, useFold } from './layout';
import { GlassLinje, IconButton, T } from './ui';
import { GlassGruppe, hasLiquidGlass } from './Glass';
import { choose } from './Dialog';
import { GlassKapsel, GlassKnapp, KapselKnapp } from './visning/Kontroller';
import { FlereValg } from './FlereValg';
import { ValgtArk } from './ValgtArk';

export type SelAction = { icon: IconName; label: string; run: (ids: string[]) => Promise<unknown> | void; danger?: boolean; fill?: string };

/** Standardhandlingene for flervalg. `lookup` brukes til å se om alle valgte allerede er favoritter. */
export function defaultActions(lookup: (id: string) => Asset | undefined, opts: { archived?: boolean } = {}): SelAction[] {
  return [
    {
      icon: 'heart', label: 'Favoritt',
      run: (ids) => A.toggleFavorite(ids, ids.every((i) => lookup(i)?.isFavorite)),
    },
    // Del: selve filene (AirPlay, Arkiver bilde, AirDrop …). Del lenke: en lenke som åpnes i nettleseren.
    { icon: 'share', label: 'Del', run: (ids) => A.shareAssets(ids) },
    { icon: 'link', label: 'Del lenke', run: (ids) => A.shareLink(ids) },
    { icon: 'download', label: 'Last ned', run: (ids) => A.downloadMany(ids) },
    { icon: 'album', label: 'Legg i album', run: async (ids) => { if (await A.addToAlbum(ids)) select.clear(); } },
    // Stabel: like bilder samles bak ett forsidebilde (se stablerLogikk.ts). Ingenting slettes.
    { icon: 'stack', label: 'Slå sammen', run: async (ids) => { if (await A.slaSammen(ids, lookup)) select.clear(); } },
    // Låst mappe: bildene vises da bare inne i mappa (Bibliotek → Låste mapper).
    { icon: 'lock', label: 'Flytt til låst mappe', run: async (ids) => { if (await moveToFolderAction(ids)) select.clear(); } },
    { icon: 'archive', label: opts.archived ? 'Ta ut av arkivet' : 'Arkiver', run: async (ids) => { if (await A.archive(ids, opts.archived)) select.clear(); } },
    { icon: 'trash', label: 'Slett', danger: true, run: async (ids) => { if (await A.trash(ids)) select.clear(); } },
  ];
}

/** Linjen øverst mens du velger flere bilder: antall valgt og handlingene. */
export function SelectionBar({ actions, hentAlle, albumApent, lukkAlbum }: { albumApent?: boolean; lukkAlbum?: () => void; actions: SelAction[]; hentAlle?: (aktivt: () => boolean) => Promise<string[]> }) {
  const [henter, setHenter] = useState(false);
  const fokus = useRef(false);
  useFocusEffect(useCallback(() => {
    fokus.current = true;
    return () => { fokus.current = false; };
  }, []));
  const velgAlle = async () => {
    if (!hentAlle || henter) return;
    const start = select.state();
    const gyldig = () => fokus.current && select.state() === start;
    setHenter(true);
    try {
      const alle = await hentAlle(gyldig);
      if (!gyldig()) return;
      if (alle.length) select.setMany(alle, true);
      else toast('Ingen bilder valgt. Prøv igjen.');
    } catch { if (gyldig()) toast('Kunne ikke hente alle bildene.'); }
    finally { setHenter(false); }
  };
  const sel = useSelection();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  // Bare skjermen i fokus skal fange tilbake. Dialoger åpnet senere får prioritet.
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || !sel.active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!select.state().active) return false;
      if (albumApent) lukkAlbum?.(); else select.clear();
      return true;
    });
    return () => sub.remove();
  }, [sel.active, albumApent, lukkAlbum]));
  const fold = useFold();
  if (!sel.active) return null;
  const ids = [...sel.ids];
  if (Platform.OS === 'web' && !ipadOppsettMulig && !androidOppsett) {
    const symbol: Record<string,string> = {heart:'favorite',share:'share',link:'link',download:'download',album:'add_photo_alternate',
      stack:'layers',lock:'lock',archive:'archive',trash:'delete',restore:'restore',plus:'add',close:'close'};
    const knapp = (a:SelAction) => <button key={a.label} title={a.label} aria-label={a.label}
      data-a={a.danger ? 'delete' : a.icon} className={a.icon === 'share' ? 'shareSelection' : ''}
      onClick={() => void a.run(ids)}>
      {symbol[a.icon] ? <i>{symbol[a.icon]}</i> : <Icon name={a.icon} size={20} />}
      {a.icon === 'share' && <span>{a.label}</span>}
    </button>;
    const gruppe = (ikoner:string[]) => <div className="actionGroup">{actions.filter(a => ikoner.includes(a.icon) && (a.icon !== 'stack' || ids.length > 1)).map(knapp)}</div>;
    return <div className="m3 selection" id="actions">
      <button title="Avbryt valg" aria-label="Avbryt valg" onClick={() => select.clear()}><i>close</i></button>
      <b aria-live="polite">{ids.length ? <><span>{count(ids.length)}</span> valgt</> : 'Velg bilder'}</b>
      {hentAlle && <button disabled={henter} title="Velg alle" aria-label="Velg alle" onClick={velgAlle}><i>select_all</i></button>}
      {!!ids.length && <>
        {actions.filter(a => a.icon === 'share' || a.icon === 'heart').map(knapp)}
        {gruppe(['link','download'])}{gruppe(['album','stack','lock','archive'])}
        {actions.filter(a => !['share','heart','link','download','album','stack','lock','archive'].includes(a.icon)).map(knapp)}
      </>}
    </div>;
  }
  // iPad: en flytende rad i glass nederst (lukk, del, antall og handlingene, slett).
  if (sidebar && ipadOppsettMulig) return <ValgtFlyt ids={ids} actions={actions} bunn={insets.bottom} />;
  // Behold rutenettet på plass når handlingene kommer inn.
  const ark = androidOppsett || Platform.OS !== 'web';
  const kompakt = androidOppsett;
  return (
    <>
      {/* iOS 26: knappene i linja er runde knapper i ekte glass (se GlassLinje i ui.tsx). */}
      <GlassLinje.Provider value={hasLiquidGlass}>
        <View style={[s.bar, { paddingTop: (sidebar ? 0 : insets.top) + 8 }, kompakt && { backgroundColor: '#19181a', gap: 10, paddingHorizontal: 14, borderBottomWidth: 0 }]}>
          <IconButton icon="close" label="Avbryt valg" onPress={() => select.clear()} style={kompakt ? { borderRadius: 24, backgroundColor: '#383639' } : undefined} />
          <T weight="semibold" size={16} style={{ flex: 1, marginRight: kompakt ? 8 : 0, marginLeft: hasLiquidGlass ? 8 : 0 }}>{ids.length ? `${count(ids.length)} valgt` : 'Velg bilder'}</T>
          {kompakt && hentAlle ? (
            <Pressable accessibilityRole="button" onPress={velgAlle} disabled={henter} style={{ borderRadius: 24, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: '#57332c' }}>
              <T color="#ffc7bb" size={13} weight="semibold">{henter ? 'Henter …' : 'Velg alle'}</T>
            </Pressable>
          ) : null}
          {ark ? null : actions.map((a) => (
            <IconButton key={a.label} icon={a.icon} label={a.label} disabled={!ids.length} color={a.danger ? colors.danger : colors.text} onPress={() => void a.run(ids)} />
          ))}
        </View>
      </GlassLinje.Provider>
      {fold ? <FoldHandlinger albumApent={albumApent} ids={ids} actions={actions} bunn={insets.bottom} /> : ark ? <ValgtArk ids={ids} actions={actions} /> : null}
    </>
  );
}

/** Raden nederst på iPad mens du velger: ✕, del, «3 valgt» med favoritt, album og mer, og slett for seg. */
function ValgtFlyt({ ids, actions, bunn }: { ids: string[]; actions: SelAction[]; bunn: number }) {
  const tom = !ids.length;
  const finn = (icon: IconName) => actions.find((a) => a.icon === icon);
  const del = finn('share');
  const slett = finn('trash');
  const midt = (['heart', 'album', 'download'] as IconName[]).map(finn).filter(Boolean) as SelAction[];
  const resten = actions.filter((a) => a !== del && a !== slett && !midt.includes(a));
  const mer = async () => {
    const v = await choose('Flere valg', resten.map((a) => ({ value: a.label, label: a.label, icon: a.icon })));
    const a = resten.find((r) => r.label === v);
    if (a) await a.run(ids);
  };
  return (
    <View style={[s.flyt, { bottom: Math.max(bunn, 8) + 14 }]} pointerEvents="box-none">
      {/* Én glassgruppe (bare så bred som knappene): de fire flytende flatene smelter sammen som systemets verktøylinje. */}
      <GlassGruppe style={s.gruppe} spacing={12}>
        <GlassKnapp icon="close" label="Avbryt valg" onPress={() => select.clear()} />
        {del ? <GlassKnapp icon="share" label={del.label} disabled={tom} onPress={() => void del.run(ids)} /> : null}
        <GlassKapsel>
          <T weight="semibold" size={16} color="#fff" style={{ paddingHorizontal: 14 }} accessibilityLiveRegion="polite">{tom ? 'Velg bilder' : `${count(ids.length)} valgt`}</T>
          {tom ? null : midt.map((a) => <KapselKnapp key={a.label} icon={a.icon} label={a.label} onPress={() => void a.run(ids)} />)}
          {!tom && resten.length ? <KapselKnapp icon="more" label="Flere valg" onPress={() => void mer()} /> : null}
        </GlassKapsel>
        {slett ? <GlassKnapp icon="trash" label={slett.label} color={colors.danger} disabled={tom} onPress={() => void slett.run(ids)} /> : null}
      </GlassGruppe>
    </View>
  );
}

function FoldHandlinger({ ids, actions, bunn, albumApent }: { albumApent?: boolean; ids: string[]; actions: SelAction[]; bunn: number }) {
  const direkte = ['share', 'heart', 'album', 'trash'].flatMap(ikon => actions.filter(a => a.icon === ikon));
  const flere = actions.filter(a => !direkte.includes(a));
  const [viserMer, visMer] = useState(false);
  const mer: SelAction = { label: 'Mer', icon: 'more', run: () => visMer(true) };
  const aktiv = viserMer ? 'more' : albumApent ? 'album' : 'share';
  return <View style={[s.flyt, { bottom: bunn + 14 }]} pointerEvents="box-none">
    {viserMer && <FlereValg actions={flere} lukk={() => visMer(false)} velg={a => {
      visMer(false);
      void a.run(ids);
    }} />}
    <View style={{ backgroundColor: '#393539', borderRadius: 38, padding: 7, flexDirection: 'row', maxWidth: '96%', elevation: 8 }}>
      {[...direkte, ...(flere.length ? [mer] : [])].map(a => {
        const farge = a.icon === aktiv ? '#48180d' : a.danger ? '#ffb4ad' : '#fff';
        return <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} disabled={!ids.length}
          onPress={() => void a.run(ids)} style={{ width: 86, flexShrink: 1, gap: 4, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 30, opacity: ids.length ? 1 : 0.55, backgroundColor: a.icon === aktiv ? '#ffb49f' : 'transparent' }}>
          <Icon name={a.icon === 'album' ? 'plus' : a.icon} size={22} color={farge} />
          <T size={11} weight="semibold" numberOfLines={1} color={farge}>{a.icon === 'album' ? 'Legg til' : a.label}</T>
        </Pressable>;
      })}
    </View>
  </View>;
}

const s = StyleSheet.create({
  flyt: { position: 'absolute', left: 0, right: 0, zIndex: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  gruppe: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bar: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 2,
    paddingHorizontal: 8, paddingBottom: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line,
  },
});
