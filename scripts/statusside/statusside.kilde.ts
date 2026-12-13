/**
 * Skjold-statussiden: en pen side i stedet for rå JSON når en nettleser treffer en tjeneste som bytter server,
 * oppdaterer, har vedlikehold eller ikke svarer. API-kall og apper får fortsatt JSON.
 *
 * Denne fila er LAGET av scripts/statusside/lag-statusside.mjs. Ikke endre kopien; endre malen og kjør skriptet.
 * Se docs/statusside.md.
 */

export type StatusVariant = 'bytter' | 'oppdaterer' | 'vedlikehold' | 'nede';

export interface StatusValg {
  /** Tjenesten: musikk, media, bilder, drive, kontor, skriv, notat, glimt, stack, backup eller lab. */
  tjeneste: string;
  variant: StatusVariant;
  /** Navnet som vises, f.eks. «Skjold Musikk». Standard: fra tjenesten. */
  navn?: string;
  tittel?: string;
  tekst?: string;
  /** Sekunder før siden sjekker igjen (dobles litt for hvert forsøk, maks 60). */
  sekunder?: number;
  /** Adresse siden sjekker (same origin). Standard: siden selv. */
  helse?: string;
  /** Vedlikehold: når det er ferdig (ISO-tid eller millisekunder), gir nedtelling. */
  slutt?: string | number | Date;
  /** Referanse som vises nederst og står i loggen. Standard: ny tilfeldig. */
  ref?: string;
}

const MAL = __MAL__;

const NAVN: Record<string, string> = {
  musikk: 'Skjold Musikk', media: 'Skjold Media', bilder: 'Skjold Bilder', drive: 'Skjold Drive', kontor: 'Skjold Kontor',
  skriv: 'Skjold Skriv', notat: 'Skjold Notat', glimt: 'Skjold Glimt', stack: 'Skjold Stack', backup: 'Skjold Backup', lab: 'Skjoldlab',
};

