interface Punkt { latitude: number; longitude: number; accuracy: number | null }
interface Kilde {
  tjenester: () => Promise<boolean>;
  tilgang: () => Promise<{ granted: boolean }>;
  hent: () => Promise<{ coords: Punkt }>;
}

export function kartutsnitt({ latitude, longitude, accuracy }: Punkt) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  // Gi omtrentlig posisjon større plass enn et presist GPS-treff.
  const latitudeDelta = Math.max(0.008, Math.min(2, 4 * (accuracy && Number.isFinite(accuracy) ? accuracy : 0) / 111320));
  const longitudeDelta = latitudeDelta / Math.max(0.1, Math.cos(latitude * Math.PI / 180));
  return { latitude, longitude, latitudeDelta, longitudeDelta };
}

export async function finnMeg(kilde: Kilde, vent = 15000) {
  let tid: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!await kilde.tjenester()) return 'av' as const;
    if (!(await kilde.tilgang()).granted) return 'nektet' as const;
    const svar = await Promise.race([
      kilde.hent(),
      new Promise<null>(resolve => { tid = setTimeout(() => resolve(null), vent); }),
    ]);
    return svar && kartutsnitt(svar.coords);
  } catch {
    return null;
  } finally { clearTimeout(tid); }
}
