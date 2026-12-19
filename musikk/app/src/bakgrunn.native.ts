import * as TaskManager from 'expo-task-manager';
import * as Background from 'expo-background-task';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import { bakgrunnssynk, trengerBakgrunn, subscribeOffline } from './offline';

const navn = 'skjold-musikk-wifi-v1';

// Registreres ved innlasting av JS, også når operativsystemet starter uten en skjerm.
TaskManager.defineTask(navn, async ({ error }) => {
  const { Success, Failed } = Background.BackgroundTaskResult;
  if (error) return Failed;
  const avbrudd = new AbortController();
  const stopp = () => avbrudd.abort();
  const frist = setTimeout(stopp, 4 * 60_000);
  const utloper = Platform.OS === 'ios' ? Background.addExpirationListener(stopp) : undefined;
  try {
    await bakgrunnssynk(avbrudd.signal);
    return Success;
  } catch {
    return Failed;
  } finally {
    clearTimeout(frist);
    utloper?.remove();
  }
});

let plan = Promise.resolve();
export function planleggBakgrunn() {
  let forrige: boolean | undefined;
  const sjekk = () => {
    if (AppState.currentState !== 'active') return;
    const aktiv = trengerBakgrunn();
    if (forrige === aktiv) return;
    forrige = aktiv;
    plan = plan.then(async () => {
      if (aktiv !== trengerBakgrunn()) return;
      const finnes = await TaskManager.isTaskRegisteredAsync(navn);
      if (aktiv) {
        if (await Background.getStatusAsync() !== Background.BackgroundTaskStatus.Available) {
          forrige = undefined;
          return;
        }
        await api.bakgrunnstilgang(true);
        if (!finnes) {
          try { await Background.registerTaskAsync(navn, { minimumInterval: 30 }); }
          catch (feil) { await api.bakgrunnstilgang(false); throw feil; }
        }
      } else if (finnes) {
        await Background.unregisterTaskAsync(navn);
        await api.bakgrunnstilgang(false);
      }
    }).catch(() => { forrige = undefined; });
  };
  const fjern = subscribeOffline(sjekk);
  const app = AppState.addEventListener('change', sjekk);
  sjekk();
  return () => { fjern(); app.remove(); };
}
