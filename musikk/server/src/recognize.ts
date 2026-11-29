import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// «Hvilken sang er dette?» for Android og web: appen tar opp noen sekunder, serveren gjenkjenner sangen
// med scripts/recognize.py (shazamio, samme database som Shazam). iPhone/iPad/Mac bruker Apples ShazamKit.

export interface Recognized { title: string; artist: string; album?: string; cover?: string; isrc?: string; appleMusicUrl?: string }
export type Recognizer = (audio: Buffer, contentType: string) => Promise<Recognized | null>;

const ext = (ct: string) => (/webm/.test(ct) ? 'webm' : /ogg/.test(ct) ? 'ogg' : /wav/.test(ct) ? 'wav' : /mpeg|mp3/.test(ct) ? 'mp3' : /aac/.test(ct) ? 'aac' : 'm4a');

export const recognizeCommand = () => process.env.KLANG_RECOGNIZE ?? '';

export const defaultRecognizer: Recognizer = async (audio, contentType) => {
  const cmd = recognizeCommand().trim().split(/\s+/).filter(Boolean);
  if (!cmd.length) throw new Error('Gjenkjenning av sanger er ikke installert på serveren (oppdater Docker-imaget)');
  const dir = mkdtempSync(join(tmpdir(), 'klang-rec-'));
  const file = join(dir, `opptak.${ext(contentType)}`);
  writeFileSync(file, audio);
  try {
    const out = await new Promise<string>((res, rej) =>
      execFile(cmd[0], [...cmd.slice(1), file], { timeout: 45_000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => (err && !stdout ? rej(err) : res(stdout))),
    );
    const line = out.trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? '{}';
    const j = JSON.parse(line) as { match?: Recognized | null; error?: string };
    if (j.error) throw new Error(j.error);
    return j.match ?? null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
