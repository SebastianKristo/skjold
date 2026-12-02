/** Jellyfin plugins, catalog and repositories (docs/API.md «Medie-motor og plugins»). */
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { HttpError, badRequest, notFound } from '../../util/misc.js';
import { jf, jfFetch } from './client.js';
import type { Dto } from './map.js';

export const OFFICIAL_REPOSITORY = { name: 'Jellyfin Stable', url: 'https://repo.jellyfin.org/files/plugin/manifest.json' };
/** From the Intro Skipper README (github.com/intro-skipper/intro-skipper): version-aware manifest. Editable in the UI. */
export const INTRO_SKIPPER_REPOSITORY = { name: 'Intro Skipper', url: 'https://intro-skipper.org/manifest.json' };
/** Pluginen som henter temasanger automatisk (github.com/danieladov/jellyfin-plugin-themesongs). */
export const THEME_SONGS = { guid: 'afe1de9c-63e4-4692-8d8c-7c964df19eb2', name: 'Theme Songs' };
/** Kilden fra pluginens README. Legges aldri til av seg selv – administratoren velger det under Plugin-kilder. */
export const THEME_SONGS_REPOSITORY = { name: 'Theme Songs (danieladov)', url: 'https://raw.githubusercontent.com/danieladov/JellyfinPluginManifest/master/manifest.json' };

const norm = (g: string | null | undefined) => String(g ?? '').replace(/-/g, '').toLowerCase();
export const STATUS: Record<string, string> = {
  Active: 'active', Restart: 'restart', Deleted: 'deleted', Superceded: 'superseded', Superseded: 'superseded',
  Malfunctioned: 'malfunctioned', NotSupported: 'notSupported', Disabled: 'disabled',
};

export const pluginStatus = (s: unknown) => STATUS[String(s)] ?? String(s ?? '').toLowerCase();

/** Plugin-ID-er er GUID-er (med eller uten bindestreker). Alt annet avvises før det havner i en Jellyfin-sti. */
const GUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
export function pluginId(id: string): string {
  if (!GUID.test(String(id ?? ''))) throw badRequest('Ugyldig plugin-ID');
  return id;
}

/** Hemmelige felt i plugin-innstillingene (passord, API-nøkler, PIN) sendes aldri ut i klartekst. */
export const SECRET_MASK = '••••••••';
const SECRET_KEY = /(password|apikey|api_key|token|secret|pin)$/i;
export const isSecretKey = (key: string) => SECRET_KEY.test(key);

export function maskSecrets(cfg: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...cfg };
  for (const [k, v] of Object.entries(out)) if (isSecretKey(k) && typeof v === 'string' && v) out[k] = SECRET_MASK;
  return out;
}

/**
 * Nye verdier legges oppå de lagrede, så felt klienten ikke kjenner (nyere plugin-versjoner) beholdes.
 * Et maskert hemmelig felt betyr «uendret».
 */
