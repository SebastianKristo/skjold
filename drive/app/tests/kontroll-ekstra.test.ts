import { it, expect } from 'vitest';
import { DriveClient } from '../src/core/client';
import { nyDemo } from '../src/core/demo';
import { formatDate } from '../src/core/format';
import { androidOppsett, navigasjonsmål } from '../src/core/material';
const demo=()=>new DriveClient({base:'https://eksempel.no',fetch:nyDemo().lokal});
it('beholder navn og id ved henting av filinfo',async()=>{const c=demo(),a=(await c.home()).files[0]!,b=await c.info({id:a.id});expect([b.name,b.id,b.size]).toEqual([a.name,a.id,a.size])});
it('har gyldig tidspunkt i Nylige',async()=>{const a=(await demo().home()).files[0]!;expect(formatDate(a.reason_at)).toEqual(formatDate(a.mtime))});
it('valgt mappe får kapasitet til minst 48 dp per fane',()=>{for(const w of [320,360,390,412,480,599])for(const font of [1,1.2,1.6,2])for(const plus of [true,false])expect(navigasjonsmål(w,font,plus).steg).toBeGreaterThanOrEqual(48)});
it('Fold og små vinduer',()=>{expect([androidOppsett(599,900),androidOppsett(600,900),androidOppsett(1019,900),androidOppsett(1020,900),androidOppsett(900,460)]).toEqual(['telefon','fold','fold','nettbrett','telefon'])});

it('beholder festet mappe og stjerne ved endring av etikett i demo', async () => {
  const c = demo();
  const ref = { id: (await c.home()).pins[0]!.id };
  await c.patch(ref, { labels: ['rod'] });
  expect(await c.info(ref)).toMatchObject({ pinned: true, starred: true, labels: ['rod'] });
});
