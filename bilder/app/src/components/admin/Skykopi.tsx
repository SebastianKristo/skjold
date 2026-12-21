import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api';
import { useInterval, useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors } from '../../theme';
import { confirm } from '../Dialog';
import { Button, T } from '../ui';
import { Seksjon } from './deler';

const url = '/api/admin/skykopi';
const navn = { protondrive: 'Proton Drive', drive: 'Google Drive', onedrive: 'OneDrive' };
type Maal = keyof typeof navn;
type Valg = { tjeneste: Maal; brukere: string[]; album: string[] | null; kunBilder: boolean };
type Status = {
  plan?: Valg & { aktiv: boolean };
  kjorer: boolean;
  sist?: { tid: number; kopiert: number; feil: number; melding?: string };
  brukere: { id: string; navn: string; email: string }[];
  album: { id: string; navn: string; owner_id: string }[];
};
const rad = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
const bytt = (liste: string[], id: string) => liste.includes(id) ? liste.filter(x => x !== id) : [...liste, id];

export function Skykopi() {
  const [aapen, vis] = useState(false);
  const [utkast, endre] = useState<Valg>();
  const [venter, vent] = useState(false);
  const q = useQuery(() => api.req<Status>(url), []);
  const d = q.data;
  useInterval(q.reload, d?.kjorer ? 5000 : 60000);
  const p = d?.plan;
  const v: Valg = utkast ?? p ?? { tjeneste: 'protondrive', brukere: [], album: [], kunBilder: true };
  const brukere = d?.brukere.filter(b => v.brukere.includes(b.id)) ?? [];
  const album = d?.album.filter(a => v.brukere.includes(a.owner_id)) ?? [];
  const gyldig = brukere.length > 0 && (v.album === null || v.album.length > 0);
  const omfang = v.album === null ? 'hele biblioteket' : v.album.length + ' valgte album';
  const send = async (handling: string) => {
    if (handling === 'lagre' && !await confirm('Start skybackup til ' + navn[v.tjeneste] + '?',
      'Serveren kopierer ' + (v.kunBilder ? 'bilder' : 'bilder og videoer') + ' fra ' + omfang + ' for ' +
      brukere.map(b => b.email).join(', ') + '. Originalene kan inneholde posisjon. Tidligere kopier blir liggende i skyen.', { ok: 'Start backup' })) return;
    vent(true);
    try {
      await api.req(url, { method: 'POST', body: { ...v, handling } });
      if (handling === 'test') toast('Fikk kontakt med ' + navn[v.tjeneste]);
      else { endre(undefined); vis(false); q.reload(); }
    } catch (e) { toast((e as Error).message); } finally { vent(false); }
  };
  const valg = (label: string, aktiv: boolean, velg: () => void, id = label) =>
    <Button key={id} title={label} small disabled={venter} icon={aktiv ? 'check' : undefined} variant={aktiv ? 'primary' : 'secondary'} onPress={velg} />;

  return (
    <Seksjon tittel="Skybackup" linje={p?.aktiv ? navn[p.tjeneste] + (d?.kjorer ? ' · Kopierer' : ' · Hvert 30. minutt') : 'Ekstra kopi av originalene'}
      hjelp="Koble til med rclone på serveren i /data/skykopi/rclone.conf. Bruk samme navn som typen (protondrive, drive eller onedrive). Passord og innloggingskoder skal bare skrives på serveren.">
      <View style={{ gap: 12 }}>
        {q.error && <T color={colors.dim}>Kunne ikke hente skybackup. Sjekk at serveren er oppdatert.</T>}
        {p?.aktiv && <T>{p.brukere.length} brukere · {p.album === null ? 'Hele biblioteket' : p.album.length + ' album'} · {p.kunBilder ? 'Bare bilder' : 'Bilder og videoer'}</T>}
        {d?.sist && <T size={13} color={colors.dim}>{d.kjorer ? 'Denne kjøringen' : new Date(d.sist.tid).toLocaleString('nb-NO')} · {d.sist.kopiert} kopiert · {d.sist.feil} feil</T>}
        {d?.sist?.melding && <T color={colors.danger}>{d.sist.melding}</T>}
        <View style={rad}>
          {!d?.kjorer && <Button title={aapen ? 'Avbryt' : p ? 'Endre utvalg' : 'Sett opp skybackup'} small variant="secondary" disabled={venter || !d} onPress={() => { endre(undefined); vis(!aapen); }} />}
          {p?.aktiv && !d?.kjorer && !aapen && <Button title="Kjør nå" small disabled={venter} onPress={() => send('start')} />}
          {p?.aktiv && <Button title="Slå av" variant="danger" small disabled={venter} onPress={() => send('stopp')} />}
        </View>
        {aapen && d && !d.kjorer && <>
          <View style={rad}>{(Object.keys(navn) as Maal[]).map(t => valg(navn[t], t === v.tjeneste, () => endre({ ...v, tjeneste: t })))}</View>
          <T size={13} color={colors.dim}>Koble til «{v.tjeneste}» med rclone på serveren først.{v.tjeneste === 'protondrive' ? ' Støtten for Proton Drive er i beta.' : ''}</T>
          <Button title="Test tilkobling" small variant="ghost" disabled={venter} onPress={() => send('test')} />
          <T weight="bold">Brukere</T>
          <View style={rad}>{d.brukere.map(b => valg(b.navn, v.brukere.includes(b.id), () => {
            const valgte = bytt(v.brukere, b.id);
            endre({ ...v, brukere: valgte, album: v.album?.filter(id => album.some(a => a.id === id && valgte.includes(a.owner_id))) ?? null });
          }, b.id))}</View>
          <T weight="bold">Innhold</T>
          <View style={rad}>
            {valg('Bare bilder', v.kunBilder, () => endre({ ...v, kunBilder: true }))}
            {valg('Bilder og videoer', !v.kunBilder, () => endre({ ...v, kunBilder: false }))}
          </View>
          <View style={rad}>
            {valg('Hele biblioteket', v.album === null, () => endre({ ...v, album: null }))}
            {valg('Velg album', v.album !== null, () => endre({ ...v, album: v.album ?? [] }))}
          </View>
          {v.album !== null && <View style={rad}>
            {!album.length && <T size={13}>Ingen album for valgte brukere.</T>}
            {album.map(a => valg(a.navn + ' · ' + brukere.find(b => b.id === a.owner_id)?.navn, v.album!.includes(a.id),
              () => endre({ ...v, album: bytt(v.album!, a.id) }), a.id))}
          </View>}
          <T size={13} color={colors.dim}>Bare brukernes egne originaler tas med. Mapper og papirkurv er utelatt. Sletting her fjerner ingen skykopier.</T>
          <Button title="Lagre og start skybackup" disabled={!gyldig || venter} onPress={() => send('lagre')} />
        </>}
      </View>
    </Seksjon>
  );
}
