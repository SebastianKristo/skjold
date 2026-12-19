import { AppState } from 'react-native';
import { AudioModule, setAudioModeAsync } from 'expo-audio';
import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { enhet } from './enheter';
import { enhetUrl } from './logikk';
import { plan, type Metode, type Resultat } from './maaling';

export const kanMaale = true;
const naa = () => performance.now() / 1000;

async function send(vert: string, sti: string, body: ArrayBuffer | string, signal?: AbortSignal) {
  const kontroll = new AbortController();
  const stopp = () => kontroll.abort();
  const timer = setTimeout(stopp, 30000);
  signal?.addEventListener('abort', stopp);
  try {
    if (signal?.aborted) throw Error('Avbrutt');
    const r = await fetch(enhetUrl(vert, sti), {
      method: 'POST', headers: { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/octet-stream' },
      body, signal: kontroll.signal, redirect: 'error',
    });
    const data = await r.json();
    if (!r.ok || data?.error) throw Error(data?.error || 'Enheten avviste målingen.');
    return data;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stopp); }
}

export async function velgFil(vert: string, rom: boolean): Promise<string | undefined> {
  const valgt = await getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (valgt.canceled) return;
  const fil = new File(valgt.assets[0].uri);
  try {
    if (!(rom ? /\.json$/i : /\.(txt|cal|frd)$/i).test(valgt.assets[0].name) || !fil.size || fil.size > 256000) {
      throw Error('Velg en gyldig ' + (rom ? 'JSON-fil' : 'kalibreringsfil (.txt, .cal eller .frd)') + ' på maks 256 kB.');
    }
    const tekst = await fil.text();
    if (rom) return tekst;
    if (!tekst.trim()) throw Error('Filen er tom.');
    const svar = await send(vert, '/api/speakers/calibration', tekst);
    return 'Kalibrert med ' + svar.points + ' punkter.';
  } finally { if (fil.uri.startsWith(Paths.cache.uri + 'DocumentPicker/') && fil.exists) fil.delete(); }
}

let opptatt = false;
export async function maal(vert: string, metode: Metode, session: string, signal: AbortSignal, meld: (s: string) => void): Promise<Resultat> {
  if (opptatt) throw Error('En måling er allerede i gang.');
  opptatt = true;
  try {
    const id = (await enhet.status(vert)).id;
    if (!id || signal.aborted) throw Error('Kunne ikke bekrefte enheten.');
    const tilgang = await AudioModule.requestRecordingPermissionsAsync();
    if (!tilgang.granted) throw Error('Gi Musikk mikrofontilgang i innstillingene og prøv igjen.');
    if (signal.aborted || AppState.currentState !== 'active') throw Error('Måling avbrutt.');
    const lyd = new AudioModule.AudioStream({ sampleRate: 48000, channels: 1, encoding: 'int16' });
    const biter: Uint8Array[] = [];
    let antall = 0, frekvens = 0, avbrutt = false, start = 0, sti = '';
    let ferdig: (() => void) | undefined;
    const stopp = () => { avbrutt = true; lyd.stop(); ferdig?.(); };
    signal.addEventListener('abort', stopp);
    const synlig = AppState.addEventListener('change', s => { if (s !== 'active') stopp(); });
    const ab = lyd.addListener('audioStreamBuffer', b => {
      if (avbrutt || b.channels !== 1 || ![44100, 48000].includes(b.sampleRate) || antall >= 48000 * 2 * 50) return;
      if (frekvens && frekvens !== b.sampleRate) { stopp(); return; }
      frekvens = b.sampleRate;
      const del = new Uint8Array(b.data);
      biter.push(del); antall += del.byteLength;
    });
    const sjekk = () => { if (avbrutt || signal.aborted) throw Error('Måling avbrutt.'); };
    const vent = (ms: number) => new Promise<void>(resolve => {
      const t = setTimeout(resolve, ms);
      ferdig = () => { clearTimeout(t); resolve(); };
    });
    const frist = setTimeout(stopp, 50000);
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: false });
      sjekk();
      await lyd.start();
      sjekk();
      start = naa();
      meld('Måler … Hold mobilen i ro.');
      await vent(400);
      sjekk();
      if (!antall) throw Error('Ingen lyd fra mikrofonen.');
      const sendt = naa();
      const info = metode === 'plass' ? await enhet.send(vert, '/api/placement/start') :
        await enhet.send(vert, '/api/roomeq/sweep', { level: 0.25, delay: 1.5 });
      sjekk();
      const p = plan(metode, info, start, sendt, naa(), session);
      sti = p.sti;
      await vent(Math.max(0, p.sek - (naa() - start)) * 1000);
      sjekk();
      if (antall < (p.sek - 0.8) * frekvens * 2) throw Error('Ufullstendig opptak. Prøv på nytt.');
    } finally {
      clearTimeout(frist);
      signal.removeEventListener('abort', stopp);
      synlig.remove(); ab.remove(); lyd.stop(); lyd.release();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true });
    }
    sjekk();
    meld('Enheten analyserer lyden …');
    if ((await enhet.status(vert)).id !== id) throw Error('Enheten ble byttet. Opptaket ble forkastet.');
    sjekk();
    const pcm = new Uint8Array(antall);
    let pos = 0;
    for (const del of biter) { pcm.set(del, pos); pos += del.byteLength; }
    return await send(vert, sti + '&sr=' + frekvens, pcm.buffer, signal);
  } finally { opptatt = false; }
}
