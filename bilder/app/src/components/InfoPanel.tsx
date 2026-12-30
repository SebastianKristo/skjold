import { choose } from './Dialog';
import { toast } from '../store';
import { GlassKnapp } from './visning/Kontroller';
import { AndroidInfo } from './visning/AndroidInfo';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { bytes, duration, longDate, shortDate, time } from '../format';
import { colors, fonts } from '../theme';
import type { AssetDetail } from '../types';
import { FaceAvatar } from './SkjoldRing';
import { Icon, type IconName } from './Icon';
import { TelefonInfo } from './visning/TelefonInfo';
import { MiniMap } from './MiniMap';
import { ipadOppsettMulig } from './layout';
import { IconButton, Kicker, Loading, T } from './ui';
import { eksponering, filLinje, opplastetFra, tidssone } from './visning/infoTekst';

// Infopanelet i visningen: dato, sted på et lite kart, kamera og objektiv, personer, ting, album og stikkord.
// På brede skjermer (web på PC og Mac, iPad liggende) står det fast til høyre med et eget oppsett (InfoBred):
// beskrivelse du kan skrive rett inn, «Detaljer» som rader med ikon og blyant, personer og album, og kartet nederst.

function Line({ icon, title, sub, mono }: { icon: IconName; title: string; sub?: string | null; mono?: boolean }) {
  return (
    <View style={s.line}>
      <Icon name={icon} size={19} color={colors.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} weight="medium">{title}</T>
        {sub ? <T size={12.5} color={colors.dim} mono={mono} style={{ marginTop: 2 }}>{sub}</T> : null}
      </View>
    </View>
  );
}

type InfoProps = {
  detail: AssetDetail | null; loading: boolean; onClose: () => void; showFaces: boolean; onToggleFaces: () => void;
  /** Oppsettet for brede skjermer: beskrivelse øverst, «Detaljer» med blyanter, kartet nederst. */
  bred?: boolean;
  iphone?: boolean;
  onTags?: () => void;
  onEndreDato?: () => void;
  onEndreSted?: () => void;
  onBeskrivelse?: (tekst: string | null) => Promise<void>;
};

function InfoHode({ onClose }: { onClose: () => void }) {
  const ipad = Platform.OS === 'ios' && Platform.isPad;
  return <View style={s.headBred}>
    {ipad ? <GlassKnapp icon="close" symbol="xmark" size={22} label="Lukk info" onPress={onClose} style={{ width: 44, height: 44 }} />
      : <IconButton icon="close" label="Lukk info (i)" onPress={onClose} />}
    <T weight="semibold" size={ipad ? 17 : 18} style={[{ flex: 1 }, ipad && { fontFamily: 'System', fontWeight: '600' }]}>Info</T>
  </View>;
}

export function InfoPanel(props: InfoProps) {
  const { detail, loading, onClose, showFaces, onToggleFaces } = props;
  if (!detail) {
    return <View style={s.panel}>{props.bred && <InfoHode onClose={onClose} />}{Platform.OS === 'android' && <IconButton icon="close" label="Lukk info" onPress={onClose} style={{ alignSelf: 'flex-end' }} />}{loading ? <Loading /> : <T color={colors.dim} style={{ padding: 20 }}>Fant ikke informasjon om bildet.</T>}</View>;
  }
  if (Platform.OS === 'android') return (
    <AndroidInfo key={detail.id} {...props} detail={detail}
      beskrivelse={<Beskrivelse detail={detail} onLagre={props.onBeskrivelse} />}>
      <Grupper detail={detail} showFaces={showFaces} onToggleFaces={onToggleFaces} />
    </AndroidInfo>
  );
  if (props.bred) return <InfoBred {...props} detail={detail} />;
  if (props.iphone) return (
    <TelefonInfo key={detail.id} {...props} detail={detail}
      beskrivelse={<Beskrivelse detail={detail} onLagre={props.onBeskrivelse} telefon />}>
      <Grupper detail={detail} showFaces={showFaces} onToggleFaces={onToggleFaces} />
    </TelefonInfo>
  );
  const e = detail.exif;
  const camera = [e.make, e.model].filter(Boolean).join(' ');
  const settings = eksponering(e);
  const place = [detail.city, detail.country].filter(Boolean).join(', ');

  return (
    <View style={s.panel}>
      <View style={s.head}>
        <T weight="semibold" size={17} style={{ flex: 1 }}>Info</T>
        <IconButton icon="close" label="Lukk info" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40, gap: 4 }}>
        {detail.description ? <T size={15} style={{ marginBottom: 8, lineHeight: 21 }}>{detail.description}</T> : null}
        <Line icon="calendar" title={longDate(detail.takenAt)} sub={`kl. ${time(detail.takenAt)}${e.timezone ? `  ·  ${e.timezone}` : ''}`} />
        {place || (detail.lat != null && detail.lon != null) ? <Line icon="pin" title={place || 'Ukjent sted'} sub={detail.lat != null && detail.lon != null ? `${detail.lat.toFixed(4)}, ${detail.lon.toFixed(4)}` : null} mono /> : null}
        {detail.lat != null && detail.lon != null ? (
          <Pressable onPress={() => router.navigate('/kart' as never)} accessibilityRole="button" accessibilityLabel="Åpne kartet" style={{ marginTop: 4, marginBottom: 8 }}>
            <MiniMap lat={detail.lat} lon={detail.lon} />
          </Pressable>
        ) : null}
        {camera ? <Line icon="camera" title={camera} sub={settings || null} mono /> : null}
        {e.lens ? <Line icon="lens" title={e.lens} /> : null}
        <Line
          icon="file"
          title={detail.fileName ?? (detail.type === 'video' ? 'Video' : 'Bilde')}
          sub={[detail.width && detail.height ? `${detail.width} × ${detail.height}` : null, bytes(e.fileSize) || null].filter(Boolean).join('  ·  ') || null}
          mono
        />

        <Grupper detail={detail} showFaces={showFaces} onToggleFaces={onToggleFaces} />
      </ScrollView>
    </View>
  );
}

