import { useRomstatus } from './useRomstatus';
import { TaOverRom } from './TaOver';
import { Produktbilde, romfarge } from './Produktbilde';
import { direkteVolum } from './direkteVolum';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Icon } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { Button, IconButton, T } from '../components/ui';
import { produktNavn } from '../cast/lanLogikk';
import { useQuery } from '../hooks';
import { success, warn } from '../haptics';
import { colors, fonts, radius } from '../theme';
import { toast } from '../toast';
import { enhet, lyrionKommandoer, synkGrupper, type EnhetRad } from './enheter';
import { forlatGruppe, kildeNavn, spillerNa, synkKommandoer, type Gruppe } from './logikk';
import { romkort, sammeRom, soneNokkel, volumRom } from './romvalg';
import { VolumLinje } from './ui';

type Kort = ReturnType<typeof romkort<EnhetRad>>[number];
type Props = {
  valgtVert?: string;
  onVelg?: (rom: EnhetRad) => void;
  rader: EnhetRad[];
  festet: string[] | null;
  fest: (id: string) => void;
  oppdater: () => void;
};
const spiller = (r: EnhetRad) => r.status?.lyrionSpiller || '';
const apneSide = (r: EnhetRad) => router.push(('/skjold-enhet?vert=' + encodeURIComponent(r.vert)) as never);

async function kontroller(k: Kort, enkelt?: EnhetRad) {
  const rom = k.medlemmer.length > 1 ? volumRom(k.liste, k.medlemmer) : k.rom;
  const mal = enkelt ? rom.filter(r => r.vert === enkelt.vert) : rom;
  if (!mal.length) throw Error('Sjekk hvilke rom som er på og har lyd.');
  const ferske = await Promise.all(mal.map(r => enhet.status(r.vert)));
  if (ferske.some((st, i) => !st.pa || st.demp || st.id !== mal[i].status?.id ||
      st.lyrionServer !== k.server || st.lyrionSpiller !== spiller(mal[i]))) {
    throw Error('Et rom har endret status. Kontroller volumet.');
  }
  if (k.server && spiller(mal[0])) {
    const gruppe = (await synkGrupper(k.server)).find(g => g.medlemmer.includes(spiller(mal[0])));
    if (gruppe ? !sammeRom(gruppe.medlemmer, k.medlemmer) : k.medlemmer.length > 1)
      throw Error('Sonen er endret. Kontroller rommene.');
  }
  return mal;
}

function Romvolum({ kort, rom, deaktivert, oppdater, send }: {
  send: typeof enhet.send;
  kort: Kort; rom: EnhetRad; deaktivert: boolean; oppdater: () => void;
}) {
  const [venter, settVenter] = useState<number>();
  const siste = useRef({ kort, rom, oppdater });
  siste.current = { kort, rom, oppdater };
  const vert = rom.vert;
  const volum = useMemo(() => direkteVolum(
    v => send(vert, '/api/volume', { volume: v }, 2000),
    feil => {
      if (feil) {
        settVenter(undefined);
        warn();
        toast(feil instanceof Error ? feil.message : 'Kunne ikke bekrefte volumet.');
        siste.current.oppdater();
      } else {
        settVenter(undefined);
        success();
      }
    }, 80, () => kontroller(siste.current.kort, siste.current.rom),
  ), [vert, send]);
  useEffect(() => () => volum.stopp(), [volum]);
  useEffect(() => {
    if (venter === undefined) return;
    if (rom.status?.volum === venter) { settVenter(undefined); return; }
    const tidsfrist = setTimeout(() => settVenter(undefined), 4000);
    return () => clearTimeout(tidsfrist);
  }, [venter, rom.status?.volum]);

  return <VolumLinje rom={rom.navn} verdi={venter ?? rom.status!.volum} deaktivert={deaktivert}
    onEndre={v => volum.endre(v)}
    onAvbryt={() => { volum.stopp(); settVenter(undefined); oppdater(); }}
    onSlipp={v => { settVenter(v); volum.endre(v, true); }} />;
}

function romlinje(send: typeof enhet.send, k: Kort, r: EnhetRad, deaktivert: boolean, oppdater: () => void) {
  if (!r.status?.pa) return null;
  const sperret = deaktivert || r.status.demp;
  const key = JSON.stringify([r.vert, r.status.id, spiller(r), k.server, [...k.medlemmer].sort(), sperret]);
  return <Romvolum send={send} key={key} kort={k} rom={r} deaktivert={sperret} oppdater={oppdater} />;
}

