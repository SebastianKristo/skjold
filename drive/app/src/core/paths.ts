// Stier i Drive: alltid relative til brukerens rot og med «/» først («/Dokumenter/rapport.pdf»).

/** Rydder en sti: én «/» først, ingen doble eller avsluttende skråstreker. */
export function cleanPath(p: string | null | undefined): string {
  const parts = String(p ?? '').split('/').filter((x) => x && x !== '.');
  const out: string[] = [];
  for (const x of parts) {
    if (x === '..') out.pop();
    else out.push(x);
  }
  return '/' + out.join('/');
}

export function joinPath(dir: string, name: string): string {
  return cleanPath(`${dir}/${name}`);
}

export function parentPath(p: string): string {
  const c = cleanPath(p);
  if (c === '/') return '/';
  return cleanPath(c.slice(0, c.lastIndexOf('/')));
}

export function baseName(p: string): string {
  const c = cleanPath(p);
  return c === '/' ? '' : c.slice(c.lastIndexOf('/') + 1);
}

/** Filendelsen med små bokstaver, uten punktum («pdf»). Tom for mapper og filer uten endelse. */
export function extension(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** Er `p` lik `root` eller ligger den inni? */
export function isInside(p: string, root: string): boolean {
  const a = cleanPath(p);
  const b = cleanPath(root);
  return b === '/' || a === b || a.startsWith(b + '/');
}

/** Bytter starten av en sti (når en mappe er flyttet). */
export function rebase(p: string, from: string, to: string): string {
  const a = cleanPath(p);
  const f = cleanPath(from);
  if (a === f) return cleanPath(to);
  if (!a.startsWith(f + '/')) return a;
  return cleanPath(cleanPath(to) + a.slice(f.length));
}

/** Brødsmulene til en mappe: [{name: 'Min Drive', path: '/'}, {name: 'Dokumenter', path: '/Dokumenter'}, …]. */
export function breadcrumbs(p: string, rootName = 'Min Drive'): { name: string; path: string }[] {
  const c = cleanPath(p);
  const out = [{ name: rootName, path: '/' }];
  if (c === '/') return out;
  let acc = '';
  for (const part of c.slice(1).split('/')) {
    acc += '/' + part;
    out.push({ name: part, path: acc });
  }
  return out;
}

/** Ulovlige navn: tomme, «.» og «..», og navn med «/». Gir en feilmelding eller null. */
export function nameError(name: string): string | null {
  const n = name.trim();
  if (!n) return 'Navnet kan ikke være tomt.';
  if (n === '.' || n === '..') return 'Velg et annet navn.';
  if (n.includes('/') || n.includes('\\')) return 'Navnet kan ikke inneholde / eller \\.';
  if (n.length > 255) return 'Navnet er for langt (maks 255 tegn).';
  return null;
}
