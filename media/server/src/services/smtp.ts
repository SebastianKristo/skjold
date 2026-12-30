/**
 * En liten SMTP-klient uten avhengigheter (felles for Skjold-tjenestene, se docs/epost.md).
 * Samme fil ligger i drive/server/src/epost og bilder/server/src/epost. Endrer du den ene, endre den andre.
 *
 * - `smtps://` er TLS fra start (standard port 465). `smtp://` krever STARTTLS (standard port 587). Bare en lokal
 *   videresender (127.0.0.1, ::1, localhost) får sende uten TLS.
 * - AUTH PLAIN eller LOGIN når adressen har brukernavn og passord.
 * - Meldingen er `multipart/alternative` (ren tekst og HTML) i UTF-8 og base64.
 */
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

export interface SmtpOppsett {
  /** TLS fra start (`smtps://`). */
  sikker: boolean;
  vert: string;
  port: number;
  bruker?: string;
  passord?: string;
}

export interface Brev {
  /** «Navn <adresse>» eller bare adressen. */
  fra: string;
  til: string;
  svarTil?: string;
  emne: string;
  tekst: string;
  html: string;
}

export interface SmtpValg {
  /** Hele sendingen, i millisekunder. Standard 30 s. */
  tidsavbrudd?: number;
  /** Ekstra TLS-valg (tester: egne sertifikater). */
  tls?: tls.ConnectionOptions;
}

/** Leser `smtps://bruker:passord@vert:465` eller `smtp://…:587`. Ugyldig adresse gir null. */
export function lesSmtpUrl(url: string | undefined): SmtpOppsett | null {
  if (!url?.trim()) return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if ((u.protocol !== 'smtps:' && u.protocol !== 'smtp:') || !u.hostname) return null;
  const sikker = u.protocol === 'smtps:';
  const dekod = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  return {
    sikker,
    vert: u.hostname.replace(/^\[|\]$/g, ''),
    port: u.port ? Number(u.port) : sikker ? 465 : 587,
    bruker: u.username ? dekod(u.username) : undefined,
    passord: u.password ? dekod(u.password) : undefined,
  };
}

const LOKAL = new Set(['127.0.0.1', '::1', 'localhost']);

/** Adressen i «Navn <adresse>». */
export function adresse(s: string): string {
  const m = s.match(/<([^<>\s]+)>\s*$/);
  return (m ? m[1] : s).trim();
}

const harLinjeskift = (s: string) => /[\r\n]/.test(s);

/** Et `encoded-word` (RFC 2047) når teksten ikke er ren ASCII. Delt i biter på høyst 45 byte. */
function kodetOrd(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const biter: string[] = [];
  let bit = '';
  for (const tegn of s) {
    if (Buffer.byteLength(bit + tegn) > 45) {
      biter.push(bit);
      bit = '';
    }
    bit += tegn;
  }
  if (bit) biter.push(bit);
  return biter.map((b) => `=?UTF-8?B?${Buffer.from(b).toString('base64')}?=`).join('\r\n ');
}

/** «Navn <adresse>» med navnet kodet når det trengs. */
function adresseHode(s: string): string {
  const adr = adresse(s);
  const navn = s.includes('<') ? s.slice(0, s.lastIndexOf('<')).trim().replace(/^"|"$/g, '') : '';
  if (!navn) return `<${adr}>`;
  return /^[\x20-\x7e]*$/.test(navn) ? `"${navn.replace(/["\\]/g, '')}" <${adr}>` : `${kodetOrd(navn)} <${adr}>`;
}

const base64Linjer = (s: string) =>
  Buffer.from(s, 'utf8')
    .toString('base64')
    .replace(/.{1,76}/g, '$&\r\n');

/** Hele meldingen (hoder og innhold) med CRLF. */
export function lagMelding(brev: Brev, naa = new Date()): string {
  for (const v of [brev.fra, brev.til, brev.svarTil ?? '', brev.emne]) {
    if (harLinjeskift(v)) throw new Error('Linjeskift i et hode');
  }
  const grense = `skjold-${randomBytes(12).toString('hex')}`;
  const domene = adresse(brev.fra).split('@')[1] || 'skjold.invalid';
  const hoder = [
    `From: ${adresseHode(brev.fra)}`,
    `To: ${adresseHode(brev.til)}`,
    ...(brev.svarTil ? [`Reply-To: ${adresseHode(brev.svarTil)}`] : []),
    `Subject: ${kodetOrd(brev.emne)}`,
    `Date: ${naa.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${domene}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${grense}"`,
  ];
  return [
    ...hoder,
    '',
    `--${grense}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Linjer(brev.tekst),
    `--${grense}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Linjer(brev.html),
    `--${grense}--`,
    '',
  ].join('\r\n');
}

interface Svar {
  kode: number;
  linjer: string[];
}

