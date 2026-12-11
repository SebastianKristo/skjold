// Finner strengliteralene i Swift-kildekode, uten kommentarer. Brukes av kildetestene som sjekker tekst brukeren ser.
// Håndterer "…", """…""", rå strenger (#"…"#), escapes, interpolasjon \( … ) med strenger inni, og nøstede /* */-kommentarer.
// Hver literal er { start, end, line, text } der start/end peker på innholdet (uten anførselstegn). En streng med interpolasjon
// gir én literal per tekstbit mellom interpolasjonene; strenger inne i interpolasjonen kommer med som egne literaler.

export function swiftStrenger(src) {
  const out = [];
  const n = src.length;
  let i = 0;

  const lineAt = (pos) => {
    let l = 1;
    for (let k = 0; k < pos; k++) if (src.charCodeAt(k) === 10) l++;
    return l;
  };
  const push = (a, b) => { if (b > a) out.push({ start: a, end: b, line: lineAt(a), text: src.slice(a, b) }); };

  // Kode til (og med) avsluttende ')' når depth > 0, ellers til slutten.
  function code(stopAtParen) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') {
        let d = 0;
        while (i < n) {
          if (src[i] === '/' && src[i + 1] === '*') { d++; i += 2; continue; }
          if (src[i] === '*' && src[i + 1] === '/') { d--; i += 2; if (d === 0) break; continue; }
          i++;
        }
        continue;
      }
      if (c === '#' || c === '"') {
        let h = 0;
        let j = i;
        while (src[j] === '#') { h++; j++; }
        if (src[j] === '"') { i = j; string(h); continue; }
        i++;
        continue;
      }
      if (stopAtParen) {
        if (c === '(') depth++;
        else if (c === ')') { if (depth === 0) { i++; return; } depth--; }
      }
      i++;
    }
  }

  // i står på første '"'. h = antall # foran.
  function string(h) {
    const multi = src.startsWith('"""', i);
    i += multi ? 3 : 1;
    const close = (multi ? '"""' : '"') + '#'.repeat(h);
    const esc = '\\' + '#'.repeat(h);
    let seg = i;
    while (i < n) {
      if (src.startsWith(close, i)) { push(seg, i); i += close.length; return; }
      if (!multi && src[i] === '\n') { push(seg, i); return; }
      if (src.startsWith(esc, i)) {
        const k = i + esc.length;
        if (src[k] === '(') { push(seg, i); i = k + 1; code(true); seg = i; continue; }
        i = k + 1;
        continue;
      }
      i++;
    }
    push(seg, i);
  }

  code(false);
  return out;
}
