import sharp from 'sharp';

// Mål inne i deteksjonsboksen, slik at f.eks. blå himmel ikke gir blå bil.
function farge(r: number, g: number, b: number) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  if (max < 52 || (max < 82 && d < 20)) return 'svart';
  if (d < 16 || d < max * 0.16) return min > 190 ? 'hvit' : 'grå';
  const h = ((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
  if (h < 16 || h >= 345) return 'rød';
  if (h < 44) return max < 160 ? 'brun' : 'oransje';
  if (h < 68) return 'gul';
  if (h < 167) return 'grønn';
  if (h < 256) return 'blå';
  return h < 315 ? 'lilla' : 'rosa';
}

export async function objektfarger(file: string | Buffer, boxes: number[][]) {
  if (!boxes.length) return [];
  const {
    data,
    info: { width, height },
  } = await sharp(file)
    .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return boxes.map(([x, y, u, v]) => {
    const counts = new Map<string, number>();
    if (!(u > x && v > y)) return null;
    // Fast antall prøver per objekt, med mindre vekt på kantene.
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const px = Math.floor(width * (x + (u - x) * (0.125 + ((i + 0.5) * 0.75) / 16)));
        const py = Math.floor(height * (y + (v - y) * (0.125 + ((j + 0.5) * 0.75) / 16)));
        const k = (py * width + px) * 3;
        const c = farge(data[k], data[k + 1], data[k + 2]);
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
    const [best, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    return n >= 90 ? best : null;
  });
}

const farger: Record<string, string> = {
  sort: 'svart',
  sorte: 'svart',
  svarte: 'svart',
  svart: 'svart',
  black: 'svart',
  hvit: 'hvit',
  hvite: 'hvit',
  hvitt: 'hvit',
  kvit: 'hvit',
  white: 'hvit',
  blå: 'blå',
  blue: 'blå',
  rød: 'rød',
  røde: 'rød',
  rødt: 'rød',
  red: 'rød',
  gul: 'gul',
  gule: 'gul',
  gult: 'gul',
  grønn: 'grønn',
  grønne: 'grønn',
  grønt: 'grønn',
  grå: 'grå',
  brun: 'brun',
  brune: 'brun',
  brunt: 'brun',
  oransje: 'oransje',
  lilla: 'lilla',
  rosa: 'rosa',
};
const former: Record<string, string> = {
  bilen: 'bil',
  biler: 'bil',
  bilene: 'bil',
  hunden: 'hund',
  hunder: 'hund',
  hundene: 'hund',
  katta: 'katt',
  katten: 'katt',
  katter: 'katt',
  sykkelen: 'sykkel',
  båten: 'båt',
  stranda: 'strand',
  stranden: 'strand',
  treet: 'tre',
  skogen: 'skog',
  snøen: 'snø',
  forran: 'foran',
};
const ord = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}’-]+/gu) ?? [];
type Person = { id: string; name: string | null; skjold_name: string | null };

export function motivsok(text: string, people: Person[]) {
  const words = ord(text);
  const names = new Map<string, Set<string>>();
  for (const p of people)
    for (const name of [p.name, p.skjold_name]) {
      const parts = ord(name ?? '');
      if (!parts.length) continue;
      for (const key of [parts.join(' '), parts[0]!]) {
        if (!names.has(key)) names.set(key, new Set());
        names.get(key)!.add(p.id);
      }
    }
  const grupper: string[][] = [],
    navn: string[] = [],
    scene: string[] = [];
  for (let i = 0; i < words.length;) {
    let end = Math.min(i + 8, words.length);
    while (end > i && !names.has(words.slice(i, end).join(' '))) end--;
    if (end > i && grupper.length < 6) {
      grupper.push([...names.get(words.slice(i, end).join(' '))!]);
      navn.push(words.slice(i, end).join(' '));
      scene.push('person');
      i = end;
    } else {
      const w = words[i++];
      scene.push(Object.hasOwn(former, w) ? former[w] : w);
    }
  }
  const bareNavn = grupper.length > 0 && scene.every((w) => ['person', 'og', 'med', 'sammen'].includes(w));
  const terms = scene.filter(
    (w) => !['person', 'og', 'med', 'i', 'en', 'ei', 'et', 'på', 'av', 'foran', 'ved', 'bak', 'som', 'til'].includes(w),
  );
  const par = scene.flatMap((w, i) => (Object.hasOwn(farger, w) && scene[i + 1] ? [[farger[w], scene[i + 1]]] : []));
  return {
    grupper,
    navn,
    scene,
    /** Fargen et ord står for («sorte» → svart), og alle måtene å skrive den på. */
    fargeAv: (w: string) => Object.hasOwn(farger, w)
      ? { navn: farger[w]!, ord: Object.keys(farger).filter((k) => farger[k] === farger[w]) } : undefined,
    bareNavn,
    terms: [...new Set(terms)].slice(0, 10),
    par: par.slice(0, 3),
    visual: bareNavn ? '' : grupper.length || scene.some((w, i) => w !== words[i]) ? scene.join(' ') : text,
  };
}