export function mergeConfiguration(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (isSecretKey(k) && v === SECRET_MASK) continue;
    out[k] = v;
  }
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function registerPluginRoutes(app: FastifyInstance, guard: (req: any) => void) {
  const opts = { preHandler: async (req: any) => guard(req) };

  app.get('/api/plugins', opts, async () => {
    const list = await jf<Dto[]>('GET', '/Plugins');
    return list.map((p) => ({
      id: p.Id,
      name: p.Name,
      version: p.Version,
      description: p.Description ?? '',
      status: pluginStatus(p.Status),
      canUninstall: !!p.CanUninstall,
      hasConfiguration: !!p.ConfigurationFileName,
      imageUrl: p.HasImage ? `/api/plugins/${p.Id}/${encodeURIComponent(p.Version)}/image` : null,
    }));
  });

  app.get<{ Params: { id: string; version: string } }>('/api/plugins/:id/:version/image', opts, async (req, reply) => {
    const res = await jfFetch('GET', `/Plugins/${pluginId(req.params.id)}/${encodeURIComponent(req.params.version)}/Image`);
    if (!res.ok || !res.body) throw notFound();
    reply.header('Content-Type', res.headers.get('content-type') ?? 'image/png');
    reply.header('Cache-Control', 'private, max-age=3600');
    return reply.send(Readable.fromWeb(res.body as any));
  });

  app.get('/api/plugins/catalog', opts, async () => {
    const [packages, installed] = await Promise.all([jf<Dto[]>('GET', '/Packages', { timeoutMs: 60_000 }), jf<Dto[]>('GET', '/Plugins')]);
    const inst = new Map(installed.map((p) => [norm(p.Id), p]));
    return packages
      .map((p) => {
        const i = inst.get(norm(p.guid));
        return {
          guid: p.guid,
          name: p.name,
          category: p.category ?? 'Annet',
          description: p.description ?? '',
          overview: p.overview ?? '',
          owner: p.owner ?? null,
          imageUrl: p.imageUrl || null,
          installed: !!i,
          installedVersion: i?.Version ?? null,
          versions: (p.versions ?? []).map((v: Dto) => ({
            version: v.version, targetAbi: v.targetAbi, repositoryUrl: v.repositoryUrl, repositoryName: v.repositoryName ?? null, changelog: v.changelog ?? null, timestamp: v.timestamp ?? null,
          })),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  });

  app.post<{ Body: { guid: string; name: string; version?: string; repositoryUrl?: string } }>('/api/plugins/install', opts, async (req) => {
    const b = req.body ?? ({} as any);
    if (!b.name) throw badRequest('name mangler');
    await jf('POST', `/Packages/Installed/${encodeURIComponent(b.name)}`, {
      query: { assemblyGuid: b.guid, version: b.version, repositoryUrl: b.repositoryUrl },
      timeoutMs: 300_000,
    });
    return { ok: true, restartRequired: true };
  });

  for (const action of ['enable', 'disable'] as const) {
    app.post<{ Params: { id: string; version: string } }>(`/api/plugins/:id/:version/${action}`, opts, async (req) => {
      await jf('POST', `/Plugins/${pluginId(req.params.id)}/${encodeURIComponent(req.params.version)}/${action === 'enable' ? 'Enable' : 'Disable'}`);
      return { ok: true, restartRequired: true };
    });
  }

  app.delete<{ Params: { id: string; version: string } }>('/api/plugins/:id/:version', opts, async (req) => {
    await jf('DELETE', `/Plugins/${pluginId(req.params.id)}/${encodeURIComponent(req.params.version)}`);
    return { ok: true, restartRequired: true };
  });

  // Innstillingene til én plugin (Skjold-arkene i Metadata og plugins). Hemmelige felt maskeres; PUT legger
  // endringene oppå det som er lagret, så felt som mangler i forespørselen ikke nullstilles av Jellyfin.
  const readConfiguration = async (id: string) => {
    const cfg = await jf<unknown>('GET', `/Plugins/${id}/Configuration`);
    if (!isObject(cfg)) throw new HttpError(502, 'Jellyfin svarte ikke med innstillinger for pluginen');
    return cfg;
  };
  app.get<{ Params: { id: string } }>('/api/plugins/:id/configuration', opts, async (req) => maskSecrets(await readConfiguration(pluginId(req.params.id))));
  app.put<{ Params: { id: string }; Body: unknown }>('/api/plugins/:id/configuration', opts, async (req) => {
    const id = pluginId(req.params.id);
    if (!isObject(req.body)) throw badRequest('Konfigurasjonen må være et JSON-objekt');
    const merged = mergeConfiguration(await readConfiguration(id), req.body);
    await jf('POST', `/Plugins/${id}/Configuration`, { body: merged });
    return maskSecrets(await readConfiguration(id));
  });

  app.get('/api/plugins/repositories', opts, async () =>
    (await jf<Dto[]>('GET', '/Repositories')).map((r) => ({ name: r.Name, url: r.Url, enabled: r.Enabled !== false })),
  );
  app.put<{ Body: { name: string; url: string; enabled?: boolean }[] }>('/api/plugins/repositories', opts, async (req) => {
    if (!Array.isArray(req.body)) throw badRequest('Forventet en liste med repositorier');
    const list = req.body
      .filter((r) => r && r.url)
      .map((r) => {
        let url: URL;
        try {
          url = new URL(String(r.url).trim());
        } catch {
          throw badRequest(`Ugyldig adresse: ${r.url}`);
        }
        if (url.protocol !== 'https:' && url.protocol !== 'http:') throw badRequest(`Ugyldig adresse: ${r.url}`);
        return { Name: String(r.name || url.hostname).slice(0, 100), Url: url.toString(), Enabled: r.enabled !== false };
      });
    await jf('POST', '/Repositories', { body: list });
    return (await jf<Dto[]>('GET', '/Repositories')).map((r) => ({ name: r.Name, url: r.Url, enabled: r.Enabled !== false }));
  });
  app.get('/api/plugins/repositories/suggested', opts, async () => [
    { ...OFFICIAL_REPOSITORY, description: 'Offisielle Jellyfin-plugins' },
    { ...INTRO_SKIPPER_REPOSITORY, description: 'Finner intro og rulletekst automatisk (lydfingeravtrykk)' },
    { ...THEME_SONGS_REPOSITORY, description: 'Henter temasanger til serier og filmer (Temamusikk på detaljsidene)' },
  ]);
}

export { HttpError };
