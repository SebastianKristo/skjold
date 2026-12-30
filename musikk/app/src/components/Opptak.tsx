import { lagStil, useFarger } from '../tema';
import { bekreft, prov } from '../prov';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { showMenu } from './Menu';
import { Button, ErrorView, Loading, T } from './ui';
import { api } from '../api';
import { useQuery } from '../hooks';
import { go } from '../nav';
import { toast } from '../toast';
import { fonts } from '../theme';
import type { OpptakKategori, OpptakStatus, RadioKanal } from '../radioTypes';

export const PRIVAT = 'Opptak er bare for privat bruk.';

/** «Pop», «Artist» eller den egne kategorien, slik den vises i appen. */
export const kategoriTekst = (k: OpptakKategori, kanal?: RadioKanal) =>
  k.type === 'artist' ? 'Artist' : k.type === 'egen' ? k.navn : `Sjanger${kanal?.sjangre[0] ? ` (${kanal.sjangre[0]})` : ''}`;

/** Opptaksstatus fra serveren, oppdatert hvert femte sekund mens noe tas opp. */
export function useOpptak() {
  const q = useQuery(() => api.radioOpptak(), []);
  const aktiv = q.data?.pagaende.some((p) => p.aktiv);
  useEffect(() => {
    const t = setInterval(q.reload, aktiv ? 5000 : 30_000);
    return () => clearInterval(t);
  }, [aktiv]);
  return q;
}

/**
 * Opptaksknappen i radiospilleren: start (med valg av kategori) og stopp, og planlagt opptak.
 * Sangene deles opp når kanalen bytter tittel, og lagres i KLANG_OPPTAK_DIR.
 */
