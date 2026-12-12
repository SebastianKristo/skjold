const P = (bg, fg) => ({ bg, fg });
export const C = { gray: P('var(--gray-bg)', 'var(--gray-fg)'), blue: P('var(--blue-bg)', 'var(--blue-fg)'), green: P('var(--green-bg)', 'var(--green-fg)'), yellow: P('var(--yellow-bg)', 'var(--yellow-fg)'), red: P('var(--red-bg)', 'var(--red-fg)'), purple: P('var(--purple-bg)', 'var(--purple-fg)') };
export const ST = { 'Ikke startet': C.gray, 'Pågår': C.blue, 'Ferdig': C.green };
export const ORDER = ['Ikke startet', 'Pågår', 'Ferdig'];
export const MODELS = ['llama3.1:8b', 'qwen2.5:14b', 'mistral:7b'];

const props = (emne, st, dato) => [{ k: 'Emne', v: emne, c: 'purple' }, { k: 'Status', v: st, c: st === 'Ferdig' ? 'green' : st === 'Pågår' ? 'blue' : 'gray' }, { k: 'Dato', v: dato, c: 'gray' }];

export const seedPages = () => ({
  oslomet: { icon: '🎓', title: 'OsloMet', props: [], blocks: [{ type: 'callout', icon: '📌', text: 'Høst 2026 · Elektronikk og IT, 2. semester' }, { type: 'h', text: 'Emner' }, { type: 'li', text: 'DATA1200 Digitalteknikk' }, { type: 'li', text: 'ELEK1100 Elektriske kretser' }, { type: 'li', text: 'MATA1100 Matematikk 2' }, { type: 'h', text: 'Denne uken' }, { type: 'todo', text: 'Levere Øving 7', done: false }, { type: 'todo', text: 'Lab 4: Thevenin-ekvivalent', done: true }] },
  oving7: { icon: '🧮', title: 'Øving 7 – Boolsk algebra og logiske kretser', comments: [{ id: 'sara-2b', author: 'Sara', text: 'Sjekk oppgave 2b, tror fortegnet er feil', at: Date.UTC(2026, 9, 27, 9, 48) }], props: props('DATA1200', 'Pågår', '29. okt. 2026'), blocks: [{ type: 'callout', icon: '⏰', text: 'Frist onsdag 29. oktober kl. 23:59 i Canvas.' }, { type: 'h', text: 'Oppgave 1' }, { type: 'p', text: 'Forenkle uttrykket med boolske lover og tegn kretsen med NAND-porter.' }, { type: 'math', text: "F = AB + A'B + AB'" }, { type: 'toggle', text: 'Løsning', body: "F = AB + A'B + AB' = B(A + A') + AB' = B + AB' = A + B" }, { type: 'h', text: 'Oppgave 2' }, { type: 'todo', text: 'Lag sannhetstabell for 3 variabler', done: true }, { type: 'todo', text: 'Finn kanonisk SOP-form', done: false }, { type: 'todo', text: 'Implementer med 2-input NAND', done: false }] },
  kretser: { icon: '⚡', title: 'Elektriske kretser', props: props('ELEK1100', 'Pågår', '28. okt. 2026'), blocks: [{ type: 'h', text: 'Kirchhoffs lover' }, { type: 'p', text: 'Summen av strømmer inn i en node er lik summen ut (KCL). Summen av spenninger rundt en lukket sløyfe er null (KVL).' }, { type: 'math', text: 'Σ Iᵢₙ = Σ Iᵤₜ        Σ V = 0' }, { type: 'h', text: 'Thevenin' }, { type: 'p', text: 'Ethvert lineært nettverk kan erstattes med én spenningskilde i serie med én motstand.' }] },
  karnaugh: { icon: '🗺️', title: 'Booleske forenklinger og Karnaugh-diagram', props: props('DATA1200', 'Ferdig', '22. okt. 2026'), blocks: [{ type: 'callout', icon: '💡', text: 'Grupper enere i rektangler med størrelse 1, 2, 4 eller 8. Større grupper gir enklere uttrykk.' }, { type: 'h', text: 'Regler' }, { type: 'li', text: 'Grupper kan gå rundt kantene' }, { type: 'li', text: 'Hver ener må være med i minst én gruppe' }, { type: 'li', text: "Don't care (X) kan brukes som 1 eller 0" }, { type: 'h', text: 'Eksempel' }, { type: 'math', text: 'F(A,B,C) = Σm(1,3,5,7) = C' }, { type: 'toggle', text: 'Hvorfor blir det bare C?', body: 'Alle fire mintermene har C = 1, mens A og B varierer. De fire cellene danner én gruppe, så A og B faller bort.' }, { type: 'todo', text: 'Øve på 4-variabel diagram', done: false }] },
  eksamen: { icon: 'db', title: 'Eksamensøving', db: true },
  minterm: { icon: '🧮', title: 'Booleske funksjoner, minterm og maksterm', props: props('DATA1200', 'Ferdig', '15. okt. 2026'), blocks: [{ type: 'p', text: 'En minterm er et produkt der alle variablene er med én gang. En maksterm er en sum der alle variablene er med.' }, { type: 'math', text: "m₃ = A'BC        M₃ = A + B' + C'" }, { type: 'h', text: 'Sammenheng' }, { type: 'p', text: 'SOP bruker mintermene der F = 1. POS bruker makstermene der F = 0.' }] },
  velkommen: { icon: '👋', title: 'Velkommen til Skjold Notat', props: [], blocks: [{ type: 'p', text: 'Alt du skriver lagres lokalt på enheten, og kan synkes til din egen server.' }, { type: 'todo', text: 'Trykk på «Spør AI» nederst', done: false }, { type: 'todo', text: 'Lag en ny side med blyanten', done: false }, { type: 'todo', text: 'Skriv «/» i en tom blokk for å velge blokktype', done: false }] },
  todo: { icon: '✅', title: 'Gjøremål', props: [], blocks: [{ type: 'todo', text: 'Levere Øving 7', done: false }, { type: 'todo', text: 'Kjøpe kalkulator til eksamen', done: false }, { type: 'todo', text: 'Booke grupperom fredag', done: true }, { type: 'todo', text: 'Backup av serveren', done: false }] },
  mote: { icon: 'doc', title: 'Møtenotater 27. okt.', props: [{ k: 'Type', v: 'AI-møtenotat', c: 'yellow' }], blocks: [{ type: 'callout', icon: '🎙️', text: 'Transkribert med whisper på serveren · 18 min' }, { type: 'h', text: 'Sammendrag' }, { type: 'p', text: 'Gruppen deler Øving 7: Jonas tar oppgave 1–2, Sara tar 3–4. Vi møtes torsdag for å gå gjennom.' }, { type: 'h', text: 'Gjøremål' }, { type: 'todo', text: 'Jonas: oppgave 1–2', done: false }, { type: 'todo', text: 'Sara: oppgave 3–4', done: false }] }
});