export function Romoversikt({ valgtVert, onVelg: apne = apneSide, rader, festet, fest, oppdater }: Props) {
  const synk = useQuery(async () => {
    const servere = new Set(rader.filter(spiller).map(r => r.status!.lyrionServer).filter(Boolean));
    const kart = new Map<string, Gruppe[]>();
    await Promise.all([...servere].map(async server => {
      try { kart.set(server, await synkGrupper(server)); }
      catch { /* En utilgjengelig server skal ikke skjule andre rom. */ }
    }));
    return kart;
  }, [rader]);
  const kart = synk.data ?? new Map<string, Gruppe[]>();
  const { rom: direkte, send } = useRomstatus(rader);
  const kort = romkort(direkte, kart);
  const [avspilling, settAvspilling] = useState<{ vert: string; spiller: boolean }>();
  const [valg, velg] = useState<{ kort: Kort; grupper: Gruppe[] }>();
  const [opptatt, settOpptatt] = useState(false);
  const [utvidet, utvid] = useState<string[]>([]);

  const kjor = async (jobb: () => Promise<void>) => {
    if (opptatt) return;
    settOpptatt(true);
    try { await jobb(); }
    catch (e) { warn(); toast(e instanceof Error ? e.message : 'Kunne ikke endre rommet.'); }
    finally { settOpptatt(false); }
  };

  const juster = (k: Kort, verdi: number, enkelt?: EnhetRad) => kjor(async () => {
    const mal = await kontroller(k, enkelt);
    const svar = await Promise.allSettled(mal.map(r => send(r.vert, '/api/volume',
      { delta: verdi })));
    const feil = mal.filter((_, i) => svar[i].status === 'rejected');
    if (feil.length) throw Error('Mangler bekreftelse fra ' + feil.map(r => r.navn).join(', '));
    success();
  });

  const spill = (r: EnhetRad) => void kjor(async () => {
    settAvspilling({ vert: r.vert, spiller: !r.status?.spiller });
    try { await send(r.vert, '/api/transport', { action: 'playpause' }); }
    finally { settAvspilling(undefined); }
  });

  return <View style={s.liste}>
    <View style={s.rad}>
      <T size={20} weight="bold" style={s.fleks}>Rom og soner</T>
      <T size={12} color={colors.textDim} style={s.mono}>{rader.filter(r => r.status).length} av {rader.length} på nett</T>
    </View>
    {kort.map(k => {
      const { rom, medlemmer, server, liste } = k;
      const r = rom.find(x => x.status?.pa && x.status.spiller) ?? rom.find(x => x.status?.pa) ?? rom[0];
      const st = r.status;
      const aktiv = st?.pa && (avspilling?.vert === r.vert ? avspilling.spiller : st.spiller);
      const gruppe = medlemmer.length > 1;
      const navn = medlemmer.map(id => rom.find(x => spiller(x) === id)?.navn ?? id).join(' + ');
      const tittel = gruppe ? navn : r.navn;
      const key = JSON.stringify([server, gruppe ? [...medlemmer].sort() : r.vert]);
      const vis = utvidet.includes(key);
      const grupper = kart.get(server);
      const unik = new Set(liste.map(spiller)).size === liste.length;
      const kanVelge = !!spiller(r) && grupper && (gruppe || liste.length > 1) && unik;
      const volum = !gruppe || volumRom(liste, medlemmer).length > 0;
      const veksle = () => utvid(l => vis ? l.filter(id => id !== key) : [...l, key]);
      const pin = (x: EnhetRad) => x.id && festet ? <IconButton icon="pin" size={20}
        color={festet.includes(x.id) ? colors.gold : colors.textDim}
        label={(festet.includes(x.id) ? 'Løsne ' : 'Fest ') + x.navn} onPress={() => fest(x.id!)} /> : null;
      const linje = (x: EnhetRad) => romlinje(send, k, x, opptatt || !volum, oppdater);
      return <View key={key} style={[s.kort, { backgroundColor: romfarge(r.produkt) }, aktiv && s.aktiv,
        !!valgtVert && rom.some(x => x.vert === valgtVert) && s.valgt]}>
        <View style={s.rad}>
          <Pressable accessibilityRole="button" style={[s.rad, s.fleks, s.trykk]} onPress={gruppe ? veksle : () => apne(r)}
            accessibilityLabel={gruppe ? 'Vis rom i ' + navn : 'Åpne ' + r.navn}>
            <T size={19} weight="bold" style={{ flexShrink: 1 }}>{tittel}</T>
            <Icon name="chevronRight" size={15} color={colors.textDim} />
          </Pressable>
          {!gruppe && pin(r)}
          {kanVelge ? <View style={{ borderRadius: 22, backgroundColor: colors.surface3 }}>
            <Pressable style={s.sone} accessibilityRole="button" accessibilityLabel={'Velg sone for ' + tittel}
              onPress={() => velg({ kort: k, grupper })}>
              <Icon name="speaker" size={17} /><T weight="semibold" size={13}>{gruppe ? 'Endre' : 'Sone'}</T>
            </Pressable>
          </View> : null}
        </View>
        <View style={s.rad}>
          <View style={[s.fleks, { gap: valgtVert ? 2 : 8 }]}>
            <View style={s.rad}>
              {!!st?.omslag && <Image source={{ uri: st.omslag }} style={s.bilde} />}
              <T size={13} color={colors.textDim} numberOfLines={1} style={s.fleks}>
                {gruppe ? rom.map(x => produktNavn(x.produkt)).join(' + ') : produktNavn(r.produkt)}
              </T>
            </View>
            <View style={s.rad}>
              {st?.pa && <IconButton style={[s.spill, aktiv && { backgroundColor: colors.text }]}
                size={19} color={aktiv ? colors.bgDeep : colors.text}
                icon={aktiv ? 'pause' : 'play'} label={(aktiv ? 'Pause i ' : 'Spill i ') + r.navn}
                onPress={() => spill(r)} />}
              <Pressable style={[s.fleks, { minHeight: 44, justifyContent: 'center', gap: 2 }]}
                onPress={() => apne(r)} accessibilityRole="button">
                <T weight="semibold" size={14} numberOfLines={st?.pa ? 1 : 2}>
                  {st?.pa && st.tittel || (st ? spillerNa(st) : r.funnet ? 'Svarer ikke' : 'Ikke på dette nettet')}
                </T>
                {st?.pa && (st.tittel || st.demp || st.artist) ? <T color={aktiv ? colors.teal : colors.textDim} size={12} numberOfLines={1}>
                  {[st.demp && 'Dempet', st.tittel && kildeNavn(st.kilde), st.artist].filter(Boolean).join(' · ')}
                </T> : null}
              </Pressable>
            </View>
          </View>
          <Pressable style={{ width: '40%', maxWidth: 180 }} onPress={() => apne(r)}
            accessibilityRole="button" accessibilityLabel={'Åpne ' + r.navn}>
            <Produktbilde produkt={r.produkt} bredde={180} hoyde={valgtVert ? 64 : 86} />
          </Pressable>
        </View>
        {st && <TaOverRom st={st} vert={r.vert} navn={tittel} />}
        {!gruppe ? linje(r) : <>
          <View style={s.rad}>
            <Pressable style={[s.rad, s.fleks, s.trykk]} accessibilityRole="button" accessibilityState={{ expanded: vis }} onPress={veksle}>
              <Icon name="volume" size={18} />
              <T size={14} weight="semibold">{vis ? 'Skjul rom' : 'Volum · ' + medlemmer.length + ' rom'}</T>
            </Pressable>
            {volum && [-2, 2].map(delta => <Pressable key={delta} style={s.steg} accessibilityRole="button"
              disabled={opptatt} accessibilityLabel={(delta < 0 ? 'Senk' : 'Øk') + ' volum i hele sonen'} onPress={() => void juster(k, delta)}>
              <T weight="semibold">{delta < 0 ? '−2' : '+2'}</T>
            </Pressable>)}
          </View>
          {!volum && <T size={13} color={colors.textDim}>For felles volum må alle rom være kjente, slått på og ha lyd.</T>}
          {vis && rom.map(x => <View key={x.vert} style={s.skille}>
            <View style={[s.rad, { flexWrap: 'wrap' }]}>
              <Pressable style={[s.rad, s.trykk, s.fleks, { minWidth: 120 }]} accessibilityRole="button" onPress={() => apne(x)}>

                <View style={s.fleks}><T weight="semibold">{x.navn}</T>
                  <T size={12} color={colors.textDim}>{produktNavn(x.produkt)} · {x.status?.demp ? 'Dempet' : spillerNa(x.status!)}</T>
                </View>
                <Icon name="chevronRight" size={16} />
              </Pressable>
              {volum && [-2, 2].map(delta => <Pressable key={delta} style={s.steg} accessibilityRole="button"
                disabled={opptatt} accessibilityLabel={(delta < 0 ? 'Senk' : 'Øk') + ' volum i ' + x.navn}
                onPress={() => void juster(k, delta, x)}>
                <T weight="semibold">{delta < 0 ? '−2' : '+2'}</T>
              </Pressable>)}
              {pin(x)}
            </View>
            {linje(x)}
          </View>)}
        </>}
        {server && spiller(r) && ((!grupper && !synk.loading) || !unik) ?
          <T size={13} color={colors.textDim}>{!unik ? 'Flere enheter har samme spiller-ID.' : 'Fikk ikke kontakt med Lyrion.'}</T> : null}
      </View>;
    })}
    {valg && <Sonevalg {...valg} opptatt={opptatt} spill={spill} rader={rader}
      volum={r => {
        const k = kort.find(x => x.rom.some(y => y.vert === r.vert));
        if (!k || !r.status?.pa) return null;
        const kanJustere = k.medlemmer.length < 2 || volumRom(k.liste, k.medlemmer).length > 0;
        return romlinje(send, k, r, opptatt || !kanJustere, oppdater);
      }} lukk={() => velg(undefined)} oppdater={() => { synk.reload(); oppdater(); }} />}
  </View>;
}