/** Leser SMTP-svar (også flerlinjers «250-…») fra en socket. Kan bytte socket etter STARTTLS. */
function svarLeser() {
  let buf = '';
  const kø: string[] = [];
  let vent: (() => void) | null = null;
  let feil: Error | null = null;
  let sock: net.Socket | null = null;
  const vekk = () => {
    const v = vent;
    vent = null;
    v?.();
  };
  const data = (d: Buffer) => {
    buf += d.toString('utf8');
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      kø.push(buf.slice(0, i).replace(/\r$/, ''));
      buf = buf.slice(i + 1);
    }
    vekk();
  };
  const slutt = () => {
    feil ??= new Error('SMTP-serveren lukket forbindelsen');
    vekk();
  };
  const fikkFeil = (e: Error) => {
    feil ??= e;
    vekk();
  };
  return {
    koble(s: net.Socket) {
      if (sock) {
        sock.off('data', data);
        sock.off('end', slutt);
        sock.off('close', slutt);
        sock.off('error', fikkFeil);
      }
      buf = '';
      kø.length = 0;
      sock = s;
      s.on('data', data);
      s.on('end', slutt);
      s.on('close', slutt);
      s.on('error', fikkFeil);
    },
    løsne() {
      if (!sock) return;
      sock.off('data', data);
      sock.off('end', slutt);
      sock.off('close', slutt);
      sock.off('error', fikkFeil);
      sock = null;
    },
    feil(e: Error) {
      fikkFeil(e);
    },
    async svar(): Promise<Svar> {
      const linjer: string[] = [];
      for (;;) {
        while (!kø.length) {
          if (feil) throw feil;
          await new Promise<void>((r) => (vent = r));
        }
        const l = kø.shift()!;
        linjer.push(l);
        if (!/^\d{3}-/.test(l)) return { kode: Number(l.slice(0, 3)), linjer };
      }
    },
  };
}

class SmtpFeil extends Error {}

/** Sender ett brev. Kaster en feil med SMTP-svaret når noe går galt. */
export async function sendSmtp(o: SmtpOppsett, brev: Brev, valg: SmtpValg = {}): Promise<void> {
  const fra = adresse(brev.fra);
  const til = adresse(brev.til);
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(fra) || !/^[^\s@<>]+@[^\s@<>]+$/.test(til))
    throw new SmtpFeil('Ugyldig avsender eller mottaker');
  const melding = lagMelding(brev);
  const leser = svarLeser();
  const tlsValg = { servername: net.isIP(o.vert) ? undefined : o.vert, ...valg.tls };

  let sock: net.Socket = await new Promise<net.Socket>((resolve, reject) => {
    const s = o.sikker
      ? tls.connect({ host: o.vert, port: o.port, ...tlsValg }, () => resolve(s))
      : net.connect({ host: o.vert, port: o.port }, () => resolve(s));
    s.once('error', reject);
  });
  leser.koble(sock);
  const tid = setTimeout(() => {
    leser.feil(new SmtpFeil('SMTP-serveren svarte ikke i tide'));
    sock.destroy();
  }, valg.tidsavbrudd ?? 30_000);

  const skriv = (linje: string) => sock.write(linje + '\r\n');
  const forvent = async (koder: number[], hva: string) => {
    const r = await leser.svar();
    if (!koder.includes(r.kode)) throw new SmtpFeil(`${hva}: ${r.linjer.join(' ').slice(0, 300)}`);
    return r;
  };
  const kommando = async (linje: string, koder: number[], hva = linje.split(' ')[0]) => {
    skriv(linje);
    return forvent(koder, hva);
  };

  try {
    await forvent([220], 'Hilsen');
    let ehlo = await kommando('EHLO skjold', [250]);
    if (!o.sikker) {
      const harStartTls = ehlo.linjer.some((l) => /^250[- ]STARTTLS\b/i.test(l));
      if (harStartTls) {
        await kommando('STARTTLS', [220]);
        leser.løsne();
        sock = await new Promise<tls.TLSSocket>((resolve, reject) => {
          const s = tls.connect({ socket: sock, ...tlsValg }, () => resolve(s));
          s.once('error', reject);
        });
        leser.koble(sock);
        ehlo = await kommando('EHLO skjold', [250]);
      } else if (!LOKAL.has(o.vert)) {
        throw new SmtpFeil('SMTP-serveren støtter ikke STARTTLS. Bruk smtps:// eller en server med STARTTLS.');
      }
    }
    if (o.bruker) {
      const auth = ehlo.linjer.find((l) => /^250[- ]AUTH\b/i.test(l))?.toUpperCase() ?? '';
      if (/\bPLAIN\b/.test(auth) || !/\bLOGIN\b/.test(auth)) {
        const plain = Buffer.from(`\0${o.bruker}\0${o.passord ?? ''}`).toString('base64');
        await kommando(`AUTH PLAIN ${plain}`, [235], 'Innlogging');
      } else {
        await kommando('AUTH LOGIN', [334], 'Innlogging');
        await kommando(Buffer.from(o.bruker).toString('base64'), [334], 'Innlogging');
        await kommando(Buffer.from(o.passord ?? '').toString('base64'), [235], 'Innlogging');
      }
    }
    await kommando(`MAIL FROM:<${fra}>`, [250]);
    await kommando(`RCPT TO:<${til}>`, [250, 251]);
    await kommando('DATA', [354]);
    // Punktum først på en linje dobles (RFC 5321 4.5.2).
    sock.write(melding.replace(/\r\n\./g, '\r\n..') + '\r\n.\r\n');
    await forvent([250], 'Meldingen');
    skriv('QUIT');
  } finally {
    clearTimeout(tid);
    leser.løsne();
    sock.on('error', () => undefined);
    sock.end();
    sock.destroy();
  }
}
