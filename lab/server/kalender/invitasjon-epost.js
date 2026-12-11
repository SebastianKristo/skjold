// Kalender-e-posten (invitasjon, endring, avlysning og påminnelse): teksten om tid på norsk og e-posten for egen SMTP.
//
// Med Skjold Cloud bygger Skjold Post e-posten selv fra sin kalendermal; serveren sender bare tekstene (naarTekst, omTekst)
// og lenkene. Når brukeren har egen SMTP (Innstillinger → Tilkoblinger → E-post), bygges e-posten her i samme stil.
// Fargene kommer fra shared/design/tokens.json (papir, lys modus) og skrives inn i HTML-en, fordi e-postprogrammer ikke
// forstår CSS-variabler. Tabeller og innebygd CSS, ingen bilder, ingen eksterne stilark og ingen sporing.
import { readFileSync } from 'node:fs';
import { dtf } from '../intl-format.js';

const TZ = 'Europe/Oslo';
const TOK = (() => {
  try { return JSON.parse(readFileSync(new URL('../../shared/design/tokens.json', import.meta.url), 'utf8')).color.papir.lys; } catch { return {}; }
})();
const C = (k) => TOK[k] ?? 'inherit';
const SANS = "Sora,Manrope,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'IBM Plex Mono',Menlo,Consolas,'Courier New',monospace";
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const enLinje = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();

/* ---------------- Tid på norsk ---------------- */

const dag = (d) => dtf('nb-NO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00Z`));
const klokke = (ms) => dtf('nb-NO', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)).replace(':', '.');
const osloDato = (ms) => dtf('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const forrigeDag = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1)).toISOString().slice(0, 10);
const GJENTAR = { daily: 'hver dag', weekly: 'hver uke', monthly: 'hver måned' };

/** «torsdag 17. desember 2026 kl. 18.00–22.00», «torsdag 17. desember 2026 (hele dagen)» eller med sluttdag. Oslo-tid. */
export function naarTekst(ev) {
  let t;
  if (ev.allDay) {
    const siste = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.end ?? '')) && ev.end > ev.date ? forrigeDag(ev.end) : ev.date;
    t = siste > ev.date ? `${dag(ev.date)} – ${dag(siste)}` : `${dag(ev.date)} (hele dagen)`;
  } else {
    const s = Date.parse(ev.start), e = Date.parse(ev.end ?? ev.start);
    const sd = osloDato(s), ed = Number.isFinite(e) ? osloDato(e) : sd;
    t = !Number.isFinite(e) || e <= s ? `${dag(sd)} kl. ${klokke(s)}`
      : ed === sd ? `${dag(sd)} kl. ${klokke(s)}–${klokke(e)}` : `${dag(sd)} kl. ${klokke(s)} – ${dag(ed)} kl. ${klokke(e)}`;
  }
  return GJENTAR[ev.recurrence] ? `${t}, gjentas ${GJENTAR[ev.recurrence]}` : t;
}

/** «om 10 minutter», «om 1 time», «om 1 dag». */
export function omTekst(min) {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `om ${m} ${m === 1 ? 'minutt' : 'minutter'}`;
  if (m < 1440) { const h = Math.round(m / 60); return `om ${h} ${h === 1 ? 'time' : 'timer'}`; }
  const d = Math.round(m / 1440); return `om ${d} ${d === 1 ? 'dag' : 'dager'}`;
}

/* ---------------- E-posten (egen SMTP) ---------------- */

const STATUS = { accepted: 'Ja', tentative: 'Kanskje', declined: 'Nei' };
const TYPER = {
  invitasjon: { merke: 'Invitasjon', emne: 'Invitasjon', inn: (f) => `${f} inviterer deg.` },
  endring: { merke: 'Endret', emne: 'Endret', inn: (f) => `${f} har endret avtalen. Sjekk tid og sted.` },
  avlysning: { merke: 'Avlyst', emne: 'Avlyst', inn: (f) => `${f} har avlyst avtalen.` },
  paminnelse: { merke: 'Påminnelse', emne: 'Påminnelse', inn: () => '' },
  // Familieplanen (server/familie/familieplan.js): oversikten for i morgen eller i dag. Tittelen er emnet.
  plan: { merke: 'Familieplan', emne: 'Familieplan', inn: () => '' },
};

