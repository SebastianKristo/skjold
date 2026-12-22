import { requireOptionalNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import { useLayoutEffect, useEffect } from 'react';
import { api } from './api';
import { getSecret, setSecret } from './storage';
import { createStore, useStore } from './store';
import { localUri, useOffline } from './offline';
import { blank, offlineSnapshot, snapshot, type Snapshot } from './core/widget';
import type { HomeData } from './core/types';

const native = requireOptionalNativeModule<{ save(json: string): void }>('DriveWidget');
const pref = 'drive.widget';
const enabled = createStore(false);
export const useWidgetNames = () => useStore(enabled);
let startup = Promise.resolve();
export const widgetReady = () => startup;
let generation = 0;
let pending = 0;
let last: Snapshot = blank('login');
let connected = false;
let updated = 0;
let recent: Snapshot | undefined;
export const currentWidget = () => last;

// Serialiser lagring så et tidligere svar aldri kan gjenopprette navn etter utlogging.
let writing = Promise.resolve();
function persist(value: string | null) {
  writing = writing.then(() => setSecret(pref, value));
  return writing;
}

export function availableHere(id: string) {
  const local = localUri({ id, etag: '' });
  return !!api.user && !!local?.includes('/offline/' + encodeURIComponent(api.user.id) + '/');
}

function publish(s: Snapshot) {
  last = s;
  try { native?.save(JSON.stringify(s)); }
  catch { console.warn('Kunne ikke oppdatere Drive-widgeten'); }
}

export function clearWidgets() {
  ++generation;
  ++pending;
  request = undefined;
  connected = false;
  recent = undefined;
  enabled.set(false);
  publish(blank('login'));
  return persist(null);
}

// Hjem og widgeten kan etterspørre samme data ved oppstart.
let request: { token: string; version: number; promise: Promise<HomeData> } | undefined;
function fetchHome() {
  const { token, version } = api;
  if (request && request.token === token && request.version === version) return request.promise;
  const promise = api.client.home().finally(() => {
    if (request?.promise === promise) request = undefined;
  });
  request = { token, version, promise };
  return promise;
}

// Bare siste forespørsel fra denne økten får oppdatere widgeten.
export async function widgetHome(): Promise<HomeData> {
  const token = api.token;
  const seq = ++pending;
  const live = () => connected && enabled.get() && token === api.token && seq === pending && !api.demo;
  try {
    const home = await fetchHome();
    if (live()) {
      updated = Date.now();
      recent = snapshot(last.scope, home);
      publish(recent);
      void persist(JSON.stringify({ user: api.user?.id, scope: last.scope, recent }));
    }
    return home;
  } catch (e) {
    if (live()) publish(offlineSnapshot(recent ?? last, availableHere));
    throw e;
  }
}

export function setWidgetNames(value: boolean) {
  if (!connected) return;
  ++pending;
  enabled.set(value);
  recent = undefined;
  const scope = randomUUID();
  publish(blank(value ? 'loading' : 'private', scope));
  void persist(value ? JSON.stringify({ user: api.user?.id, scope }) : null);
  if (value) void widgetHome().catch(() => {});
}

export function useWidgetSync() {
  const off = useOffline();
  const user = api.user?.id;
  useLayoutEffect(() => {
    if (!native || !api.ready) return;
    const seq = ++generation;
    connected = false;
    enabled.set(false);
    recent = undefined;
    if (!api.loggedIn || !user || api.demo) { publish(blank('login')); return; }
    startup = writing.then(() => getSecret(pref)).then(raw => {
      if (seq !== generation) return;
      connected = true;
      let saved;
      try { saved = JSON.parse(raw ?? 'null'); } catch { /* privat */ }
      if (saved?.user !== user || !saved.scope) { publish(blank('private')); return; }
      enabled.set(true);
      recent = saved.recent;
      last = recent ?? blank('loading', saved.scope);
      void widgetHome().catch(() => {});
    });
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && enabled.get() && Date.now() - updated > 300000) void widgetHome().catch(() => {});
    });
    return () => { ++generation; sub.remove(); };
  }, [api.ready, api.token, user, api.demo]);
  useEffect(() => {
    if (last.state === 'offline' && recent) publish(offlineSnapshot(recent, availableHere));
  }, [off.files]);
}
