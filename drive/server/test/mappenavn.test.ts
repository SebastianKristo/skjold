import { expect, it } from 'vitest';
import { makeApp, setupAdmin } from './helpers.js';

it('velger ledig navn i riktig mappe under samtidige opprettinger og bevarer strenge kall', async () => {
  const t = await makeApp();
  try {
    await setupAdmin(t);
    const create = (path: string) => t.api('POST', '/api/files/folder', { path, conflict: 'rename' });
    const first = await create('/Ny mappe');
    const results = await Promise.all([create('/Ny mappe'), create('/Ny mappe')]);
    expect(results.map(r => r.json.name).sort()).toEqual(['Ny mappe (1)', 'Ny mappe (2)']);
    expect((await create('/Ny mappe (1)')).json.name).toBe('Ny mappe (3)');
    expect((await t.api('POST', '/api/files/folder', { path: '/Ny mappe' })).status).toBe(409);
    expect((await create('/Ny mappe/Ny mappe')).json.parent_id).toBe(first.json.id);
    await t.put('/api/files/upload?path=/Foto.2026', 'test');
    await create('/Foto.2026 (2)');
    const next = await t.api('POST', '/api/files/folder', {
      parent_id: 'root', name: 'Foto.2026', color: '#abcdef', conflict: 'rename',
    });
    expect(next.json).toMatchObject({ name: 'Foto.2026 (1)', color: '#abcdef', type: 'folder' });
    const long = 'å'.repeat(127);
    await create('/' + long);
    expect((await create('/' + long)).json.name).toBe('å'.repeat(125) + ' (1)');
  } finally { await t.stop(); }
});
