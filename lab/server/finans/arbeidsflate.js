// Lesemodell for den valgfrie nettvisningen. Ingen delte svar eller modellkall.
import { q } from './db.js';
import { osloDate, addDays } from '../dates/oslo.js';
import { merchantKey42, parsePeriod42 } from './search-db.js';

const fold = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ø', 'o')
    .replaceAll('æ', 'ae')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const money = (ore) => (ore / 100).toLocaleString('nb-NO', { style: 'currency', currency: 'NOK' });
const words = (s) => fold(s).split(' ').filter(Boolean);
const purchaseRows = (u, home, account, search) => {
  // Boligoppføringer har positiv utgift, i motsetning til hovedboken.
  if (home)
    return q(`SELECT e.id, e.date, -e.amount amountOre,
    COALESCE(r.merchant,e.description) merchant, e.category, p.name project, f.name folder,
    e.receipt_id receiptId, e.tx_id txId, e.status ${search ? ',r.extraction' : ''}
    FROM fh_folder_entries e JOIN fh_folders f ON f.id=e.folder_id
    LEFT JOIN fh_folder_projects p ON p.id=e.project_id AND p.folder_id=f.id
    LEFT JOIN fh_receipts r ON r.id=e.receipt_id
    WHERE e.folder_id=? ORDER BY e.date DESC,e.id DESC`).all(home);

  const args = account ? [u, account] : [u];
  const rows = q(`SELECT t.id,t.date,t.amount amountOre,coalesce(nullif(t.merchant,''),t.description) merchant,
    t.description,c.name category,c.kind,a.name account
    FROM fh_transactions t
    LEFT JOIN fh_categories c ON c.id=t.category_id AND c.user_id=t.user_id
    LEFT JOIN fh_accounts a ON a.id=t.account_id AND a.user_id=t.user_id
    WHERE t.user_id=? ${account ? 'AND t.account_id=?' : ''} ORDER BY t.date DESC,t.id DESC`).all(...args);
  if (!search) return rows;

  const tx = new Map(rows.map((r) => [r.id, r]));
  const linked = new Set();
  const receipts =
    q(`SELECT r.id receiptId,r.transaction_id tx,r.date,-r.total amountOre,r.merchant,r.extraction,r.status,
      c.name category
    FROM fh_receipts r
    LEFT JOIN fh_categories c ON c.id=r.category_id AND c.user_id=r.user_id
    WHERE r.user_id=? AND r.status NOT IN ('rejected','failed')
    ${account ? 'AND EXISTS (SELECT 1 FROM fh_transactions t WHERE t.id=r.transaction_id AND t.user_id=r.user_id AND t.account_id=?)' : ''}`).all(
      ...args,
    );
  for (const r of receipts) {
    const t = tx.get(r.tx);
    if (!t) continue;
    linked.add(t.id);
    r.id = t.id;
    r.account = t.account;
    r.category = t.category || r.category;
    r.date ||= t.date;
    r.merchant ||= t.merchant;
    r.amountOre ??= t.amountOre;
  }
  return [...receipts, ...rows.filter((r) => !linked.has(r.id))].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  );
};

function overview(rows, days, homes, home) {
  const end = osloDate(),
    start = addDays(end, 1 - days);
  const daily = Array.from({ length: days }, (_, i) => ({ date: addDays(start, i), amountOre: 0 }));
  let spentOre = 0,
    monthOre = 0,
    count = 0;
  const cats = new Map();
  for (const r of rows) {
    if (r.kind === 'transfer' || r.amountOre >= 0 || !r.date) continue;
    const day = daily.find((d) => d.date === r.date);
    if (day) {
      day.amountOre -= r.amountOre;
      spentOre -= r.amountOre;
    }
    if (r.date.slice(0, 7) !== end.slice(0, 7)) continue;
    const key = r.category || 'Ukategorisert';
    cats.set(key, (cats.get(key) || 0) - r.amountOre);
    monthOre -= r.amountOre;
    count++;
  }
  const recent = rows.slice(0, 8).map(({ id, date, merchant, category, amountOre, account }) => ({
    id,
    date,
    merchant,
    category,
    amountOre,
    account,
  }));
  return {
    daily,
    spentOre,
    monthOre,
    count,
    month: end.slice(0, 7),
    recent,
    homes,
    review: home ? rows.filter((r) => r.status === 'review').length : null,
    categories: [...cats].sort((a, b) => b[1] - a[1]),
  };
}