const s = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IKON: Record<string, string> = {
  musikk: s('<path d="M9 17V6l10-2.2v11"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="16.5" cy="14.8" r="2.5"/>'),
  media: s('<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10.2 9.4v5.2l4.4-2.6z" fill="currentColor"/>'),
  bilder: s('<rect x="3" y="4" width="18" height="16" rx="3.5"/><circle cx="9" cy="10" r="1.7"/><path d="M4.5 17.5l4.7-4.4 3.6 3.2 2.8-2.4 4 3.6"/>'),
  drive: s('<rect x="7" y="4" width="13" height="10.5" rx="2.6"/><path d="M4 8.5v8.2A2.8 2.8 0 0 0 6.8 19.5H16"/>'),
  kontor: s('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
  skriv: s('<path d="M4 20h5L19.5 9.5a2.5 2.5 0 0 0-3.5-3.5L5.5 16.5z"/><path d="M14.5 7.5l2 2"/>'),
  notat: s('<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  glimt: s('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>'),
  stack: s('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  backup: s('<path d="M12 4a8 8 0 1 1-6.9 4"/><path d="M4 4.5l1.2 3.7 3.7-1"/><rect x="9" y="10" width="6" height="5.5" rx="1.4"/>'),
  lab: s('<path d="M9.5 3h5M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>'),
};
const SKJOLD = s('<path d="M6 4v7M10 4v11M14 4v15M18 4v11"/>');

const STANDARD: Record<StatusVariant, { merkelapp: string; tittel: string; tekst: string; sekunder: number; farge: string }> = {
  bytter: { merkelapp: 'Bytter server', tittel: 'Bytter server', tekst: '{navn} flyttes over til en annen server akkurat nå. Det tar vanligvis bare noen sekunder, og siden kommer tilbake av seg selv.', sekunder: 5, farge: '#D9A441' },
  oppdaterer: { merkelapp: 'Oppdaterer', tittel: 'Oppdaterer', tekst: '{navn} starter en ny versjon. Det tar som regel under et minutt. Siden lastes inn igjen når den er klar.', sekunder: 8, farge: '#F0C46A' },
  vedlikehold: { merkelapp: 'Vedlikehold', tittel: 'Vedlikehold', tekst: '{navn} er tatt ned for vedlikehold. Vi er tilbake så snart det er gjort.', sekunder: 30, farge: '#8B90F0' },
  nede: { merkelapp: 'Svarer ikke', tittel: 'Svarer ikke', tekst: '{navn} svarer ikke akkurat nå. Vi prøver igjen automatisk, så du trenger ikke gjøre noe.', sekunder: 15, farge: '#E5675A' },
};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** En kort referanse uten interne detaljer, f.eks. «MUS-7F3A2C». */
export function lagRef(tjeneste = 'skjold'): string {
  const tall = Math.floor(Math.random() * 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  return `${tjeneste.slice(0, 3).toUpperCase()}-${tall}`;
}

/** Hele statussiden som HTML. */
export function statusside(v: StatusValg): string {
  const std = STANDARD[v.variant] ?? STANDARD.nede;
  const navn = v.navn ?? NAVN[v.tjeneste] ?? 'Skjold';
  const sekunder = Math.max(2, Math.round(v.sekunder ?? std.sekunder));
  const ref = v.ref ?? lagRef(v.tjeneste);
  const nå = new Date();
  const slutt = v.slutt == null ? null : new Date(v.slutt);
  const sluttOk = slutt && !Number.isNaN(slutt.getTime()) && slutt.getTime() > nå.getTime();
  const cfg = JSON.stringify({ sekunder, helse: v.helse ?? null, tid: nå.toISOString(), slutt: sluttOk ? slutt.toISOString() : null }).replace(/</g, '\\u003c');
  const felt: Record<string, string> = {
    navn: esc(navn),
    tittel: esc(v.tittel ?? std.tittel),
    tekst: esc((v.tekst ?? std.tekst).replace('{navn}', navn)),
    merkelapp: esc(std.merkelapp),
    farge: std.farge,
    ikon: IKON[v.tjeneste] ?? SKJOLD,
    sekunder: String(sekunder),
    ref: esc(ref),
    tid: esc(`${nå.toISOString().slice(0, 19).replace('T', ' ')} UTC`),
    nedtelling: sluttOk ? '<p class="nedtelling">Ferdig om ca. <span id="ned" class="mono">…</span></p>' : '',
    cfg,
  };
  return MAL.replace(/\{\{(\w+)\}\}/g, (_m: string, k: string) => felt[k] ?? '');
}

/** Minste del av en forespørsel vi trenger (passer node:http, Fastify og Express). */
export interface StatusForespørsel { method?: string; url?: string; headers: Record<string, string | string[] | undefined> }
/** Minste del av et svar vi trenger (node:http ServerResponse). */
export interface StatusSvar { headersSent?: boolean; writeHead(kode: number, hoder: Record<string, string>): unknown; end(data?: string): unknown }

/**
 * Sann når forespørselen er en vanlig sidevisning i en nettleser: GET/HEAD, Accept med text/html,
 * ikke fetch fra en app (Sec-Fetch-Mode annet enn navigate) og ikke /api/ eller /rest/.
 */
export function vilHaHtml(req: StatusForespørsel): boolean {
  const metode = (req.method ?? 'GET').toUpperCase();
  if (metode !== 'GET' && metode !== 'HEAD') return false;
  const accept = String(req.headers.accept ?? '');
  if (!accept.includes('text/html')) return false;
  const modus = req.headers['sec-fetch-mode'];
  if (modus && modus !== 'navigate' && modus !== 'nested-navigate') return false;
  const sti = String(req.url ?? '/');
  return !/^\/(api|rest|v1|dav|webdav)(\/|$|\?)/.test(sti);
}

/**
 * Svarer med statussiden til nettlesere og med JSON til alle andre. `json` er det API-et svarte før.
 * Setter alltid Retry-After. Ekstra hoder (f.eks. x-skjold-node) legges på begge.
 */
export function svarStatus(req: StatusForespørsel, res: StatusSvar, kode: number, valg: StatusValg, json: unknown, hoder: Record<string, string> = {}): void {
  const std = STANDARD[valg.variant] ?? STANDARD.nede;
  const retry = String(Math.max(2, Math.round(valg.sekunder ?? std.sekunder)));
  if (vilHaHtml(req)) {
    const html = statusside(valg);
    res.writeHead(kode, { ...hoder, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': retry, 'x-robots-tag': 'noindex' });
    res.end((req.method ?? 'GET').toUpperCase() === 'HEAD' ? undefined : html);
    return;
  }
  res.writeHead(kode, { ...hoder, 'content-type': 'application/json; charset=utf-8', 'retry-after': retry });
  res.end(JSON.stringify(json));
}
