// Send bare felter som faktisk skal vises. Ingen token, konto, brødtekst eller vedlegg.
export function kanVise(pages, id) {
  const sett = new Set();
  while (id) {
    const p = Object.hasOwn(pages,id) && pages[id];
    if (typeof id !== 'string' || !p || sett.has(id) || p.trashed || p.arkivert || p.private || p.locked || p.shared || p.rowOf || id.startsWith('s:')) return false;
    sett.add(id);
    const fag = p.skole;
    if (fag?.type === 'fag' && pages[p.parent]?.skole?.arkiv?.includes(fag.semester)) return false;
    id = p.parent;
  }
  return sett.size > 0;
}

export function widgetData({pages,recent=[]}, scope, vis, offline) {
  if (!scope) return {state:'out'};
  if (!vis) return {state:'hidden',scope};
  const rad = id => {
    const p = pages[id], s = p.skole, fag = pages[p.parent]?.skole;
    const liste = (p.blocks || []).filter(b => b.type === 'todo');
    const sub = liste.length ? liste.filter(b => b.done).length+' av '+liste.length+' ferdig'
      : fag?.kode || s?.kode || (s?.type === 'forelesning' ? 'Forelesning' : 'Notat');
    return {id, title:(p.title?.trim() || 'Uten tittel').slice(0,96), sub:String(sub).slice(0,40),
      kind:liste.length?'list':s?'school':'note', date:/^\d{4}-\d{2}-\d{2}$/.test(s?.frist) ? s.frist : '', time:Number(p.t) || 0};
  };
  const aktuell = k => kanVise(pages,k);
  const keys = Object.keys(pages);
  const pin = keys.find(k=>pages[k]?.fav && aktuell(k));
  const notes = [...new Set(recent)].filter(aktuell).slice(0,4).map(rad);
  const school = keys.find(k=>pages[k]?.skole?.type==='skole' && aktuell(k));
  const due = keys.filter(k=>{
    const s=pages[k]?.skole;
    return ['øving','eksamen'].includes(s?.type) && !s.ferdig && s.frist && aktuell(k);
  }).sort((a,b)=>pages[a].skole.frist.localeCompare(pages[b].skole.frist)).slice(0,4).map(rad);
  return {state:notes.length || due.length || pin ? 'ready':'empty', scope, offline,
    notes, due, school, pin:pin ? rad(pin) : undefined};
}

export function widgetMål(url, scope, pages, vis) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!scope || u.protocol!=='skjoldnotat:' || u.host!=='widget' || u.searchParams.get('scope')!==scope) return null;
  const action=u.pathname.slice(1), id=u.searchParams.get('id');
  if (action==='page') return vis && kanVise(pages,id) ? {action,id} : null;
  return ['new','list','search','settings'].includes(action) ? {action} : null;
}
