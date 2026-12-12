// Skjold Backup · adresser Backup selv henter fra (helsesjekk, varsler, Skjold Musikk)
//
// Bare http og https, ingen brukernavn/passord i adressen, og aldri metadata-tjenestene til skyleverandører
// (169.254.x.x, fd00:ec2::254, metadata.google.internal) eller 0.0.0.0. Adresser på hjemmenettet og tailnetet er lov:
// det er der tjenestene står. Svarene videresendes aldri til nettleseren, bare status.
'use strict';
const net = require('net');

const FORBUDT_VERT = /^(metadata(\.google\.internal)?|metadata\.azure\.com|instance-data(\.ec2\.internal)?)$/i;

function sjekkUrl(u) {
  let x; try { x = new URL(String(u || '')) } catch (e) { throw new Error('Ugyldig adresse') }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') throw new Error('Adressen må starte med http:// eller https://');
  if (x.username || x.password) throw new Error('Ikke legg brukernavn eller passord i adressen');
  let h = x.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  // IPv4 pakket i IPv6 ([::ffff:169.254.169.254] blir [::ffff:a9fe:a9fe]): sjekk den som IPv4
  const m = /^::ffff:(?:([0-9a-f]{1,4}):([0-9a-f]{1,4})|(\d+\.\d+\.\d+\.\d+))$/.exec(h);
  if (m) h = m[3] || [parseInt(m[1], 16) >> 8, parseInt(m[1], 16) & 255, parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255].join('.');
  if (FORBUDT_VERT.test(h)) throw new Error('Den adressen er ikke tillatt');
  if (net.isIPv4(h) && (/^169\.254\./.test(h) || /^0\./.test(h))) throw new Error('Den adressen er ikke tillatt');
  if (net.isIPv6(h) && (/^fe[89ab][0-9a-f]:/i.test(h) || /^fd00:ec2::254$/i.test(h) || h === '::')) throw new Error('Den adressen er ikke tillatt');
  return x.toString();
}
const erTrygg = u => { try { sjekkUrl(u); return true } catch (e) { return false } };

// Fjerner hemmeligheter fra tekst som skal i loggen (nøkler, token i adresser).
function vask(s) {
  return String(s == null ? '' : s)
    .replace(/(tskey-[\w-]{4})[\w-]+/g, '$1••••')
    .replace(/\bskk_[\w-]+/g, 'skk_••••')
    .replace(/([?&](?:key|token|auth|access_token|nokkel|kode|k)=)[^&\s]+/gi, '$1••••')
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1••••@')
    .replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1••••');
}

module.exports = { sjekkUrl, erTrygg, vask };
