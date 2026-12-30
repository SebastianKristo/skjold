import { lagStil, useFarger } from '../src/tema';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { BlurView } from 'expo-blur';
import { api } from '../src/api';
import { Icon } from '../src/components/Icon';
import { T } from '../src/components/ui';
import { success, warn } from '../src/haptics';
import { tryggHytteAdresse } from '../src/hytteAdresse';

// Åpnes når du skanner QR-koden på innloggingssiden i nettleseren med mobilkameraet (skjoldklang://qr-login).
// Du godkjenner her, og nettleseren blir logget inn som deg.

export default function QrLoginScreen() {
  const s = useStil();
  const colors = useFarger();
  const { server = '', id = '', k = '', app = '' } = useLocalSearchParams<{ server?: string; id?: string; k?: string; app?: string }>();
  // Hytte (backup) bruker samme QR-innlogging: Hytte sjekker innloggingen din mot Skjold Musikk (må være admin).
  const hytte = app === 'hytte';
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  const [error, setError] = useState('');
  const host = server.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'nettleseren';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const approve = async () => {
    setState('busy');
    try {
      if (hytte) {
        // Tokenet sendes bare til Hytte på hjemmenettet eller Tailscale (lenken kan komme fra en hvilken som helst side).
        const trygg = tryggHytteAdresse(server, api.serverUrl);
        if (!trygg) throw new Error(`${host} er ikke på hjemmenettet eller Tailscale. Av sikkerhetshensyn sender appen ikke innloggingen dit.`);
        const r = await fetch(`${trygg}/api/qr/${encodeURIComponent(id)}/approve`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ k, token: api.token }),
        }).catch(() => { throw new Error(`Fikk ikke kontakt med Hytte på ${host}. Er telefonen på samme nett eller Tailscale?`); });
        if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Hytte svarte ${r.status}`);
      } else {
        await api.qrApprove(id, k);
      }
      success();
      setState('done');
      setTimeout(close, 1400);
    } catch (e) {
      warn();
      setError((e as Error).message);
      setState('error');
    }
  };
  return (
    <View style={s.root}>
      <BlurView intensity={60} tint={colors.lys ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
      <View style={s.card}>
        <View style={s.icon}><Icon name={state === 'done' ? 'check' : hytte ? 'server' : 'globe'} size={30} color={colors.bgDeep} /></View>
        <T weight="extrabold" size={22} style={{ textAlign: 'center', marginTop: 16 }}>
          {state === 'done' ? 'Logget inn' : hytte ? 'Logge inn i Hytte?' : 'Logge inn i nettleseren?'}
        </T>
        <T size={15} color={colors.textDim} style={{ textAlign: 'center', marginTop: 6, lineHeight: 21 }}>
          {state === 'done'
            ? hytte ? `Hytte på ${host} er nå logget inn.` : `Nettleseren på ${host} er nå logget inn som ${api.user?.displayName ?? api.user?.username ?? 'deg'}.`
            : state === 'error'
              ? error
              : hytte
                ? `Hytte (backup) på ${host} blir logget inn med Skjold Musikk-kontoen din. Godkjenn bare hvis det er du som står ved den skjermen.`
                : `${host} blir logget inn som ${api.user?.displayName ?? api.user?.username ?? 'deg'}. Godkjenn bare hvis det er du som står ved den skjermen.`}
        </T>
        {state === 'done' ? null : (
          <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 22 }}>
            {state !== 'error' ? (
              <Pressable onPress={approve} disabled={state === 'busy' || !id || !k} style={[s.btn, s.primary, state === 'busy' && { opacity: 0.6 }]} accessibilityRole="button">
                <T weight="bold" size={16} color={colors.bgDeep}>{state === 'busy' ? 'Logger inn …' : 'Logg inn'}</T>
              </Pressable>
            ) : null}
            <Pressable onPress={close} style={s.btn} accessibilityRole="button">
              <T weight="bold" size={16}>{state === 'error' ? 'Lukk' : 'Avbryt'}</T>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { width: '100%', maxWidth: 380, alignItems: 'center', padding: 24, borderRadius: 28, backgroundColor: colors.surface + 'EB' },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  btn: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: `rgba(${colors.blekk},0.12)` },
  primary: { backgroundColor: '#fff' },
}));
