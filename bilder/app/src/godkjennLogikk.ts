// «Godkjenn innlogging»: ren logikk (uten React Native), så den kan testes med node --test.
// Protokollen står i drive/docs/KONTRAKT.md («Godkjenn innlogging»), og er lik i Skjold Drive og Skjold Bilder.

/** En innlogging på Skjold-kontoen som venter på «Er det deg?». `valg` er de tre tallene (ett er riktig). */
export interface Ventende { rid: string; navn: string; sted: string; t: number; valg: number[] }
export interface GodkjennStatus { ventende: Ventende[]; trengerNyInnlogging: boolean; tilgjengelig: boolean }
/** Koden fra en server som skal kobles til Skjold-kontoen («Skriv inn kode»). */
export interface KobleInfo { kode: string; navn: string; type: string; versjon: string; fra: string; adresser: string[]; innlogging: boolean; fjerntilgang: boolean }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function normGodkjenn(r: any): GodkjennStatus {
  const ventende = (Array.isArray(r?.ventende) ? r.ventende : []).map((x: any) => ({
    rid: String(x?.rid ?? ''), navn: String(x?.navn ?? ''), sted: String(x?.sted ?? ''), t: Number(x?.t ?? 0),
    valg: Array.isArray(x?.valg) ? x.valg.map(Number).filter(Number.isFinite) : [],
  })).filter((x: Ventende) => x.rid && x.valg.length);
  return { ventende, trengerNyInnlogging: Boolean(r?.trengerNyInnlogging), tilgjengelig: r?.tilgjengelig !== false };
}

export function normKoble(r: any, kode: string): KobleInfo {
  return { kode: String(r?.kode ?? kode), navn: String(r?.navn ?? ''), type: String(r?.type ?? ''), versjon: String(r?.versjon ?? ''), fra: String(r?.fra ?? ''),
    adresser: Array.isArray(r?.adresser) ? r.adresser.map(String) : [], innlogging: Boolean(r?.innlogging), fjerntilgang: Boolean(r?.fjerntilgang) };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** «abcd efgh» → «ABCD-EFGH» (åtte tegn, bindestrek i midten). */
export function rensKode(s: string): string {
  const t = s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return t.length > 4 ? `${t.slice(0, 4)}-${t.slice(4)}` : t;
}

/** Hvor lenge til neste spørsmål: 4 s mens noe venter, 12 s ellers, 60 s når økten ikke kan godkjenne, 30 s ved feil. */
export function nesteSporring(s: GodkjennStatus | null): number {
  if (!s) return 30_000;
  if (s.trengerNyInnlogging) return 60_000;
  return s.ventende.length ? 4_000 : 12_000;
}

/** Forespørsler som er nye siden forrige svar (og ikke besvart her). Da kommer vinduet og en haptisk prikk. */
export function nyeForesporsler(før: GodkjennStatus | null, nå: GodkjennStatus, besvart: string[]): Ventende[] {
  const gamle = new Set((før?.ventende ?? []).map((x) => x.rid));
  return nå.ventende.filter((x) => !gamle.has(x.rid) && !besvart.includes(x.rid));
}
