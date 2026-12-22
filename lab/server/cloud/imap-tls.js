import net from 'node:net';
import tls from 'node:tls';

const toPem = (raw) => `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

// Leser sertifikatet serveren viser (direkte TLS eller etter STARTTLS) uten å stole på det.
export function probeCert({ host, port, security }, timeout = 8000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err, v) => { if (done) return; done = true; clearTimeout(timer); try { sock?.destroy(); plain?.destroy(); } catch { /* lukket */ } err ? reject(err) : resolve(v); };
    const timer = setTimeout(() => finish(Object.assign(new Error('Tidsavbrudd'), { code: 'ETIMEDOUT' })), timeout);
    let sock, plain;
    const upgrade = (opts) => {
      sock = tls.connect({ ...opts, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false }, () => {
        const c = sock.getPeerCertificate(true);
        if (!c?.raw) return finish(new Error('Serveren viste ikke noe sertifikat'));
        finish(null, { pem: toPem(c.raw), fingerprint: c.fingerprint256, subject: c.subject?.CN ?? '', issuer: c.issuer?.CN ?? '', authorized: sock.authorized, error: sock.authorizationError ? String(sock.authorizationError) : null, validTo: c.valid_to });
      });
      sock.on('error', finish);
    };
    if (security === 'tls') return upgrade({ host, port });
    plain = net.connect({ host, port });
    let buf = '', stage = 'greet';
    plain.on('error', finish);
    plain.on('data', (d) => {
      buf += d.toString('latin1');
      if (!buf.includes('\r\n')) return;
      if (stage === 'greet') { buf = ''; stage = 'starttls'; plain.write('a1 STARTTLS\r\n'); return; }
      if (stage === 'starttls' && /a1 /.test(buf)) {
        if (!/a1 OK/i.test(buf)) return finish(Object.assign(new Error('Serveren støtter ikke STARTTLS'), { code: 'NOSTARTTLS' }));
        plain.removeAllListeners('data'); stage = 'tls';
        upgrade({ socket: plain, host, port });
      }
    });
  });
}

// TLS-oppsett for ImapFlow: vanlig sjekk for offentlige sertifikater, pinnet sertifikat for selvsignerte (Bridge).
export function tlsOptions(pin) {
  if (!pin?.pem) return {};
  return { ca: [pin.pem], checkServerIdentity: (_host, cert) => (cert.fingerprint256 === pin.fingerprint ? undefined : Object.assign(new Error('Sertifikatet stemmer ikke med det som er pinnet'), { code: 'PIN_MISMATCH' })) };
}
