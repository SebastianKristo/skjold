import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

/** Klienten mot ML-tjenesten (bilder/ml). Grensesnittet står i bilder/docs/KONTRAKT.md. */
export interface MlFace {
  box: [number, number, number, number];
  score: number;
  embedding: number[];
}
export interface MlObject {
  label_en: string;
  label: string;
  score: number;
  box: [number, number, number, number];
}

export class MlError extends Error {}

export class MlClient {
  constructor(readonly url: string, private fetcher: typeof fetch = fetch) {}

  get enabled() {
    return Boolean(this.url);
  }

  private async postImage<T>(path: string, file: string): Promise<T> {
    if (!this.url) throw new MlError('Maskinlæring er slått av (ML_URL er tom)');
    const form = new FormData();
    form.append('image', new Blob([await readFile(file)], { type: 'image/webp' }), 'bilde.webp');
    const r = await this.fetcher(`${this.url}${path}`, { method: 'POST', redirect:'error', body: form, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new MlError(`ML-tjenesten svarte ${r.status} på ${path}`);
    return (await r.json()) as T;
  }

  async faces(file: string): Promise<MlFace[]> {
    return (await this.postImage<{ faces?: MlFace[] }>('/faces', file)).faces ?? [];
  }

  async objects(file: string): Promise<MlObject[]> {
    return (await this.postImage<{ objects?: MlObject[] }>('/objects', file)).objects ?? [];
  }

  async clipImage(file: string, labels?:string[]): Promise<number[]> {
    const svar = await this.postImage<{ embedding?: number[]; labels?: {label:string}[] }>(labels?'/clip/image?labels=true':'/clip/image',file);
    const e = svar.embedding;
    if(labels) for(const l of svar.labels??[]) if(l.label) labels.push(l.label);
    if (!Array.isArray(e) || !e.length) throw new MlError('ML-tjenesten ga ingen CLIP-innebygging');
    return e;
  }

  // Samme motiv kan brukes på flere sider og med ulike filtre. Del bare
  // tekstvektoren, aldri treff eller person-ID-er. Hold ikke søketekst i nøkkelen.
  private prompts = new Map<string, { until: number; pending: Promise<number[]> }>();

  async clipText(text: string): Promise<number[]> {
    const key = createHash('sha256').update(text).digest('hex');
    const previous = this.prompts.get(key);
    if (previous && previous.until > Date.now()) return previous.pending;
    if (this.prompts.size >= 128) this.prompts.delete(this.prompts.keys().next().value!);
    const pending = this.fetchText(text);
    this.prompts.set(key, { until: Date.now() + 300_000, pending });
    try {
      return await pending;
    } catch (error) {
      if (this.prompts.get(key)?.pending === pending) this.prompts.delete(key);
      throw error;
    }
  }

  private async fetchText(text: string): Promise<number[]> {
    if (!this.url) throw new MlError('Maskinlæring er slått av (ML_URL er tom)');
    const r = await this.fetcher(`${this.url}/clip/text`, {
      method: 'POST', redirect:'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) throw new MlError(`ML-tjenesten svarte ${r.status} på /clip/text`);
    const e = ((await r.json()) as { embedding?: number[] }).embedding;
    if (!Array.isArray(e) || !e.length) throw new MlError('ML-tjenesten ga ingen tekst-innebygging');
    return e;
  }

  async health(): Promise<{ ok: boolean; models?: Record<string, unknown> } | null> {
    if (!this.url) return null;
    try {
      const r = await this.fetcher(`${this.url}/health`, { redirect:'error',signal: AbortSignal.timeout(3000) });
      return r.ok ? ((await r.json()) as { ok: boolean }) : { ok: false };
    } catch {
      return { ok: false };
    }
  }
}

/** pgvector vil ha vektorer som tekst: «[0.1,0.2,…]». */
export const toVector = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;

export function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
