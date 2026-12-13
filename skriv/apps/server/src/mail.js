import nodemailer from 'nodemailer';

// Gratiskontoer hos Proton har ikke SMTP-token; da må Proton Bridge brukes.
export const PROTON_FREE = /@(proton\.me|protonmail\.com|protonmail\.ch|pm\.me)$/i;

export function smtpProblem(m) {
  if (!m.host) return 'SMTP er ikke satt opp.';
  if (m.kilde === 'skjold-epost' && !m.from) return 'Mangler avsender. Sett SKJOLD_EPOST_FRA.';
  if (m.host === 'smtp.protonmail.ch' && PROTON_FREE.test(m.user || ''))
    return 'Proton SMTP-token krever betalt plan og en adresse på eget domene. Bruk Proton Bridge for @proton.me-adresser.';
  return '';
}

export function transport(m) {
  return nodemailer.createTransport({
    host: m.host, port: Number(m.port),
    secure: m.sec === 'tls' || m.sec === 'ssl' || (m.sec !== 'none' && m.sec !== 'starttls' && Number(m.port) === 465),
    requireTLS: m.sec === 'starttls',
    ignoreTLS: m.sec === 'none',
    auth: m.user ? { user: m.user, pass: m.pass } : undefined,
    tls: m.host === '127.0.0.1' ? { rejectUnauthorized: false } : undefined
  });
}

const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const APP_NAME = 'Skjold Skriv';

// Skjold-merket som fem stolper fra en felles topp (HTML i stedet for SVG, fordi mange e-postprogrammer fjerner SVG).
const MARK = [14, 21, 28, 21, 14].map((h, i) =>
  `<span style="display:inline-block;vertical-align:top;width:5px;height:${h}px;border-radius:3px;background:${i === 2 ? '#d9a441' : '#0b0b0c'};margin-right:${i < 4 ? 3 : 0}px"></span>`).join('');

function layout({ title, lines, button, url }) {
  const text = [title, '', ...lines, '', button + ': ' + url, '', '– ' + APP_NAME].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f2f2ee;font-family:Sora,'Segoe UI',Helvetica,Arial,sans-serif;color:#0b0b0c">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<div style="margin-bottom:24px;line-height:28px;white-space:nowrap"><span style="display:inline-block;vertical-align:middle;height:28px;line-height:0">${MARK}</span><span style="display:inline-block;vertical-align:middle;margin-left:12px;font-weight:600;font-size:15px;letter-spacing:3.5px">SKJOLD</span><span style="display:inline-block;vertical-align:middle;margin-left:4px;font-weight:300;font-size:17px;color:#b8862a">Skriv</span></div>
<div style="background:#fff;border:1px solid #e2e2dd;border-radius:12px;padding:24px">
<div style="font-size:17px;font-weight:600;margin-bottom:12px">${escH(title)}</div>
${lines.map(l => `<p style="font-size:14px;line-height:1.55;color:#3a3a37;margin:0 0 10px">${escH(l)}</p>`).join('')}
<a href="${escH(url)}" style="display:inline-block;margin-top:12px;background:#d9a441;background-color:#d9a441;color:#0b0b0c;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">${escH(button)}</a>
<p style="font-size:12px;color:#8b8b86;margin:16px 0 0">${escH(url)}</p>
</div></div></body></html>`;
  return { text, html };
}

export function inviteMail({ from, docTitle, role, url, message }) {
  return {
    subject: `${from} har invitert deg til «${docTitle}»`,
    ...layout({
      title: `Invitasjon til «${docTitle}»`,
      lines: [`${from} har gitt deg tilgang (${role.toLowerCase()}).`, ...(message ? [message] : []), 'Lenken er gyldig i 7 dager og virker uten konto.'],
      button: 'Godta invitasjon', url
    })
  };
}

export function sharedMail({ from, docTitle, url, message }) {
  return { subject: `«${docTitle}» er delt med deg`, ...layout({ title: `«${docTitle}» er delt med deg`, lines: [`${from} sendte deg dokumentet.`, ...(message ? [message] : [])], button: 'Åpne dokumentet', url }) };
}

export function commentMail({ from, docTitle, text, url }) {
  return { subject: `Ny kommentar i «${docTitle}»`, ...layout({ title: `Ny kommentar fra ${from}`, lines: [text], button: 'Vis kommentaren', url }) };
}

export async function sendMail(db, m, kind, to, mail, attachments = [], meta = {}) {
  const problem = smtpProblem(m);
  const log = (status, error) => db.prepare(`INSERT INTO mail_log (kind, to_addr, subject, status, error, created, user_id, doc_id, url, body, attachments)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(kind, to, mail.subject, status, error || null, Date.now(),
    meta.userId || null, meta.docId || null, meta.url || null, meta.body || null, JSON.stringify(attachments.map(a => a.filename)));
  if (problem) { log('I utboks', problem); return { ok: false, queued: true, error: problem } }
  try {
    await transport(m).sendMail({ from: m.from || m.user, to, replyTo: m.replyTo || undefined, subject: mail.subject, text: mail.text, html: mail.html, attachments });
    log('Sendt');
    return { ok: true };
  } catch (e) {
    log('Feilet', e.message);
    return { ok: false, error: e.message };
  }
}

