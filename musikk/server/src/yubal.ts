import { HttpError } from './types.js';
import { fetchJson, joinUrl } from './sources/http.js';

// Klient for Yubal (https://github.com/guillevc/yubal). Yubal har ingen egen innlogging,
// så den skal bare være tilgjengelig på hjemmenettet. Skjold Klang Server snakker med den på vegne av appene.

export interface YubalJob {
  id: string;
  url: string;
  status: 'pending' | 'fetching_info' | 'downloading' | 'importing' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  created_at?: string;
  completed_at?: string | null;
  content_info?: {
    title: string;
    artist: string;
    year?: number | null;
    track_count?: number | null;
    thumbnail_url?: string | null;
    kind?: string;
  } | null;
}

const YT_HOSTS = /^(https?:\/\/)?(www\.|music\.|m\.)?(youtube\.com|youtu\.be)\//i;

export function isYouTubeUrl(url: string): boolean {
  return YT_HOSTS.test(url.trim());
}

export class YubalClient {
  constructor(private baseUrl: string) {}

  async health(): Promise<boolean> {
    try {
      await fetchJson(joinUrl(this.baseUrl, '/api/health'), { timeoutMs: 4000 });
      return true;
    } catch {
      return false;
    }
  }

  async jobs(): Promise<YubalJob[]> {
    const r = await fetchJson<{ jobs: YubalJob[] }>(joinUrl(this.baseUrl, '/api/jobs'));
    return r?.jobs ?? [];
  }

  async createJob(url: string, maxItems?: number): Promise<string> {
    if (!isYouTubeUrl(url)) throw new HttpError(400, 'Yubal tar bare imot lenker til YouTube eller YouTube Music');
    try {
      const r = await fetchJson<{ id: string }>(joinUrl(this.baseUrl, '/api/jobs'), {
        method: 'POST',
        body: { url, ...(maxItems ? { max_items: maxItems } : {}) },
      });
      return r.id;
    } catch (err) {
      if (err instanceof HttpError && err.statusCode === 409) throw new HttpError(409, 'Yubal-køen er full, prøv igjen litt senere');
      throw err;
    }
  }

  async cancelJob(id: string): Promise<void> {
    await fetchJson(joinUrl(this.baseUrl, `/api/jobs/${encodeURIComponent(id)}/cancel`), { method: 'POST' });
  }

  async subscribe(url: string): Promise<unknown> {
    if (!isYouTubeUrl(url)) throw new HttpError(400, 'Bare spillelister fra YouTube Music kan synkes');
    return fetchJson(joinUrl(this.baseUrl, '/api/subscriptions'), { method: 'POST', body: { url } });
  }
}
