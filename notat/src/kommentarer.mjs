// Kommentarer og varsler om kommentarer (brukes av App.jsx, testet i test/kommentarer.test.mjs).

// Kommentarene på en side, alltid som liste. Eldre eller ødelagte data kan ha noe annet (objekt, null-verdier),
// og da krasjet siden før (blank skjerm).
export const kommentarerPa = p => Array.isArray(p?.comments) ? p.comments.filter(c => c && typeof c === 'object') : [];

// Et varsel i innboksen som gjelder en kommentar. Eldre varsler har ikke «kind», bare teksten.
export const erKommentar = n => !!n && (n.kind === 'kommentar' || /^kommenterte\b/.test(n.t || ''));
