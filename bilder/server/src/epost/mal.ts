/**
 * Malen for invitasjoner på e-post (felles for Skjold-tjenestene, se docs/epost.md «Malen»).
 * Samme fil ligger i drive/server/src/epost og bilder/server/src/epost. Endrer du den ene, endre den andre.
 *
 * Mørk, gull og Sora med reserveskrift. Tabeller og innebygd stil, ingen bilder, ingen SVG og ingen skript, så den ser
 * lik ut i Apple Mail, Gmail, Outlook og på telefonen. Alltid med en ren tekst-utgave.
 */

export type Rettighet = 'se' | 'kommentere' | 'redigere' | 'legge_til';

export interface Invitasjon {
  /** «Skjold Drive», «Skjold Bilder» … */
  tjeneste: string;
  /** Navnet til den som deler. */
  avsender: string;
  /** Navnet på det som er delt. */
  tittel: string;
  /** «en fil», «en mappe», «et dokument», «et album» … */
  hva: string;
  rettighet: Rettighet;
  /** Egen tekst for rettigheten (ellers `rettighetTekst`). */
  rettighetTekst?: string;
  /** Kan gjesten laste ned (Bilder kan slå det av). Standard ja. */
  nedlasting?: boolean;
  melding?: string;
  url: string;
  /** Utløp (ms). */
  utloper?: number | null;
}

export interface Ferdig {
  emne: string;
  tekst: string;
  html: string;
}

const F = {
  bg: '#0B0B0C',
  kort: '#151517',
  kant: '#26262A',
  tekst: '#F2F2EE',
  dempet: '#A1A19B',
  gull: '#D9A441',
  lysGull: '#F0C46A',
};
const SANS = "Sora, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'IBM Plex Mono', Menlo, Consolas, monospace";

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Linjeskift og kontrolltegn bort (emne og navn). */
const enLinje = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

export function rettighetTekst(r: Rettighet, nedlasting = true): string {
  if (r === 'kommentere') return 'Du kan se og kommentere.';
  if (r === 'redigere') return 'Du kan se og redigere.';
  if (r === 'legge_til') return nedlasting ? 'Du kan se, laste ned og legge til bilder.' : 'Du kan se og legge til bilder.';
  return nedlasting ? 'Du kan se og laste ned.' : 'Du kan se.';
}

export function datoTekst(ms: number): string {
  return new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Oslo' }).format(new Date(ms));
}

/** Skjold-merket: fem stolper fra en felles topp, i HTML (mange e-postprogrammer fjerner SVG). */
const MERKE = [14, 21, 28, 21, 14]
  .map(
    (h, i) =>
      `<td style="padding:0 ${i < 4 ? 3 : 0}px 0 0;vertical-align:top"><div style="width:5px;height:${h}px;border-radius:3px;background:${i === 2 ? F.lysGull : F.tekst};font-size:0;line-height:0">&nbsp;</div></td>`,
  )
  .join('');

export function invitasjonMal(inv: Invitasjon): Ferdig {
  const avsender = enLinje(inv.avsender).slice(0, 80) || 'Noen';
  const tittel = enLinje(inv.tittel).slice(0, 120) || 'uten navn';
  const tjenesteNavn = enLinje(inv.tjeneste);
  const kort = tjenesteNavn.replace(/^Skjold\s+/, '');
  const melding = (inv.melding ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 500);
  const rett = inv.rettighetTekst ?? rettighetTekst(inv.rettighet, inv.nedlasting !== false);
  const utloper = inv.utloper ? `Lenken virker til ${datoTekst(inv.utloper)}.` : '';
  const emne = `${avsender} har delt «${tittel}» med deg`;
  const intro = `${avsender} har delt ${inv.hva} med deg i ${tjenesteNavn}.`;

  const tekst = [
    `«${tittel}»`,
    '',
    intro,
    rett,
    ...(melding ? ['', `«${melding}»`, `– ${avsender}`] : []),
    '',
    `Åpne: ${inv.url}`,
    '',
    'Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.',
    ...(utloper ? [utloper] : []),
    'Fikk du denne ved en feil? Da kan du se bort fra den.',
    '',
    `– ${tjenesteNavn}`,
  ].join('\n');

  const meldingHtml = melding
    ? `<tr><td style="padding:20px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:${F.bg};border:1px solid ${F.kant};border-left:3px solid ${F.gull};border-radius:10px"><tr><td style="padding:14px 16px;font-family:${SANS};font-size:15px;line-height:1.55;color:${F.tekst}">«${esc(melding).replace(/\n/g, '<br>')}»<div style="padding-top:8px;font-size:13px;color:${F.dempet}">– ${esc(avsender)}</div></td></tr></table></td></tr>`
    : '';

  const html = `<!doctype html>
<html lang="nb" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(emne)}</title>
<style>:root{color-scheme:dark;supported-color-schemes:dark}body{margin:0;padding:0}a{color:${F.lysGull}}@media (max-width:600px){.kort{padding:24px 20px!important}.tittel{font-size:22px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${F.bg};color:${F.tekst}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${F.bg}">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${F.bg}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;height:28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${MERKE}</tr></table></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${SANS};font-weight:600;font-size:15px;letter-spacing:3.5px;color:${F.tekst}">SKJOLD</td>
<td style="vertical-align:middle;padding-left:6px;font-family:${SANS};font-weight:300;font-size:17px;color:${F.lysGull}">${esc(kort)}</td>
</tr></table>
</td></tr>
<tr><td class="kort" style="background:${F.kort};border:1px solid ${F.kant};border-radius:16px;padding:32px 32px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="font-family:${SANS};font-size:13px;letter-spacing:1.5px;text-transform:uppercase;color:${F.gull};padding-bottom:10px">Invitasjon</td></tr>
<tr><td class="tittel" style="font-family:${SANS};font-size:26px;line-height:1.25;font-weight:700;color:${F.tekst};word-break:break-word">«${esc(tittel)}»</td></tr>
<tr><td style="padding-top:14px;font-family:${SANS};font-size:16px;line-height:1.6;color:${F.tekst}">${esc(intro)}</td></tr>
<tr><td style="padding-top:4px;font-family:${SANS};font-size:15px;line-height:1.6;color:${F.dempet}">${esc(rett)}</td></tr>
${meldingHtml}
<tr><td style="padding-top:26px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${F.gull}" style="border-radius:999px;background:${F.gull}">
<a href="${esc(inv.url)}" style="display:inline-block;padding:14px 30px;font-family:${SANS};font-size:16px;font-weight:600;color:${F.bg};text-decoration:none;border-radius:999px">Åpne</a>
</td></tr></table>
</td></tr>
<tr><td style="padding-top:16px;font-family:${MONO};font-size:12px;line-height:1.5;color:${F.dempet};word-break:break-all"><a href="${esc(inv.url)}" style="color:${F.dempet};text-decoration:underline">${esc(inv.url)}</a></td></tr>
</table>
</td></tr>
<tr><td style="padding:20px 8px 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${F.dempet}">
Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.${utloper ? `<br>${esc(utloper)}` : ''}<br>Fikk du denne ved en feil? Da kan du se bort fra den.
</td></tr>
<tr><td style="padding:18px 8px 0;font-family:${SANS};font-size:12px;color:#6B6B66">${esc(tjenesteNavn)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { emne, tekst, html };
}
