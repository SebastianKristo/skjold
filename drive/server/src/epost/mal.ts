/**
 * Malen for invitasjoner på e-post (felles for Skjold-tjenestene, se docs/epost.md «Malen»).
 * Samme fil ligger i drive/server/src/epost og bilder/server/src/epost. Endrer du den ene, endre den andre.
 *
 * Lys med mørk Skjold-utgave i mørk modus, gull og Sora med reserveskrift. Tabeller med bgcolor og innebygd stil, ingen
 * bilder, ingen SVG og ingen skript, så den virker i Apple Mail, Gmail, Outlook og på telefonen, også i mørk modus.
 * Alltid med en ren tekst-utgave.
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

/**
 * Fargene. Lys utgave som standard, mørk Skjold-utgave i mørk modus (FARGER_CSS).
 * Hvorfor lys som standard: Outlook (iOS, Android, outlook.com) og Gmail-appene snur fargene selv i mørk modus. En lys
 * e-post tåler det, mens en mørk e-post ble grå med grå tekst og en brun knapp. Apple Mail, iOS Mail og Outlook for Mac
 * forstår `prefers-color-scheme` og får den mørke utgaven. Outlook merker det den farger om med data-ogsc (tekst) og
 * data-ogsb (bakgrunn); reglene med de merkene setter Skjold-fargene tilbake. Samme farger som rammen i Skjold Post
 * (skjold/sky/src/post.js).
 */
export const FARGER = {
  lys: { bg: '#F4F3EF', kort: '#FFFFFF', kant: '#E4E2DC', tekst: '#161617', dempet: '#5E5E58', svak: '#66665F', gull: '#7A5A12', flate: '#F7F5EF', merke: '#161617' },
  mork: { bg: '#0B0B0C', kort: '#151517', kant: '#2A2A2E', tekst: '#F2F2F0', dempet: '#A8A8A3', svak: '#8A8A85', gull: '#F0C46A', flate: '#101011', merke: '#F2F2F0' },
  /** Knappen er lik i begge moduser: Skjold-gull med nesten svart tekst. */
  knapp: '#D9A441',
  knappTekst: '#0B0B0C',
};
const L = FARGER.lys;

/** Reglene for mørk modus. To <style>-blokker: Gmail kaster en hel blokk den ikke forstår. */
const FARGER_CSS = (() => {
  const m = FARGER.mork;
  const regler = (pre: string, bak: string) =>
    [
      `${bak}.sk-bg{background:${m.bg}!important;background-color:${m.bg}!important}`,
      `${bak}.sk-kort{background:${m.kort}!important;background-color:${m.kort}!important;border-color:${m.kant}!important}`,
      `${bak}.sk-flate{background:${m.flate}!important;background-color:${m.flate}!important;border-color:${m.kant}!important}`,
      `${bak}.sk-stolpe{background:${m.merke}!important;background-color:${m.merke}!important}`,
      `${bak}.sk-knapp{background:${FARGER.knapp}!important;background-color:${FARGER.knapp}!important}`,
      `${pre}.sk-tekst{color:${m.tekst}!important}`,
      `${pre}.sk-dempet{color:${m.dempet}!important}`,
      `${pre}.sk-svak{color:${m.svak}!important}`,
      `${pre}.sk-gull{color:${m.gull}!important}`,
      `${pre}.sk-knapptekst{color:${FARGER.knappTekst}!important}`,
    ].join('');
  return (
    `<style>:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0;padding:0}@media (max-width:600px){.kort{padding:24px 20px!important}.tittel{font-size:22px!important}}` +
    `@media (prefers-color-scheme:dark){${regler('', '')}}</style>` +
    `<style>${regler('[data-ogsc] ', '[data-ogsb] ')}</style>`
  );
})();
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