export function testMail(url) {
  return { subject: 'Test fra ' + APP_NAME, ...layout({ title: 'SMTP virker', lines: [`Denne e-posten viser at ${APP_NAME} kan sende invitasjoner og varsler.`], button: 'Åpne ' + APP_NAME, url }) };
}

// ---- Gjesteinvitasjonen: den felles malen for alle Skjold-tjenestene (docs/epost.md i skjold-repoet) ----
// Mørk, tabeller og innebygd stil, merket som fem stolper i HTML, og en ren tekst-utgave med det samme innholdet.
const RETT = { 'Kan lese': 'Du kan se og laste ned.', 'Kan kommentere': 'Du kan se og kommentere.', 'Kan redigere': 'Du kan se og redigere.' };
const enLinje = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const dato = ms => new Date(ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });

export function gjestMail({ fra, tittel, rolle, url, melding, utloper }) {
  const avsender = enLinje(fra) || 'Noen', t = enLinje(tittel) || 'Uten tittel';
  const msg = String(melding || '').slice(0, 500).trim();
  const rett = RETT[rolle] || RETT['Kan lese'];
  const subject = `${avsender} har delt «${t}» med deg`;
  const fot = ['Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.', `Lenken virker til ${dato(utloper)}.`, 'Fikk du denne ved en feil? Da kan du se bort fra den.'];
  const text = [
    `«${t}»`, '', `${avsender} har delt et dokument med deg i ${APP_NAME}.`, rett,
    ...(msg ? ['', `«${msg}»`, `– ${avsender}`] : []),
    '', `Åpne: ${url}`, '', ...fot, '', '– ' + APP_NAME
  ].join('\n');
  const stolper = [14, 21, 28, 21, 14].map((h, i) =>
    `<td style="padding:0 ${i < 4 ? 3 : 0}px 0 0;vertical-align:top"><div style="width:5px;height:${h}px;border-radius:3px;background:${i === 2 ? '#F0C46A' : '#F2F2EE'};font-size:0;line-height:0">&nbsp;</div></td>`).join('');
  const font = "Sora,'Segoe UI',Helvetica,Arial,sans-serif", mono = "'IBM Plex Mono',Menlo,Consolas,monospace";
  const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${escH(subject)}</title>
<style>:root{color-scheme:dark;supported-color-schemes:dark}</style></head>
<body style="margin:0;padding:0;background:#0B0B0C;color:#F2F2EE;font-family:${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0B0B0C"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;height:28px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${stolper}</tr></table></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${font};font-weight:600;font-size:15px;letter-spacing:3.5px;color:#F2F2EE">SKJOLD</td>
<td style="vertical-align:middle;padding-left:5px;font-family:${font};font-weight:300;font-size:17px;color:#F0C46A">Skriv</td></tr></table></td></tr>
<tr><td style="background:#151517;border:1px solid #26262A;border-radius:14px;padding:28px">
<div style="font-family:${font};font-size:22px;line-height:1.3;font-weight:600;color:#F2F2EE;margin:0 0 14px">«${escH(t)}»</div>
<p style="font-family:${font};font-size:15px;line-height:1.6;color:#F2F2EE;margin:0 0 6px">${escH(avsender)} har delt et dokument med deg i ${APP_NAME}.</p>
<p style="font-family:${font};font-size:15px;line-height:1.6;color:#A1A19B;margin:0 0 18px">${escH(rett)}</p>
${msg ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr><td style="background:#1C1C1F;border:1px solid #26262A;border-left:3px solid #D9A441;border-radius:10px;padding:14px 16px;font-family:${font};font-size:14px;line-height:1.6;color:#F2F2EE">«${escH(msg).replace(/\n/g, '<br>')}»<div style="color:#A1A19B;font-size:13px;margin-top:8px">– ${escH(avsender)}</div></td></tr></table>` : ''}
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:999px;background:#D9A441">
<a href="${escH(url)}" style="display:inline-block;padding:12px 28px;font-family:${font};font-size:15px;font-weight:600;color:#0B0B0C;text-decoration:none;border-radius:999px">Åpne</a></td></tr></table>
<p style="font-family:${mono};font-size:12px;line-height:1.5;color:#A1A19B;margin:16px 0 0;word-break:break-all">${escH(url)}</p>
</td></tr>
<tr><td style="padding:18px 4px 0;font-family:${font};font-size:12.5px;line-height:1.6;color:#A1A19B">${fot.map(escH).join('<br>')}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
