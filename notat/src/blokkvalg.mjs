// Hvert felt er sitt eget redigeringsområde. Bruk nettleserens vanlige
// markering innenfor feltet og ta over når musa går inn i et annet felt.
const FELT = '.editable[data-tittel], .blk[data-bid] .editable';
const feltPå = side => [...side.querySelectorAll(FELT)].filter(el => el.getClientRects().length);
const kant = (el, sist) => [el, sist ? el.childNodes.length : 0];

function treff(el, x, y) {
  const b = el.getBoundingClientRect();
  x = Math.min(Math.max(x, b.left + 1), b.right - 1);
  y = Math.min(Math.max(y, b.top + 1), b.bottom - 1);
  const p = document.caretPositionFromPoint?.(x, y);
  if (p && el.contains(p.offsetNode)) return [p.offsetNode, p.offset];
  const r = document.caretRangeFromPoint?.(x, y);
  if (r && el.contains(r.startContainer)) return [r.startContainer, r.startOffset];
  return null;
}

export function vedKant(linjer, markør, ned) {
  if (!markør?.height) return true;
  const midt = r => r.top + r.height / 2;
  return !linjer.some(r => r.height && (midt(r) - midt(markør)) * (ned ? 1 : -1) > markør.height * .65);
}

// La piltastene virke som vanlig i tekst med flere linjer, også ved myk linjebryting.
export function flyttMellomFelt(e) {
  if (e.defaultPrevented || !['ArrowUp', 'ArrowDown'].includes(e.key) ||
      e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.nativeEvent?.isComposing) return;
  const el = e.target.closest(FELT), valg = window.getSelection();
  if (!el?.isContentEditable || !valg?.isCollapsed || !valg.rangeCount || !el.contains(valg.anchorNode)) return;
  const ned = e.key === 'ArrowDown';
  const markør = valg.getRangeAt(0).getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(el);
  if (!vedKant([...r.getClientRects()], markør, ned)) return;
  const felter = feltPå(e.currentTarget).filter(f => f.isContentEditable);
  const neste = felter[felter.indexOf(el) + (ned ? 1 : -1)];
  if (!neste) return;
  e.preventDefault();
  neste.focus({ preventScroll: true });
  neste.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  r.selectNodeContents(neste);
  const linjer = [...r.getClientRects()].filter(b => b.height);
  const linje = ned ? linjer[0] : linjer.at(-1);
  const x = markør.height ? markør.left : el.getBoundingClientRect().left;
  const pos = linje && treff(neste, x, linje.top + linje.height / 2);
  valg.collapse(...(pos || kant(neste, !ned)));
}

export function delområder(a, b) {
  const fra = Math.min(a, b), til = Math.max(a, b);
  return Array.from({ length: til - fra + 1 }, (_, i) => fra + i);
}

// innerText avhenger av visningen. Hvis teksten fortsatt finnes i feltet,
// les den direkte og behold linjeskift fra både Enter og Shift+Enter.
export function feltTekst(el) {
  const synlig = el.innerText;
  if (synlig.trim() || !el.textContent.trim()) return synlig;
  if (!el.childElementCount) return el.textContent;
  const r = el.ownerDocument.createRange();
  r.selectNodeContents(el);
  return renTekst(r);
}

function renTekst(r) {
  const kopi = r.cloneContents();
  kopi.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  kopi.querySelectorAll('div,p').forEach(el => { if (el.previousSibling) el.before('\n'); });
  return kopi.textContent;
}

export function kobleBlokkvalg(side) {
  let start, valgt;
  const nullstill = () => {
    start = valgt = null;
    window.CSS?.highlights?.delete('notatvalg');
  };
  const trykk = e => {
    nullstill();
    if (e.button !== 0 || e.shiftKey || e.detail > 1 || !side.contains(e.target)) return;
    const el = e.target.closest(FELT);
    if (!el || e.target.closest('a,button,[data-ms]')) return;
    start = { el, x: e.clientX, y: e.clientY };
  };
  const dra = e => {
    if (!start || !(e.buttons & 1) || !start.el.isConnected) return;
    const mål = document.elementFromPoint(e.clientX, e.clientY)?.closest(FELT);
    if (!mål || !side.contains(mål)) return;
    if (mål === start.el && !valgt) return;
    const felter = feltPå(side), a = felter.indexOf(start.el), b = felter.indexOf(mål);
    if (a < 0 || b < 0) return;
    start.pos ||= treff(start.el, start.x, start.y) || kant(start.el, a > b);
    const slutt = treff(mål, e.clientX, e.clientY) || kant(mål, a < b);
    if (!start.el.contains(start.pos[0])) return nullstill();
    e.preventDefault();
    const valg = window.getSelection();
    valg.setBaseAndExtent(...start.pos, ...slutt);
    if (a === b) { valgt = null; window.CSS?.highlights?.delete('notatvalg'); return; }
    const områder = delområder(a, b).map(i => {
      const r = document.createRange();
      r.selectNodeContents(felter[i]);
      if (i === Math.min(a, b)) r.setStart(...(a < b ? start.pos : slutt));
      if (i === Math.max(a, b)) r.setEnd(...(a < b ? slutt : start.pos));
      return r;
    });
    valgt = områder;
    if (window.CSS?.highlights && window.Highlight) CSS.highlights.set('notatvalg', new Highlight(...områder));
  };
  const slipp = () => { start = null; };
  const kopier = e => {
    if (!valgt || !e.clipboardData || !valgt.every(r => side.contains(r.commonAncestorContainer))) return;
    e.clipboardData.setData('text/plain', valgt.map(renTekst).join('\n'));
    e.preventDefault();
  };
  const tast = e => {
    if (!valgt || ['Control', 'Meta', 'Shift'].includes(e.key) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c')) return;
    // Ikke la nettleseren slette React-blokker ved skriving over et utvalg.
    const valg = window.getSelection();
    if (valg?.rangeCount) valg.collapseToEnd();
    nullstill();
  };
  const førSkriving = e => {
    if (!valgt || !side.contains(e.target)) return;
    e.preventDefault();
    nullstill();
  };
  const lyttere = [['beforeinput', førSkriving], ['mousedown', trykk], ['mousemove', dra], ['mouseup', slipp], ['copy', kopier], ['keydown', tast]];
  for (const [navn, f] of lyttere) document.addEventListener(navn, f, true);
  return () => {
    nullstill();
    for (const [navn, f] of lyttere) document.removeEventListener(navn, f, true);
  };
}