/** Rad i «Detaljer»: ikon, tittel, inntil to linjer under, og en blyant når den kan endres. */
function Rad({ icon, title, sub, sub2, onEndre, endreLabel }: { icon: IconName; title: string; sub?: string | null; sub2?: string | null; onEndre?: () => void; endreLabel?: string }) {
  return (
    <View style={s.rad}>
      <View style={s.radIkon}><Icon name={icon} size={20} color={colors.dim} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} weight="medium" numberOfLines={2}>{title}</T>
        {sub ? <T size={12.5} color={colors.dim} mono numberOfLines={2} style={{ marginTop: 3 }}>{sub}</T> : null}
        {sub2 ? <T size={12.5} color={colors.dim} mono numberOfLines={2} style={{ marginTop: 2 }}>{sub2}</T> : null}
      </View>
      {onEndre ? <IconButton icon="edit" label={endreLabel ?? 'Endre'} size={17} color={colors.dim} onPress={onEndre} style={s.blyant} /> : null}
    </View>
  );
}

/** Beskrivelsen, rett i panelet. Lagres når feltet mister fokus (eller med Enter); Esc angrer. */
function Beskrivelse({ detail, onLagre, telefon }: { telefon?: boolean; detail: AssetDetail; onLagre?: (tekst: string | null) => Promise<void> }) {
  const lagret = detail.description ?? '';
  const [tekst, setTekst] = useState(lagret);
  const [fokus, setFokus] = useState(false);
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const angret = useRef(false);
  useEffect(() => { setTekst(detail.description ?? ''); }, [detail.id, detail.description]);
  const kanEndre = Boolean(onLagre) && detail.isOwner !== false;
  if (!kanEndre) return lagret ? <T size={15} style={{ lineHeight: 21, marginBottom: 6 }}>{lagret}</T> : null;
  const lagre = async () => {
    setFokus(false);
    if (angret.current) { angret.current = false; setTekst(lagret); return; }
    const ny = tekst.trim();
    if (ny === lagret.trim()) return;
    try { await onLagre!(ny || null); } catch { setTekst(lagret); }
  };
  return (
    <TextInput
      ref={ref}
      value={tekst}
      onChangeText={setTekst}
      onFocus={() => setFokus(true)}
      onBlur={() => void lagre()}
      onKeyPress={(e) => {
        // Web: Enter lagrer (Shift+Enter gir ny linje), Esc angrer.
        if (Platform.OS !== 'web') return;
        const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
        if (ne.key === 'Enter' && !ne.shiftKey) { e.preventDefault(); ref.current?.blur(); }
        if (ne.key === 'Escape') { angret.current = true; ref.current?.blur(); }
      }}
      multiline
      maxLength={5000}
      placeholder="Legg til en beskrivelse"
      placeholderTextColor={telefon ? '#99999f' : colors.faint}
      keyboardAppearance="dark"
      accessibilityLabel="Beskrivelse"
      style={[s.beskrivelse, fokus && s.beskrivelseFokus, telefon && { fontFamily: "System", fontWeight: "600", fontSize: 16, minHeight: 48, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: "#1d1d1f", borderRadius: 24, borderBottomWidth: 0, marginBottom: 0 }]}
    />
  );
}

