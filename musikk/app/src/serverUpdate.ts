import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { toast } from './toast';
import { useQuery } from './hooks';
import type { ServerUpdate } from './types';

// Oppdatering av serveren fra appen. Brukt av Innstillinger → Server og siden «Oppdateringer».
// I Docker gjør Skjold Oppdaterer jobben (henter det nyeste imaget og bytter ut containeren); i CT 104 på Proxmox
// gjør scripts/klang-update.sh det (git pull og docker compose up --build).

export const UPDATE_LABEL: Record<string, string> = {
  checking: 'Ser etter oppdateringer …',
  updating: 'Henter den nye versjonen fra GitHub …',
  building: 'Bygger og starter serveren på nytt (et par minutter) …',
  done: 'Oppdatert',
  failed: 'Oppdateringen feilet',
};

/** Det samme i Docker (Skjold Oppdaterer), der det ikke bygges noe, men containeren byttes ut. */
export const UPDATE_LABEL_DOCKER: Record<string, string> = {
  ...UPDATE_LABEL,
  updating: 'Henter det nyeste imaget …',
  building: 'Bytter ut containeren og starter på nytt …',
};

export const updateLabel = (d: ServerUpdate | null | undefined, state: string) =>
  (d?.mode === 'docker' ? UPDATE_LABEL_DOCKER : UPDATE_LABEL)[state];

/** «Ny versjon klar» i Docker (der vi ikke vet hvor mange commits det er), ellers antallet. */
export function newText(d: ServerUpdate | null | undefined, behind: number) {
  if (d?.mode === 'docker') return 'Ny versjon klar';
  return `${behind} ${behind === 1 ? 'ny oppdatering' : 'nye oppdateringer'}`;
}

export function useServerUpdate(enabled = true) {
  const q = useQuery(() => (enabled ? api.serverUpdate() : Promise.resolve(null)), [enabled]);
  const [busy, setBusy] = useState<'check' | 'update' | null>(null);
  const [restarting, setRestarting] = useState(false);
  const d = q.data;
  const st = d?.status;
  const working = busy !== null || Boolean(d?.pending) || st?.state === 'checking' || st?.state === 'updating' || st?.state === 'building';

  // Følg med mens den jobber; under byggingen (eller byttet av container) starter serveren på nytt og svarer ikke en
  // stund. Når den svarer igjen, kobler vi til på nytt. På web lastes siden på nytt, så den nye web-appen blir med.
  const sawRestart = useRef(false);
  useEffect(() => {
    if (!working && !restarting) return;
    const iv = setInterval(async () => {
      const h = await api.health();
      if (!h) {
        sawRestart.current = true;
        return setRestarting(true);
      }
      if (restarting) setRestarting(false);
      q.reload();
    }, 2500);
    return () => clearInterval(iv);
  }, [working, restarting]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sawRestart.current || restarting || working || Platform.OS !== 'web') return;
    sawRestart.current = false;
    const t = setTimeout(() => (globalThis as { location?: { reload(): void } }).location?.reload(), 1500);
    return () => clearTimeout(t);
  }, [restarting, working]);

  useEffect(() => {
    if (busy && st && st.state !== 'checking' && !d?.pending && (busy === 'check' || st.state !== 'updating')) setBusy(null);
  }, [st?.state, d?.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (action: 'check' | 'update') => {
    setBusy(action);
    try {
      await api.requestServerUpdate(action);
      q.reload();
    } catch (e) {
      setBusy(null);
      toast((e as Error).message);
    }
  };
  return { q, d, st, busy, working, restarting, run };
}

/** En commit-linje som punkter: «A; B, og C» blir tre punkter (meldingene våre lister ofte flere endringer). */
export function changeItems(subject: string): string[] {
  const parts = subject.split(/;\s+/).map((x) => x.trim()).filter(Boolean);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1));
}