const MON = { 'jan.': 1, 'feb.': 2, 'mars': 3, 'apr.': 4, 'mai': 5, 'juni': 6, 'juli': 7, 'aug.': 8, 'sep.': 9, 'okt.': 10, 'nov.': 11, 'des.': 12 };
export const toIso = s => { const m = String(s).match(/(\d+)\.\s*(\S+)/); return m && MON[m[2]] ? `2026-${String(MON[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
export const fmtDay = iso => iso ? new Date(iso + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '–';
export const EMNER = ['DATA1200', 'ELEK1100', 'MATA1100'];
export const seedAutomations = () => [
  { id: 'a1', on: true, when: 'Ferdig', action: 'notify', label: 'Når Status blir Ferdig → varsle i innboksen' },
  { id: 'a2', on: false, when: 'Pågår', action: 'today', label: 'Når Status blir Pågår → sett dato til i dag' }
];
export const seedRows = () => [
  ['🧮', 'Boolsk algebra – eksamen 2024', 'DATA1200', 'Ferdig', '20. okt.'], ['🗺️', 'Karnaugh 4 variabler', 'DATA1200', 'Pågår', '28. okt.'],
  ['⚡', 'Thevenin og Norton', 'ELEK1100', 'Pågår', '30. okt.'], ['🔁', 'Vipper og tellere', 'DATA1200', 'Ikke startet', '4. nov.'],
  ['📈', 'Integrasjon ved delbrøk', 'MATA1100', 'Ikke startet', '6. nov.'], ['⚡', 'RC-kretser og tidskonstant', 'ELEK1100', 'Ikke startet', '11. nov.']
].map(([icon, n, emne, st, dato], i) => ({ id: i, icon, n, emne, st, d: toIso(dato) }));

export const seedRecent = ['oslomet', 'oving7', 'kretser', 'karnaugh', 'eksamen', 'minterm'];
export const seedPrivate = ['velkommen', 'todo', 'mote'];

export const EVENTS = {
  26: [['10:15', 'Forelesning DATA1200', 'Auditorium P35', 'var(--purple-fg)', 'karnaugh']],
  27: [['09:00', 'Lab ELEK1100', 'Rom PH 230', 'var(--yellow-fg)', 'kretser'], ['14:00', 'Gruppemøte Øving 7', 'Møtenotat tatt opp', 'var(--green-fg)', 'mote'], ['18:00', 'Repetere Karnaugh', 'Fra Eksamensøving', 'var(--blue-fg)', 'karnaugh']],
  28: [['12:15', 'Forelesning MATA1100', 'Auditorium P46', 'var(--red-fg)', 'oslomet']],
  29: [['23:59', 'Frist Øving 7', 'Canvas', 'var(--red-fg)', 'oving7']],
  30: [['10:00', 'Thevenin og Norton', 'Eksamensøving', 'var(--yellow-fg)', 'eksamen']]
};

export const INBOX = [
  { a: 'S', c: '#7a5cc7', who: 'Sara', t: 'kommenterte: «Sjekk oppgave 2b, tror fortegnet er feil»', page: 'Øving 7', when: '12 min', unread: true, id: 'oving7', kind: 'kommentar', comment: 'sara-2b' },
  { a: '⚡', c: 'var(--s6)', who: 'Automatisering', t: 'flyttet «Karnaugh 4 variabler» til Pågår', page: 'Eksamensøving', when: '1 t', unread: true, id: 'eksamen' },
  { a: 'M', c: 'var(--s6)', who: 'Skjold Notat AI', t: 'lagde sammendrag av møtet ditt', page: 'Møtenotater 27. okt.', when: '3 t', unread: true, id: 'mote' },
  { a: '⏰', c: 'var(--s6)', who: 'Påminnelse', t: 'Frist Øving 7 om 2 dager', page: 'Øving 7', when: 'i går', unread: false, id: 'oving7' },
  { a: 'S', c: '#7a5cc7', who: 'Sara', t: 'nevnte deg i «Elektriske kretser»', page: 'Elektriske kretser', when: 'man.', unread: false, id: 'kretser' }
];

// Blokkene i «/»-menyen: [type, navn, ikon, gruppe, søkeord, hint]
export const BLOCK_TYPES = [
  ['meeting', 'KI-møtenotater', '🎙', 'Foreslått', 'møte opptak transkribere ki ai', 'KI'], ['db-inline:table', 'Database – innebygd', '▤', 'Foreslått', 'database tabell inline', 'Database'], ['db-page', 'Database – helside', '▦', 'Foreslått', 'database side', 'Database'],
  ['p', 'Tekst', 'T', 'Standardblokker', 'avsnitt tekst'], ['page', 'Side', '📄', 'Standardblokker', 'underside ny side'], ['todo', 'Gjøremålsliste', '☑', 'Standardblokker', 'oppgave sjekkliste todo'],
  ['h', 'Overskrift 1', 'H₁', 'Standardblokker', 'tittel heading h1', '#'], ['h2', 'Overskrift 2', 'H₂', 'Standardblokker', 'heading h2', '##'], ['h3', 'Overskrift 3', 'H₃', 'Standardblokker', 'heading h3', '###'],
  ['li', 'Punktliste', '•', 'Standardblokker', 'liste kulepunkt', '-'], ['ol', 'Nummerert liste', '1.', 'Standardblokker', 'nummer liste', '1.'], ['toggle', 'Utvidbar liste', '▸', 'Standardblokker', 'toggle skjul', '>'],
  ['quote', 'Sitat', '“', 'Standardblokker', 'quote', '"'], ['divider', 'Skillelinje', '—', 'Standardblokker', 'linje hr', '---'], ['link', 'Lenke til side', '↗', 'Standardblokker', 'lenke side wiki [[', '[['], ['callout', 'Utheving', '💡', 'Standardblokker', 'callout merknad boks'],
  ['toc', 'Innholdsfortegnelse', '☰', 'Standardblokker', 'innholdsfortegnelse innhold toc oversikt overskrifter'],
  ['image', 'Bilde', '🖼', 'Media', 'bilde foto opplasting'], ['code', 'Kode', '</>', 'Media', 'kode kodeblokk program'],
  ['db-inline:table', 'Tabellvisning', '▤', 'Databaser', 'tabell database'], ['db-inline:board', 'Tavlevisning', '▥', 'Databaser', 'tavle kanban board'], ['db-inline:gallery', 'Gallerivisning', '▣', 'Databaser', 'galleri kort'],
  ['db-inline:list', 'Listevisning', '☰', 'Databaser', 'liste'], ['db-inline:calendar', 'Kalendervisning', '▦', 'Databaser', 'kalender dato'], ['db-inline:timeline', 'Tidslinjevisning', '⟿', 'Databaser', 'tidslinje gantt'],
  ['db-inline:form', 'Skjema', '✎', 'Databaser', 'skjema form spørreskjema'], ['db-linked', 'Lenket visning av database', '⇄', 'Databaser', 'lenket database visning'],
  ['math', 'Ligning', '∑', 'Avanserte blokker', 'ligning formel matte latex tex katex equation $$', '$$'], ['imath', 'Innebygd ligning', '√x', 'Avanserte blokker', 'ligning inline matte latex tex $', '⌘⇧E'], ['synced', 'Synkronisert blokk', '⟳', 'Avanserte blokker', 'synk gjenbruk kopi'], ['button', 'Knapp', '▭', 'Avanserte blokker', 'knapp handling mal'],
  ['cols:2', '2 kolonner', '▥', 'Oppsett', 'kolonner kolonne columns oppsett layout to'], ['cols:3', '3 kolonner', '▥', 'Oppsett', 'kolonner kolonne columns oppsett layout tre'],
  ['cols:4', '4 kolonner', '▥', 'Oppsett', 'kolonner kolonne columns oppsett layout fire'], ['cols:5', '5 kolonner', '▥', 'Oppsett', 'kolonner kolonne columns oppsett layout fem'],
  ['ai', 'Spør KI', '✦', 'KI', 'ai assistent ki spør']
];
export const BLOCK_COLORS = [['', 'Standard'], ['gray', 'Grå'], ['yellow', 'Gul'], ['red', 'Rød'], ['green', 'Grønn'], ['blue', 'Blå'], ['purple', 'Lilla']];

// Eksempeldata for nye arbeidsområder: emner som database, med relasjon til Eksamensøving og fremdrift.
export function seedSchool(d) {
  const pages = { ...d.pages }, ex = pages.eksamen;
  if (!ex?.schema || pages.emner) return d;
  const now = Date.now();
  const emner = [['data', 'DATA1200 Digitalteknikk', '🧮', 'Kari Nordmann', 10], ['elek', 'ELEK1100 Elektriske kretser', '⚡', 'Ola Hansen', 10], ['mata', 'MATA1100 Matematikk 2', '📈', 'Ingrid Berg', 10]];
  const code = { DATA1200: 'r-emner-data', ELEK1100: 'r-emner-elek', MATA1100: 'r-emner-mata' };
  pages.emner = { icon: '📚', title: 'Emner', db: true, parent: 'oslomet', t: now, schema: {
    props: [{ id: 'foreleser', name: 'Foreleser', type: 'text' }, { id: 'sp', name: 'Studiepoeng', type: 'number' }, { id: 'oppgaver', name: 'Øvingsoppgaver', type: 'relation', db: 'eksamen', pair: 'emnerel' },
      { id: 'fremdrift', name: 'Fremdrift', type: 'rollup', rel: 'oppgaver', target: 'status', fn: 'pct', eq: 'Ferdig' }, { id: 'antall', name: 'Antall oppgaver', type: 'rollup', rel: 'oppgaver', fn: 'count' }],
    views: [{ id: 'vgalleri', name: 'Nåværende emner', type: 'gallery', filters: [], sorts: [], group: null, hidden: ['oppgaver', 'sp'] }, { id: 'vtabell', name: 'Alle emner', type: 'table', filters: [], sorts: [], group: null, hidden: [] }] } };
  const rows = Object.keys(pages).filter(k => pages[k].rowOf === 'eksamen');
  emner.forEach(([k, title, icon, who, sp], i) => { const id = 'r-emner-' + k; pages[id] = { icon, title, rowOf: 'emner', created: now + i, t: now, vals: { foreleser: who, sp, oppgaver: rows.filter(r => code[pages[r].vals?.emne] === id) }, blocks: [{ id: 'b' + k, type: 'p', text: '' }] }; });
  for (const r of rows) pages[r] = { ...pages[r], vals: { ...pages[r].vals, emnerel: code[pages[r].vals?.emne] ? [code[pages[r].vals.emne]] : [] } };
  pages.eksamen = { ...ex, schema: { ...ex.schema, props: [...ex.schema.props.filter(p => p.id !== 'emne'), { id: 'emnerel', name: 'Emne', type: 'relation', db: 'emner', pair: 'oppgaver' }] } };
  const os = pages.oslomet;
  pages.oslomet = { ...os, blocks: [...os.blocks,
    { id: 'osq', type: 'button', text: '＋ Ny øvingsoppgave', action: 'row', db: 'eksamen' },
    { id: 'osh', type: 'h', text: 'Nåværende emner' },
    { id: 'osdb', type: 'dbview', db: 'emner', views: [pages.emner.schema.views[0]], viewId: 'vgalleri' },
    { id: 'osl', type: 'p', text: 'Se også [[Øving 7 – Boolsk algebra og logiske kretser]] og [[Booleske forenklinger og Karnaugh-diagram]].' }] };
  const mt = pages.minterm;
  if (mt) pages.minterm = { ...mt, blocks: [...mt.blocks, { id: 'mtl', type: 'p', text: 'Neste steg: forenkle med [[Booleske forenklinger og Karnaugh-diagram]].' }] };
  const ov = pages.oving7;
  if (ov) pages.oving7 = { ...ov, blocks: [...ov.blocks, { id: 'ovl', type: 'p', text: 'Teori: [[Booleske funksjoner, minterm og maksterm]] og [[Booleske forenklinger og Karnaugh-diagram]].' }] };
  return { ...d, pages };
}
