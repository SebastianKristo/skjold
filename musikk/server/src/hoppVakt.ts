/**
 * Når Lyrion ikke får hentet en sang, hopper den til neste, så neste … gjennom hele køen. Vakten ser på statusen
 * til spilleren (playlist_cur_index og time) og sier fra når flere sanger på rad er hoppet over uten å spille.
 * Da stoppes avspillingen, og appen viser hvorfor (se lydFeilmelding).
 *
 * Samme logikk ligger i appen (musikk/app/src/cast/hoppVakt.ts) for spillerne appen styrer selv.
 */
export interface StatusPunkt { index: number; positionSec: number }

export interface HoppVaktValg {
  /** Så mange sanger på rad som ikke spilte før vakten slår til. */
  feil?: number;
  /** Innenfor så lang tid (ms). */
  vinduMs?: number;
  /** En sang regnes som spilt når den har kommet så langt (sekunder). */
  spiltSek?: number;
}

export class HoppVakt {
  private sist: { index: number; maks: number } | null = null;
  private feil: number[] = [];
  /** Sangen (indeksen i køen) der hoppingen begynte. Køen spilles derfra igjen når en adresse som virker er funnet. */
  førsteFeil: number | null = null;
  /** Noe har spilt siden vakten startet. Ellers spilles køen igjen fra starten. */
  spilt = false;
  private readonly antall: number;
  private readonly vinduMs: number;
  private readonly spiltSek: number;
  constructor(o: HoppVaktValg = {}) {
    this.antall = o.feil ?? 2;
    this.vinduMs = o.vinduMs ?? 30_000;
    this.spiltSek = o.spiltSek ?? 2;
  }

  /** Brukeren hoppet selv (neste, forrige, velg sang): start på nytt. */
  manuell() {
    this.sist = null;
    this.feil = [];
    this.førsteFeil = null;
  }

  /** Ny status fra spilleren. Sant når for mange sanger på rad er hoppet over. */
  mat(s: StatusPunkt, nå = Date.now()): boolean {
    const pos = Number.isFinite(s.positionSec) ? s.positionSec : 0;
    if (!this.sist) {
      this.sist = { index: s.index, maks: pos };
      return false;
    }
    if (s.index === this.sist.index) {
      this.sist.maks = Math.max(this.sist.maks, pos);
      if (this.sist.maks >= this.spiltSek) { this.feil = []; this.spilt = true; }
      return false;
    }
    if (s.index > this.sist.index && this.sist.maks < this.spiltSek) {
      // Hoppet over én eller flere sanger uten at de spilte.
      if (!this.feil.length) this.førsteFeil = this.sist.index;
      for (let i = this.sist.index; i < s.index; i++) this.feil.push(nå);
    } else {
      this.feil = [];
    }
    this.sist = { index: s.index, maks: pos };
    this.feil = this.feil.filter((t) => nå - t <= this.vinduMs);
    return this.feil.length >= this.antall;
  }
}

/** En forespørsel etter lyd (fra Lyrion o.l.), slik serveren husker den. Aldri med tokenet. */
export interface LydHendelse {
  at: number;
  uid?: number;
  sti: string;
  status: number;
  grunn?: string;
  ip?: string;
  ua?: string;
}

export interface LydFeil {
  melding: string; årsak: string; råd: string; base?: string;
  /** Adressene som ble prøvd, og hvorfor hver feilet («http://192.168.1.20:4747 (…): ingen svarer på porten»). */
  prøvd?: string[];
  /** Appen viser «Åpne innstillingen» (Innstillinger → Lyrion). */
  innstilling?: boolean;
}

const RÅD_ADRESSE = 'Skriv serverens adresse på hjemmenettet (f.eks. http://192.168.1.20:4747) i Innstillinger → Lyrion → «Adressen Lyrion henter musikk fra», og trykk «Test avspilling på enheten».';

/**
 * Feilmeldingen appen viser når enheten ikke fikk hentet sangene. Ut fra hva serveren så av forespørsler fra
 * Lyrion etter `siden`: avvist (401 o.l.), kilden svarte ikke, eller ingen forespørsel kom fram i det hele tatt.
 */
export function lydFeilmelding(logg: LydHendelse[], siden: number, base?: string, uid?: number): LydFeil {
  const melding = 'Enheten fikk ikke hentet sangen fra Skjold Musikk';
  const nye = logg.filter((h) => h.at >= siden && (uid === undefined || h.uid === undefined || h.uid === uid));
  const avvist = nye.filter((h) => h.status === 401 || h.status === 403);
  if (avvist.length) {
    const g = avvist[avvist.length - 1]!.grunn ?? 'ikke logget inn';
    return { melding, base, årsak: `Serveren avviste lydadressen (${g}).`, råd: 'Spill sangen på nytt fra appen, så får enheten en ny adresse. Hjelper ikke det: logg ut og inn igjen i appen.' };
  }
  const feil = nye.filter((h) => h.status >= 400);
  if (feil.length) {
    const h = feil[feil.length - 1]!;
    return { melding, base, årsak: `Serveren fikk ikke hentet sangen fra kilden (HTTP ${h.status}${h.grunn ? `: ${h.grunn}` : ''}).`, råd: 'Sjekk at musikkilden (Navidrome, Jellyfin eller Plex) svarer under Innstillinger → Kilder.' };
  }
  if (nye.length) {
    return { melding, base, årsak: 'Enheten hentet lyden, men klarte ikke å spille den.', råd: 'Formatet kan være noe Lyrion ikke spiller. Prøv en annen sang, eller slå på omkoding i Lyrion (Innstillinger → Avansert → Filtyper).' };
  }
  return {
    melding, base,
    årsak: base ? `Lyrion kom ikke fram til Skjold Musikk på ${base}.` : 'Lyrion kom ikke fram til Skjold Musikk.',
    råd: RÅD_ADRESSE,
    innstilling: true,
  };
}
