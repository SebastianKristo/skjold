import { todayOslo45 } from '../glimt/dates.js';

const norm = value => String(value ?? '').toLowerCase().replace(/[^a-zæøå0-9]+/g, ' ').trim();
const has = (text, word) => (' '+text+' ').includes(' '+word+' ');
const phone = /\b(?:mobil(?: ?telefon)?|smart ?telefon|smartphone|iphone ?(?:se|xr|xs|\d{1,2})?|(?:samsung )?galaxy (?:s|a|z ?flip|z ?fold) ?\d+|(?:google )?pixel ?\d+)\b/;
const accessory = /deksel|beskyt|case|cover|etui|lader|holder|kabel|abonn|forsik|service|repar|bytte|skjerm|batteri|tilbehør|adapter|airpods|ørepropp|headset|innbytte|rabatt|retur|refurb|brukt|pant|mobilnett|sim kort|reim|glass|mount|charger|wallet|filter|lens|magnet|powerbank|\b(?:til|for|watch|buds|tab|stativ|sleeve|beskyttelse)\b/;
const money = n => new Intl.NumberFormat('nb-NO',{style:'currency', currency:'NOK'}).format(n);
const date = iso => iso.split('-').reverse().join('.');
const clean = text => String(text ?? '').replace(/[\r\n<>*_`[\]()#|]/g,' ').trim().slice(0,85);

export function purchaseIntent(text, today = todayOslo45()) {
  if (typeof text !== 'string' || text.length > 170) return null;
  let q = norm(text), from = '0001-01-01', to = today;
  const year = +today.slice(0,4);
  if (/ (?:det )?siste (?:året|år|12 måneder)$/.test(q)) {
    from = (year-1) + (today.endsWith('02-29') ? '-02-28' : today.slice(4));
    q = q.replace(/ (?:det )?siste (?:året|år|12 måneder)$/, '');
  } else if (q.endsWith(' i fjor')) {
    from = (year-1)+'-01-01'; to = (year-1)+'-12-31'; q = q.slice(0,-7);
  } else if (q.endsWith(' i år')) {
    from = year+'-01-01'; q = q.slice(0,-5);
  }
  const store = q.match(/^(?:når (?:var|handlet|kjøpte) jeg (?:sist |sist noe |noe sist |sist gang |siste gang )?|(?:når var det )?sist(?:e gang)? jeg (?:var|handlet|kjøpte noe) |(?:vis meg )?siste (?:kjøp|handel|kvittering) )(?:på|hos|fra|i) (.{2,48})$/)?.[1];
  if (store && !/^(butikken|butikk|jobb|jobben|skolen|hjemme|ferie)$/.test(store) && !/\b(?:eller|og|forrige|sist|i går|denne|siste)\b/.test(store)) return { store, from, to };
  const product = q.match(/^(?:(?:når )?(?:har jeg kjøpt|kjøpte jeg|kjøpte jeg sist|har jeg handlet)|har jeg noen gang kjøpt) (?:sist )?(?:(?:en|ei|et) )?(?:ny |nytt )?(.{2,52})$/)?.[1];
  if (!product || /^(noe|mest|sist|hva|mye|det|den|de|dette|mer)$/.test(product) || /\b(?:på|hos|fra|i|og|eller|for|hva|noe|sist|denne|forrige|siden|meg|som|ikke)\b/.test(product)) return null;
  return { product, phone: /^(?:mobil(?: ?telefon)?|smart ?telefon|smartphone)$/.test(product), from, to };
}

// Radene leveres nyeste først fra brukerens eget regnskap. Ikke send dem til en modell.
export function purchaseAnswer(intent, rows) {
  const period = intent.from.startsWith('0001') ? '' : ' i perioden '+date(intent.from)+'–'+date(intent.to);
  let missing = 0;
  for (const row of rows) {
    if (row.date < intent.from || row.date > intent.to || !(row.total > 0)) continue;
    const shop = clean(row.merchant) || 'ukjent butikk';
    if (intent.store) {
      if (has(norm(shop),intent.store)) return 'Siste registrerte kjøp hos '+shop+period+' var '+date(row.date)+' på '+money(row.total/100)+'.';
      continue;
    }
    let lines;
    try { lines = JSON.parse(row.extraction)?.lines; } catch { /* mangler varelinjer */ }
    if (!Array.isArray(lines) || !lines.length) { missing++; continue; }
    for (const line of lines) {
      const name = clean(line?.description || line?.name), key = norm(name);
      if (!(line?.amount > 0) || !Number.isFinite(+line.amount) || !name) continue;
      if (intent.phone ? !phone.test(key) : !has(key,intent.product)) continue;
      if ((intent.phone || phone.test(intent.product)) && !accessory.test(intent.product) && accessory.test(key)) continue;
      return 'Jeg fant «'+name+'» hos '+shop+' den '+date(row.date)+' til '+money(+line.amount)+' på en bokført kvittering.'+(intent.phone ? ' Varelinjen alene bekrefter ikke om telefonen var fabrikkny.' : '');
    }
  }
  return 'Jeg fant ingen sikre treff'+period+' i '+(intent.store ? 'registrerte kjøp.' : 'bokførte varelinjer.'+(missing ? ' '+missing+' kvitteringer manglet varelinjer.' : ''))+' Kjøp uten tilstrekkelig dokumentasjon kan mangle.';
}

export function lookupPurchase(db, user, intent) {
  const sql = intent.store
    ? `SELECT date,merchant,total FROM fh_receipts WHERE user_id=@user AND status='booked' AND total>0 AND date BETWEEN @from AND @to
       UNION ALL SELECT date,coalesce(nullif(merchant,''),description),-amount FROM fh_transactions
       WHERE user_id=@user AND amount<0 AND date BETWEEN @from AND @to ORDER BY date DESC`
    : `SELECT date,merchant,total,extraction FROM fh_receipts WHERE user_id=@user AND status='booked' AND total>0 AND date BETWEEN @from AND @to ORDER BY date DESC, created DESC`;
  return purchaseAnswer(intent, db.prepare(sql).iterate({user,from:intent.from,to:intent.to}));
}
