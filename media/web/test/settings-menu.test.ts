import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGES, SERVER_SECTIONS, searchPages } from '../src/pages/settings/nav.ts';

test('Servervalg er søkbare bare for administratorer', () => {
  for (const [word, path] of [['720p', 'server/automatikk'], ['GPU', 'status/avspilling']]) {
    assert.ok(searchPages(word, true).some(hit => hit.page.path === path));
    assert.ok(!searchPages(word, false).some(hit => hit.page.path === path));
  }
});

test('Menyen har én oppføring per side og alle servergrupper finnes', () => {
  assert.equal(new Set(PAGES.map(p => p.path)).size, PAGES.length);
  for (const p of PAGES) if (p.section) assert.ok(SERVER_SECTIONS.includes(p.section));
});
