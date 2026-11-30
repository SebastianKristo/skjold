// Klient for Skjold Oppdaterer (containeren skjold-oppdaterer, install/oppdaterer/ i skjold-repoet).
// Med den kan serveren oppdatere seg selv i Docker (Unraid, Portainer, Compose) uten Docker-socketen.
// Oppdatereren kjenner oss igjen på IP-adressen («meg»), og lar oss bare oppdatere vår egen container.

/** Det oppdatereren svarer på GET /status/:container. */
export interface OppdatererStatus {
  container: string;
  image: string;
  naa: { digest: string | null; id: string; opprettet: string | null; revisjon: string | null; versjon: string | null };
  nyeste: { digest: string | null } | null;
  oppdateringTilgjengelig: boolean;
  sistSjekket: string;
  sjekkFeil: string | null;
  jobb: {
    tilstand: 'henter' | 'lager' | 'bytter' | 'starter' | 'ferdig' | 'feilet' | 'rullet-tilbake';
    startet: string;
    ferdig: string | null;
    feil: string | null;
    melding: string | null;
  } | null;
}

export class OppdatererFeil extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface OppdatererValg {
  /** Standard http://skjold-oppdaterer:8099. Tom streng slår den av. */
  url: string;
  /** SKJOLD_OPPDATERER_NOKKEL, hvis den er satt i oppdatereren (trengs bare uten felles Docker-nettverk). */
  nokkel?: string;
  /** Navnet på vår container. Standard «meg»: oppdatereren finner oss på IP-adressen. */
  container?: string;
  fetch?: typeof fetch;
  tidsavbrudd?: number;
}

export function oppdatererKlient(v: OppdatererValg) {
  const f = v.fetch ?? fetch;
  const base = v.url.replace(/\/+$/, '');
  const c = encodeURIComponent(v.container || 'meg');
  // Svarte den ikke sist, prøver vi ikke igjen på et minutt (så siden ikke venter hver gang).
  let borteTil = 0;

  const kall = async (metode: string, sti: string): Promise<Response | null> => {
    if (!base || Date.now() < borteTil) return null;
    try {
      const r = await f(`${base}${sti}`, {
        method: metode,
        headers: v.nokkel ? { authorization: `Bearer ${v.nokkel}` } : {},
        signal: AbortSignal.timeout(v.tidsavbrudd ?? 3000),
      });
      return r;
    } catch {
      borteTil = Date.now() + 60_000;
      return null;
    }
  };
  const feilFra = async (r: Response) => {
    const b = (await r.json().catch(() => null)) as { feil?: string } | null;
    return new OppdatererFeil(r.status, b?.feil || `Skjold Oppdaterer svarte ${r.status}`);
  };

  return {
    /** null: oppdatereren finnes ikke (eller svarer ikke). Kaster OppdatererFeil hvis den svarer, men sier nei. */
    async status(tving = false): Promise<OppdatererStatus | null> {
      const r = await kall('GET', `/status/${c}${tving ? '?sjekk=1' : ''}`);
      if (!r) return null;
      if (!r.ok) throw await feilFra(r);
      return (await r.json()) as OppdatererStatus;
    },
    async logg(): Promise<string | null> {
      const r = await kall('GET', `/logg/${c}`);
      return r?.ok ? (await r.text()) || null : null;
    },
    async oppdater(): Promise<void> {
      const r = await kall('POST', `/oppdater/${c}`);
      if (!r) throw new OppdatererFeil(503, 'Fikk ikke kontakt med Skjold Oppdaterer');
      if (!r.ok) throw await feilFra(r);
    },
  };
}

export type OppdatererKlient = ReturnType<typeof oppdatererKlient>;

/** Tilstanden i samme form som oppdateringen fra filene (scripts/klang-update.sh), så appen viser begge likt. */
export function tilAppStatus(s: OppdatererStatus, naa = Date.now()) {
  const j = s.jobb;
  const alder = j?.ferdig ? naa - Date.parse(j.ferdig) : 0;
  const state: 'idle' | 'updating' | 'building' | 'done' | 'failed' =
    !j ? 'idle'
    : j.tilstand === 'henter' ? 'updating'
    : j.tilstand === 'lager' || j.tilstand === 'bytter' || j.tilstand === 'starter' ? 'building'
    : j.tilstand === 'ferdig' ? (alder < 15 * 60_000 ? 'done' : 'idle')
    : alder < 24 * 3600_000 ? 'failed' : 'idle';
  const kort = (d: string | null | undefined) => (d ? d.replace(/^sha256:/, '').slice(0, 12) : '');
  return {
    state,
    error: state === 'failed' ? (j?.feil ?? '') : (s.sjekkFeil ?? ''),
    startedAt: j?.startet ?? '',
    finishedAt: j?.ferdig ?? '',
    checkedAt: s.sistSjekket,
    branch: s.image.split(':').pop() ?? 'latest',
    current: {
      hash: s.naa.revisjon ? s.naa.revisjon.slice(0, 7) : kort(s.naa.digest),
      date: s.naa.opprettet ?? '',
      subject: '',
    },
    behind: s.oppdateringTilgjengelig ? 1 : 0,
    commits: [] as { hash: string; date: string; subject: string }[],
    history: [] as { hash: string; date: string; subject: string }[],
    image: s.image,
    container: s.container,
    latest: kort(s.nyeste?.digest),
    message: j?.melding ?? null,
  };
}
