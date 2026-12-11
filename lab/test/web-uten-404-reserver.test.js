// Q19 på web: web-klienten serveres av samme server, så «eldre server (404)»-reserver mot endepunkter som alltid finnes, er død
// kode. Fjernet: Posisjonskortet (/api/family), Kartet (/api/family og /me/layout kart_v1 ved lagring), Sporing (/check og én og
// én i stedet for /bulk) og Vær (lokale steder i nettleseren og /api/weather/search). Runde 4: «Serveren har ikke … ennå /
// Oppdater serveren»-meldingene og 404-reservene modul for modul (GRUPPER under). Klienten viser feilen serveren sender.
// Testen sjekker at serveren svarer på endepunktene klienten nå bare bruker, og at reservene ikke kommer tilbake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-q19-web-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-q19w';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
globalThis.fetch = async () => { throw new TypeError('fetch failed'); };

const { default: app } = await import('../server/index.js');
const login = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
const A = (path, method = 'GET', body) => app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
const src = (f) => readFileSync(new URL(`../public/js/${f}`, import.meta.url), 'utf8');

test('serveren svarer på endepunktene web-klienten nå bruker uten reserve', async () => {
  for (const [path, method, body] of [
    ['/api/family/positions', 'GET'],
    ['/api/kart', 'GET'],
    ['/api/kart/prefs', 'PUT', { z: 14 }],
    ['/api/tracking/refresh', 'POST', {}],
    ['/api/tracking/bulk', 'POST', { ids: [], action: 'archive' }],
    ['/api/weather/places', 'GET'],
    ['/api/weather/places?q=Oslo', 'GET'],
    ['/api/weather/places/order', 'PUT', { ids: ['oslo', 'bergen', 'trondheim', 'tromso'] }],
  ]) {
    const r = await A(path, method, body);
    assert.notEqual(r.status, 404, `${method} ${path}`);
    assert.notEqual(r.status, 405, `${method} ${path}`);
  }
});

test('reservene for eldre servere er borte fra web-klienten', () => {
  assert.doesNotMatch(src('poscard.js'), /api\('\/family'\)/);
  assert.doesNotMatch(src('kart.js'), /api\('\/family'\)|layoutOk/);
  assert.doesNotMatch(src('tracking.js'), /'\/check'|status !== 404/);
  const wx = src('weather-page.js');
  assert.doesNotMatch(wx, /\/weather\/search|wx_places_local|placesOk/);
});

