import { useFilvalg, type Filvalg } from './Filvalg';
import { useState } from 'react';
import { router } from 'expo-router';
import { FlatList, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { remember } from '../actions';
import { api } from '../api';
import { delingsdato, deltMed, finnDelinger, type Deling } from '../core/delinger';
import { formatDate } from '../core/format';
import type { Entry, MyShare } from '../core/types';
import { useQuery } from '../hooks';
import { extension } from '../core/paths';
import { colors, currentScheme, fonts } from '../theme';
import { useToppfelt, useToppfeltAktiv } from '../toppfelt';
import { showActions } from './EntrySheet';
import { FileIcon } from './FileIcon';
import { GlassIconButton } from './Glass';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { ProfilKnapp } from './ProfilMeny';
import { AddButton } from './Shell';
import { MeAvatar, UserAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { Empty, ErrorView, IconButton, Loading, T } from './ui';

type Meny = (deling: MyShare) => Promise<void>;

export function DeltIOS({ utgående, meny }: { utgående: boolean; meny: Meny }) {
  const ipad = useToppfeltAktiv();
  useToppfelt(ipad ? { tittel: 'Delt' } : null);
  const kant = useSafeAreaInsets();
  const [søk, skriv] = useState('');
  const [nyeste, sorter] = useState(true);
  const [ruter, visRuter] = useState(false);
  const [bredde, mål] = useState(0);
  const { fontScale } = useWindowDimensions();
  const antall = ruter ? Math.max(1, Math.floor((bredde + 12) / (166 * Math.max(1, fontScale)))) : 1;
  return (
    <View style={{ flex: 1, paddingTop: ipad ? 4 : kant.top + 10, paddingLeft: ipad ? 0 : kant.left, paddingRight: ipad ? 0 : kant.right }}>
      <View style={s.side} onLayout={e => mål(e.nativeEvent.layout.width)}>
        {!ipad && <View style={[s.rad, { gap: 10 }]}>
          <T weight="bold" size={32} style={{ flex: 1, letterSpacing: -1 }} numberOfLines={1} adjustsFontSizeToFit>Delt</T>
          <GlassIconButton icon="bell" label="Aktivitet" onPress={() => router.navigate('/aktivitet')} />
          <AddButton />
          <ProfilKnapp><MeAvatar size={44} background={colors.bg} /></ProfilKnapp>
        </View>}
        <View style={[s.rad, s.søk, { backgroundColor: colors.card2 }]}>
          <Icon name="search" color={colors.dim} size={22} />
          <TextInput style={{ flex: 1, minHeight: 46, color: colors.text, fontFamily: fonts.regular, fontSize: 16 }}
            placeholderTextColor={colors.dim} placeholder="Søk i delte filer" accessibilityLabel="Søk i delte filer"
            autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" value={søk} onChangeText={skriv} />
        </View>
        <View style={[s.rad, s.valg, { backgroundColor: colors.card2 }]} accessibilityRole="tablist">
          {['Delt med meg', 'Delt av meg'].map((navn, i) => {
            const valgt = utgående === (i === 1);
            return <Pressable key={navn} style={[s.fane, valgt && { backgroundColor: currentScheme() === 'dark' ? '#414144' : '#fff' }]}
              accessibilityRole="tab" accessibilityState={{ selected: valgt }} accessibilityLabel={navn}
              onPress={() => { if (!valgt) { skriv(''); router.setParams({ vis: i ? 'lenker' : 'meg' }); } }}>
              <T weight="semibold" size={13.5}>{navn}</T>
            </Pressable>;
          })}
        </View>
        <View style={[s.rad, { minHeight: 60, justifyContent: 'space-between' }]}>
          <Pressable style={[s.rad, { minHeight: 44, gap: 8 }]} accessibilityRole="button" accessibilityLabel="Delingsdato"
            accessibilityValue={{ text: nyeste ? 'Nyeste først' : 'Eldste først' }} onPress={() => sorter(!nyeste)}>
            <T weight="semibold" size={14}>Delingsdato</T>
            <View style={[s.pil, { backgroundColor: colors.accentSoft, transform: [{ rotate: nyeste ? '90deg' : '-90deg' }] }]}>
              <Icon name="arrowRight" color={colors.accentText} size={18} />
            </View>
          </Pressable>
          <IconButton icon={ruter ? 'list' : 'grid'} label={ruter ? 'Vis som liste' : 'Vis som rutenett'} color={colors.dim} onPress={() => visRuter(!ruter)} />
        </View>
        <Delinger key={utgående ? 'ut' : 'inn'} {...{ utgående, meny, søk, nyeste, ruter, antall, bredde }} />
      </View>
    </View>
  );
}

function Delinger({ utgående, meny, søk, nyeste, ruter, antall, bredde }: {
  utgående: boolean; meny: Meny; søk: string; nyeste: boolean; ruter: boolean; antall: number; bredde: number;
}) {
  const bunn = useBottomInset();
  const valg = useFilvalg();
  const q = useQuery<Deling[]>(async () => {
    if (utgående) return api.client.myShares();
    const filer = await api.client.sharedWithMe();
    remember(filer);
    return filer;
  }, []);
  if (!q.data) return q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : <Loading />;
  const data = finnDelinger(q.data, søk, nyeste);
  return <View style={{ flex: 1 }}><FlatList key={antall} numColumns={antall} data={data} keyExtractor={d => d.id}
    onRefresh={q.reload} refreshing={q.loading} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ paddingBottom: bunn + (valg.active ? 96 : 28), flexGrow: 1 }} columnWrapperStyle={antall > 1 ? { gap: 12 } : undefined}
    ListEmptyComponent={<Empty icon="users" title={søk.trim() ? 'Ingen treff' : utgående ? 'Du har ikke delt noe ennå' : 'Ingen har delt noe med deg'}
      text={søk.trim() ? 'Prøv et annet filnavn eller navn på en person.' : 'Delte filer og mapper vises her.'} />}
    renderItem={({ item }) => <Delingsrad valg={valg} d={item} meny={meny} bredde={ruter ? (bredde + 12) / antall - 12 : undefined} />} />{valg.bar}</View>;
}

