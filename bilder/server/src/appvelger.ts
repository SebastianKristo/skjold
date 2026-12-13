/**
 * Appvelgeren («Skjold-tjenestene», rutenettknappen øverst til høyre): listen over Skjold-tjenestene, med lenker rett
 * til hver tjeneste.
 *
 * Lenkene kommer fra Skjold Cloud. GET {cloud}/api/cloud/servers/<id>/naboer (Basic server_id:server_secret) gir de
 * andre serverne på samme konto, med {server_id, kind, navn, urls: {remote, local[], tailscale?}}.
 *
 * - En tjeneste får den offentlige adressen (urls.remote), ellers den første lokale adressen, ellers null (nedtonet).
 * - Cloud går til {cloud}/konto/?side=cloud, Konto til {cloud}/konto/.
 * - Kontor åpnes i Drive: {drive}/kontor/ny.
 * - Kalender: Skjold Kalender (skjold-kalender), ellers {lab}/kalender/ på Lab-serveren (når Kalender ikke er meldt for seg).
 * - Huske: Skjold Huske (skjold-huske), ellers {lab}/huske/ på Lab-serveren.
 * - Tjenesten man står i, har her: true og url «/».
 *
 * Den samme modulen ligger i flere servere (Drive, Bilder, Musikk, Media). Hold dem like.
 */

export type AppId = 'musikk' | 'media' | 'bilder' | 'drive' | 'kontor' | 'skriv' | 'notat' | 'glimt' | 'torden' | 'stack' | 'backup' | 'lab' | 'kalender' | 'huske' | 'cloud' | 'konto';

export interface AppInfo {
  id: AppId;
  name: string;
  description: string;
  color: string;
  /** Typen i Skjold Cloud (naboer), hvis tjenesten er en egen server. */
  kind?: string;
}

/** Skjold-familien i appvelgeren. Fargene er de samme som på produktsidene. */
export const SKJOLD_APPER: readonly AppInfo[] = [
  { id: 'musikk', name: 'Musikk', description: 'Biblioteket og podkastene', color: '#d9a441', kind: 'skjold-musikk' },
  { id: 'media', name: 'Media', description: 'Filmer og serier', color: '#b04a9a', kind: 'skjold-media' },
  { id: 'bilder', name: 'Bilder', description: 'Bilder og video', color: '#e0705a', kind: 'skjold-bilder' },
  { id: 'drive', name: 'Drive', description: 'Filene dine', color: '#e0705a', kind: 'skjold-drive' },
  { id: 'kontor', name: 'Kontor', description: 'Dokument, regneark og presentasjon', color: '#5b8cff', kind: 'skjold-kontor' },
  { id: 'skriv', name: 'Skriv', description: 'Rapporter i LaTeX', color: '#7a8cff', kind: 'skjold-skriv' },
  { id: 'notat', name: 'Notat', description: 'Notater og databaser', color: '#5fb3a1', kind: 'skjold-notat' },
  { id: 'glimt', name: 'Glimt', description: 'KI-chat med dine egne modeller', color: '#e3b04b', kind: 'skjold-glimt' },
  { id: 'torden', name: 'Torden', description: 'Været for stedene dine', color: '#7aa7e0', kind: 'skjold-torden' },
  { id: 'stack', name: 'Stack', description: 'Dashbordet for homelabben', color: '#e8c46a', kind: 'skjold-stack' },
  { id: 'backup', name: 'Backup', description: 'Versjonerte backuper', color: '#2f9e6e', kind: 'skjold-backup' },
  { id: 'lab', name: 'Lab', description: 'Homelaben din', color: '#7fb069', kind: 'skjold-lab' },
  { id: 'kalender', name: 'Kalender', description: 'Avtalene dine', color: '#e0705a', kind: 'skjold-kalender' },
  { id: 'huske', name: 'Huske', description: 'Påminnelser og huskelister', color: '#d9a441', kind: 'skjold-huske' },
  { id: 'cloud', name: 'Cloud', description: 'Serverne og Skjold-adressene', color: '#f0c46a' },
  { id: 'konto', name: 'Konto', description: 'Skjold-kontoen din', color: '#8b8b86' },
];

export interface Nabo {
  server_id?: string;
  kind?: string;
  navn?: string;
  produkt?: string;
  urls?: { remote?: string | null; local?: string[]; tailscale?: string[] | string | null };
}

export interface AppvelgerApp extends AppInfo {
  url: string | null;
  her?: true;
}

export interface AppvelgerSvar {
  cloud_url: string | null;
  apps: AppvelgerApp[];
}

/** Koblingen til Skjold Cloud: adressen, server_id og server_secret. Null når serveren ikke er koblet. */
export interface SkyKobling {
  url: string;
  server_id: string;
  server_secret: string;
}

export interface AppvelgerValg {
  /** Tjenesten denne serveren er. */
  her: AppId;
  kobling: () => SkyKobling | null | undefined | Promise<SkyKobling | null | undefined>;
  fetch?: typeof fetch;
  /** Hvor lenge naboene huskes (standard 5 minutter; 1 minutt når Skjold Cloud ikke svarte). */
  ttlMs?: number;
  /** Adresser som går foran naboene (f.eks. adressen administratoren har lagt inn). null = ingen overstyring. */
  overstyr?: () => Partial<Record<AppId, string | null | undefined>>;
}

