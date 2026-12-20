import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';

export const ocrAktiv = process.env.BILDER_OCR === '1';
type Ord = { tekst: string; x: number; y: number; w: number; h: number; linje: string; poeng: number };

// Tesseract TSV har pikselmål i den roterte forhåndsvisningen. Send brøkdeler
// av originalens bredde/høyde slik at appen kan markere ordene på alle skjermer.
export function lesOrd(tsv: string, vinkel: number) {
  let bredde = 0, hoyde = 0;
  const ord: Ord[] = [];
  for (const rad of tsv.split('\n')) {
    const felt = rad.split('\t');
    const [nivaa,,,,,, venstre, topp, b, h, poeng] = felt.slice(0,11).map(Number);
    if (nivaa === 1) { bredde=b; hoyde=h; continue; }
    const tekst = felt[11]?.trim();
    if (nivaa !== 5 || !tekst || !(poeng >= 45) || !bredde || !hoyde || !/[\p{L}\d]/u.test(tekst)) continue;
    const x=venstre/bredde, y=topp/hoyde, w=b/bredde, hh=h/hoyde;
    const r = vinkel===90 ? [y,1-x-w,hh,w] : vinkel===270 ? [1-y-hh,x,hh,w]
      : vinkel===180 ? [1-x-w,1-y-hh,w,hh] : [x,y,w,hh];
    ord.push({tekst,x:r[0],y:r[1],w:r[2],h:r[3],linje:felt.slice(1,5).join('-'),poeng});
    if (ord.length>=2000) break;
  }
  return ord;
}

export async function gjenkjenn(fil: string) {
  const les = async (vinkel: number) => {
    const data = await sharp(fil).rotate(vinkel).greyscale().normalize().png().toBuffer();
    const jobb = promisify(execFile)('tesseract',['stdin','stdout','-l','nor+eng','--psm','11','tsv'],
      { timeout: 30000, maxBuffer: 4*1024*1024, env: {...process.env, OMP_THREAD_LIMIT:'1'} });
    jobb.child.stdin?.on('error', () => {}).end(data);
    return lesOrd((await jobb).stdout,vinkel);
  };
  const vekt = (ord: Ord[]) => ord.reduce((sum,o) => sum + o.tekst.length * (o.poeng-40),0);
  let beste = await les(0);
  // Unngå fire kjøringer på alle vanlige fotografier. Bruk orienteringsdata
  // for dokumenter med nok tegn, også når liggende tekst ser ut som støy.
  try {
    const {stdout} = await promisify(execFile)('tesseract',[fil,'stdout','--psm','0'],
      {timeout:15000,env:{...process.env,OMP_THREAD_LIMIT:'1'}});
    const vinkel = Number(stdout.match(/Rotate: (\d+)/)?.[1]);
    if ([90,180,270].includes(vinkel)) {
      const andre = await les(vinkel);
      if (vekt(andre)>vekt(beste)) beste=andre;
    }
  } catch { /* For få tegn til å bestemme retningen. */ }
  return { tekst:beste.map((o,i) => (i && o.linje!==beste[i-1].linje ? '\n' : i ? ' ' : '')+o.tekst).join(''),
    ord:beste.map(({tekst,x,y,w,h})=>({tekst,x,y,w,h})) };
}
