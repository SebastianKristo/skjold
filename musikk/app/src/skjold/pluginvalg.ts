export type Felt = { navn?: string; type?: string; min?: number; max?: number; valg?: string[] };
export type Plugin = { id: string; navn: string; enabled?: boolean; settings?: Record<string, Felt>; settingsValues?: Record<string, unknown> };

export function felter(p: Plugin) {
  return Object.entries(p.settings ?? {}).filter(([k, f]) =>
    !['_enabled', '__proto__', 'constructor', 'prototype'].includes(k) && f &&
    ['string', 'number', 'select', 'boolean', 'time'].includes(f.type ?? 'string'));
}

export function verdier(p: Plugin, data: unknown, fraFil = false) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Ugyldige innstillinger.');
  const d = data as Record<string, unknown>;
  const svar: Record<string, unknown> = {};
  for (const [k, f] of felter(p)) {
    if (!Object.hasOwn(d, k)) continue;
    let v = d[k];
    if (f.type === 'number' && !fraFil && typeof v === 'string' && v.trim()) v = Number(v.replace(',', '.'));
    const ok = f.type === 'number' ? typeof v === 'number' && Number.isFinite(v) && v >= (f.min ?? -Infinity) && v <= (f.max ?? Infinity)
      : f.type === 'boolean' ? typeof v === 'boolean'
      : typeof v === 'string' && v.length <= 2048 && (f.type !== 'select' || f.valg?.includes(v)) &&
        (f.type !== 'time' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
    if (!ok) throw Error('Sjekk verdien for ' + (f.navn || k) + '.');
    svar[k] = v;
  }
  if (!Object.keys(svar).length) throw Error('Fant ingen innstillinger for dette tillegget.');
  return svar;
}

export function importer(p: Plugin, fil: string) {
  const d = JSON.parse(fil);
  if (d?.id !== p.id) throw Error('Filen må inneholde ID-en til dette tillegget.');
  return verdier(p, d.settingsValues ?? d.settings, true);
}