const trim = (s: unknown) => (typeof s === 'string' ? s.trim().replace(/\/+$/, '') : '');
const gyldig = (s: string) => /^https?:\/\/[^\s/?#]+/i.test(s);

/** Adressen til en nabo: den offentlige (remote), ellers den første lokale, ellers null. */
export function naboAdresse(n: Nabo): string | null {
  const r = trim(n.urls?.remote);
  if (gyldig(r)) return r;
  for (const l of n.urls?.local ?? []) {
    const t = trim(l);
    if (gyldig(t)) return t;
  }
  return null;
}

/** Den beste adressen for en type: en nabo med offentlig adresse går foran en med bare lokal adresse. */
export function adresseFor(naboer: Nabo[], kind: string): string | null {
  const like = naboer.filter((n) => n.kind === kind);
  const medRemote = like.find((n) => gyldig(trim(n.urls?.remote)));
  for (const n of medRemote ? [medRemote, ...like] : like) {
    const a = naboAdresse(n);
    if (a) return a;
  }
  return null;
}

/** Lager listen ut fra naboene. Ren funksjon (brukes av testene). */
export function byggListe(her: AppId, cloudUrl: string | null, naboer: Nabo[], overstyr: Partial<Record<AppId, string | null | undefined>> = {}): AppvelgerSvar {
  const cloud = cloudUrl ? trim(cloudUrl) : null;
  const adresse = (a: AppInfo): string | null => {
    if (a.id === her) return '/';
    const o = trim(overstyr[a.id]);
    if (o) return o;
    if (a.id === 'cloud') return cloud ? `${cloud}/konto/?side=cloud` : null;
    if (a.id === 'konto') return cloud ? `${cloud}/konto/` : null;
    if (a.id === 'kontor') {
      // Kontor åpnes gjennom Drive (startvinduet for Dokument, Regneark og Presentasjon).
      const drive = her === 'drive' ? '' : adresseFor(naboer, 'skjold-drive');
      return drive === null ? null : `${drive}/kontor/ny`;
    }
    if (a.id === 'kalender') {
      // Skjold Kalender melder seg som egen server med /kalender/ i adressen. Er den slått av, ligger Kalender
      // fortsatt på Lab-serveren.
      const kalender = adresseFor(naboer, 'skjold-kalender');
      if (kalender) return kalender;
      const lab = adresseFor(naboer, 'skjold-lab');
      return lab === null ? null : `${lab}/kalender/`;
    }
    if (a.id === 'huske') {
      // Skjold Huske ligger på Lab-serveren (/huske/), med mindre den melder seg som egen server.
      const huske = adresseFor(naboer, 'skjold-huske');
      if (huske) return huske;
      const lab = adresseFor(naboer, 'skjold-lab');
      return lab === null ? null : `${lab}/huske/`;
    }
    return a.kind ? adresseFor(naboer, a.kind) : null;
  };
  return {
    cloud_url: cloud,
    apps: SKJOLD_APPER.map((a) => ({ ...a, url: adresse(a), ...(a.id === her ? { her: true as const } : {}) })),
  };
}

/** Appvelgeren for én server: henter naboene fra Skjold Cloud (med hurtigbuffer) og lager listen. */
export function lagAppvelger(valg: AppvelgerValg) {
  const ttl = valg.ttlMs ?? 5 * 60_000;
  let buffer: { at: number; nøkkel: string; naboer: Nabo[]; ok: boolean } | null = null;

  async function naboer(k: SkyKobling): Promise<Nabo[]> {
    const base = trim(k.url);
    const nøkkel = `${base} ${k.server_id}`;
    if (buffer && buffer.nøkkel === nøkkel && Date.now() - buffer.at < (buffer.ok ? ttl : Math.min(ttl, 60_000))) return buffer.naboer;
    let liste: Nabo[] = [];
    let ok = false;
    try {
      const r = await (valg.fetch ?? fetch)(`${base}/api/cloud/servers/${encodeURIComponent(k.server_id)}/naboer`, {
        headers: { authorization: `Basic ${Buffer.from(`${k.server_id}:${k.server_secret}`).toString('base64')}`, accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      if (r.ok) {
        const j = (await r.json()) as { servers?: Nabo[] } | Nabo[] | null;
        liste = (Array.isArray(j) ? j : Array.isArray(j?.servers) ? j.servers : []).filter((n) => n && typeof n === 'object' && n.server_id !== k.server_id);
        ok = true;
      }
    } catch {
      /* Skjold Cloud svarer ikke: flisene uten adresse blir nedtonet */
    }
    buffer = { at: Date.now(), nøkkel, naboer: liste, ok };
    return liste;
  }

  return {
    async liste(): Promise<AppvelgerSvar> {
      const k = await valg.kobling();
      const koblet = k?.url && k.server_id && k.server_secret ? k : null;
      return byggListe(valg.her, koblet ? koblet.url : null, koblet ? await naboer(koblet) : [], valg.overstyr?.() ?? {});
    },
    tøm() {
      buffer = null;
    },
  };
}
