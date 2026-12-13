// Miljøvariabler, samme navn som deploy/generators.js skriver i .env.
const bool = v => String(v).toLowerCase() === 'true';
const env = process.env;

// Det felles e-postoppsettet i Skjold (docs/epost.md i skjold-repoet): SKJOLD_EPOST_SMTP_URL, SKJOLD_EPOST_FRA og
// SKJOLD_EPOST_SVAR_TIL. smtps:// er TLS fra start (465), smtp:// krever STARTTLS (587), unntatt en lokal videresender.
export function lesEpostUrl(url, fra = '', svarTil = '') {
  if (!url) return null;
  let u;
  try { u = new URL(String(url).trim()) } catch { return null }
  const tls = u.protocol === 'smtps:';
  if (!tls && u.protocol !== 'smtp:') return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host) return null;
  let user = '', pass = '';
  try { user = decodeURIComponent(u.username); pass = decodeURIComponent(u.password) } catch { return null }
  const lokal = ['127.0.0.1', '::1', 'localhost'].includes(host);
  return {
    host, port: Number(u.port || (tls ? 465 : 587)), sec: tls ? 'tls' : lokal ? 'none' : 'starttls', user, pass,
    from: String(fra || '').trim() || (/^[^\s@]+@[^\s@]+$/.test(user) ? `Skjold <${user}>` : ''),
    replyTo: String(svarTil || '').trim(), kilde: 'skjold-epost'
  };
}

export function loadConfig(over = {}) {
  const e = { ...env, ...over };
  return {
    // I containeren er KOBLING_PORT vertsporten (compose mapper den til 8080); KOBLING_LISTEN_PORT vinner.
    port: Number(e.KOBLING_LISTEN_PORT || e.KOBLING_PORT || 8080),
    httpsPort: Number(e.KOBLING_HTTPS_PORT || 8443),
    // Porten utenfra (vertsporten i Docker) brukes i delingslenker via DuckDNS
    extPort: Number(e.KOBLING_PORT || e.KOBLING_LISTEN_PORT || 8080),
    publicUrl: e.KOBLING_PUBLIC_URL || '',
    // Skjold Cloud (kobling med kode og Skjold-adressen). Kan overstyres for testing.
    cloudUrl: e.SKJOLD_CLOUD_URL || 'https://hjem.skjold-lab.com',
    // Koblingsnøkkel (skk_…) for automatisk kobling. Vinner over nøkkelen som er lagret i innstillingene.
    cloudKey: String(e.SKJOLD_CLOUD_KEY || '').trim(),
    // Valgfri adresse i hjemmenettet som Skjold Cloud viser, f.eks. http://192.168.1.20:8080
    localUrl: e.KOBLING_LOCAL_URL || '',
    // proxmox (native, med kobling-update) eller docker; bestemmer hvordan «Oppdater nå» virker
    install: e.KOBLING_INSTALL || '',
    updateRepo: e.KOBLING_UPDATE_REPO || 'SebastianKristo/latex-editor',
    dataDir: e.KOBLING_DATA || '/data',
    webDir: e.KOBLING_WEB_DIR || '',
    adminEmail: e.KOBLING_ADMIN_EMAIL || '',
    adminPassword: e.KOBLING_ADMIN_PASSWORD || '',
    duck: {
      on: bool(e.DUCKDNS_ENABLED), domain: e.DUCKDNS_SUBDOMAIN || '', token: e.DUCKDNS_TOKEN || '',
      interval: Number(e.DUCKDNS_INTERVAL_MIN || 5), ipv6: bool(e.DUCKDNS_IPV6), tls: bool(e.TLS_LETSENCRYPT)
    },
    smb: {
      on: bool(e.BACKUP_ENABLED), host: e.BACKUP_SMB_HOST || '', share: e.BACKUP_SMB_SHARE || 'backup', path: e.BACKUP_SMB_PATH || 'kobling',
      user: e.BACKUP_SMB_USER || '', pass: e.BACKUP_SMB_PASS || '', domain: e.BACKUP_SMB_DOMAIN || 'WORKGROUP', ver: e.BACKUP_SMB_VERSION || '3.0',
      cron: e.BACKUP_CRON || '0 3 * * *', keep: Number(e.BACKUP_KEEP || 14),
      include: (e.BACKUP_INCLUDE || 'docs,figs,hist,users').split(',').filter(Boolean)
    },
    // SKJOLD_EPOST_SMTP_URL vinner over de gamle SMTP_*-variablene.
    smtp: lesEpostUrl(e.SKJOLD_EPOST_SMTP_URL, e.SKJOLD_EPOST_FRA, e.SKJOLD_EPOST_SVAR_TIL)
      ? { ...lesEpostUrl(e.SKJOLD_EPOST_SMTP_URL, e.SKJOLD_EPOST_FRA, e.SKJOLD_EPOST_SVAR_TIL), notify: e.NOTIFY_COMMENTS !== 'false' }
      : {
      host: e.SMTP_HOST || '', port: Number(e.SMTP_PORT || 587), sec: e.SMTP_SECURITY || 'starttls',
      user: e.SMTP_USER || '', pass: e.SMTP_PASS || '', from: e.SMTP_FROM || '', notify: e.NOTIFY_COMMENTS !== 'false'
    },
    deploy: {},
    update: { channel: 'stable', auto: false, time: '04:00', backup: true, notify: true }
  };
}
