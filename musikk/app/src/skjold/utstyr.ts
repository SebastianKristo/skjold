// Eldre fastvare mangler noen felt. Ukjent tilstand skal ikke vises som avslått.
export function utstyr(data: unknown) {
  const s = (data ?? {}) as Record<string, unknown>;
  const natt = typeof s.night === 'boolean' ? s.night : (s.night as { on?: unknown } | null)?.on;
  const navn = s.usb_pc_names ?? s.usb_names;
  return {
    rele: typeof s.speakers === 'boolean' && s.product === 's1' ? s.speakers : undefined,
    natt: typeof natt === 'boolean' ? natt : undefined,
    usb: s.usbsw === true && (s.usb_pc === 1 || s.usb_pc === 2) ? s.usb_pc : undefined,
    navnUsb: [0, 1].map(i => Array.isArray(navn) && typeof navn[i] === 'string' && navn[i].trim() ? navn[i].trim() as string : 'PC ' + (i + 1)),
  };
}

export type Tillegg = { id: string; navn: string; pa: boolean; modus?: string; styrke?: number };
export function tillegg(data: unknown): Tillegg[] {
  const liste = (data as { plugins?: unknown })?.plugins;
  if (!Array.isArray(liste)) throw new Error('Enheten mangler en liste over programtillegg.');
  return liste.filter(p => p?.src === 'skjold' && typeof p.id === 'string' && /^[a-z0-9_-]+$/i.test(p.id)
    && typeof p.name === 'string' && typeof p.enabled === 'boolean').map(p => ({
    id: p.id, navn: p.name, pa: p.enabled,
    ...(p.id === 'xtc' ? { modus: p.cfg?.mode === 'surround' ? 'surround' : 'stereo',
      styrke: typeof p.cfg?.surround === 'number' ? p.cfg.surround : 60 } : {}),
  }));
}

export type Kanal = { name: string; host: string; role: string; channel: 'L' | 'R' | 'both' };
export const roller = { L: 'Venstre', R: 'Høyre', C: 'Senter', Ls: 'Venstre bak', Rs: 'Høyre bak' };
export const oppsett = { '2.0': ['L','R'], '3.0': ['L','C','R'], '5.1': ['L','C','R','Ls','Rs'] } as const;
export type Format = keyof typeof oppsett;

export function kanaler(format: Format, gamle: Kanal[]): Kanal[] {
  return oppsett[format].map(role => gamle.find(k => k.role === role) ??
    { role, name: roller[role], host: '', channel: role === 'L' ? 'L' : role === 'R' ? 'R' : 'both' });
}

export function overlapper(liste: Kanal[]) {
  const vert = (k: Kanal) => k.host.toLowerCase().replace(/:8765$/, '');
  return liste.some((k, i) => liste.slice(0, i).some(a => vert(a) === vert(k) &&
    (a.channel === k.channel || a.channel === 'both' || k.channel === 'both')));
}
