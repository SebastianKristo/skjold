export const kanVelges = p => !!p && !p.trashed && !p.shared && !p.rowOf;

// Mobilmenyen tillater ikke å slette databaser direkte.
export const kanVelgesPåMobil = p => kanVelges(p) && !p.db;

export function marker(valgt, id, liste = [], fra = -1, til = -1, leggTil = false) {
  if (fra >= 0 && til >= 0) {
    const utsnitt = liste.slice(Math.min(fra,til), Math.max(fra,til)+1);
    return new Set([...(leggTil ? valgt : []), ...utsnitt]);
  }
  const neste = new Set(valgt);
  if (neste.has(id)) neste.delete(id); else neste.add(id);
  return neste;
}

// Behold treet når både forelder og barn er markert.
export function omfang(pages, valgt) {
  const alle = new Set([...valgt].filter(k => kanVelges(pages[k])));
  const barn = new Map();
  for (const [k,p] of Object.entries(pages)) {
    if (!p?.parent || p.trashed || p.shared) continue;
    if (!barn.has(p.parent)) barn.set(p.parent, []);
    barn.get(p.parent).push(k);
  }
  for (const k of alle) for (const b of barn.get(k) || []) alle.add(b);
  const røtter = [...alle].filter(k => !alle.has(pages[k].parent));
  return { alle, røtter };
}

export function endreFlere(d, valgt, mål, tid) {
  const { alle, røtter } = omfang(d.pages,valgt);
  // undefined betyr papirkurv, null betyr toppnivå.
  if (!røtter.length || (mål != null && (alle.has(mål) || !kanVelges(d.pages[mål]) || d.pages[mål].db))) return d;
  const pages = {...d.pages};
  if (mål === undefined) {
    for (const k of alle) pages[k] = {...pages[k], trashed:tid, t:tid};
    return {...d, pages};
  }
  for (const k of røtter) pages[k] = {...pages[k], parent:mål, t:tid};
  const priv = d.priv.filter(k => !alle.has(k));
  return {...d, pages, priv:mål ? priv : [...priv,...røtter]};
}
