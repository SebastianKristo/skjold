// Rene hjelpefunksjoner for katalogen til Skjold Torget (testes i test/katalog.test.mjs).
// Ingen avhengigheter: Node 22.

/** Enkel glob: bare * (null eller flere tegn). */
export function passer(navn, monster) {
  const re = new RegExp('^' + monster.split('*').map((d) => d.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(navn);
}

/** Byggnummeret i tittelen, f.eks. «Skjold Drive for Android (bygg 3654281)». */
export function byggFraTittel(tittel) {
  const m = /bygg\s+(\d+)/i.exec(tittel || '');
  return m ? Number(m[1]) : null;
}

/** Første linje fra «aapt2 dump badging»: package: name='…' versionCode='…' versionName='…'. */
export function lesBadging(tekst) {
  const linje = (tekst || '').split('\n').find((l) => l.startsWith('package:')) || '';
  const felt = (navn) => {
    const m = new RegExp(`\\b${navn}='([^']*)'`).exec(linje);
    return m ? m[1] : null;
  };
  const kode = felt('versionCode');
  const label = /^application-label:'([^']*)'/m.exec(tekst || '');
  return {
    pakke: felt('name'),
    versjonskode: kode != null && /^\d+$/.test(kode) ? Number(kode) : null,
    versjon: felt('versionName'),
    navn: label ? label[1] : null,
  };
}

/** Fingeravtrykket (SHA-256, små bokstaver uten kolon) fra «apksigner verify --print-certs». */
export function lesSertifikat(tekst) {
  const m = /[Ss]igner.*certificate SHA-256 digest:\s*([0-9a-fA-F: ]+)/.exec(tekst || '');
  return m ? m[1].replace(/[\s:]/g, '').toLowerCase() : null;
}

/**
 * Velg utgivelsen for en app. utgivelse er en tagg, eller et prefiks som slutter på * (den nyeste, ikke utkast,
 * som har en fil som passer).
 */
export function velgUtgivelse(utgivelser, app) {
  const kandidater = utgivelser.filter((u) => !u.draft && passer(u.tag_name, app.utgivelse));
  kandidater.sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at));
  return kandidater.find((u) => velgFil(u, app)) || null;
}

/** Fila (asset) i utgivelsen som passer med app.fil. */
export function velgFil(utgivelse, app) {
  return (utgivelse?.assets || []).find((a) => passer(a.name, app.fil)) || null;
}

/** Kan forrige oppføring brukes om igjen? Bare når det er nøyaktig den samme fila (samme id og tidspunkt). */
export function kanGjenbrukes(forrige, fil) {
  return Boolean(
    forrige && fil && forrige.kilde && forrige.kilde.id === fil.id && forrige.kilde.oppdatert === fil.updated_at &&
      forrige.sha256 && forrige.versjonskode,
  );
}

/** «Kommer»-oppføringen: appen finnes i lista, men ingen APK ennå. */
export function kommer(app, ikonUrl) {
  return {
    id: app.id,
    navn: app.navn,
    pakke: app.pakke,
    beskrivelse: app.beskrivelse,
    ikon: ikonUrl,
    tv: Boolean(app.tv),
    selv: Boolean(app.selv),
    kommer: true,
  };
}

/** Den ferdige oppføringen i katalog.json. info = { versjonskode, versjon, sha256, sertifikat }. */
export function oppforing(app, { utgivelse, fil, info, ikonUrl }) {
  return {
    id: app.id,
    navn: app.navn,
    pakke: app.pakke,
    beskrivelse: app.beskrivelse,
    ikon: ikonUrl,
    apk: fil.browser_download_url,
    side: utgivelse.html_url,
    versjonskode: info.versjonskode,
    versjon: info.versjon || String(info.versjonskode),
    storrelse: fil.size,
    sha256: info.sha256,
    sertifikat: info.sertifikat || null,
    oppdatert: fil.updated_at,
    tv: Boolean(app.tv),
    selv: Boolean(app.selv),
    kommer: false,
    kilde: { id: fil.id, oppdatert: fil.updated_at },
  };
}

/** Sjekker apper.json: unike id-er og pakkenavn, alle felt som trengs. Gir en liste med feil (tom = alt i orden). */
export function sjekkApper(liste) {
  const feil = [];
  const ider = new Set();
  const pakker = new Set();
  for (const a of liste.apper || []) {
    for (const f of ['id', 'navn', 'pakke', 'beskrivelse', 'utgivelse', 'fil', 'ikon']) {
      if (!a[f] || typeof a[f] !== 'string') feil.push(`${a.id || '?'}: mangler «${f}»`);
    }
    if (ider.has(a.id)) feil.push(`${a.id}: id-en er brukt to ganger`);
    if (pakker.has(a.pakke)) feil.push(`${a.id}: pakkenavnet ${a.pakke} er brukt to ganger`);
    if (a.id && !/^[a-z0-9-]+$/.test(a.id)) feil.push(`${a.id}: id kan bare ha a-z, 0-9 og -`);
    if (a.pakke && !/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(a.pakke)) feil.push(`${a.id}: rart pakkenavn ${a.pakke}`);
    ider.add(a.id);
    pakker.add(a.pakke);
  }
  if ((liste.apper || []).filter((a) => a.selv).length !== 1) feil.push('nøyaktig én app skal ha «selv»: true (Torget selv)');
  return feil;
}

/** En tidligere APK kan bare brukes hvis den ligger på en egen, varig adresse. */
export function historikk(ny, gammel) {
  if (!gammel || gammel.pakke !== ny.pakke || !ny.sertifikat || gammel.sertifikat !== ny.sertifikat) return [];
  const { versjon, versjonskode, storrelse, sha256, sertifikat, oppdatert, endringer, arkiv } = gammel;
  const bygg = [{ versjon, versjonskode, storrelse, sha256, sertifikat, oppdatert, endringer, apk: arkiv },
    ...(gammel.historikk || [])];
  const sett = new Set();
  return bygg.filter(b => {
    if (!b.apk || b.sertifikat !== ny.sertifikat || b.versjonskode >= ny.versjonskode || sett.has(b.versjonskode)) return false;
    sett.add(b.versjonskode);
    return true;
  }).sort((a, b) => b.versjonskode - a.versjonskode).slice(0, 30);
}
