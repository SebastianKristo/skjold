// Fast id for denne serveren: en tilfeldig UUID som lages første gang den trengs og lagres i innstillingene.
//
// Den er ikke hemmelig og står i GET /api/system/info. Appene bruker den til å sjekke at en lokal adresse
// (for eksempel http://192.168.1.20:7979) er den samme serveren de er logget inn på, og ikke en annen maskin med
// samme IP på et annet nett. Da sendes tokenet aldri til feil server. Uavhengig av Skjold Cloud (cloudServerId).
import crypto from 'node:crypto';
import { getSettings, updateSettings } from './settings.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Serverens faste id. Lages og lagres første gang; deretter er den den samme, også etter en omstart. */
export function serverId(): string {
  const saved = getSettings().serverId;
  if (typeof saved === 'string' && UUID.test(saved)) return saved.toLowerCase();
  const id = crypto.randomUUID();
  updateSettings({ serverId: id }, { internal: true });
  return id;
}
