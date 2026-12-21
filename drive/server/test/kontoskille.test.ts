import { expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin } from './helpers.js';

it('to vanlige kontoer har uavhengige filer, søk, versjoner og papirkurver ved samme filnavn', async () => {
  const t = await makeApp();
  try {
    await setupAdmin(t);
    const a = await addUser(t, 'aina');
    const b = await addUser(t, 'bjorn');
    const path = enc('/Reise.txt');
    const last = (token: string, data: string) => t.put('/api/files/upload?path='+path, data, {}, token);
    const les = (token: string, sti: string) => t.api('GET', sti, undefined, token);
    const fil = await last(a.token, 'Første utkast');
    expect(fil.status).toBe(200);
    const id = fil.json.id;
    expect(id).toBeTruthy();
    expect((await last(a.token, 'Utkast A')).status).toBe(200);
    const versjon = (await les(a.token, '/api/files/versions?path='+path)).json.versions[0].id;
    expect((await les(b.token, '/api/search?q=Reise')).json.entries).toEqual([]);
    expect((await last(b.token, 'Utkast B')).status).toBe(200);
    for (const sti of ['/api/files/download?id='+id,'/api/files/info?id='+id,'/api/files/versions/'+versjon+'/download']) {
      expect([403,404]).toContain((await les(b.token,sti)).status);
    }
    expect([403,404]).toContain((await t.api('POST','/api/files/rename',{id,name:'Flyttet.txt'},b.token)).status);
    expect((await les(a.token,'/api/files/download?path='+path)).body).toBe('Utkast A');
    expect((await t.api('DELETE','/api/files?path='+path,undefined,a.token)).status).toBe(200);
    expect((await les(a.token,'/api/trash')).json.entries).toHaveLength(1);
    expect((await les(b.token,'/api/trash')).json.entries).toEqual([]);
    expect((await les(b.token,'/api/files/download?path='+path)).body).toBe('Utkast B');
  } finally { await t.stop(); }
});
