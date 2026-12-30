import { lagStil, useFarger } from '../tema';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { showMenu } from './Menu';
import { Button, Card, T } from './ui';
import { api } from '../api';
import { useQuery } from '../hooks';
import { OFFLINE_SUPPORTED, formatBytes, offline } from '../offline';
import { episodeTrack } from '../podcast';
import { toast } from '../toast';
import { fonts } from '../theme';
import type { PodcastEpisode } from '../types';
import type { AutoRegel, LagringStatus } from '../radioTypes';

const IKKE_SATT = 'Lagring på serveren er av. Admin må sette KLANG_PODKAST_DIR (f.eks. /media/podkaster) på serveren.';

/** Filnavnet slik serveren lager det (for å vise «Lagres som»). */
const trygt = (s: string) => s.replace(/[\u0000-\u001f]/g, ' ').replace(/[/\\]/g, '-').replace(/[:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[.\s]+|[.\s]+$/g, '');
export const lagresSom = (dir: string, podkast: string, e: PodcastEpisode) =>
  `${dir}/${trygt(podkast) || 'Podkast'}/${(e.publishedAt ?? new Date().toISOString()).slice(0, 10)} - ${trygt(e.title) || 'Episode'}.${/\.(m4a|mp4|aac|m4v|mov|ogg|opus)(\?|$)/i.exec(e.audioUrl)?.[1]?.toLowerCase() ?? 'mp3'}`;

/**
 * «Lagre episoden»: i mediemappen på serveren (Plex, Jellyfin og Lyrion finner den også), eller på telefonen.
 */
export async function lagreEpisode(e: PodcastEpisode, show: { title?: string; image?: string | null }) {
  const st = await api.podkastLagring().catch(() => null);
  const podkast = show.title ?? e.show ?? 'Podkast';
  const t = episodeTrack(e, show);
  const serverTekst = !st?.configured ? IKKE_SATT : !api.isAdmin ? 'Bare admin kan lagre på serveren.' : `Lagres som ${lagresSom(st.dir ?? '', podkast, e)}`;
  showMenu({
    title: 'Lagre episoden',
    subtitle: e.title,
    coverId: e.image ?? show.image,
    seed: e.feedUrl,
    actions: [
      {
        text: 'I mediemappen på serveren',
        icon: 'server',
        detail: serverTekst,
        onPress: () => {
          if (!st?.configured) return toast(IKKE_SATT, 5000);
          api.podkastLagre(e, { title: podkast, image: show.image ?? e.image })
            .then((r) => toast(r.jobb.status === 'ferdig' ? 'Ligger allerede i mediemappen.' : 'Lagres på serveren i originalformatet.'))
            .catch((err: Error) => toast(err.message, 5000));
        },
      },
      ...(OFFLINE_SUPPORTED
        ? [offline.trackStatus(t.id) === 'done'
          ? { text: 'Fjern fra telefonen', icon: 'trash' as const, onPress: () => offline.removeTrack(t.id) }
          : { text: 'På denne telefonen', icon: 'phone' as const, detail: 'Til fly og hytta uten nett', onPress: () => offline.saveTracks([t]) }]
        : []),
    ],
  });
}

const BEHOLD = [3, 5, 10, 25];
const DAGER = [7, 30, 90];
export const regelTekst = (r?: AutoRegel | null) =>
  r ? `Behold de ${r.behold} nyeste${r.maksDager ? `, ikke eldre enn ${r.maksDager} dager` : ''}` : 'Av';

/** Velg automatisk lagring for en podkast: av, eller de N nyeste, og så rydding etter dager. */
export function autoMeny(feedUrl: string, podkast: string, regel: AutoRegel | null | undefined, etter: () => void) {
  const lagre = (behold: number, maksDager: number | null) =>
    api.podkastAuto({ feedUrl, podkast, behold, maksDager }).then(etter).catch((e: Error) => toast(e.message, 5000));
  showMenu({
    title: 'Lagre nye episoder automatisk',
    subtitle: `${podkast} · i mediemappen på serveren`,
    actions: [
      ...BEHOLD.map((n) => ({
        text: `Behold de ${n} nyeste`,
        active: regel?.behold === n,
        keepOpen: true,
        onPress: () => showMenu({
          title: 'Rydd bort eldre',
          subtitle: `Behold de ${n} nyeste. Episoder du lagrer selv blir liggende.`,
          actions: [
            { text: 'Bare etter antall', active: regel?.behold === n && !regel.maksDager, onPress: () => void lagre(n, null) },
            ...DAGER.map((d) => ({ text: `Eldre enn ${d} dager`, active: regel?.behold === n && regel.maksDager === d, onPress: () => void lagre(n, d) })),
          ],
        }),
      })),
      ...(regel ? [{ text: 'Slå av', destructive: true, onPress: () => void lagre(0, null) }] : []),
    ],
  });
}

/** Linje på podkastsiden: hvor mange som er lagret på serveren, og knappen for automatisk lagring. */
export function AutoLagring({ feedUrl, podkast }: { feedUrl: string; podkast: string }) {
  const s = useStil();
  const colors = useFarger();
  const st = useQuery(() => api.podkastLagring(feedUrl), [feedUrl]);
  const d = st.data;
  const laster = d?.jobber.some((j) => j.status === 'kø' || j.status === 'laster');
  useEffect(() => {
    if (!laster) return;
    const t = setInterval(st.reload, 3000);
    return () => clearInterval(t);
  }, [laster]);
  if (!d) return null;
  const regel = d.regler[0];
  const admin = api.isAdmin;
  if (!d.configured) {
    return admin ? <T size={12} color={colors.textFaint}>Lagring på serveren er av (KLANG_PODKAST_DIR er ikke satt).</T> : null;
  }
  return (
    <Pressable
      onPress={admin ? () => autoMeny(feedUrl, podkast, regel, st.reload) : undefined}
      style={s.auto}
      accessibilityRole="button"
      accessibilityLabel="Lagre nye episoder automatisk"
    >
      <Icon name="server" size={18} color={regel ? colors.teal : colors.textDim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} weight="semibold">Lagre nye episoder automatisk</T>
        <T size={12} color={colors.textDim} numberOfLines={2}>
          {[regelTekst(regel), d.lagret.length ? `${d.lagret.length} lagret på serveren` : null, laster ? 'lagrer nå …' : null].filter(Boolean).join(' · ')}
        </T>
      </View>
      {admin ? <Icon name="chevronRight" size={16} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

/** Innstillinger → Podkaster og radio: mappa, formatet, bruken og reglene for automatisk lagring. */
export function PodkastLagringKort() {
  const s = useStil();
  const colors = useFarger();
  const st = useQuery(() => api.podkastLagring(), []);
  const d: LagringStatus | undefined = st.data;
  const kjor = () => api.podkastAutoKjor().then((r) => { toast(`${r.hentet} nye lagres, ${r.slettet} ryddet bort.`); st.reload(); }).catch((e: Error) => toast(e.message));
  return (
    <Card style={{ marginHorizontal: 16, padding: 14, gap: 10 }}>
      <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>LAGRE I MEDIEMAPPEN · ADMIN</T>
      <T weight="bold">Lagre podkaster på serveren</T>
      {d && !d.configured ? (
        <T size={13} color={colors.gold} style={{ lineHeight: 19 }}>Av. Sett KLANG_PODKAST_DIR på serveren (f.eks. /media/podkaster) og koble mappa til i Docker.</T>
      ) : null}
      <Linje navn="Mappe" verdi={d?.dir ?? 'ikke satt'} mono />
      <Linje navn="Format" verdi="Originalformat (MP3, M4A, MP4)" />
      <Linje navn="Filnavn" verdi="Podkast/åååå-mm-dd - Tittel" mono />
      {d?.configured ? <Linje navn="Brukt" verdi={`${d.bruk.podkaster} podkaster · ${d.bruk.episoder} episoder · ${formatBytes(d.bruk.bytes)}`} /> : null}
      {d?.regler.length ? (
        <>
          <T weight="bold" style={{ marginTop: 6 }}>Automatisk lagring</T>
          {d.regler.map((r) => (
            <Pressable key={r.feedUrl} onPress={() => autoMeny(r.feedUrl, r.podkast, r, st.reload)} style={s.regel} accessibilityRole="button">
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} numberOfLines={1}>{r.podkast}</T>
                <T size={12} color={colors.textDim}>{regelTekst(r)}</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
          <Button title="Se etter nye episoder nå" variant="secondary" onPress={() => void kjor()} />
        </>
      ) : d?.configured ? (
        <T size={12} color={colors.textFaint} style={{ lineHeight: 18 }}>Slå på automatisk lagring på siden til en podkast («Lagre nye episoder automatisk»). Serveren ser etter nye episoder hver tredje time.</T>
      ) : null}
      {d?.jobber.filter((j) => j.status !== 'ferdig').map((j) => (
        <T key={j.guid} size={12} color={j.status === 'feil' ? colors.danger : colors.textDim} numberOfLines={2}>
          {j.status === 'feil' ? `Feilet: ${j.tittel} (${j.feil})` : `${j.status === 'kø' ? 'I kø' : 'Lagrer'}: ${j.tittel}${j.total ? ` · ${Math.round((j.bytes / j.total) * 100)} %` : ''}`}
        </T>
      ))}
      {d?.lagret.length ? (
        <Button title={`Vis lagrede episoder (${d.lagret.length})`} variant="ghost" onPress={() => showMenu({
          title: 'Lagret på serveren',
          subtitle: formatBytes(d.bruk.bytes),
          actions: d.lagret.slice(0, 40).map((l) => ({
            text: l.tittel,
            detail: `${l.podkast} · ${formatBytes(l.bytes)}${l.auto ? ' · automatisk' : ''}`,
            keepOpen: true,
            onPress: () => showMenu({
              title: l.tittel,
              subtitle: l.fil,
              actions: [{ text: 'Slett fra serveren', destructive: true, onPress: () => void api.podkastSlettLagret(l.guid).then(st.reload).catch((e: Error) => toast(e.message)) }],
            }),
          })),
        })} />
      ) : null}
    </Card>
  );
}

/** Innstillinger → Podkaster og radio: radiokatalogen, favorittene og mappa for opptak. */
export function RadioKort() {
  const colors = useFarger();
  const st = useQuery(() => api.radioOpptak(), []);
  const d = st.data;
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 14, gap: 10 }}>
      <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>RADIO</T>
      <Linje navn="Kanalkatalog" verdi="Radio Browser (åpen katalog)" />
      <Linje navn="Land først" verdi="Norge" />
      <Linje navn="Favoritt 1–4 på Røst" verdi="Samme fire kanaler på knappene" />
      <Linje navn="Egen strøm" verdi="+ i Radio (MP3, AAC eller HLS)" />
      <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1, marginTop: 6 }}>OPPTAK AV SANGER</T>
      {d && !d.configured ? <T size={13} color={colors.gold} style={{ lineHeight: 19 }}>Av. Sett KLANG_OPPTAK_DIR på serveren (f.eks. /media/musikk/Radioopptak), gjerne inne i musikkmappa til Navidrome.</T> : null}
      <Linje navn="Mappe" verdi={d?.dir ?? 'ikke satt'} mono />
      <Linje navn="Filnavn" verdi="Kategori/Artist/Artist - Tittel" mono />
      <Linje navn="Format" verdi="Som kanalen sender (MP3 eller AAC)" />
      {d?.configured ? <Linje navn="Lagret" verdi={`${d.sanger.length} sanger · ${formatBytes(d.sanger.reduce((n, x) => n + x.bytes, 0))}`} /> : null}
      <T size={12} color={colors.textFaint} style={{ lineHeight: 18 }}>MP3 får ID3-tagger (artist, tittel, album = kanalen, sjanger). AAC lagres uten tagger. Opptak er bare for privat bruk.</T>
    </Card>
  );
}

function Linje({ navn, verdi, mono }: { navn: string; verdi: string; mono?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return (
    <View style={s.linje}>
      <T size={13} color={colors.textDim}>{navn}</T>
      <T size={13} numberOfLines={1} style={[{ flexShrink: 1, textAlign: 'right' }, mono && { fontFamily: fonts.mono }]}>{verdi}</T>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  auto: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.surface },
  regel: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  linje: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
}));
