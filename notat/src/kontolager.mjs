// Én fast lagringsplass per server og konto. En adresseendring på samme økt
// (hjemme/ute) skal ikke flytte data mellom lagringsplasser.
export const AUTH = 'marg:auth';
const EIER = 'marg:eldre-eier';

export function kontoId(server, person) {
  const url = new URL(server);
  const epost = person.email?.trim().toLowerCase();
  if (!['http:', 'https:'].includes(url.protocol) || !epost || !Number.isSafeInteger(person.id) || person.id < 1)
    throw new Error('Kunne ikke bekrefte kontoen på serveren.');
  return JSON.stringify([url.origin + url.pathname.replace(/\/+$/, ''), person.id, epost]);
}

// Den gamle lagringsplassen kan bare knyttes til en allerede innlogget
// bruker. Ikke kopier store arbeidsområder eller gjett eier ved ny innlogging.
export function bindEldre(lager, auth, server, person) {
  if (!auth.token || auth.konto || !person.id || !auth.email ||
      auth.email.trim().toLowerCase() !== person.email?.trim().toLowerCase()) return;
  const aktiv = JSON.parse(lager.getItem(AUTH) || '{}');
  if (aktiv.token !== auth.token || lager.getItem(EIER) !== null) return;
  lager.setItem(EIER, kontoId(server, person));
}

export function lesOmråde(lager, auth) {
  if (!auth.token) return { nøkkel: () => null, data: null };
  const eldre = !auth.konto || lager.getItem(EIER) === auth.konto;
  const nøkkel = navn => eldre ? navn : navn + ':' + auth.konto;
  const rå = lager.getItem(nøkkel('marg:v1'));
  const data = rå === null ? null : JSON.parse(rå);
  if (rå !== null && (!data?.pages || typeof data.pages !== 'object' || Array.isArray(data.pages)))
    throw new Error('Den lokale kopien kunne ikke leses.');
  return { nøkkel, data };
}

export function lagreLokalt(lager, nøkkel, data) {
  if (!nøkkel) return true;
  try {
    lager.setItem(nøkkel, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function sammeØkt(lager, token) {
  return JSON.parse(lager.getItem(AUTH) || '{}').token === token;
}

// Nytt arbeidsområde når serveren ikke har noe lagret ennå (ny konto). Radene er en liste.
export const tomtOmråde = () => ({ pages: {}, rows: [], recent: [], priv: [] });

// Rader fra en eldre eller skadet kopi kan ha feil form. Da starter vi uten rader i stedet for å krasje.
export const rader = d => Array.isArray(d?.rows) ? d.rows : [];
// Har området minst én side? Uten sider har appen ingenting å vise. Da starter den med eksempelsidene,
// på samme måte som for en helt ny konto.
export const harSider = d => !!d && typeof d.pages === 'object' && d.pages !== null && Object.keys(d.pages).length > 0;