function InfoBred({ detail, onClose, showFaces, onToggleFaces, onEndreDato, onEndreSted, onBeskrivelse }: InfoProps & { detail: AssetDetail }) {
  const e = detail.exif;
  const eier = detail.isOwner !== false;
  const kamera = [e.make, e.model].filter(Boolean).join(' ');
  const sted = [detail.city, detail.country].filter(Boolean).join(', ');
  const harPos = detail.lat != null && detail.lon != null;
  const sone = tidssone(detail.takenAt, e.timezone);
  const video = detail.type === 'video';
  const lastetOpp = detail.uploadedAt ? `${shortDate(detail.uploadedAt)} kl. ${time(detail.uploadedAt)}` : null;
  return (
    <View style={s.panel}>
      <InfoHode onClose={onClose} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}>
        <Beskrivelse detail={detail} onLagre={onBeskrivelse} />

        <Kicker style={{ marginTop: 22, marginBottom: 4 }}>Detaljer</Kicker>
        <Rad icon="calendar" title={longDate(detail.takenAt)} sub={`kl. ${time(detail.takenAt)}`} sub2={sone}
          onEndre={eier ? onEndreDato : undefined} endreLabel="Endre dato og klokkeslett" />
        {kamera || e.lens ? (
          <Rad icon="camera" title={kamera || e.lens!} sub={kamera && e.lens ? e.lens : null} sub2={eksponering(e, ' · ') || null} />
        ) : null}
        <Rad icon={video ? 'video' : 'image'} title={detail.fileName ?? (video ? 'Video' : 'Bilde')}
          sub={[filLinje(detail.width, detail.height, detail.hdr), video && detail.durationMs ? duration(detail.durationMs) : null].filter(Boolean).join('  ·  ') || null} />
        <Rad icon="upload" title={opplastetFra(detail.source, detail.deviceId)} sub={lastetOpp} />
        {e.fileSize ? <Rad icon="cloud" title={bytes(e.fileSize)} sub="Original kvalitet" /> : null}
        {harPos || sted ? (
          <Rad icon="pin" title={sted || 'Ukjent sted'} sub={harPos ? `${detail.lat!.toFixed(4)}, ${detail.lon!.toFixed(4)}` : null}
            onEndre={eier ? onEndreSted : undefined} endreLabel="Endre sted" />
        ) : eier && onEndreSted ? (
          <Rad icon="pin" title="Uten sted" sub="Legg til hvor bildet er tatt" onEndre={onEndreSted} endreLabel="Legg til sted" />
        ) : null}

        <Grupper detail={detail} showFaces={showFaces} onToggleFaces={onToggleFaces} stor={ipadOppsettMulig} />

        {/* iPad: stedet og «Åpne i kartet» over kartet. Web og Android: bare kartet. */}
        {harPos && !ipadOppsettMulig ? (
          <Pressable onPress={() => router.navigate('/kart' as never)} accessibilityRole="button" accessibilityLabel="Åpne kartet" style={{ marginTop: 22 }}>
            <MiniMap lat={detail.lat!} lon={detail.lon!} height={220} zoom={12} />
          </Pressable>
        ) : harPos ? (
          <View style={{ marginTop: 22, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T size={15} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>{sted || 'Sted'}</T>
              <Pressable onPress={() => router.navigate('/kart' as never)} hitSlop={8} accessibilityRole="link">
                <T size={13.5} weight="semibold" color={colors.gold}>Åpne i kartet</T>
              </Pressable>
            </View>
            <Pressable onPress={() => router.navigate('/kart' as never)} accessibilityRole="button" accessibilityLabel="Åpne kartet">
              <MiniMap lat={detail.lat!} lon={detail.lon!} height={220} zoom={12} />
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Personer, ting, stikkord og album: likt på telefon og brede skjermer. */
function Grupper({ detail, showFaces, onToggleFaces, stor }: { detail: AssetDetail; showFaces: boolean; onToggleFaces: () => void; stor?: boolean }) {
  // På iPad: større ansikter, og «Legg til et navn» under dem som ikke har navn (åpner personen).
  const r = stor ? 84 : 64;
  const people = detail.faces.filter((f) => f.personId);
  async function flytt(){
    const valg=detail.faces.map((f,i)=>({value:f.id,label:f.personName||'Uten navn',subtitle:'Ansikt '+(i+1)}));
    const id=valg.length===1 ? valg[0].value : await choose('Hvilket ansikt?',valg);
    if(!id) return;
    try {
      const navn=(await api.people()).filter(p=>p.name&&!p.isHidden&&p.id!==detail.faces.find(f=>f.id===id)?.personId);
      const til=await choose('Flytt ansikt',[{value:'ny',label:'Fjern fra personen'},...navn.map(p=>({value:p.id,label:p.name!}))]);
      if(!til) return;
      await api.moveFace(id,til==='ny'?null:til);
      toast('Ansiktet er oppdatert');
    } catch { toast('Kunne ikke flytte ansiktet'); }
  }
  const uniquePeople = [...new Map(people.map((f) => [f.personId, f])).values()];
  return (
    <>
      {uniquePeople.length || detail.faces.length ? (
        <View style={s.block}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Kicker style={{ flex: 1 }}>Personer</Kicker>
            <Pressable onPress={onToggleFaces} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: showFaces }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name={showFaces ? 'eye' : 'eyeOff'} size={16} color={colors.dim} />
              <T size={12} color={colors.dim}>{showFaces ? 'Skjul ansikter' : 'Vis ansikter'}</T>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" onPress={flytt} style={{paddingVertical:10}}>
            <T size={14} color={colors.accent}>Flytt ansikt</T>
          </Pressable>
          <View style={s.people}>
            {uniquePeople.map((f) => (
              <Pressable key={f.personId!} onPress={() => router.navigate(`/personer/${encodeURIComponent(f.personId!)}` as never)} style={[s.person, { width: r + 6 }]} accessibilityRole="link">
                <FaceAvatar personId={f.personId!} size={r} background={colors.card} />
                <T size={12} numberOfLines={1} weight={stor && !f.personName ? 'semibold' : 'regular'} style={{ textAlign: 'center' }} color={f.personName ? colors.text : stor ? colors.gold : colors.dim}>{f.personName || (stor ? 'Legg til et navn' : 'Uten navn')}</T>
              </Pressable>
            ))}
            {detail.faces.length > uniquePeople.length ? (
              <T size={12} color={colors.dim} style={{ alignSelf: 'center' }}>+{detail.faces.length - uniquePeople.length} ukjent</T>
            ) : null}
          </View>
        </View>
      ) : null}

      {detail.objects.length ? (
        <View style={s.block}>
          <Kicker>Ting</Kicker>
          <View style={s.chips}>
            {[...new Set(detail.objects.map((o) => o.label))].map((l) => (
              <Pressable key={l} onPress={() => router.navigate(`/ting/${encodeURIComponent(l)}` as never)} style={s.chip} accessibilityRole="link">
                <T size={13}>{l}</T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {detail.tags.length ? (
        <View style={s.block}>
          <Kicker>Stikkord</Kicker>
          <View style={s.chips}>
            {detail.tags.map((t) => (
              <Pressable key={t.name} onPress={() => router.navigate(`/ting/${encodeURIComponent(t.name)}` as never)} style={[s.chip, { borderColor: 'rgba(224,112,90,0.45)' }]} accessibilityRole="link">
                <T size={13} color={colors.accent}>#{t.name}</T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {detail.albums.length ? (
        <View style={s.block}>
          <Kicker>Album</Kicker>
          {detail.albums.map((a) => (
            <Pressable key={a.id} onPress={() => router.navigate(`/album/${encodeURIComponent(a.id)}` as never)} style={s.albumRow} accessibilityRole="link">
              <Icon name="album" size={18} color={colors.accent} />
              <T size={14} style={{ flex: 1 }}>{a.name}</T>
              <Icon name="chevronRight" size={16} color={colors.faint} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.card },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8, height: 56 },
  headBred: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 18, height: 64 },
  rad: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 11 },
  radIkon: { width: 22, paddingTop: 1, alignItems: 'center' },
  blyant: { width: 34, height: 34, marginTop: -6, marginRight: -8 },
  beskrivelse: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text, minHeight: 44, paddingHorizontal: 0, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, outlineStyle: 'none' } as never,
  beskrivelseFokus: { borderBottomColor: colors.accent },
  line: { flexDirection: 'row', gap: 14, paddingVertical: 10 },
  block: { marginTop: 14, gap: 10 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  person: { width: 68, alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', backgroundColor: colors.bg },
  albumRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.bg },
});
