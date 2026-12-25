import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../api';
import { andel, forsteValg, innhold, kanImportere, oppsummering, type GammelBruker, type GammelInfo, type GammelValg } from '../../adminGammel';
import { hentBrukere } from '../../admin';
import type { AdminBruker } from '../../adminLogikk';
import { useInterval } from '../../hooks';
import { toast } from '../../store';
import { colors } from '../../theme';
import { choose, confirm } from '../Dialog';
import { Icon } from '../Icon';
import { Button, Card, Progress, T } from '../ui';
import { Under } from './deler';

/**
 * «Tidligere Skjold Bilder»: velg mappen fra en gammel installasjon, se hva som finnes, bestem hvem bildene skal høre til,
 * og hent dem inn. Mappen leses bare. Vises ikke mot servere som ikke kan dette ennå.
 */
export function TidligereBilder() {
  const [info, setInfo] = useState<GammelInfo | null>(null);
  const [brukere, setBrukere] = useState<AdminBruker[]>([]);
  const [valg, setValg] = useState<GammelValg>({});
  const [busy, setBusy] = useState(false);
  const sist = useRef('');

  const hent = async () => {
    const i = await api.req<GammelInfo>('/api/admin/gammel').catch(() => null);
    if (!i?.status) return;
    // Nytt innhold å velge i: start med forslagene.
    if (i.status.tilstand === 'klar' && sist.current !== 'klar') setValg(forsteValg(i.status));
    sist.current = i.status.tilstand;
    setInfo(i);
  };
  useEffect(() => { void hent(); void hentBrukere().then(setBrukere).catch(() => undefined); }, []);
  const s = info?.status;
  const arbeider = s?.tilstand === 'leser' || s?.tilstand === 'importerer';
  useInterval(hent, arbeider ? 1200 : null);
  if (!info || !s) return null;

  const gjor = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); await hent(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const les = (mappe: string, o: { stoppet?: boolean; bare_filer?: boolean } = {}) => gjor(() => { sist.current = ''; return api.req('/api/admin/gammel/les', { method: 'POST', body: { mappe, ...o } }); });
  const velgMappe = async () => {
    const m = info.mapper.length === 1 ? info.mapper[0].sti : await choose('Hvilken mappe?', info.mapper.map((x) => ({ value: x.sti, label: x.navn, subtitle: x.sti, icon: 'library' as const })));
    if (m) await les(m);
  };
  const slipp = () => gjor(() => api.req('/api/admin/gammel', { method: 'DELETE' }));
  const velgBruker = async (b: GammelBruker) => {
    const v = await choose(`Hvem skal bildene til ${b.navn} høre til?`, [
      ...brukere.map((u) => ({ value: u.id, label: u.name || u.email, subtitle: u.email, icon: 'person' as const })),
      { value: '-', label: 'Hopp over', icon: 'close' as const, subtitle: 'Disse bildene hentes ikke inn' },
    ]);
    if (v) setValg((x) => ({ ...x, [b.id]: v === '-' ? null : v }));
  };
  const navn = (id: string | null | undefined) => {
    if (id === undefined) return 'Velg bruker';
    if (id === null) return 'Hopp over';
    const u = brukere.find((x) => x.id === id);
    return u ? u.name || u.email : 'Bruker';
  };
  const stoppet = async () => {
    if (await confirm('Er den gamle Skjold Bilder stoppet?', 'Kjører den fortsatt, kan kopien av databasen bli feil. Den gamle mappen endres ikke uansett.', { ok: 'Ja, den er stoppet' })) await les(s.mappe!, { stoppet: true });
  };

  return (
    <View style={{ marginBottom: 26 }}>
      <Under tittel="Tidligere Skjold Bilder" style={{ marginTop: 0 }}
        hjelp="Ta i bruk mappen fra en tidligere installasjon. Album, personer, favoritter og datoer følger med når den gamle databasen finnes der. Originalene blir liggende i den gamle mappen og endres aldri, så mappen må fortsatt være koblet til, og den må sikkerhetskopieres for seg." />
      <Card style={{ padding: 16, gap: 12 }}>
        {!info.finnes ? (
          <T size={13.5} color={colors.dim}>Ingen gammel mappe er koblet til serveren. Koble den til skrivebeskyttet på {info.rot}, så kan du hente den inn her.</T>
        ) : s.tilstand === 'tom' ? (
          <>
            <T size={14}>Hent inn bildene fra en tidligere installasjon, uten å laste dem opp på nytt.</T>
            <Button title="Velg mappe" icon="library" loading={busy} onPress={() => void velgMappe()} style={{ alignSelf: 'flex-start' }} />
          </>
        ) : arbeider ? (
          <>
            <T weight="semibold" size={15}>{s.tilstand === 'leser' ? 'Ser gjennom mappen …' : 'Henter inn bildene …'}</T>
            <T size={12.5} color={colors.dim}>{s.tilstand === 'leser' ? 'Det kan ta noen minutter hvis biblioteket er stort.' : `${((s.resultat?.nye ?? 0) + (s.resultat?.fantes ?? 0) + (s.resultat?.mangler ?? 0)).toLocaleString('nb-NO')} av ${s.totalt.toLocaleString('nb-NO')} bilder. Du kan lukke siden.`}</T>
            {s.tilstand === 'importerer' ? <Progress value={andel(s)} /> : null}
          </>
        ) : s.tilstand === 'klar' ? (
          <>
            <T size={12.5} color={colors.dim} numberOfLines={2}>{s.mappe}</T>
            <View>
              {s.brukere.map((b, i) => (
                <View key={b.id} style={[st.rad, i < s.brukere.length - 1 && st.linje]}>
                  <View style={{ flex: 1, minWidth: 150 }}>
                    <T size={15} numberOfLines={1}>{b.navn}</T>
                    <T size={12} color={colors.dim}>{innhold(b)}</T>
                  </View>
                  <Button title={navn(valg[b.id])} small icon={valg[b.id] === null ? 'close' : 'person'} variant={valg[b.id] ? 'secondary' : 'ghost'} onPress={() => void velgBruker(b)} />
                </View>
              ))}
            </View>
            {s.merknader.map((m) => (
              <View key={m} style={{ flexDirection: 'row', gap: 8 }}>
                <Icon name="info" size={16} color={colors.dim} />
                <T size={12.5} color={colors.dim} style={{ flex: 1 }}>{m}</T>
              </View>
            ))}
            <View style={st.knapper}>
              <Button title="Hent inn bildene" icon="import" loading={busy} disabled={!kanImportere(s, valg)}
                onPress={() => void gjor(() => api.req('/api/admin/gammel/importer', { method: 'POST', body: { brukere: s.brukere.map((b) => ({ fra: b.id, til: valg[b.id] })) } }))} />
              {s.i_bruk ? <Button title="Den gamle er stoppet" variant="ghost" onPress={() => void stoppet()} /> : null}
              <Button title="Avbryt" variant="ghost" onPress={() => void slipp()} />
            </View>
          </>
        ) : s.tilstand === 'ferdig' ? (
          <>
            <T weight="semibold" size={15}>{s.kilde === 'filer' ? 'Mappen er lagt til' : 'Bildene er hentet inn'}</T>
            <T size={13.5} color={colors.dim}>{oppsummering(s)}</T>
            <Button title="Ferdig" small variant="ghost" onPress={() => void slipp()} style={{ alignSelf: 'flex-start' }} />
          </>
        ) : (
          <>
            <T weight="semibold" size={15}>Det gikk ikke</T>
            <T size={13.5} color={colors.dim}>{s.feil}</T>
            <View style={st.knapper}>
              <Button title="Prøv igjen" small icon="refresh" loading={busy} onPress={() => void velgMappe()} />
              {s.i_bruk && s.mappe ? <Button title="Den gamle er stoppet" small variant="ghost" onPress={() => void stoppet()} /> : null}
              {s.mappe && s.kilde === null ? <Button title="Ta bare med bildene" small variant="ghost" onPress={() => void les(s.mappe!, { bare_filer: true })} /> : null}
              <Button title="Avbryt" small variant="ghost" onPress={() => void slipp()} />
            </View>
          </>
        )}
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingVertical: 10 },
  linje: { borderBottomWidth: 1, borderBottomColor: colors.line },
  knapper: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
