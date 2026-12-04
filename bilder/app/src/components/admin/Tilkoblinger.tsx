import { useEffect, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { Pressable } from '../Trykk';
import { router } from 'expo-router';
import { api } from '../../api';
import { immichSettings } from '../../adminImmich';
import { mlTilstand, prosent, tall, type Oversikt } from '../../adminLogikk';
import { useInterval, useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors, fonts } from '../../theme';
import type { CloudPair } from '../../types';
import { confirm } from '../Dialog';
import { Qr } from '../Qr';
import { Button, Field, T } from '../ui';
import { Fakta, Maaler, Seksjon, TilkoblingRad, type Tone } from './deler';

/**
 * Tilkoblinger i Administrasjon (samme oppsett som i Skjold Drive): én rad per tilkobling med status, én linje, «?» og
 * «Endre». Skjold Cloud og maskinlæringen folder seg ut i raden. Import fra Immich og bibliotekene har egne sider.
 *
 * Skjold Cloud kan kobles på to måter:
 * - Med nøkkel: lim inn koblingsnøkkelen fra Skjold Cloud (eller sett SKJOLD_CLOUD_KEY). Serveren kobler seg til selv.
 * - Med kode: serveren ber Skjold-hjem om en kode, og du godkjenner på /koble (eller skanner QR-koden).
 * Begge gir «Logg inn med Skjold», en flis i Skjold Cloud og eventuelt en Skjold-adresse.
 */
const TUNNEL: Record<string, string> = { running: 'Kjører', restarting: 'Startes på nytt', missing: 'cloudflared mangler på serveren', off: 'Av' };
const kort = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');

function when(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function cloudTone(p: CloudPair | null): { tone: Tone; tekst: string } {
  if (!p) return { tone: 'av', tekst: '–' };
  if (p.status === 'paired') return { tone: p.remoteUrl && p.tunnel !== 'running' ? 'gull' : 'ok', tekst: 'Koblet' };
  if (p.status === 'pending' || p.autoState === 'pairing' || p.autoState === 'waiting') return { tone: 'gull', tekst: 'Venter' };
  if (p.autoState === 'invalid_key' || p.autoState === 'error') return { tone: 'feil', tekst: 'Feil' };
  return { tone: 'av', tekst: 'Ikke koblet' };
}

export function Tilkoblinger({ data, apne, style, onEndret }: { data: Oversikt | undefined; apne?: 'cloud' | 'ml'; style?: object; onEndret?: () => void }) {
  const [p, setP] = useState<CloudPair | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [apen, setApen] = useState<string | null>(apne ?? null);
  const immich = useQuery(() => immichSettings().catch(() => null), []);

  const load = () => api.cloudPairStatus().then((x) => { setP(x); setErr(null); }).catch((e: Error) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const waiting = p?.status === 'pending' || p?.autoState === 'pairing' || p?.autoState === 'waiting';
  useInterval(load, waiting ? 3000 : null);
  const paired = p?.status === 'paired';
  const venter = p?.status === 'pending' && Boolean(p.userCode);
  const link = p?.verificationUriComplete ?? p?.verificationUri ?? null;

  const start = async () => {
    setBusy(true);
    try { setP(await api.cloudPairStart()); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const saveKey = async () => {
    if (!key.trim()) return;
    setBusy(true);
    try {
      const r = await api.cloudSetKey(key.trim());
      setP(r);
      setKey('');
      toast(r.status === 'paired' ? 'Koblet til Skjold Cloud' : r.autoState === 'invalid_key' ? 'Skjold Cloud godtok ikke nøkkelen' : r.message ?? 'Nøkkelen er lagret');
      onEndret?.();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!(await confirm('Koble fra Skjold Cloud?', '«Logg inn med Skjold» og Skjold-adressen slutter å virke.', { ok: 'Koble fra', danger: true }))) return;
    try { setP(await api.cloudDisconnect()); toast('Koblet fra Skjold Cloud'); onEndret?.(); } catch (e) { toast((e as Error).message); }
  };
  const sync = async () => {
    try {
      const r = await api.req<{ created?: number; updated?: number }>('/api/admin/cloud/sync', { method: 'POST', body: {} });
      toast(`Synket: ${r.created ?? 0} nye, ${r.updated ?? 0} oppdatert`);
      void load();
      onEndret?.();
    } catch (e) { toast((e as Error).message); }
  };

  const ct = cloudTone(p);
  const ml = data ? mlTilstand(data.ml) : null;
  const prog = data?.progress ?? {};
  const mlProg = (['faces', 'objects', 'clip'] as const).filter((k) => prog[k]);
  const mlSnitt = mlProg.length ? Math.min(...mlProg.map((k) => prosent(prog[k].done, prog[k].total))) : null;
  const im = immich.data;
  const lib = data?.libraries ?? 0;

  const cloudLinje = paired
    ? p?.remoteUrl
      ? <Pressable onPress={() => void Linking.openURL(p.remoteUrl!)} accessibilityRole="link"><T size={13} mono color={colors.accent} numberOfLines={1}>{kort(p.remoteUrl)}</T></Pressable>
      : (p?.remoteError ?? 'Ingen Skjold-adresse')
    : venter ? 'Godkjenn koden i Skjold Cloud'
    : p?.message && (p.autoState === 'invalid_key' || p.autoState === 'error') ? <T size={13} color={colors.danger} numberOfLines={2}>{p.message}</T>
    : err ? <T size={13} color={colors.danger} numberOfLines={1}>{err}</T>
    : 'Logg inn med Skjold og en adresse utenfor hjemmenettet';

  return (
    <Seksjon tittel="Tilkoblinger" style={style}>
      <TilkoblingRad
        ikon="cloud" farge={colors.gold} tittel="Skjold Cloud" tone={ct.tone} status={ct.tekst} linje={cloudLinje}
        hjelp="Med Skjold Cloud kan brukerne logge inn med Skjold, medlemmene du deler serveren med blir brukere av seg selv, og Bilder får en Skjold-adresse som virker utenfor hjemmenettet."
        handling={paired ? 'Detaljer' : 'Koble til'} apen={apen === 'cloud' || venter} settApen={(a) => setApen(a ? 'cloud' : null)}
      >
        {paired ? (
          <View style={{ gap: 14 }}>
            <Fakta rader={[
              ...(p?.account?.email ? [['Konto', p.account.name ? `${p.account.name} · ${p.account.email}` : p.account.email] as [string, string]] : []),
              ...(p?.remoteUrl ? [['Tunnel', <T key="t" size={13} color={p.tunnel === 'running' ? colors.text : colors.danger}>{TUNNEL[p.tunnel ?? 'off'] ?? p.tunnel ?? ''}</T>] as [string, ReactNode]] : []),
              ['Koblet med', p?.auto ? (p.envKey ? 'SKJOLD_CLOUD_KEY' : 'koblingsnøkkel') : 'kode'],
              ...(p?.pairedAt ? [['Koblet', when(p.pairedAt)] as [string, string]] : []),
              ['Brukere synket', p?.lastSyncAt ? when(p.lastSyncAt) : 'Ikke ennå'],
            ]} />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button title="Synk brukere nå" icon="refresh" small variant="secondary" onPress={() => void sync()} />
              <Button title="Koble fra" icon="close" small variant="danger" onPress={() => void disconnect()} />
            </View>
          </View>
        ) : venter ? (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <T size={13} color={colors.dim} style={{ textAlign: 'center' }}>Skann koden, eller åpne {p?.verificationUri ? kort(p.verificationUri) : 'koble-siden'} og skriv inn koden.</T>
            {link ? <Qr value={link} size={170} /> : null}
            <T style={{ fontFamily: fonts.monoMedium, fontSize: 26, letterSpacing: 4, color: colors.accent }} selectable>{p?.userCode}</T>
            {link ? <Button title="Åpne Skjold Cloud" small onPress={() => void Linking.openURL(link)} /> : null}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {p?.message && p.autoState === 'waiting' ? <T size={13} color={colors.dim}>{p.message}</T> : null}
            {p?.status === 'expired' || p?.status === 'denied' ? <T size={13} color={colors.danger}>{p.status === 'expired' ? 'Koden gikk ut. Lag en ny.' : 'Koblingen ble avvist.'}</T> : null}
            {p?.envKey ? <T size={12} color={colors.faint}>SKJOLD_CLOUD_KEY er satt på serveren.</T> : null}
            <Field placeholder="Koblingsnøkkel fra Skjold Cloud (skk_…)" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry icon="lock" onSubmitEditing={() => void saveKey()} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Button title="Koble til" small onPress={() => void saveKey()} loading={busy && Boolean(key)} disabled={!key.trim()} />
              <Pressable onPress={() => void start()} accessibilityRole="button"><T size={13} color={colors.accent}>Eller koble med en kode</T></Pressable>
            </View>
          </View>
        )}
      </TilkoblingRad>

      <TilkoblingRad
        ikon="sparkle" farge={colors.accent} tittel="Maskinlæring" tone={ml ? (ml.tone === 'ok' ? 'ok' : ml.tone === 'feil' ? 'feil' : 'av') : 'av'} status={ml?.tekst ?? '–'}
        linje={ml?.tone === 'feil' ? 'Ansikter, ting og smart søk venter' : ml?.tone === 'av' ? 'Sett ML_URL for ansikter, ting og smart søk' : mlSnitt != null && mlSnitt < 100 ? `Ansikter, ting og smart søk · ${mlSnitt} % ferdig` : 'Ansikter, ting og smart søk'}
        hjelp="Maskinlæringen (bilder-ml) finner ansikter, kjenner igjen ting og gjør at du kan søke med vanlige ord. Adressen settes med ML_URL på serveren."
        handling="Detaljer" apen={apen === 'ml'} settApen={(a) => setApen(a ? 'ml' : null)}
      >
        <View style={{ gap: 9 }}>
          {data?.people ? <T size={12.5} mono color={colors.dim}>{tall(data.people.people)} personer · {tall(data.people.named)} med navn · {tall(data.people.faces)} ansikter</T> : null}
          {([['faces', 'Ansikter'], ['objects', 'Ting'], ['clip', 'Smart søk']] as const).map(([k, navn]) => prog[k] ? (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={13} style={{ width: 76 }}>{navn}</T>
              <Maaler andel={prog[k].total ? prog[k].done / prog[k].total : 1} hoyde={4} style={{ flex: 1 }} tone={prosent(prog[k].done, prog[k].total) === 100 ? 'ok' : undefined} />
              <T size={11.5} mono color={colors.dim} style={{ width: 104, textAlign: 'right' }}>{tall(prog[k].done)} / {tall(prog[k].total)}</T>
            </View>
          ) : null)}
          {ml?.tone === 'feil' ? <T size={13} color={colors.danger}>Tjenesten svarer ikke. Sjekk at bilder-ml kjører, og at ML_URL peker på den.</T> : null}
          <Button title="Til jobbene" small variant="ghost" onPress={() => router.push('/admin/jobber' as never)} style={{ alignSelf: 'flex-start' }} />
        </View>
      </TilkoblingRad>

      <TilkoblingRad
        ikon="import" farge="#7a8cff" tittel="Import fra Immich" tone={im?.configured ? 'ok' : 'av'} status={im?.configured ? 'Satt opp' : 'Ikke satt opp'}
        linje={im?.configured ? (im.source === 'db' ? 'Leser fra Immich sin database' : im.url ? kort(im.url) : 'Via API-et') : 'Hent bilder, album og personer fra Immich'}
        hjelp="Henter bildene, albumene, personene, favorittene og stikkordene fra en Immich-server. Hver Immich-bruker kan få sin egen bruker her."
        handling={im?.configured ? 'Endre' : 'Sett opp'} onHandling={() => router.push('/admin/immich' as never)}
      />

      <TilkoblingRad
        ikon="library" farge="#5fb3a1" tittel="Biblioteker" tone={lib ? 'ok' : 'av'} status={lib ? 'På' : 'Ingen'}
        linje={lib ? `${lib} ${lib === 1 ? 'mappe' : 'mapper'} på serveren${data?.assets?.library ? ` · ${tall(data.assets.library)} filer` : ''}` : 'Mapper på serveren som leses, men aldri endres'}
        hjelp="Et bibliotek er en mappe som er montert i server-containeren. Bildene der leses, men flyttes eller slettes aldri, og teller ikke mot lagringsgrensen."
        handling="Endre" onHandling={() => router.push('/admin/biblioteker' as never)} last
      />
    </Seksjon>
  );
}
