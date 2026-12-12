import net, { type AddressInfo } from 'node:net';

export interface MottattBrev {
  fra: string;
  til: string[];
  data: string;
  auth: string[];
  /** Emnet, dekodet. */
  emne: string;
  /** Ren tekst og HTML, dekodet fra base64. */
  tekst: string;
  html: string;
}

const dekodHode = (s: string) => s.replace(/=\?UTF-8\?B\?([^?]+)\?=\s*/gi, (_, b) => Buffer.from(b, 'base64').toString('utf8')).replace(/\r\n /g, '');

function del(data: string, type: string): string {
  const i = data.indexOf(`Content-Type: ${type}`);
  if (i < 0) return '';
  const start = data.indexOf('\r\n\r\n', i) + 4;
  const slutt = data.indexOf('\r\n--', start);
  return Buffer.from(data.slice(start, slutt).replace(/\s+/g, ''), 'base64').toString('utf8');
}

/** En liten SMTP-server på 127.0.0.1 for testene (uten TLS, som en lokal videresender). */
export async function falskSmtp(opts: { avvis?: boolean } = {}) {
  const brev: MottattBrev[] = [];
  const server = net.createServer((s) => {
    let buf = '';
    let iData = false;
    let cur: Partial<MottattBrev> & { til: string[]; auth: string[] } = { til: [], auth: [] };
    s.write('220 falsk ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString('utf8');
      for (;;) {
        if (iData) {
          const slutt = buf.indexOf('\r\n.\r\n');
          if (slutt < 0) return;
          const data = buf.slice(0, slutt).replace(/\r\n\.\./g, '\r\n.');
          buf = buf.slice(slutt + 5);
          iData = false;
          const emne = dekodHode(data.match(/^Subject: (.*(?:\r\n .*)*)/m)?.[1] ?? '');
          brev.push({ fra: cur.fra ?? '', til: cur.til, auth: cur.auth, data, emne, tekst: del(data, 'text/plain'), html: del(data, 'text/html') });
          cur = { til: [], auth: [] };
          s.write('250 OK mottatt\r\n');
          continue;
        }
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const linje = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const k = linje.toUpperCase();
        if (k.startsWith('EHLO')) s.write('250-falsk\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        else if (k.startsWith('AUTH PLAIN')) {
          cur.auth.push(Buffer.from(linje.slice(11), 'base64').toString('utf8'));
          s.write(opts.avvis ? '535 Feil passord\r\n' : '235 OK\r\n');
        } else if (k.startsWith('MAIL FROM:')) {
          cur.fra = linje.slice(10);
          s.write('250 OK\r\n');
        } else if (k.startsWith('RCPT TO:')) {
          cur.til.push(linje.slice(8));
          s.write('250 OK\r\n');
        } else if (k === 'DATA') {
          iData = true;
          s.write('354 Send\r\n');
        } else if (k === 'QUIT') {
          s.end('221 Ha det\r\n');
        } else s.write('500 Ukjent\r\n');
      }
    });
    s.on('error', () => undefined);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    brev,
    port,
    url: `smtp://ikke-svar%40eksempel.no:hemmelig@127.0.0.1:${port}`,
    lukk: () => new Promise<void>((r) => server.close(() => r())),
  };
}
