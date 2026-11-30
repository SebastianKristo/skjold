import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { sha256 } from '../auth.js';
import { GodkjennFeil } from '../godkjenn.js';
import { HttpError, requireUser } from '../http.js';

/**
 * «Godkjenn innlogging» og «Skriv inn kode» (Skjold Cloud) for appene og web. Serveren spør Skjold Cloud med
 * tokenet fra økten sin «Logg inn med Skjold». Samme ruter som i Skjold Drive; se drive/docs/KONTRAKT.md, «Godkjenn innlogging».
 */
export function skjoldRoutes(f: FastifyInstance, app: App) {
  const okt = (req: FastifyRequest) => {
    requireUser(req);
    if (!req.token) throw new HttpError(401, 'Du må logge inn');
    return sha256(req.token);
  };
  const feil = (e: unknown): never => {
    if (e instanceof GodkjennFeil) throw new HttpError(e.status, e.message, e.trengerNyInnlogging ? { trengerNyInnlogging: true } : undefined);
    throw e;
  };

  f.get('/api/skjold/godkjenn', async (req) => app.godkjenn.ventende(okt(req)).catch(feil));

  f.post('/api/skjold/godkjenn/:rid', async (req) => {
    const b = (req.body ?? {}) as { svar?: unknown };
    const svar = b.svar === 'avvis' ? 'avvis' : Number(b.svar);
    return app.godkjenn.svar(okt(req), (req.params as { rid: string }).rid, svar).catch(feil);
  });

  f.get('/api/skjold/koble', async (req) => {
    const kode = String((req.query as { kode?: string }).kode ?? '');
    return app.godkjenn.kobleInfo(okt(req), kode).catch(feil);
  });

  f.post('/api/skjold/koble', async (req) => {
    const b = (req.body ?? {}) as { kode?: unknown; svar?: unknown; fjern?: unknown };
    if (b.svar !== 'ja' && b.svar !== 'nei') throw new HttpError(400, 'svar må være «ja» eller «nei»');
    return app.godkjenn.koble(okt(req), String(b.kode ?? ''), b.svar === 'ja', b.fjern === false ? false : undefined).catch(feil);
  });
}
