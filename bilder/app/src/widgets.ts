import { AppState } from 'react-native';
import { api, ApiError } from './api';
import { getJson, setJson } from './storage';
import { albumCard, emptyChoice, memoryCard, rotateCards, type Choice } from './widgetData';
import { publish, widgetsAvailable } from './widgetBridge';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';

let generation = 0;
let last = 0;
let identity = '';
let saving = Promise.resolve();
const account = () => (api.loggedIn && !api.demo && api.user?.id ? JSON.stringify([api.serverUrl, api.user.id]) : '');
const key = async (id: string) => 'widget.' + (await digestStringAsync(CryptoDigestAlgorithm.SHA256, id));

export async function selection() {
  return getJson<Choice>(await key(account()), emptyChoice);
}

export async function choose(choice: Choice) {
  const id = account();
  if (!id) return;
  ++generation;
  await publish('photos', { cards: [] });
  saving = saving.then(async () => setJson(await key(id), choice));
  await saving;
  if (account() === id) await refresh();
}

async function thumb(asset: { id: string }) {
  const response = await fetch(api.fileUrl(asset.id, 'thumb'), {
    headers: { Authorization: 'Bearer ' + api.token },
    cache: 'no-store',
  });
  if (!response.ok) throw new ApiError(response.status, 'Miniatyr utilgjengelig');
  const blob = await response.blob();
  if (blob.size > 450000) throw Error('For stor miniatyr');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

async function refresh() {
  const id = account();
  if (!id || !widgetsAvailable) return;
  const seq = ++generation;
  const current = () => seq === generation && account() === id;
  last = Date.now();
  try {
    const choice = await selection();
    if (!current()) return;
    const cards = [];
    if (choice.memories) {
      const memory = (await api.allMemories()).map(memoryCard).find(Boolean);
      if (memory) cards.push(memory);
    }
    for (const album of choice.albums.slice(0, 3)) {
      if (!current()) return;
      try {
        const card = albumCard(await api.album(album));
        if (card) cards.push(card);
      } catch (e) {
        if (!(e instanceof ApiError && [403, 404].includes(e.status))) throw e;
      }
    }
    const output = [];
    for (const { images, ...card } of rotateCards(cards.slice(0, 3), Date.now())) {
      if (!current()) return;
      output.push({ ...card, pics: await Promise.all(images.slice(0, output.length ? 1 : 3).map(thumb)) });
    }
    if (current() && (output.length || choice.memories || choice.albums.length))
      await publish('photos', { cards: output, updated: Date.now() });
  } catch (e) {
    if (current())
      await publish(e instanceof ApiError && [401, 403, 404].includes(e.status) ? 'photos' : 'offline', { cards: [] });
  }
}

export function watchWidgets() {
  if (!widgetsAvailable) return;
  let version = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function update() {
    if (!api.ready) return;
    const id = account();
    if (identity !== id || !id) {
      ++generation;
      identity = id;
      if (!id) void publish('clear');
      version = -1;
    }
    if (!id || version === api.version) return;
    if (version >= 0) {
      ++generation;
      void publish('photos', { cards: [] });
    }
    version = api.version;
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), 500);
  }
  update();
  const off = api.subscribe(update);
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active' && Date.now() - last > 30 * 60 * 1000) void refresh();
  });
  return () => {
    clearTimeout(timer);
    sub.remove();
    off();
    ++generation;
  };
}