function Sonevalg({ kort, grupper, lukk, oppdater, rader, spill, volum, opptatt }: {
  rader: EnhetRad[]; spill: (r: EnhetRad) => void; opptatt: boolean;
  volum: (r: EnhetRad) => React.ReactNode;
  kort: Kort; grupper: Gruppe[]; lukk: () => void; oppdater: () => void;
}) {
  const { liste, server, medlemmer } = kort;
  const [valgt, sett] = useState(medlemmer);
  const [lagrer, lagre] = useState(false);
  const [feil, settFeil] = useState('');
  const navn = (id: string) => liste.find(r => spiller(r) === id)?.navn ?? id;
  const andre = grupper.filter(g => !g.medlemmer.includes(medlemmer[0]));
  const flyttes = andre.flatMap(g => g.medlemmer.filter(id => valgt.includes(id)));
  const bruk = async (del: boolean) => {
    if (lagrer) return;
    lagre(true);
    try {
      const na = await synkGrupper(server);
      if (soneNokkel(na) !== soneNokkel(grupper)) {
        settFeil('Sonene er endret. Lukk og velg rom på nytt.');
        return;
      }
      const kommandoer = del ? medlemmer.map(forlatGruppe) : synkKommandoer(na, valgt);
      await lyrionKommandoer(server, kommandoer);
      const etter = await synkGrupper(server);
      const ok = del ? !etter.some(g => g.medlemmer.some(id => medlemmer.includes(id)))
        : etter.some(g => sammeRom(g.medlemmer, valgt));
      if (!ok) throw Error();
      success();
      lukk();
      toast(del ? 'Rommene spiller hver for seg' : 'Sonen er klar');
    } catch {
      warn();
      settFeil('Lyrion bekreftet ikke hele endringen. Lukk og sjekk rommene.');
    } finally { lagre(false); oppdater(); }
  };
  // Behold medlemslisten fra åpning, men følg avspilling og volum på samme enhet.
  const finn = (id: string) => rader.find(r => r.status?.lyrionServer === server && spiller(r) === id
    && liste.some(x => spiller(x) === id && x.vert === r.vert && x.status?.id === r.status?.id));
  const leder = finn(valgt[0]);
  const st = leder?.status;
  const last = lagrer || opptatt || !!feil;
  const deaktivert = last || valgt.length < 2 || sammeRom(valgt, medlemmer);
  return <Modal transparent animationType="slide" onRequestClose={() => { if (!lagrer) lukk(); }}>
    <View style={s.bakgrunn}>
      <Pressable style={StyleSheet.absoluteFill} onPress={lukk} disabled={lagrer} accessible={false} />
      <View style={s.ark}>
        <View style={s.grep} />
        <View style={s.rad}>
          {st?.omslag ? <Image source={{ uri: st.omslag }} style={s.cover} /> :
            <View style={s.cover}><Icon name="speaker" size={23} /></View>}
          <View style={s.fleks}>
            <T weight="bold" numberOfLines={1}>{st ? st.tittel || spillerNa(st) : valgt.length ? navn(valgt[0]) : 'Velg et rom'}</T>
            <T size={13} color={colors.textDim} numberOfLines={1}>{leder ? [leder.navn, st?.artist].filter(Boolean).join(' · ') : 'Første rom styrer musikken'}</T>
          </View>
          {leder && st?.pa && <IconButton icon={st.spiller ? 'pause' : 'play'} label={(st.spiller ? 'Pause i ' : 'Spill i ') + leder.navn}
            onPress={() => { if (!lagrer && !opptatt) spill(leder); }} />}
          <IconButton icon="close" label="Lukk" onPress={() => { if (!lagrer) lukk(); }} />
        </View>
        <ScrollView style={s.fleks} keyboardShouldPersistTaps="handled">
          <View style={[s.rad, s.skille]}>
            <T size={22} weight="bold" style={s.fleks}>Spill sammen</T>
            {liste.length > 1 && <Pressable style={s.alle} accessibilityRole="button" disabled={last}
              onPress={() => sett([...new Set([...valgt, ...liste.map(spiller)])])}>
              <T weight="semibold" size={13}>Velg alle rom</T>
            </Pressable>}
          </View>
          <T color={colors.textDim} size={13} style={{ marginVertical: 8 }}>Første valgte rom styrer musikken.</T>
          {[...new Set([...medlemmer, ...liste.map(spiller)])].map(id => {
            const r = finn(id);
            const nr = valgt.indexOf(id);
            const annen = andre.find(g => g.medlemmer.includes(id));
            return <View key={id} style={[s.rad, s.valg]}>
              <View style={[s.mini, { backgroundColor: romfarge(r?.produkt) }]}>
                <Produktbilde produkt={r?.produkt} bredde={62} hoyde={54} />
              </View>
              <View style={s.fleks}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: nr >= 0 }}
                  disabled={last} style={[s.rad, s.trykk]}
                  onPress={() => sett(v => v.includes(id) ? v.filter(x => x !== id) : [...v, id])}>
                  <View style={s.fleks}>
                    <T weight="semibold">{navn(id)}</T>
                    <T size={12} color={nr === 0 ? colors.teal : colors.textDim}>{nr === 0 ? 'Styrer musikken' : annen ? 'I sone med ' + annen.medlemmer.filter(x => x !== id).map(navn).join(', ') : r ? spillerNa(r.status!) : 'Annen Lyrion-spiller'}</T>
                  </View>
                  <View style={[s.ring, nr >= 0 && { backgroundColor: colors.text }]}>
                    {nr >= 0 && <Icon name="check" size={16} color={colors.bgDeep} />}
                  </View>
                </Pressable>
                {nr >= 0 && r && <View pointerEvents={lagrer || feil ? 'none' : 'auto'}>{volum(r)}</View>}
              </View>
            </View>;
          })}
          {medlemmer.length > 1 && <Button title="Del opp sonen" variant="ghost" disabled={last}
            onPress={() => void bruk(true)} />}
        </ScrollView>
        {flyttes.length > 0 && <T color={colors.gold} size={14}>Flyttes fra en annen sone · {flyttes.map(navn).join(', ')}</T>}
        {feil ? <T accessibilityRole="alert" color={colors.danger}>{feil}</T> : null}
        <Pressable accessibilityRole="button" disabled={deaktivert}
          accessibilityState={{ disabled: deaktivert, busy: lagrer }}
          style={[s.bruk, deaktivert && { opacity: 0.5 }]} onPress={() => void bruk(false)}>
          <T weight="bold" color={colors.bgDeep}>{lagrer ? 'Oppdaterer …' : valgt.length < 2 ? 'Velg minst to rom' : 'Spill sammen · ' + valgt.length + ' rom'}</T>
        </Pressable>
      </View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  liste: { gap: 12, marginTop: 10, maxWidth: 720, alignSelf: 'center', width: '92%' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  fleks: { flex: 1 },
  trykk: { minHeight: 44 },
  mono: { fontFamily: fonts.mono },
  kort: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16, paddingVertical: 6 },
  valgt: { borderColor: colors.teal, backgroundColor: '#1E3333', borderWidth: 2, paddingHorizontal: 15, paddingVertical: 5 },
  aktiv: { borderColor: colors.teal + '55' },
  sone: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, minHeight: 44 },
  bilde: { width: 20, height: 20, backgroundColor: colors.bgDeep + '70', borderRadius: 5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  spill: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.text + '15' },
  steg: { width: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.text + '15' },
  skille: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.text + '38', paddingTop: 10, marginTop: 8 },
  bakgrunn: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: colors.bgDeep + '99' },
  ark: { backgroundColor: colors.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 40, gap: 12, width: '100%', maxWidth: 600, height: '88%', paddingTop: 9 },
  bruk: { backgroundColor: colors.text, borderRadius: 28, padding: 16, alignItems: 'center' },
  grep: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: colors.textFaint },
  alle: { backgroundColor: colors.surface3, borderRadius: 22, paddingHorizontal: 15, minHeight: 44, justifyContent: 'center' },
  cover: { width: 46, height: 46, borderRadius: 11, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  mini: { width: 68, height: 68, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  valg: { paddingVertical: 10, gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  ring: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.textFaint },
});