/**
 * E-posten for egen SMTP. Samme felt som Skjold Post-malen. → {emne, tekst, html}
 * @param {{type, fraNavn, tittel, naar, om?, sted?, beskrivelse?, melding?, arrangor?, gjester?:{navn,status}[],
 *          svar?:{ja,kanskje,nei}, leggTil?, apne?, til?}} d
 */
export function kalenderEpost(d) {
  const type = TYPER[d.type] ? d.type : 'invitasjon', T = TYPER[type];
  const fra = enLinje(d.fraNavn).slice(0, 60) || 'Noen';
  const tittel = enLinje(d.tittel).slice(0, 200) || 'Avtale';
  const naar = enLinje(d.naar), sted = enLinje(d.sted), om = enLinje(d.om);
  const arrangor = enLinje(d.arrangor) || fra;
  const beskrivelse = String(d.beskrivelse ?? '').trim().slice(0, 2000), melding = String(d.melding ?? '').trim().slice(0, 1000);
  const gjester = (d.gjester ?? []).slice(0, 30).map((g) => ({ navn: enLinje(g.navn), status: STATUS[g.status] ?? 'Venter' })).filter((g) => g.navn);
  const avlyst = type === 'avlysning', plan = type === 'plan', svar = !avlyst && type !== 'paminnelse' && !plan ? d.svar : null;
  const kart = sted ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sted)}` : '';
  const inn = type === 'paminnelse' ? `«${tittel}» starter ${om || 'snart'}.` : T.inn(fra);
  const emne = type === 'paminnelse' ? `Påminnelse: ${tittel}${om ? ` ${om}` : ''}` : type === 'plan' ? tittel : `${T.emne}: ${tittel}${naar ? ` · ${naar}` : ''}`;
  const F = `font-family:${SANS};`;
  const rad = (k, v) => `<tr><td valign="top" style="padding:10px 0;border-top:1px solid ${C('lineSubtle')};width:92px;font-family:${MONO};font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:${C('textTertiary')}">${esc(k)}</td><td valign="top" style="padding:10px 0 10px 12px;border-top:1px solid ${C('lineSubtle')};${F}font-size:15px;line-height:1.5;color:${C('textPrimary')}">${v}</td></tr>`;
  const pille = (s) => `<span style="display:inline-block;padding:1px 9px;border-radius:999px;font-family:${MONO};font-size:11px;background:${C(s === 'Ja' ? 'successSoft' : s === 'Nei' ? 'dangerSoft' : s === 'Kanskje' ? 'warningSoft' : 'surfaceChip')};color:${C(s === 'Ja' ? 'success' : s === 'Nei' ? 'danger' : s === 'Kanskje' ? 'warning' : 'textSecondary')}">${esc(s)}</span>`;
  const knapp = (t, u, hoved) => `<td style="padding:0 8px 8px 0"><a href="${esc(u)}" style="display:inline-block;padding:10px 20px;border-radius:22px;${F}font-size:14px;font-weight:600;text-decoration:none;background:${hoved ? C('accent') : C('surfaceRaised')};color:${hoved ? C('onAccent') : C('textPrimary')};border:1px solid ${hoved ? C('accent') : C('line')}">${esc(t)}</a></td>`;
  const svarLenker = svar ? [['Ja', svar.ja, true], ['Kanskje', svar.kanskje, false], ['Nei', svar.nei, false]].filter((x) => x[1]) : [];
  const andre = [!avlyst && d.leggTil && ['Legg til i kalender', d.leggTil], d.apne && ['Åpne i Skjold Kalender', d.apne]].filter(Boolean);
  const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(tittel)}</title></head>
<body style="margin:0;padding:0;background:${C('surface')}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C('surface')}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 6px 18px;${F}font-size:15px;font-weight:700;letter-spacing:.14em;color:${C('textPrimary')}">SKJOLD</td></tr>
<tr><td style="background:${C('surfaceRaised')};border:1px solid ${C('line')};border-radius:18px;padding:26px 24px">
<div style="font-family:${MONO};font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:${C(avlyst ? 'danger' : 'accent')};margin:0 0 12px">${esc(T.merke)} · Skjold Kalender</div>
<h1 style="margin:0 0 6px;${F}font-size:23px;line-height:1.3;font-weight:700;color:${C('textPrimary')}${avlyst ? ';text-decoration:line-through' : ''}">${esc(tittel)}</h1>
${inn ? `<p style="margin:0;${F}font-size:14.5px;line-height:1.5;color:${C('textSecondary')}">${esc(inn)}</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 4px;border-collapse:collapse">
${naar ? rad('Når', esc(naar)) : ''}${sted ? rad('Hvor', `${esc(sted)}<br><a href="${esc(kart)}" style="font-family:${MONO};font-size:12.5px;color:${C('accent')};text-decoration:none">Vis i kart ›</a>`) : ''}${plan ? '' : rad('Arrangør', esc(arrangor))}${gjester.length ? rad('Gjester', gjester.map((g) => `<div style="padding:2px 0">${esc(g.navn)} ${pille(g.status)}</div>`).join('')) : ''}
</table>
${beskrivelse ? `<div style="margin:12px 0 0;padding:14px 16px;border-radius:14px;background:${C('surfaceSunken')};${F}font-size:14.5px;line-height:1.6;color:${C('textPrimary')};white-space:pre-wrap">${esc(beskrivelse)}</div>` : ''}
${melding ? `<div style="margin:14px 0 0;padding:12px 16px;border-left:3px solid ${C('accent')};background:${C('surfaceSunken')};${F}font-size:14.5px;line-height:1.6;color:${C('textPrimary')};white-space:pre-wrap">${esc(melding)}</div>` : ''}
${svarLenker.length ? `<p style="margin:22px 0 10px;${F}font-size:15px;font-weight:600;color:${C('textPrimary')}">Kommer du?</p><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${svarLenker.map(([t, u, h]) => knapp(t, u, h)).join('')}</tr></table>` : ''}
${andre.length ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:${svarLenker.length ? 6 : 22}px"><tr>${andre.map(([t, u], i) => knapp(t, u, !svarLenker.length && i === 0)).join('')}</tr></table>` : ''}
</td></tr>
<tr><td style="padding:18px 8px 0;${F}font-size:12px;line-height:1.6;color:${C('textTertiary')}">${plan ? 'Du får denne e-posten fordi du har slått på e-post fra Familieplanen. Du slår den av i Kalender › Familieplan.' : type === 'paminnelse' ? 'Du får denne påminnelsen fordi du har sagt ja til avtalen, eller fordi påminnelse på e-post er slått på.' : `Du får denne e-posten fordi ${esc(fra)} la deg til som gjest.`}${svarLenker.length ? '<br>Svarknappene virker uten innlogging. Du kan også svare fra kalenderprogrammet ditt.' : ''}<br>Sendt fra Skjold Kalender</td></tr>
</table></td></tr></table></body></html>`;
  const tekst = [`${T.merke.toUpperCase()}: ${tittel}`, '', ...(inn ? [inn, ''] : []), ...(naar ? [`Når: ${naar}`] : []), ...(sted ? [`Hvor: ${sted}`, `Kart: ${kart}`] : []),
    ...(plan ? [] : [`Arrangør: ${arrangor}`]), ...(gjester.length ? ['Gjester:', ...gjester.map((g) => `  - ${g.navn} (${g.status})`)] : []), '',
    ...(beskrivelse ? [beskrivelse, ''] : []), ...(melding ? [`Melding fra ${fra}:`, melding, ''] : []),
    ...(svarLenker.length ? ['Kommer du?', ...svarLenker.map(([t, u]) => `  ${t}: ${u}`), ''] : []), ...andre.map(([t, u]) => `${t}: ${u}`), '', '--', 'Sendt fra Skjold Kalender'].join('\n');
  return { emne, tekst, html };
}
