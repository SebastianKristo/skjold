import nodemailer from 'nodemailer';

// Gratiskontoer hos Proton har ikke SMTP-token; da må Proton Bridge brukes.
export const PROTON_FREE = /@(proton\.me|protonmail\.com|protonmail\.ch|pm\.me)$/i;

export function smtpProblem(m) {
  if (!m.host) return 'SMTP er ikke satt opp.';
  if (m.host === 'smtp.protonmail.ch' && PROTON_FREE.test(m.user || ''))
    return 'Proton SMTP-token krever betalt plan og en adresse på eget domene. Bruk Proton Bridge for @proton.me-adresser.';
  return '';
}

export function transport(m) {
  return nodemailer.createTransport({
    host: m.host, port: Number(m.port),
    secure: m.sec === 'tls' || m.sec === 'ssl' || Number(m.port) === 465,
    requireTLS: m.sec === 'starttls',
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
    await transport(m).sendMail({ from: m.from || m.user, to, subject: mail.subject, text: mail.text, html: mail.html, attachments });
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
