import { HttpError } from './types.js';
import { fetchJson, joinUrl } from './sources/http.js';

// Klient for Yubal (https://github.com/guillevc/yubal). Yubal har ingen egen innlogging,
// så den skal bare være tilgjengelig på hjemmenettet. Skjold Klang Server snakker med den på vegne av appene.

export interface YubalJob {
  download_stats?: { success: number; failed: number; skipped_by_reason?: Record<string, number> } | null;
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

/** Behold hele liste-ID-en, men fjern delingsparametere. En watch-lenke er fortsatt én sang ved «Hent». */
export function spillelisteUrl(input: string, medSang = false): string | null {
  if (!isYouTubeUrl(input)) return null;
  const url = new URL(input.trim().replace(/^(?!https?:\/\/)/i, 'https://'));
  const id = url.searchParams.get('list');
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  if (!/^\/playlist\/?$/.test(url.pathname) && !(medSang && url.pathname === '/watch')) return null;
  return 'https://music.youtube.com/playlist?list=' + id;
}

type Abonnement = { id: string; url: string; name?: string; enabled: boolean };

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
    if (!Array.isArray(r?.jobs)) throw new HttpError(502, 'Yubal svarte uten jobbliste.');
    // «completed» avslutter jobben, også når yt-dlp feilet på hvert eneste spor.
    // Filer som allerede finnes, skal fortsatt kunne skannes og spilles.
    return r.jobs.map(job => {
      const stats = job.download_stats;
      if (job.status === 'completed' && stats && stats.failed > 0 && stats.success === 0 && !(stats.skipped_by_reason?.file_exists)) {
        return { ...job, status: 'failed' as const };
      }
      return job;
    });
  }

  async createJob(url: string, maxItems?: number): Promise<string> {
    if (!isYouTubeUrl(url)) throw new HttpError(400, 'Yubal tar bare imot lenker til YouTube eller YouTube Music');
    try {
      const r = await fetchJson<{ id: string }>(joinUrl(this.baseUrl, '/api/jobs'), {
        method: 'POST',
        body: { url: spillelisteUrl(url) ?? url.trim(), ...(maxItems ? { max_items: maxItems } : {}) },
      });
      if (!r?.id) throw new HttpError(502, 'Yubal bekreftet ikke nedlastingen.');
      return r.id;
    } catch (err) {
      if (err instanceof HttpError && err.statusCode === 409) throw new HttpError(409, 'Yubal-køen er full, prøv igjen litt senere');
      throw err;
    }
  }

  async cancelJob(id: string): Promise<void> {
    await fetchJson(joinUrl(this.baseUrl, `/api/jobs/${encodeURIComponent(id)}/cancel`), { method: 'POST' });
  }

  async subscribe(input: string) {
    const url = spillelisteUrl(input, true);
    if (!url) throw new HttpError(400, 'Lim inn en YouTube-spilleliste med list= i lenken.');
    const base = joinUrl(this.baseUrl, '/api/subscriptions');
    const finn = async () => {
      const svar = await fetchJson<{ items: Abonnement[] }>(base);
      if (!Array.isArray(svar?.items)) throw new HttpError(502, 'Kunne ikke lese abonnementene hos Yubal.');
      const treff = svar.items.filter(a => typeof a.url === 'string' && spillelisteUrl(a.url, true) === url);
      return treff.find(a => a.enabled) ?? treff[0];
    };
    let abonnement = await finn();
    if (!abonnement) {
      try {
        abonnement = await fetchJson<Abonnement>(base, { method: 'POST', body: { url }, timeoutMs: 45000 });
      } catch (e) {
        if (!(e instanceof HttpError) || e.statusCode !== 409) throw e;
        // En annen klient kan ha opprettet samme liste i mellomtiden.
        abonnement = await finn();
        if (!abonnement) throw e;
      }
    }
    if (!abonnement?.id) throw new HttpError(502, 'Yubal bekreftet ikke abonnementet.');
    const sti = base + '/' + encodeURIComponent(abonnement.id);
    if (abonnement.enabled === false) {
      throw new HttpError(409, 'Denne listen er satt på pause i Yubal. Aktiver den der, eller bruk «Hent» én gang.');
    }
    // Abonnementet lagrer bare tidsplanen. Start én jobb for akkurat denne lista.
    const aktiv = (await this.jobs()).find(j => !['completed', 'failed', 'cancelled'].includes(j.status)
      && spillelisteUrl(j.url) === url);
    if (aktiv) return { id: abonnement.id, name: abonnement.name, url, jobId: aktiv.id, finnes: true };
    const svar = await fetchJson<{ job_ids: string[] }>(sti + '/sync', { method: 'POST' });
    const jobId = svar?.job_ids?.[0];
    if (!jobId) throw new HttpError(502, 'Listen er registrert, men Yubal startet ingen jobb. Prøv synk igjen.');
    return { id: abonnement.id, name: abonnement.name, url, jobId, finnes: false };
  }
}
