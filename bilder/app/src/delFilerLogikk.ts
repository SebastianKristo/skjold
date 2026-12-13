// Ren logikk for «Del» med selve bildefilene (se delFiler.ts): filnavn, MIME-type og fremdriftstekst.
// Ingen avhengigheter, så den kan testes med node --test.

const MIME_TIL_ENDELSE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'image/bmp': 'bmp',
  'image/x-adobe-dng': 'dng',
  'image/dng': 'dng',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
};

const ENDELSE_TIL_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
  heif: 'image/heif', avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', dng: 'image/x-adobe-dng',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
};

/** «image/jpeg; charset=…» → «image/jpeg». Tomt og ukjent gir null. */
export function rensMime(v: string | null | undefined): string | null {
  const m = String(v ?? '').split(';')[0]!.trim().toLowerCase();
  return /^[a-z]+\/[a-z0-9.+-]+$/.test(m) ? m : null;
}

/** Endelsen (uten punktum, små bokstaver), eller ''. */
export function endelse(navn: string): string {
  const m = navn.match(/\.([A-Za-z0-9]{1,5})$/);
  return m ? m[1]!.toLowerCase() : '';
}

export function mimeFraNavn(navn: string): string | null {
  return ENDELSE_TIL_MIME[endelse(navn)] ?? null;
}

export function endelseFraMime(mime: string | null | undefined): string | null {
  const m = rensMime(mime);
  return m ? MIME_TIL_ENDELSE[m] ?? null : null;
}

/** Filnavnet i Content-Disposition (filename*=UTF-8''… eller filename="…"). */
export function filnavnFraHode(cd: string | null | undefined): string | null {
  if (!cd) return null;
  const stjerne = cd.match(/filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i);
  if (stjerne) {
    try { return decodeURIComponent(stjerne[2]!.trim().replace(/^"|"$/g, '')); } catch { /* prøv vanlig filename */ }
  }
  const vanlig = cd.match(/filename\s*=\s*("([^"]*)"|[^;]+)/i);
  const v = vanlig ? (vanlig[2] ?? vanlig[1] ?? '').trim() : '';
  return v || null;
}

/** Et filnavn som tåler alle filsystemer: uten mapper, styretegn og tegn Windows ikke liker. Høyst 120 tegn. */
export function trygtNavn(navn: string | null | undefined, reserve = 'bilde'): string {
  let n = String(navn ?? '').split(/[\\/]/).pop() ?? '';
  n = n.replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, '_').replace(/^\.+/, '').trim();
  if (!n) n = reserve;
  if (n.length > 120) {
    const e = endelse(n);
    n = e ? `${n.slice(0, 119 - e.length)}.${e}` : n.slice(0, 120);
  }
  return n;
}

/**
 * Navnet filen skal deles med: navnet fra serveren, med en endelse som passer typen. Delingsarket på iOS finner
 * typen ut fra endelsen («Arkiver bilde» og AirPlay vises bare når den stemmer).
 */
export function delingsnavn(navn: string | null | undefined, mime: string | null | undefined, reserve = 'bilde'): string {
  const n = trygtNavn(navn, reserve);
  const fraMime = endelseFraMime(mime);
  if (!fraMime) return n;
  const e = endelse(n);
  if (e === fraMime || (e === 'jpeg' && fraMime === 'jpg') || (e === 'tif' && fraMime === 'tiff')) return n;
  // Forhåndsvisningen er webp selv om originalen het IMG_1234.HEIC: bytt endelsen.
  return `${e ? n.slice(0, -(e.length + 1)) : n}.${fraMime}`;
}

/** Gjør navnet unikt blant dem som er brukt: IMG.jpg, IMG (2).jpg, IMG (3).jpg … `brukt` oppdateres. */
export function uniktNavn(navn: string, brukt: Set<string>): string {
  const e = navn.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? '';
  const stamme = e ? navn.slice(0, -(e.length + 1)) : navn;
  let n = navn;
  for (let i = 2; brukt.has(n.toLowerCase()); i++) n = `${stamme} (${i})${e ? `.${e}` : ''}`;
  brukt.add(n.toLowerCase());
  return n;
}

/** Den felles typen til delingen på Android: samme type, «image/*», «video/*» eller «*\/*». */
export function felles(mimes: (string | null)[]): string {
  const rene = mimes.map(rensMime);
  if (!rene.length || rene.some((m) => !m)) return '*/*';
  if (rene.every((m) => m === rene[0])) return rene[0]!;
  const hoved = rene.map((m) => m!.split('/')[0]);
  return hoved.every((h) => h === hoved[0]) ? `${hoved[0]}/*` : '*/*';
}

/** «Gjør klar 3 av 12 …». `ferdig` er hvor mange som er lastet ned. */
export function fremdriftTekst(ferdig: number, totalt: number): string {
  if (totalt <= 1) return 'Gjør klar bildet …';
  return `Gjør klar ${Math.min(totalt, ferdig + 1)} av ${totalt} …`;
}

/** Legg til en parameter i en adresse som kanskje alt har ?…. */
export function medParam(url: string, param: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${param}`;
}

/** Mappene til tidligere delinger heter tidspunktet de ble laget. Hvilke er gamle nok til å slettes? */
export function gamleMapper(navn: string[], naa: number, grenseMs: number): string[] {
  return navn.filter((n) => {
    const t = Number(n.replace(/\/$/, ''));
    return !Number.isFinite(t) || naa - t > grenseMs;
  });
}
