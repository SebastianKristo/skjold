import { useEffect, useState } from 'react';
import { api } from './api';
import { useQuery } from './hooks';

// Oppdatering av serveren fra appen (scripts/klang-update.sh i CT 104 gjør jobben). Brukt av
// Innstillinger → Server og siden «Oppdateringer».

export const UPDATE_LABEL: Record<string, string> = {
  checking: 'Ser etter oppdateringer …',
  updating: 'Henter den nye versjonen fra GitHub …',
  building: 'Bygger og starter serveren på nytt (et par minutter) …',
  done: 'Oppdatert',
  failed: 'Oppdateringen feilet',
};

export function useServerUpdate(enabled = true) {
  const q = useQuery(() => (enabled ? api.serverUpdate() : Promise.resolve(null)), [enabled]);
  const [busy, setBusy] = useState<'check' | 'update' | null>(null);
  const [restarting, setRestarting] = useState(false);
  const d = q.data;
  const st = d?.status;
  const working = busy !== null || Boolean(d?.pending) || st?.state === 'checking' || st?.state === 'updating' || st?.state === 'building';

  // Følg med mens den jobber; under byggingen starter serveren på nytt og svarer ikke en stund.
  useEffect(() => {
    if (!working && !restarting) return;
    const iv = setInterval(async () => {
      const h = await api.health();
      if (!h) return setRestarting(true);
      if (restarting) setRestarting(false);
      q.reload();
    }, 2500);
    return () => clearInterval(iv);
  }, [working, restarting]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (busy && st && st.state !== 'checking' && !d?.pending && (busy === 'check' || st.state !== 'updating')) setBusy(null);
  }, [st?.state, d?.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (action: 'check' | 'update') => {
    setBusy(action);
    try {
      await api.requestServerUpdate(action);
      q.reload();
    } catch {
      setBusy(null);
    }
  };
  return { q, d, st, busy, working, restarting, run };
}

/** En commit-linje som punkter: «A; B, og C» blir tre punkter (meldingene våre lister ofte flere endringer). */
export function changeItems(subject: string): string[] {
  const parts = subject.split(/;\s+/).map((x) => x.trim()).filter(Boolean);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1));
}
