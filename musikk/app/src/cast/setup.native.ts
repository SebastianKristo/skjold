import { Platform } from 'react-native';
import { CastContext } from 'react-native-google-cast';
import { player } from '../player';
import { isChromecast } from './remote';
import { CHROMECAST } from './chromecast';

/**
 * Når du velger en Chromecast i Cast-dialogen, flyttes køen dit (som Skjold Cast). Kobler du fra,
 * fortsetter musikken på telefonen der den var.
 */
export function setupChromecast() {
  if (!CHROMECAST) return;
  const sm = CastContext.getSessionManager();
  const start = async (s: { getCastDevice(): Promise<{ deviceId: string; friendlyName?: string; modelName?: string } | null> }) => {
    const d = await s.getCastDevice().catch(() => null);
    const id = `cast:${d?.deviceId ?? 'chromecast'}`;
    if (player.state.output?.id === id) return;
    void player.setOutput({ id, name: d?.friendlyName ?? 'Chromecast', kind: 'chromecast', model: d?.modelName, connected: true, playing: false });
  };
  sm.onSessionStarted((s) => void start(s));
  // iPhone/iPad: ikke koble til automatisk ved oppstart (det var der appen krasjet); trykk Cast for å koble til.
  if (Platform.OS === 'android') sm.onSessionResumed((s) => void start(s));
  else sm.onSessionResumed(() => void CastContext.getSessionManager().endCurrentSession(false).catch(() => undefined));
  sm.onSessionEnded(() => {
    if (player.state.output && isChromecast(player.state.output.id)) void player.setOutput(null);
  });
}
