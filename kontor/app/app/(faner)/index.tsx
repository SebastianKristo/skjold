import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../src/api';
import { FilRad, Kort, MalSide, NyKort, nyTekst, Seksjon, Side } from '../../src/komponenter';
import { deltMedMeg, maler, ny, nylige, status, åpne } from '../../src/kontor';
import { useHent, når } from '../../src/hooks';
import { Feil, GlassKnapp, Laster, T } from '../../src/ui';
import { colors } from '../../src/theme';
import { ETT_PROGRAM, HOVEDSLAG, VARIANT } from '../../src/variant';

/**
 * Hjem: «Ny», malene, Nylig og det andre har delt med deg. I Skjold Dokument, Regneark og Presentasjon bare malene
 * og filene til det programmet (som startvinduet i programmet på Mac og Windows).
 */
export default function Hjem() {
  const k = useHent(status);
  const m = useHent(() => maler(HOVEDSLAG));
  const n = useHent(nylige);
  const d = useHent(deltMedMeg);
  const [feil, setFeil] = useState('');
  const prøv = (fn: () => Promise<unknown>) => { setFeil(''); fn().catch((e: Error) => setFeil(e.message)); };
  const oppdater = () => { void k.last(); void n.last(); void d.last(); void m.last(); };
  const fornavn = (api.user?.name || api.user?.username || '').split(' ')[0];

  return (
    <Side høyre={<GlassKnapp ikon="pluss" etikett={nyTekst(HOVEDSLAG)} onPress={() => router.push({ pathname: '/ny', params: { slag: HOVEDSLAG } })} />}
      oppdater={<RefreshControl refreshing={false} onRefresh={oppdater} tintColor={colors.accent} />}>
      <T size={28} weight="bold" style={{ marginTop: 14, letterSpacing: -0.8 }}>{fornavn ? `Hei, ${fornavn}` : 'Hei'}</T>
      {k.data && !k.data.aktiv ? (
        <View style={{ marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: colors.accentSoft, gap: 6 }}>
          <T size={15} weight="semibold">Skjold Kontor er ikke satt opp på serveren</T>
          <T size={13.5} color={colors.dim}>Be den som har satt opp Skjold Drive om å koble til Skjold Kontor (Administrasjon → Skjold Kontor).</T>
        </View>
      ) : null}
      <Feil tekst={feil || k.feil} />
      <View style={{ marginTop: 18 }}><NyKort /></View>

      <Seksjon tittel="Maler" høyre={<T size={13} weight="semibold" color={colors.accent} onPress={() => router.push({ pathname: '/ny', params: { slag: HOVEDSLAG } })}>Flere maler ›</T>}>
        {m.data ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 8 }}>
            {m.data.map((mal) => <MalSide key={mal.id} mal={mal} onPress={() => prøv(() => ny(mal, '/'))} />)}
          </ScrollView>
        ) : <View style={{ height: 180 }}><Laster /></View>}
      </Seksjon>

      <Seksjon tittel="Nylig">
        {n.laster && !n.data ? <View style={{ height: 120 }}><Laster /></View> : (
          <Kort>
            {(n.data ?? []).slice(0, 12).map((f, i, a) => (
              <FilRad key={f.id} navn={f.name} under={f.owner ? `Delt av ${f.owner.name}` : f.path.split('/').slice(1, -1).join(' › ') || 'Min Drive'}
                høyre={når(f.apnet_at ?? f.mtime)} sist={i === a.length - 1} onPress={() => prøv(() => åpne(f))} />
            ))}
            {n.data && !n.data.length ? <T size={14} color={colors.dim} style={{ padding: 16 }}>{ETT_PROGRAM ? `${VARIANT.ord === 'Dokument' ? 'Dokumentene' : VARIANT.ord === 'Regneark' ? 'Regnearkene' : 'Presentasjonene'} du åpner, kommer her.` : 'Dokumentene du åpner, kommer her.'}</T> : null}
          </Kort>
        )}
      </Seksjon>

      {d.data?.length ? (
        <Seksjon tittel="Delt med meg">
          <Kort>
            {d.data.slice(0, 8).map((f, i, a) => (
              <FilRad key={f.id} navn={f.name} under={`${f.owner?.name ?? 'Noen'} delte dette`} høyre={når(f.shared_at)} sist={i === a.length - 1} onPress={() => prøv(() => åpne(f))} />
            ))}
          </Kort>
        </Seksjon>
      ) : null}
    </Side>
  );
}