export function OpptakPanel({ k }: { k: RadioKanal }) {
  const s = useStil();
  const colors = useFarger();
  const q = useOpptak();
  const d: OpptakStatus | undefined = q.data;
  const [apen, setApen] = useState(false);
  const [kat, setKat] = useState<OpptakKategori | null>(null);
  const [egen, setEgen] = useState('');
  const [fra, setFra] = useState('20:00');
  const [til, setTil] = useState('22:00');
  const pagar = d?.pagaende.find((p) => p.kanal.url === k.url && p.aktiv);
  const valgt: OpptakKategori = kat ?? d?.kanalKategorier[k.id] ?? { type: 'artist' };
  if (!d) return null;
  if (!api.isAdmin) return null;

  if (!d.configured) {
    return <T size={12} color={colors.textFaint}>Opptak er av. Admin må sette KLANG_OPPTAK_DIR på serveren.</T>;
  }

  const kategori = (): OpptakKategori | null => {
    if (valgt.type !== 'egen') return valgt;
    const navn = (egen || valgt.navn).trim();
    return navn ? { type: 'egen', navn } : null;
  };
  const start = async () => {
    const c = kategori();
    if (!c) return toast('Skriv inn navnet på kategorien.');
    try {
      await api.radioStartOpptak(k, c);
      setApen(false);
      toast(`Tar opp sanger fra ${k.navn}. ${PRIVAT}`, 4000);
      q.reload();
    } catch (e) {
      toast((e as Error).message, 5000);
    }
  };
  const planlegg = async () => {
    const c = kategori();
    if (!c) return toast('Skriv inn navnet på kategorien.');
    try {
      await api.radioNyPlan({ kanal: k, kategori: c, fra: fra.trim(), til: til.trim() });
      setApen(false);
      toast(`Tar opp ${k.navn} hver dag ${fra}–${til}.`);
      q.reload();
    } catch (e) {
      toast((e as Error).message, 5000);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>OPPTAK</T>
        <Pressable onPress={() => go('/opptak')} hitSlop={8} accessibilityRole="link">
          <T size={13} weight="semibold" color={colors.textDim}>Alle opptak ({d.sanger.length})</T>
        </Pressable>
      </View>
      {pagar ? (
        <Pressable onPress={() => void api.radioStoppOpptak(pagar.id).then(q.reload).catch((e: Error) => toast(e.message))} style={[s.knapp, s.opptar]} accessibilityRole="button" accessibilityLabel="Stopp opptaket">
          <View style={s.rod} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={14} weight="bold">Tar opp · {pagar.sanger} {pagar.sanger === 1 ? 'sang' : 'sanger'}</T>
            <T size={12} color={colors.textDim} numberOfLines={1}>{pagar.feil ?? (pagar.sisteSang ? `Sist: ${pagar.sisteSang}` : `Kategori: ${kategoriTekst(pagar.kategori, k)} · venter på neste sang`)}</T>
          </View>
          <T size={13} weight="semibold">Stopp</T>
        </Pressable>
      ) : (
        <Pressable onPress={() => setApen((v) => !v)} style={s.knapp} accessibilityRole="button" accessibilityLabel="Ta opp sanger">
          <View style={[s.rod, { opacity: 0.85 }]} />
          <T size={14} weight="bold" style={{ flex: 1 }}>Ta opp sanger</T>
          <Icon name={apen ? 'chevronUp' : 'chevronDown'} size={18} color={colors.textDim} />
        </Pressable>
      )}
      {apen && !pagar ? (
        <View style={s.panel}>
          <T size={13} color={colors.textDim}>Hver sang lagres som egen fil når kanalen bytter tittel. Reklame, nyheter og korte biter hoppes over.</T>
          <T size={12} color={colors.textDim} style={{ fontFamily: fonts.mono }}>KATEGORI</T>
          <View style={s.brikker}>
            {([{ type: 'artist' }, { type: 'sjanger' }, { type: 'egen', navn: '' }] as OpptakKategori[]).map((c) => (
              <Pressable key={c.type} onPress={() => setKat(c)} style={[s.brikke, valgt.type === c.type && s.aktiv]} accessibilityRole="button" accessibilityState={{ selected: valgt.type === c.type }}>
                <T size={13} weight="semibold" color={valgt.type === c.type ? colors.bg : colors.text}>{c.type === 'egen' ? 'Egen' : kategoriTekst(c, k)}</T>
              </Pressable>
            ))}
          </View>
          {valgt.type === 'egen' ? (
            <>
              <TextInput value={egen || valgt.navn} onChangeText={setEgen} placeholder="F.eks. Hytta eller Julesanger" placeholderTextColor={colors.textFaint} style={s.felt} />
              {d.kategorier.length ? (
                <View style={s.brikker}>
                  {d.kategorier.map((n) => (
                    <Pressable key={n} onPress={() => setEgen(n)} style={s.brikke} accessibilityRole="button"><T size={12}>{n}</T></Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
          <T size={12} color={colors.textFaint} style={{ fontFamily: fonts.mono }}>
            {`${d.dir}/${valgt.type === 'artist' ? '' : `${valgt.type === 'egen' ? (egen || valgt.navn || 'Kategori') : 'Sjanger'}/`}Artist/Artist - Tittel.mp3`}
          </T>
          <Button title="Start opptak nå" icon="mic" onPress={() => void start()} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={13} color={colors.textDim}>Eller hver dag fra</T>
            <TextInput value={fra} onChangeText={setFra} style={[s.felt, s.tid]} keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Fra klokken" />
            <T size={13} color={colors.textDim}>til</T>
            <TextInput value={til} onChangeText={setTil} style={[s.felt, s.tid]} keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Til klokken" />
          </View>
          <Button title="Planlegg opptak" variant="secondary" onPress={() => void planlegg()} />
          <T size={12} color={colors.gold}>{PRIVAT}</T>
        </View>
      ) : null}
    </View>
  );
}

/** Lista over opptak: pågående, planlagte og lagrede sanger gruppert etter kategori. */
export function OpptakListe() {
  const s = useStil();
  const colors = useFarger();
  const q = useOpptak();
  const d = q.data;
  if (!d) return q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : <Loading />;
  const grupper = new Map<string, typeof d.sanger>();
  for (const sang of d.sanger) {
    const k = sang.kategori ?? 'Artist';
    grupper.set(k, [...(grupper.get(k) ?? []), sang]);
  }
  const admin = api.isAdmin;
  return (
    <View style={{ gap: 6, paddingHorizontal: 16 }}>
      <T size={13} color={colors.gold}>{PRIVAT}</T>
      {!d.configured ? <T size={13} color={colors.textDim}>Opptak er av. Admin må sette KLANG_OPPTAK_DIR (f.eks. /media/musikk/Radioopptak) på serveren.</T> : null}
      {d.pagaende.length ? <T weight="bold" size={19} style={s.overskrift}>Pågår</T> : null}
      {d.pagaende.map((p) => (
        <View key={p.id} style={s.rad}>
          <View style={[s.rod, !p.aktiv && { backgroundColor: colors.textFaint }]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" numberOfLines={1}>{p.kanal.navn} · {kategoriTekst(p.kategori, p.kanal)}</T>
            <T size={12} color={p.feil ? colors.danger : colors.textDim} numberOfLines={2}>
              {p.feil ?? `${p.sanger} lagret · ${p.hoppet} hoppet over${p.naa ? ` · nå: ${p.naa}` : ''}`}
            </T>
          </View>
          {admin ? (
            <Pressable onPress={() => void prov(api.radioStoppOpptak(p.id).then(q.reload))} hitSlop={8} accessibilityRole="button" accessibilityLabel={p.aktiv ? 'Stopp' : 'Fjern'}>
              <T size={13} weight="semibold">{p.aktiv ? 'Stopp' : 'Fjern'}</T>
            </Pressable>
          ) : null}
        </View>
      ))}
      {d.planer.length ? <T weight="bold" size={19} style={s.overskrift}>Planlagt</T> : null}
      {d.planer.map((p) => (
        <View key={p.id} style={s.rad}>
          <Icon name="history" size={18} color={colors.textDim} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" numberOfLines={1}>{p.kanal.navn}</T>
            <T size={12} color={colors.textDim}>Hver dag {p.fra}–{p.til} · {kategoriTekst(p.kategori, p.kanal)}</T>
          </View>
          {admin ? (
            <Pressable onPress={() => bekreft({ title: 'Slett planen?', subtitle: `${p.kanal.navn} · hver dag ${p.fra}–${p.til}`, text: 'Slett planen', onPress: () => void prov(api.radioSlettPlan(p.id).then(q.reload)) })} hitSlop={8} accessibilityRole="button" accessibilityLabel="Slett planen">
              <Icon name="trash" size={18} color={colors.textDim} />
            </Pressable>
          ) : null}
        </View>
      ))}
      <T weight="bold" size={19} style={s.overskrift}>Lagrede sanger</T>
      {!d.sanger.length ? <T size={13} color={colors.textDim}>Ingen sanger ennå. Start et opptak fra radiospilleren.</T> : null}
      {[...grupper.entries()].sort(([a], [b]) => a.localeCompare(b, 'nb')).map(([navn, liste]) => (
        <View key={navn} style={{ gap: 2, marginBottom: 8 }}>
          <T size={12} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1, marginTop: 6 }}>{navn.toUpperCase()} · {liste.length}</T>
          {liste.map((sang) => (
            <Pressable
              key={sang.id}
              onLongPress={admin ? () => showMenu({
                title: `${sang.artist} – ${sang.tittel}`,
                subtitle: sang.fil,
                actions: [{ text: 'Slett fra serveren', destructive: true, onPress: () => void api.radioSlettOpptakSang(sang.id).then(q.reload).catch((e: Error) => toast(e.message)) }],
              }) : undefined}
              style={s.sang}
              accessibilityRole="button"
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} weight="semibold" numberOfLines={1}>{sang.tittel}</T>
                <T size={12} color={colors.textDim} numberOfLines={1}>{sang.artist} · {sang.kanal} · {Math.floor(sang.sekunder / 60)}:{String(sang.sekunder % 60).padStart(2, '0')}</T>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
      {d.sanger.length ? <T size={12} color={colors.textFaint}>Sangene havner i biblioteket etter neste skanning. Hold fingeren på en sang for å slette den.</T> : null}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  knapp: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface2 },
  opptar: { borderWidth: 1, borderColor: colors.accent, backgroundColor: 'rgba(255,107,90,0.12)' },
  rod: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent },
  panel: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.surface },
  brikker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  brikke: { height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.surface3, justifyContent: 'center' },
  aktiv: { backgroundColor: colors.text },
  felt: { height: 40, borderRadius: 10, paddingHorizontal: 10, backgroundColor: colors.surface2, color: colors.text, fontFamily: fonts.regular, fontSize: 14 },
  tid: { width: 64, textAlign: 'center', fontFamily: fonts.mono },
  overskrift: { marginTop: 14, marginBottom: 4 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  sang: { paddingVertical: 6 },
}));
