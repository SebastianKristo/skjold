// Kjør med `npm test` (Node fjerner TypeScript-typene selv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findKnownPlugin, guessCategory, KNOWN_PLUGINS, pluginDescription, pluginVisual } from '../src/components/pluginCatalog.ts';
import { buildForm, changedFields, cleanList, genericField, humanize, PLUGIN_FORMS } from '../src/pages/settings/pluginForm.ts';

test('kjente plugins finnes på GUID (med og uten bindestreker) og på navn', () => {
  assert.equal(findKnownPlugin('Noe annet', 'b8715ed1-6c47-4528-9ad3-f72deb539cd4')?.key, 'tmdb');
  assert.equal(findKnownPlugin(null, 'B8715ED16C4745289AD3F72DEB539CD4')?.key, 'tmdb');
  assert.equal(findKnownPlugin('Studio Images')?.key, 'studio');
  assert.equal(findKnownPlugin('TheTVDB')?.key, 'tvdb');
  assert.equal(findKnownPlugin('Open Subtitles')?.key, 'opensubtitles');
  assert.equal(findKnownPlugin('Kodi Sync Queue')?.key, 'kodi');
  assert.equal(findKnownPlugin('Playback Reporting')?.key, 'playback');
  // «TMDb Box Sets» er en annen plugin og skal ikke få TMDb-oppsettet
  assert.equal(findKnownPlugin('TMDb Box Sets'), null);
});

test('alle pluginene eieren nevnte har eget ikon og norsk beskrivelse', () => {
  for (const name of ['TMDb', 'OMDb', 'TVDB', 'AniDB', 'AniList', 'MusicBrainz', 'AudioDB', 'Studio Images', 'Fanart', 'Open Subtitles', 'Trakt', 'Intro Skipper', 'Playback Reporting', 'Merge Versions', 'Kodi Sync Queue']) {
    const v = pluginVisual({ name });
    assert.ok(v.known, name);
    assert.ok(!v.glyph.startsWith('cat-'), name);
    assert.match(v.bg, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(new Set(KNOWN_PLUGINS.map((p) => p.key)).size, KNOWN_PLUGINS.length);
});

test('ukjente plugins får ikon etter kategori', () => {
  assert.equal(guessCategory('Subbuzz', 'Download subtitles from various sites'), 'undertekster');
  assert.equal(guessCategory('Lyrics', 'Fetch song lyrics'), 'musikk');
  assert.equal(guessCategory('Skin Manager', 'Change the look'), 'verktoy');
  assert.equal(guessCategory('Webhook', 'x', 'Notifications'), 'statistikk');
  assert.equal(guessCategory('Cover Art Archive', 'Album artwork'), 'musikk');
  assert.equal(guessCategory('Poster Fetcher', 'Posters and backdrops'), 'bilder');
  assert.equal(guessCategory('TMDb Box Sets', 'Collections', 'Metadata'), 'metadata');
  assert.equal(pluginVisual({ name: 'Ukjent greie', description: 'Does things' }).glyph, 'cat-verktoy');
});

test('norsk beskrivelse for kjente, Jellyfins egen for ukjente', () => {
  assert.match(pluginDescription({ name: 'TMDb', description: 'Get metadata for movies' }), /^Henter beskrivelser/);
  assert.equal(pluginDescription({ name: 'Ukjent', description: 'Some text' }), 'Some text');
});

test('Skjold-skjemaet viser bare feltene pluginen har, og resten generisk', () => {
  const cfg = { IncludeAdult: false, MaxCastMembers: 15, PosterSize: null, TmdbApiKey: '', Ekstra: 'x', NyListe: ['a'] };
  const f = buildForm('tmdb', cfg);
  assert.equal(f.custom, true);
  const keys = f.sections.flatMap((s) => s.fields.map((x) => x.key));
  assert.deepEqual(keys.sort(), ['IncludeAdult', 'MaxCastMembers', 'PosterSize', 'TmdbApiKey'].sort());
  assert.deepEqual(f.rest.map((x) => [x.key, x.kind]), [['Ekstra', 'text'], ['NyListe', 'list']]);
  // Skjulte felt (tilstand pluginen lagrer selv) vises ikke
  assert.deepEqual(buildForm('opensubtitles', { Username: '', Password: '', CredentialsInvalid: false }).rest, []);
});

test('feltnavnene i skjemaene er unike per plugin', () => {
  for (const [k, form] of Object.entries(PLUGIN_FORMS)) {
    const keys = form!.sections.flatMap((s) => s.fields.map((x) => x.key));
    assert.equal(new Set(keys).size, keys.length, k);
  }
});

test('generisk skjema: bryter, tall, tekst, hemmelig, liste og JSON', () => {
  assert.equal(genericField('Enabled', true).kind, 'bool');
  assert.equal(genericField('Days', 3).kind, 'number');
  assert.equal(genericField('Name', 'x').kind, 'text');
  assert.equal(genericField('Name', null).kind, 'text');
  assert.equal(genericField('UserPassword', 'x').kind, 'secret');
  assert.equal(genericField('Paths', ['/a']).kind, 'list');
  assert.equal(genericField('Ids', []).kind, 'list');
  assert.equal(genericField('TraktUsers', [{ Id: 1 }]).kind, 'json');
  assert.equal(genericField('Options', { a: 1 }).kind, 'json');
  assert.equal(humanize('MaxCastMembers'), 'Max cast members');
  assert.equal(humanize('EnableTMDbLookup'), 'Enable TMDb lookup');
});

test('lister og endringer', () => {
  assert.deepEqual(cleanList([' /a ', '', '/b'], false), ['/a', '/b']);
  assert.deepEqual(cleanList(['1', 'x', '3'], true), [1, 3]);
  assert.deepEqual(changedFields({ A: 1, B: [1], C: null }, { A: 1, B: [1, 2], C: null }), { B: [1, 2] });
});