const merker: Record<string, string> = {
  pdf: '#ff9287', xls: '#77d1ab', xlsx: '#77d1ab', doc: '#8fb9ff', docx: '#8fb9ff', ppt: '#ffad79', pptx: '#ffad79',
};

function Initialer({ navn }: { navn: string }) {
  const initialer = navn.trim().split(/\s+/).slice(0, 2).map(del => del.charAt(0)).join('').toUpperCase();
  const bakgrunn = ['#494458', '#21483f', '#55392e', '#304968'][navn.charCodeAt(0) % 4];
  return <View style={[s.initialer, { backgroundColor: bakgrunn }]}>
    <T size={10} weight="semibold" color="#fff" maxFontSizeMultiplier={1.2}>{initialer}</T>
  </View>;
}

function Delingsrad({ valg, d, meny, bredde }: { valg: Filvalg; d: Deling; meny: Meny; bredde?: number }) {
  const ut = 'file_id' in d;
  const fil: Entry = ut ? { name: d.name, path: d.path, type: d.type, id: d.file_id, size: 0, mime: '', mtime: 0, etag: '', starred: false, shared: true, has_thumb: false } : d;
  const navn = deltMed(d);
  const dato = delingsdato(d);
  const detaljer = [navn, dato ? formatDate(dato) : null].filter(Boolean).join(' · ');
  const tilgang = [d.role === 'editor' ? 'Kan endre' : 'Kan se', ut && d.has_password && 'Passord', ut && d.expires_at && 'Utløper ' + formatDate(d.expires_at)].filter(Boolean).join(' · ');
  const mer = () => ut ? void meny(d) : showActions(d);
  const eier = fil.owner;
  const uri = eier?.avatar_url;
  const rute = bredde !== undefined;
  const ext = extension(fil.name);
  const merke = fil.type === 'file' && !rute ? merker[ext] : undefined;
  return <View style={rute ? [s.kort, { width: bredde, backgroundColor: colors.card }] : s.rad}>
    <Pressable accessibilityRole="button" accessibilityLabel={[d.name, detaljer, tilgang].join(', ')}
      {...valg.handlers(fil)} style={[rute ? s.rute : [s.rad, s.linje], valg.style(fil)]}>
      <View style={[s.ikon, { backgroundColor: colors.card2 }, rute && s.stort]}>
        {merke ? <View style={[s.merke, { backgroundColor: merke }]}>
          <T size={10} weight="bold" color="#171719" maxFontSizeMultiplier={1.15}>{ext.slice(0, 3).toUpperCase()}</T>
        </View> : <FileIcon entry={fil} size={rute ? 60 : 36} fill={rute && fil.has_thumb} />}
        <View style={[s.avatar, { backgroundColor: colors.bg }, rute && { left: 6, bottom: 6 }]}>
          {ut && d.kind === 'link' ? <Icon name="link" color={colors.accentText} size={19} /> :
            !uri && !eier?.ring ? <Initialer navn={navn} /> : <UserAvatar size={26} name={navn} uri={uri?.startsWith('/') ? api.serverUrl + uri : uri} ring={eier?.ring} background={colors.bg} />}
        </View>
      </View>
      <View style={rute ? { paddingRight: 28 } : { flex: 1 }}>
        <T size={15} weight="medium" numberOfLines={1}>{d.name}</T>
        <T size={12.5} color={colors.dim} numberOfLines={1} style={{ marginTop: 4 }}>{detaljer}</T>
        {ut && <T size={12} color={colors.dim}>{tilgang}</T>}
      </View>
    </Pressable>
    <IconButton icon="more" label={`Mer for ${d.name}`} color={colors.dim} onPress={mer} style={rute ? s.mer : undefined} />
  </View>;
}

const s = StyleSheet.create({
  side: { flex: 1, marginHorizontal: 16 },
  rad: { flexDirection: 'row', alignItems: 'center' },
  søk: { marginVertical: 14, paddingHorizontal: 16, gap: 10, borderRadius: 25 },
  valg: { borderRadius: 24, padding: 4 },
  fane: { flex: 1, minHeight: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  pil: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  linje: { flex: 1, minHeight: 72, paddingVertical: 8, paddingLeft: 16, gap: 12 },
  ikon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  initialer: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  merke: { minWidth: 29, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  avatar: { position: 'absolute', left: -16, bottom: -3, width: 31, height: 31, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  kort: { borderRadius: 20, marginBottom: 12 },
  rute: { padding: 10, gap: 10 },
  stort: { width: '100%', height: 104, overflow: 'hidden' },
  mer: { position: 'absolute', bottom: 10, right: 0 },
});