// Runde 4: én rad per gruppe av filer. endepunkter: [sti, metode?, kropp?] som må svare (ikke 404/405) med eksempeldata.
// forbudt: mønstre som ikke skal finnes i fila lenger (404-grener, «Oppdater serveren», gamle stier).
const OPPDATER = /Oppdater (?:serveren|Homelab|Nordlys)|Serveren (?:har|støtter|kan|lagrer|tar|lar) ikke[^'`]*ennå|eldre server/i;
const GRUPPER = {
  'Glimt og AI-kontroll': {
    endepunkter: [
      ['/api/glimt/settings'], ['/api/glimt/settings', 'PUT', { notify: true }], ['/api/admin/glimt-char52'], ['/api/ai/keys'],
      ['/api/glimt/quality/settings'], ['/api/glimt/quality/weekly'], ['/api/glimt/entities'], ['/api/glimt/recipes'], ['/api/glimt/recipes/settings'],
      ['/api/glimt/schedules'], ['/api/glimt/schedules/settings'], ['/api/glimt/agent/understand'], ['/api/glimt/agent/fast'],
      ['/api/glimt/memory'], ['/api/glimt/memory/pending'], ['/api/glimt/memory/conflicts'], ['/api/glimt/memory/stale'], ['/api/glimt/memory/hygiene'],
      ['/api/ai/status'], ['/api/ai/models'], ['/api/ai/library?q='], ['/api/ai/routing'], ['/api/ai/jobs?limit=60'], ['/api/ai/usage?days=30'],
      ['/api/ai/tokens'], ['/api/ai/backend'], ['/api/ai/jobs/retry', 'POST', { ids: [] }], ['/api/ai/models/default', 'PUT', { model: 'qwen3:8b' }],
      ['/api/glimt/agent/settings'], ['/api/chat/settings'], ['/api/chat/models'], ['/api/voices57'],
    ],
    filer: {
      'glimt-settings.js': [/404/, /legacy/, /\/brief\/settings/, OPPDATER],
      'glimt-kvalitet.js': [/404, 405/, /missing/, OPPDATER], 'glimt-entiteter.js': [/missing/, OPPDATER], 'glimt-oppskrifter.js': [/\.missing = /, OPPDATER],
      'glimt-faste-oppgaver.js': [/missing/, OPPDATER], 'glimt-minne.js': [/missing/, OPPDATER], 'glimt-forstaar.js': [/missing/, /404/, OPPDATER],
      'glimt-raskere-svar.js': [/missing/, /404/], 'glimt-memory.js': [/404/, OPPDATER], 'ai-glimt.js': [OPPDATER],
      'ai-control.js': [/404/, /G\.missing/, /G\.legacy/, /missingNote/, OPPDATER], 'chat.js': [/C\.missing/, /Serveren mangler/], 'stemmer.js': [/404/, /unsupported/, OPPDATER],
    },
  },
  Media: {
    endepunkter: [
      ['/api/media/status'], ['/api/media/upcoming?days=7'], ['/api/media/servers'], ['/api/media/release/search', 'POST', { movieId: 1 }], ['/api/media/glimt', 'POST', { q: 'film' }],
      ['/api/medctl51/now'], ['/api/media/yubal/subscriptions'], ['/api/media/nrk/status'], ['/api/media/unmonitored?service=radarr'], ['/api/media/unmonitored/delete', 'POST', {}],
      ['/api/playback/sessions?server=plex'], ['/api/playback/history?server=plex'], ['/api/playback/stats?server=plex'], ['/api/playback/libraries?server=plex'], ['/api/playback/plex/pin', 'POST', {}],
    ],
    filer: {
      'media-side.js': [/M\.missing/, /status !== 404 && e\.status !== 405/, /e\.status === 404 \?/, OPPDATER], 'media-avspilling.js': [/'missing'/, /404/, OPPDATER],
      'media-fjernkontroll.js': [/missing/, /404/], 'media-musikk.js': [/404/, OPPDATER], 'media-nrk.js': [/404/, OPPDATER], 'media-slett.js': [/404/, OPPDATER],
      'media-plakater.js': [/eldre server \*/],
    },
  },
  Kalender: {
    endepunkter: [
      ['/api/kalender?from=2026-11-01&to=2026-12-01'], ['/api/kalender/calendars'], ['/api/kalender/ha/calendars'], ['/api/kalender/calendars/ical', 'POST', {}],
      ['/api/kalender/google/mapping'], ['/api/kalender/events', 'POST', {}], ['/api/kalender/events/x/copy', 'POST', { calendar: 'privat' }], ['/api/kalender/events/x/invite', 'POST', {}],
      ['/api/kalender/quick', 'POST', { text: '' }], ['/api/kalender/quick/jobs'], ['/api/kalender/describe', 'POST', { text: 'tannlege fredag' }],
      ['/api/birthdays'], ['/api/birthdays/ha/calendars'], ['/api/kalender/calendars/google'], ['/api/birthdays/1/photos'],
    ],
    filer: {
      'kalender.js': [/fallbackData|K\.fallback|addSubs|function classify/, /status === 404/, OPPDATER], 'kalender-abonnementer.js': [/genFromSubs|addSubs|\/finans\/api\/subscriptions/, /404/],
      'kalender-kalendere.js': [/404/, OPPDATER], 'kalender-google.js': [/missing|404/, OPPDATER], 'kalender-oppsett.js': [/404/], 'kalender-deltakere.js': [/404/, OPPDATER],
      'kal-quick.js': [/localAdd|status === 404|T\.local/, OPPDATER], 'birthdays.js': [/S\.local|readLocal|hl_bd_local|404/, OPPDATER], 'birthdays-fest.js': [/404/, OPPDATER],
    },
  },
  'Øvrige moduler': {
    endepunkter: [
      ['/api/bg/gphoto'], ['/api/background?type=weather&w=400&h=300&dpr=1'], ['/api/ai/import/sources'], ['/api/ai/import', 'POST', { sample: 'claude' }],
      ['/api/hjemlys'], ['/api/hjemlys/route'], ['/api/hjemlys/suggest'], ['/api/family/zone-alerts'], ['/api/geo/address?q=Karl%20Johans%20gate'],
      ['/api/tasks/glimt/cards'], ['/api/tasks/lists/x/leave', 'POST', {}], ['/api/tasks/ha'], ['/api/tasks/brief'], ['/api/brief-cards'], ['/api/brief52'],
      ['/api/skjold/picklist'], ['/api/skjold/picklist/take', 'POST', { items: [] }], ['/api/skjold/picklist/return', 'POST', { items: [] }], ['/api/skjold/picklist/undo', 'POST', { undo: [] }], ['/api/skjold/leds/settings'],
      ['/api/domains/*/summary'], ['/api/domains/x/gsc/refresh', 'POST', {}], ['/api/domains/x/gsc?period=28'],
      ['/api/icons/sets'], ['/api/icons/search?q=home'], ['/api/icons/suggest', 'POST', { label: 'Nyheter' }],
      ['/api/weather/here?lat=59.9&lon=10.7'], ['/api/study/documents'], ['/api/me/avatar', 'PUT', {}],
    ],
    filer: {
      'bgsvc.js': [/photo-window|hasService|LEGACY_KIND|missing:/, OPPDATER], 'claude-import.js': [/legacy|\/api\/chat\/import\/claude|MAX_OLD/, OPPDATER],
      'hjemlys.js': [/missing|404/, OPPDATER], 'hjemlys-fane.js': [/missing|404/, OPPDATER], 'family.js': [/nyere Homelab/], 'family-soner.js': [/missing|404/],
      'husstand.js': [/tåler 404/i], 'tasks.js': [/nextDue|members\/me|S\.cards = false|Serveren støtter ikke/], 'tasks-ha.js': [/missing|404/, OPPDATER],
      'brief.js': [/\/tasks\/next/], 'brief-innhold.js': [/status !== 404/], 'brief-kort-bruker.js': [/404/],
      'skjold-plukk.js': [/serverOff|status !== 404|bulk/, OPPDATER], 'skjold-led.js': [/setLocalOnly/],
      'domains.js': [/localSum|sumMissing|missing|refresh=1/, OPPDATER], 'icons.js': [/useDirect|api\.iconify\.design\/(search|\$)/, /404/],
      'weather-posisjon.js': [/'missing'|404/], 'weather-rediger.js': [/eldre server/], 'study-page.js': [/'missing'|404/, OPPDATER],
      'geo-adresse.js': [/missing|404/], 'avatar.js': [/404|405/, OPPDATER], 'dash-edit.js': [/404|eldre server/], 'widgets.js': [/404/], 'news.js': [/denne serveren/],
    },
  },
  'Innstillinger og system': {
    endepunkter: [
      ['/api/me/server'], ['/api/me/server', 'PUT', { auto: true }], ['/api/backup/settings'], ['/api/backup/list'], ['/api/backup/status'],
      ['/api/media/status'], ['/api/ruter/settings'], ['/api/ruter/settings', 'PUT', { recoCount: 2 }], ['/api/family/zone-alerts'],
      ['/api/update/versions'], ['/api/update/rollback', 'POST', {}], ['/api/server/owner'], ['/api/server/owner/transfer', 'POST', {}], ['/api/auth/reauth', 'POST', { password: 'feil' }],
      ['/api/users/owner/layout'], ['/api/users/owner/layout/copy-from-me', 'POST', {}], ['/api/users/owner/layout/reset', 'POST', {}], ['/api/users/owner/layout/lock', 'PUT', { locked: false }],
      ['/api/family/health/ha'], ['/api/domains/gsc/sites'], ['/api/gsc'], ['/api/domains/token/verify', 'POST', { token: 'x' }],
      ['/api/tracking'], ['/api/tracking/refresh', 'POST', {}], ['/api/tracking/keys'], ['/api/tracking/sources46'], ['/api/integrations/sonarr/test', 'POST', {}],
      ['/api/me/notify'], ['/api/me/notify', 'PUT', {}], ['/api/skjold/ai/settings'], ['/api/me/sessions'], ['/api/background/oslo', 'POST', {}],
      ['/api/system/update'], ['/api/system/update/check', 'POST', {}], ['/api/system/update/rollback', 'POST', {}], ['/api/system/version'],
      ['/api/system/obs51/health'], ['/api/me/ntfy51'], ['/api/system/containers'], ['/api/system/logs?limit=10'], ['/api/ops51/summary'],
      ['/api/admin/impersonate', 'POST', {}], ['/api/admin/impersonate/exit', 'POST', {}], ['/api/auth/logout-all', 'POST', {}], ['/api/app'], ['/api/auth/app-code', 'POST', {}],
      ['/api/profiles'], ['/api/push/vapid'], ['/api/push/presence', 'POST', { visible: true }], ['/finans/api/receipts/health'], ['/api/smb/list', 'POST', {}],
    ],
    filer: Object.fromEntries([
      'settings-server.js', 'settings-backup.js', 'settings-moduler.js', 'settings-utseende-logger.js', 'settings-helse.js', 'settings-domains.js',
      'settings-sporing.js', 'settings-sporing-nokler.js', 'settings-sporing-kontoer.js', 'settings-integ.js', 'settings-integ-media.js', 'settings-notify.js',
      'settings-skjold.js', 'settings-media-diagnose.js', 'settings-system.js', 'sysupdate.js', 'drift.js', 'logger.js', 'backup-oppdatering.js', 'upd-banner.js',
      'logg-inn-som.js', 'account-session.js', 'app-auth.js', 'appicon.js', 'onboarding.js', 'webpush.js', 'receipts-settings.js', 'smb-wizard.js', 'login-qr.js',
    ].map((f) => [f, [/status === 404|\/404\/|'missing'|\.missing\b/, OPPDATER]]).concat([
      ['settings-sporing.js', [/status === 404|'missing'|\/tracking\/check/, OPPDATER]], ['smb-wizard.js', [/status === 404|'\/browse'/, OPPDATER]],
      ['upd-banner.js', [/status === 404/, /eldre server/i, /Oppdater Homelab/]],       ['settings-sporing-nokler.js', [/status === 404|K\.err === 404/, OPPDATER]],       ['settings-view.js', [/\/backgrounds\/oslo/, OPPDATER]], ['settings-system.js', [/U\.st === 'missing'/, OPPDATER]],
    ])),
  },
};

for (const [navn, g] of Object.entries(GRUPPER)) {
  test(`${navn}: serveren har endepunktene`, async () => {
    for (const [path, method = 'GET', body] of g.endepunkter) {
      const r = await A(path, method, body);
      // En rute som mangler, gir 404 med standardteksten «Finnes ikke». En rute som finnes, kan svare 404 med egen tekst
      // («Fant ikke brukeren»), og den teksten er det klienten nå viser.
      const err = r.status === 404 ? (await r.json().catch(() => ({}))).error : null;
      assert.ok(!(r.status === 404 && err === 'Finnes ikke'), `${method} ${path} mangler på serveren`);
      assert.notEqual(r.status, 405, `${method} ${path}`);
    }
  });
  test(`${navn}: ingen reserve for eldre server i klienten`, () => {
    for (const [f, forbudt] of Object.entries(g.filer)) for (const re of forbudt) assert.doesNotMatch(src(f), re, `${f}: ${re}`);
  });
}
