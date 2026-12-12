// Skjold Stack · hva andre enn eieren får gjøre med proxyen, pingen og Minecraft-widgeten (brukes av server.js).
//
// Andre enn eieren får bare bruke hemmeligheter (${NAVN}) fra faner eieren har delt med dem, og bare mot vertene de
// hører til. Uten hemmeligheter: ingen adresser på hjemmenettet utenom dem i fanene som er delt. Det gjelder også
// pingen. Ellers kunne en delt bruker kartlagt hjemmenettet (hvilke maskiner og porter som svarer).
'use strict';

const MELDING = {
  hemmelig: 'Denne widgeten bruker eierens innstillinger. Be eieren dele fanen med deg.',
  kropp: 'Ingen tilgang',
  adresse: 'Ugyldig adresse',
  vert: 'Eierens innstillinger kan bare sendes til tjenestene i fanen eieren har delt.',
  hjemme: 'Adresser på hjemmenettet kan bare brukes fra faner eieren har delt med deg.'
};

/**
 * vurder({ p, sp, hode, kropp, u, brukere, sub, target, privatVert })
 * p: stien (/api/proxy, /api/ping eller /api/widgets/minecraft). sp: URLSearchParams. hode: x-proxy-headers (tekst).
 * kropp: kroppen ved POST o.l. til proxyen (tekst), ellers null. Gir { status, error } (avvist) eller { r, offentlig }.
 * offentlig: adressen må også sjekkes ved selve tilkoblingen (DNS-rebinding, trygg-tilkobling.js).
 */
async function vurder({ p, sp, hode = '', kropp = null, u, brukere, sub, target, privatVert }) {
  const mc = p === '/api/widgets/minecraft';
  const tekster = [sp.get('url') || '', sp.get('host') || (mc ? '${MINECRAFT_HOST}' : ''), String(hode || '')];
  try {
    const m = /^Basic\s+(.+)$/i.exec(Object.values(JSON.parse(hode || '{}')).find(v => /^Basic\s/i.test(v)) || '');
    if (m) tekster.push(Buffer.from(m[1], 'base64').toString());
  } catch (e) {}
  if (!brukere.kanBruke(u, ...tekster)) return { status: 403, error: MELDING.hemmelig };
  if (kropp != null) { if (!brukere.kanBruke(u, kropp)) return { status: 403, error: MELDING.kropp }; tekster.push(kropp) }
  const r = mc ? (sp.get('host') || '${MINECRAFT_HOST}') : sp.get('url') || '';
  let mål = null;
  try { const a = p === '/api/proxy' ? target(r) : sub(r); mål = new URL(/^[a-z][\w+.-]*:\/\//i.test(a) ? a : 'http://' + a) } catch (e) {}
  if (!mål || !mål.hostname) return { status: 400, error: MELDING.adresse };
  const v = brukere.verter(u, sub), vert = mål.host.toLowerCase(), hemmelig = tekster.some(t => /\$\{\w+\}/.test(t));
  if (hemmelig && !v.hemmelig.has(vert)) return { status: 403, error: MELDING.vert };
  const offentlig = !hemmelig && !v.alle.has(vert);
  if (offentlig && await privatVert(mål.hostname)) return { status: 403, error: MELDING.hjemme };
  return { r, offentlig };
}

module.exports = { vurder, MELDING };
