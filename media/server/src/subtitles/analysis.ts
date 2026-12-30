import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config.js';
import { run } from '../library/probe.js';
import { badRequest } from '../util/misc.js';
import { normalizeLang } from '../util/lang.js';
import type { Cue } from './format.js';

// Bare egne linjer med kjente, entydige reklamefraser.
const promotion =
  /^(?:(?:download|watch|stream|last ned|se flere)\b.{0,75}(?:subtitles?|undertekster|movies|filmer).{0,45}(?:https?:\/\/|www\.)\S+|(?:www\.)?(?:opensubtitles\.(?:org|com)|subscene\.com|yts\.(?:mx|ag))\/?|(?:get|try) (?:your )?free (?:subtitles|trial) (?:at|on) (?:https?:\/\/|www\.)\S+)$/i;
const terms: Record<string, string> = {
  nor: 'jeg ikke det hva hvor skal deg bare nå hvorfor også dere noe hvis meg kommer gjøre veldig hun sier fra vi er',
  dan: 'jeg ikke det hvad hvor skal dig bare nu hvorfor også jer noget hvis mig kommer gøre meget hun siger fra vi er',
  swe: 'jag inte det vad var ska dig bara nu varför också ni något om mig kommer göra mycket hon säger från vi är',
  eng: 'i you the and not that with what your we this have how can know just there they will would about',
  fin: 'minä sinä että olen olet hän on ei en mitä tämä me se niin miksi mutta myös vain voi ole nyt',
};
export function analyze(cues: Cue[], label: string | null) {
  const counts = new Map<string, number>(),
    ads: number[] = [];
  let errors = 0,
    fast = 0;
  for (const [i, c] of cues.entries()) {
    const text = c.text.replace(/<[^>]+>/g, '').trim();
    if (!text || c.end <= c.start || c.start < 0 || (i && c.start < cues[i - 1]!.end - 0.08)) errors++;
    if (text.length > 22 * (c.end - c.start)) fast++;
    if (promotion.test(text)) ads.push(i);
    for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) counts.set(word, 1 + (counts.get(word) ?? 0));
  }
  const scores = Object.entries(terms)
    .map(([lang, words]) => ({ lang, n: words.split(' ').reduce((n, w) => n + Math.min(counts.get(w) ?? 0, 6), 0) }))
    .sort((a, b) => b.n - a.n);
  const first = scores[0]!,
    language = first.n >= 10 && first.n >= scores[1]!.n * 1.2 ? first.lang : null;
  const mismatch = !!language && !!label && label !== 'und' && normalizeLang(label) !== language;
  const score = cues.length
    ? Math.max(0, 100 - Math.round((errors * 100 + fast * 45 + ads.length * 80) / cues.length) - (mismatch ? 20 : 0))
    : 0;
  return { score, errors, fast, ads, language, mismatch, count: cues.length };
}

// Korrelasjon av tekstvinduene med taleenergi i 100 ms ruter. Svake eller flertydige treff lagres aldri.
export function alignment(cues: Cue[], energy: number[]) {
  const mask = new Uint8Array(energy.length);
  for (const c of cues) mask.fill(1, Math.max(0, Math.round(c.start * 10)), Math.max(0, Math.round(c.end * 10)));
  const avg = energy.reduce((a, b) => a + b, 0) / energy.length;
  const hits = [];
  for (let shift = -150; shift <= 150; shift++) {
    let yes = 0,
      no = 0,
      yn = 0,
      nn = 0;
    for (let i = 150; i < mask.length - 150; i++) {
      const value = energy[i + shift]! - avg;
      if (mask[i]) {
        yes += value;
        yn++;
      } else {
        no += value;
        nn++;
      }
    }
    if (yn < 80 || nn < 80) return null;
    hits.push({ shift, score: yes / yn - no / nn });
  }
  hits.sort((a, b) => b.score - a.score);
  const best = hits[0]!,
    other = hits.find((h) => Math.abs(h.shift - best.shift) > 10)!;
  if (best.score < 0.12 || best.score - other.score < 0.04 || Math.abs(best.shift) === 150) return null;
  return best.shift * 100;
}
export async function audioOffset(file: string, cues: Cue[]) {
  if (!path.isAbsolute(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
    throw badRequest('Lydfilen er ikke tilgjengelig lokalt');
  const { stdout, code } = await run(
    config.ffmpeg,
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-i',
      file,
      '-t',
      '600',
      '-map',
      '0:a:0',
      '-vn',
      '-ac',
      '1',
      '-ar',
      '4000',
      '-af',
      'highpass=f=200,lowpass=f=1650',
      '-f',
      's16le',
      '-',
    ],
    { timeoutMs: 60000, maxBuffer: 6000000 },
  );
  if (code !== 0) throw badRequest('Kunne ikke analysere første lydspor');
  const energy = [];
  for (let i = 0; i + 800 <= stdout.length; i += 800) {
    let sum = 0;
    for (let j = i; j < i + 800; j += 2) sum += stdout.readInt16LE(j) ** 2;
    energy.push(Math.log(1 + Math.sqrt(sum / 400)));
  }
  return alignment(cues, energy);
}