/** Skjold-merket: fem stolper fra en felles topp, i HTML (mange e-postprogrammer fjerner SVG). Mørk modus bytter fargen. */
const MERKE = [14, 21, 28, 21, 14]
  .map(
    (h, i) =>
      `<td style="padding:0 ${i < 4 ? 3 : 0}px 0 0;vertical-align:top"><div${i === 2 ? '' : ' class="sk-stolpe"'} style="width:5px;height:${h}px;border-radius:3px;background:${i === 2 ? FARGER.knapp : L.merke};background-color:${i === 2 ? FARGER.knapp : L.merke};font-size:0;line-height:0">&nbsp;</div></td>`,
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
    ? `<tr><td style="padding:20px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td bgcolor="${L.flate}" class="sk-flate sk-tekst" style="padding:14px 16px;background:${L.flate};background-color:${L.flate};border:1px solid ${L.kant};border-left:3px solid ${FARGER.knapp};border-radius:10px;font-family:${SANS};font-size:15px;line-height:1.55;color:${L.tekst}">«${esc(melding).replace(/\n/g, '<br>')}»<div class="sk-dempet" style="padding-top:8px;font-size:13px;color:${L.dempet}">– ${esc(avsender)}</div></td></tr></table></td></tr>`
    : '';

  const html = `<!doctype html>
<html lang="nb" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(emne)}</title>
${FARGER_CSS}
</head>
<body class="sk-bg" style="margin:0;padding:0;background:${L.bg};background-color:${L.bg};color:${L.tekst}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${L.bg}" class="sk-bg" style="background:${L.bg};background-color:${L.bg}">
<tr><td align="center" bgcolor="${L.bg}" class="sk-bg" style="padding:32px 12px;background-color:${L.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;height:28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${MERKE}</tr></table></td>
<td class="sk-tekst" style="vertical-align:middle;padding-left:12px;font-family:${SANS};font-weight:600;font-size:15px;letter-spacing:3.5px;color:${L.tekst}">SKJOLD</td>
<td class="sk-gull" style="vertical-align:middle;padding-left:6px;font-family:${SANS};font-weight:300;font-size:17px;color:${L.gull}">${esc(kort)}</td>
</tr></table>
</td></tr>
<tr><td bgcolor="${L.kort}" class="kort sk-kort" style="background:${L.kort};background-color:${L.kort};border:1px solid ${L.kant};border-radius:16px;padding:32px 32px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td class="sk-gull" style="font-family:${MONO};font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:${L.gull};padding-bottom:10px">Invitasjon</td></tr>
<tr><td class="tittel sk-tekst" style="font-family:${SANS};font-size:26px;line-height:1.25;font-weight:700;color:${L.tekst};word-break:break-word">«${esc(tittel)}»</td></tr>
<tr><td class="sk-tekst" style="padding-top:14px;font-family:${SANS};font-size:16px;line-height:1.6;color:${L.tekst}">${esc(intro)}</td></tr>
<tr><td class="sk-dempet" style="padding-top:4px;font-family:${SANS};font-size:15px;line-height:1.6;color:${L.dempet}">${esc(rett)}</td></tr>
${meldingHtml}
<tr><td style="padding-top:26px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${FARGER.knapp}" class="sk-knapp" style="border-radius:999px;background:${FARGER.knapp};background-color:${FARGER.knapp}">
<a href="${esc(inv.url)}" class="sk-knapptekst" style="display:inline-block;padding:14px 30px;font-family:${SANS};font-size:16px;font-weight:700;color:${FARGER.knappTekst};text-decoration:none;border-radius:999px"><span class="sk-knapptekst" style="color:${FARGER.knappTekst}">Åpne</span></a>
</td></tr></table>
</td></tr>
<tr><td class="sk-dempet" style="padding-top:16px;font-family:${SANS};font-size:12.5px;line-height:1.5;color:${L.dempet}">Virker ikke knappen? Kopier denne adressen:</td></tr>
<tr><td style="padding-top:4px;font-family:${MONO};font-size:12px;line-height:1.5;word-break:break-all"><a href="${esc(inv.url)}" class="sk-gull" style="color:${L.gull};text-decoration:underline"><span class="sk-gull" style="color:${L.gull}">${esc(inv.url)}</span></a></td></tr>
</table>
</td></tr>
<tr><td class="sk-dempet" style="padding:20px 8px 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${L.dempet}">
Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.${utloper ? `<br>${esc(utloper)}` : ''}<br>Fikk du denne ved en feil? Da kan du se bort fra den.
</td></tr>
<tr><td class="sk-svak" style="padding:18px 8px 0;font-family:${SANS};font-size:12px;color:${L.svak}">${esc(tjenesteNavn)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { emne, tekst, html };
}