const stop = new Set(
  words(
    'hva når hvor hvem mye var er viste vis meg jeg vi har hadde sist siste kjøpt kjøpte etter på fra i hos om for av til en et den det finn hvilke hvilken mine kvitteringer kvittering brukt brukte betalte kostet kostar kjøp og gang bruker største størst utgifter forbruk',
  ),
);
const groups = [
  ['skrue', 'bolt', 'treskrue', 'maskinskrue'],
  ['kylling', 'kyllingfilet'],
  ['yoghurt', 'jogurt'],
  ['blomst', 'rose', 'hortensia', 'lavendel'],
  ['brus', 'cola', 'pepsi'],
  ['frukt', 'eple', 'banan', 'appelsin'],
  ['ost', 'norvegia', 'jarlsberg'],
];
function itemMatches(term, line) {
  if (line.includes(term)) return true;
  const family = groups.find((group) => group.some((root) => term.startsWith(root)));
  return family && line.split(' ').some((part) => family.some((root) => part.startsWith(root)));
}
function searchRows(rows, text, home) {
  const period = parsePeriod42(text);
  const timeWords = new Set(
    period
      ? words(
          'i dag går denne måneden forrige uke år fjor siste dager måneder januar februar mars april mai juni juli august september oktober november desember',
        )
      : [],
  );
  const review = /gjennomgang|til kontroll/i.test(text);
  const limit = text.match(/over\s+(\d+)\s*(?:kr)?/i);
  const cleaned = text.replace(
    /over\s+\d+\s*(?:kr)?|(?:til )?gjennomgang|til kontroll|siste \d+ (?:dager|måneder)/gi,
    ' ',
  );
  const terms = words(cleaned).filter((w) => !stop.has(w) && !timeWords.has(w));
  const merchant = text.match(/(?:på|hos|fra)\s+([\p{L}\d.-]+)/iu)?.[1];
  const storeKey =
    merchant && !timeWords.has(fold(merchant)) && !stop.has(fold(merchant)) ? merchantKey42(merchant).id : null;
  const cards = [];
  const keys = new Map();
  const known = (name) => {
    if (!keys.has(name)) keys.set(name, merchantKey42(name));
    return keys.get(name);
  };
  const store = storeKey && rows.some((r) => known(r.merchant).id === storeKey) ? storeKey : null;
  for (const r of rows) {
    if (review && !['review', 'needs_review', 'pending', 'processing'].includes(r.status)) continue;
    if (limit && !(Math.abs(r.amountOre) > Number(limit[1]) * 100)) continue;
    if (period && !(r.date >= period.from && r.date < period.to)) continue;
    if (store && store !== known(r.merchant).id && !words(r.merchant).includes(fold(merchant))) continue;
    let data;
    if (r.extraction) {
      try {
        data = JSON.parse(r.extraction);
      } catch {
        /* ikke tolket */
      }
    }
    const meta = words(
      [
        store ? merchant : null,
        r.merchant,
        known(r.merchant).display,
        r.category,
        r.date,
        r.account,
        r.folder,
        r.project,
        data?.location,
        data?.address,
        data?.city,
      ].join(' '),
    );
    const rest = terms.filter((w) => !meta.includes(w));
    let lines = Array.isArray(data?.lines) ? data.lines : [];
    if (!lines.length && r.description) lines = [{ description: r.description }];
    const matches = rest.length
      ? lines.filter((l) => {
          const s = fold(l?.description);
          return rest.every((w) => itemMatches(w, s));
        })
      : [];
    if (rest.length && !matches.length) continue;
    const lineOre =
      matches.length && matches.every((l) => Number.isSafeInteger(l.amountOre) || Number.isFinite(l.amount))
        ? matches.reduce((n, l) => n + (l.amountOre ?? Math.round(l.amount * 100)), 0)
        : null;
    const product = matches.map((l) => l.description).join(', ');
    const related =
      rest.some((w) => !fold(product).includes(w)) ||
      (rest.some((w) => w.startsWith('skrue')) && /[a-z]skru/i.test(product));
    cards.push({
      txId: home || r.homeId ? null : r.id,
      homeId: home ?? r.homeId,
      receiptId: r.receiptId,
      date: r.date,
      merchant: r.merchant,
      product,
      related,
      lineOre,
      amountOre: r.amountOre,
    });
  }
  const latest = /\bsist(?:e)?\b/i.test(text) && !/siste \d/i.test(text);
  const largest = /størst/i.test(text);
  const value = (card) => (card.product ? card.lineOre : card.amountOre);
  if (largest) cards.sort((a, b) => Math.abs(value(b)) - Math.abs(value(a)));
  const first = cards[0];
  const lineOnly = cards.every((card) => card.product);
  const sumOre =
    cards.length && cards.every((card) => Number.isSafeInteger(value(card)) && !!card.product === lineOnly)
      ? cards.reduce((sum, card) => sum + value(card), 0)
      : null;
  const answer = first
    ? [
        latest ? 'Siste treff' : largest ? 'Største treff' : null,
        first.date,
        first.merchant,
        first.product,
        first.related &&
          (/bolt/i.test(first.product)
            ? 'Beslektet treff fordi bolter også er festemidler'
            : /skru/i.test(first.product)
              ? 'Beslektet treff fordi varen er en type skrue'
              : 'Beslektet vare fra samme varegruppe'),
        first.lineOre != null && money(first.lineOre),
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Ingen dokumenterte treff i utvalget.';
  const total =
    !latest && !largest && sumOre != null
      ? `${lineOnly ? 'Sum for varelinjer' : 'Sum for kjøp'} ${money(sumOre)}. `
      : '';
  return { text: total + answer, sumOre, hits: cards.length, cards: cards.slice(0, 50), engine: 'lokalt' };
}

export function workspace(c, scope, query = null) {
  c.header('Cache-Control', 'private, no-store');
  if (
    scope != null &&
    (typeof scope !== 'object' ||
      Array.isArray(scope) ||
      Object.keys(scope).some((k) => !['module', 'account_id', 'home_id'].includes(k)) ||
      (scope.module != null && (scope.module !== 'boliger' || scope.home_id == null)))
  )
    return c.json({ error: 'Ugyldig utvalg' }, 400);
  const u = c.get('user');
  const homes = q(
    "SELECT DISTINCT f.id,f.name FROM fh_folders f JOIN fh_folder_members m ON m.folder_id=f.id WHERE m.user_id=? AND m.status='active'",
  ).all(u);
  const home = scope?.home_id ?? null,
    account = scope?.account_id ?? null;
  if (
    (home != null && !homes.some((h) => h.id === home)) ||
    (account != null &&
      (!Number.isSafeInteger(account) || !q('SELECT id FROM fh_accounts WHERE user_id=? AND id=?').get(u, account)))
  )
    return c.json({ error: 'Utvalget er ikke tilgjengelig' }, 404);
  if (home != null && account != null) return c.json({ error: 'Velg enten konto eller bolig' }, 400);
  const days = Number(c.req.query('days') || 7);
  if (
    ![7, 14, 30].includes(days) ||
    (query != null && (typeof query !== 'string' || !query.trim() || query.length > 300))
  )
    return c.json({ error: 'Ugyldig periode eller søketekst' }, 400);
  const rows = purchaseRows(u, home, account, query != null);
  if (query != null && !home && !account) {
    // Delte bilag er bare synlige så lenge brukeren er aktivt medlem.
    const seen = new Set(rows.filter((r) => r.receiptId).map((r) => r.receiptId));
    const own = new Set(rows.filter((r) => r.id).map((r) => r.id));
    for (const h of homes) {
      for (const r of purchaseRows(u, h.id, null, true)) {
        if (seen.has(r.receiptId) || own.has(r.txId)) continue;
        if (r.receiptId) seen.add(r.receiptId);
        rows.push({ ...r, homeId: h.id });
      }
    }
    rows.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  }
  return c.json(query == null ? overview(rows, days, homes, home) : searchRows(rows, query, home));
}
export const queryScope = (c) => ({
  home_id: c.req.query('home') == null ? null : Number(c.req.query('home')),
  account_id: c.req.query('account') == null ? null : Number(c.req.query('account')),
});
