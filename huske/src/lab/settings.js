// Skjold Huske · innstillingene for hele serveren, med samme form som cfg() i Skjoldlab (server/settings.js).
// Bare det Huske bruker: Home Assistant (ha_url, ha_token). Miljøvariablene HA_URL og HA_TOKEN går foran det en
// administrator har lagret i Innstillinger. Tokenet sendes aldri til nettleseren.
import { kv, OWNER } from './db.js';

const MILJO = { ha_url: 'HA_URL', ha_token: 'HA_TOKEN' };
export function cfg(key) {
  const env = MILJO[key] ? String(process.env[MILJO[key]] ?? '').trim() : '';
  if (env) return env;
  const v = (kv.get(OWNER, 'huske_cfg', {}) ?? {})[key];
  return typeof v === 'string' ? v : '';
}
/** Lagrer verdier (null fjerner). Bare src/app.js kaller denne, og bare for administratorer. */
export function setCfg(patch) {
  const cur = { ...(kv.get(OWNER, 'huske_cfg', {}) ?? {}) };
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === '') delete cur[k]; else cur[k] = String(v); }
  kv.set(OWNER, 'huske_cfg', cur);
}
/** Kommer verdien fra miljøet (og kan ikke endres i Innstillinger)? */
export const fraMiljo = (key) => !!(MILJO[key] && String(process.env[MILJO[key]] ?? '').trim());
