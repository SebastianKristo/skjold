import { foodLine, groceryStore, suggestLines } from './purchase-food.js';
import { normalizeQuestion, productCode } from './purchase-language.js';
import { groupedPurchases } from './purchase-duplicates.js';
// Deterministic purchase questions. Unknown requests stay with the existing search.
import { q, ensureLedger } from './db.js';
import { parsePeriod, longDate } from '../dates/parse.js';
import { today as osloToday } from '../dates/oslo.js';
import { purchaseItems, purchaseCard, kr45 } from '../glimt/tools.js';

const words = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'ø')
    .normalize('NFC')
    .match(/[\p{L}\d]+/gu) ?? [];
const compact = (s) => words(s).join('');
const filler = new Set(
  (
    'de hva hvor når hvordan hvem hvilken hvilket hvilke hva var er har hadde jeg vi meg mitt min mine oss du ' +
    'kjøpt kjøpte kjøp kjøpet kjøpene handlet handla handle butikk butikker butikken innom hos fra på i til av et en ei ' +
    'noe noen igjen sist siste gang gangen dager dag dato for betalte betalt ga kostet kosta koster pris prisen mye mange ganger ' +
    'brukte brukt bruker totalt total sammen samlet alt sum summer vis finn finne kan med husker at sånn men ikke det jeg der og da ' +
    'fikk tak solgte kvittering kvitteringen kvitteringer kvitteringene bilag bilaget varer varene stemmer tror rundt ca ' +
    'dyreste største dyrest mest penger dobbelt annet eller ble dyrere billigere sammenlign egentlig gjerne bare så den'
  ).split(' '),
);
const endings = /(?:ene|ane|er|en|et|a)$/u;
const forms = (word) => {
  const root = word.replace(endings, '');
  const variants = root.length >= 3 ? [word, root] : [word];
  if (word.endsWith('en') && word.length >= 5) variants.push(word.slice(0, -1));
  return variants;
};
function productMatch(name, term) {
  const tokens = words(name);
  const code = productCode(tokens, term);
  if (code !== null) return code;
  const aliases = ['tannkrem', 'tandkram', 'tannkram', 'tandkrem'];
  const alternatives = aliases.includes(term) ? aliases : forms(term);
  // Only match whole words or the last part of a compound. Never match skruer to skrutrekker.
  for (let i = 0; i < tokens.length; i++) {
    let joined = '';
    for (let j = i; j < tokens.length && j < i + 5; j++) {
      joined += tokens[j];
      if (forms(joined).some((w) => alternatives.some((a) => w === a || (a.length >= 4 && w.endsWith(a)))))
        return true;
    }
  }
  return false;
}

function filters(text, today) {
  let rest = text.toLowerCase().trim();
  const amount =
    /(?:(over|under|rundt|cirka|ca\.?)\s*)?(\d+(?:[ \u00a0]\d{3})*(?:[,.]\d{1,2})?)\s*(?:kroner|kr)\b/u.exec(
      rest,
    );
  let price = null;
  if (amount) {
    const n = Math.round(Number(amount[2].replace(/\s/g, '').replace(',', '.')) * 100);
    price = (v) =>
      amount[1] === 'over'
        ? v > n
        : amount[1] === 'under'
          ? v < n
          : amount[1]
            ? Math.abs(v - n) <= n * 0.05
            : v === n;
    rest = rest.replace(amount[0], ' ');
  }
  const year = /\bi ((?:19|20)\d\d)\b/.exec(rest);
  const autumn = /\bi høst\b/.exec(rest);
  const fallYear = Number(today.slice(0, 4)) - (today.slice(5, 7) < '09' ? 1 : 0);
  const period = autumn
    ? { from: fallYear + '-09-01', to: fallYear + '-11-30', raw: autumn[0], label: 'i høst' }
    : year && !/\d+\.?\s+\p{L}+\s+\d{4}/u.test(rest)
      ? { from: year[1] + '-01-01', to: year[1] + '-12-31', raw: year[0] }
      : parsePeriod(rest, today);
  if (period) rest = rest.replace(period.raw, ' ');
  const comparison = /\b(dyrere|billigere|sammenlign)\b/.test(rest);
  const second = comparison && period ? parsePeriod(rest, today) : null;
  if (second) rest = rest.replace(second.raw, ' ');
  return { rest, price, period, second, comparison };
}

// A linked transaction and receipt represent one purchase. All sums use integer øre.
function purchases(user, from, to) {
  ensureLedger(user);
  const rows =
    q(`SELECT t.id txId, t.date, -t.amount cents, coalesce(nullif(t.merchant,''),t.description) merchant,
      r.id receiptId, r.merchant shop, r.extraction, r.file, c.name category
    FROM fh_transactions t LEFT JOIN fh_categories c ON c.id=t.category_id AND c.user_id=t.user_id
    LEFT JOIN fh_receipts r ON r.transaction_id=t.id AND r.user_id=t.user_id AND r.status!='rejected'
    WHERE t.user_id=? AND t.amount<0 AND coalesce(c.kind,'')!='transfer' AND t.date BETWEEN ? AND ?
    UNION ALL
    SELECT NULL,date,total,merchant,id,merchant,extraction,file,NULL FROM fh_receipts
    WHERE user_id=? AND transaction_id IS NULL AND status='booked' AND total>0 AND date BETWEEN ? AND ?
    ORDER BY date DESC, txId DESC, receiptId DESC`).all(user, from, to, user, from, to);
  const seen = new Set();
  return rows
    .filter((row) => {
      const key = row.txId == null ? 'r' + row.receiptId : 't' + row.txId;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((row) => {
      const { extraction, file, ...purchase } = row;
      let lines = [],
        currency = null;
      try {
        const parsed = JSON.parse(extraction);
        if (/^[A-Z]{3}$/.test(parsed?.currency)) currency = parsed.currency;
        lines =
          parsed?.lines
            ?.filter((l) => typeof l?.description === 'string' && l.description.trim())
            .map((l) => ({
              text: l.description.trim(),
              amount: Number.isFinite(l.amount) ? l.amount : null,
            })) ?? [];
      } catch {
        /* An incomplete scan can still have a valid transaction. */
      }
      return {
        ...purchase,
        currency,
        merchant: row.shop || row.merchant || 'Ukjent butikk',
        bank: row.merchant,
        amount: -row.cents / 100,
        lines,
        original: file,
        hasFile: !!file,
      };
    });
}

function shopsIn(text, rows) {
  let rest = ' ' + words(text).join(' ') + ' ';
  const names = new Set();
  for (const row of rows)
    for (const s of [row.merchant, row.bank]) {
      const parts = words(s);
      if (parts.length && parts.length <= 12) {
        names.add(parts.join(' '));
        if (parts[0]?.length >= 3 && !filler.has(parts[0])) names.add(parts[0]);
      }
    }
  const shops = [];
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    if (rest.includes(' ' + name + ' ') && !filler.has(name)) {
      shops.push(name);
      rest = rest.replace(' ' + name + ' ', ' ');
    }
  }
  const matches = (row) =>
    !shops.length ||
    [row.merchant, row.bank].some((s) =>
      shops.some((n) => (' ' + words(s).join(' ') + ' ').includes(' ' + n + ' ')),
    );
  return { rest, shops, matches };
}

const dateText = (r, today) => longDate(r.date, today);
const list = new Intl.ListFormat('nb-NO', { type: 'conjunction' });
const number = (n) =>
  ['null', 'én', 'to', 'tre', 'fire', 'fem', 'seks', 'sju', 'åtte', 'ni', 'ti'][n] ?? String(n);
const sum = (rows) => rows.reduce((v, r) => v + r.value, 0);
const amountText = (cents) => (cents == null ? 'ukjent pris' : (cents < 0 ? '−' : '') + kr45(cents / 100));
const result = (text, rows = []) => ({
  text,
  hits: rows.length,
  source: 'Kvitteringer',
  engine: 'lokal',
  cards: rows
    .slice(0, 10)
    .map((r) => purchaseCard({ ...r, lines: r.selected ?? r.lines, itemQuestion: true })),
});

function describe(rows, text, today, item) {
  const first = rows[0];
  const unknown = rows.some((r) => r.value == null);
  const label = (r) => r.merchant + ' ' + dateText(r, today);
  const names = (r) => list.format(r.lines.map((l) => l.text).slice(0, 80));
  if (/\b(hvor mange|hvor ofte)\b/.test(text))
    return (
      'Jeg fant ' +
      number(rows.length) +
      (rows.length === 1 ? ' registrert kjøp' : ' registrerte kjøp') +
      '. Sist hos ' +
      label(first) +
      '.'
    );
  if (
    /\b(til sammen|totalt|samlet|i alt|sum|hvor mye (?:har |brukte|bruker))\b/.test(text) &&
    !/\bsist\b/.test(text)
  ) {
    if (unknown) return 'Det mangler varepriser. Jeg kan ikke gi en sikker sum.';
    return (
      'Du brukte ' +
      amountText(sum(rows)) +
      ' fordelt på ' +
      rows.length +
      ' kjøp hos ' +
      list.format([...new Set(rows.map((r) => r.merchant))].slice(0, 10)) +
      '.'
    );
  }
  if (/\bannet\b.*\bmed\b/.test(text) && item)
    return rows
      .slice(0, 5)
      .map((r) => {
        const other = r.lines.filter((l) => !r.selected.includes(l));
        return (
          label(r) +
          ' · ' +
          (other.length ? list.format(other.map((l) => l.text)) : 'Ingen andre registrerte varer') +
          '.'
        );
      })
      .join(' ');
  const showItems = /hva (?:var .*|har .*|kjøpte|handl)|hvilke varer/.test(text);
  const detail = rows.slice(0, 10).map((r) => {
    const info = label(r) + ', ' + amountText(r.value) + '.';
    if (showItems && !item)
      return (
        (r.lines.length ? 'Du kjøpte ' + names(r) + '. ' : 'Jeg fant ingen varelinjer for dette kjøpet. ') +
        info
      );
    return (item ? list.format(r.selected.map((l) => l.text).slice(0, 8)) + ' hos ' : '') + info;
  });
  return (
    detail.join(' ') + (rows.length > detail.length ? ' Viser de ti nyeste av ' + rows.length + ' kjøp.' : '')
  );
}

export async function purchaseQuery(
  user,
  raw,
  { today = osloToday(), previous = null, runModel, onStep } = {},
) {
  const text = normalizeQuestion(raw);
  const follow =
    /\b(der og da|der da|da jeg var der|den gangen|på den kvitteringen)\b/.test(text) ||
    /^(?:hva (?:kostet|kosta) (?:det|den)|hvilken dato var det|når var det|hvor mye betalte jeg da|hva kjøpte jeg da|hvor var det)\s*[?.!]*$/.test(
      text,
    );
  if (
    (!follow &&
      !/(hvor mye mat|kjøp|handl|butikk|kvitter|betalt|kostet|kosta|hva ga|rabatt|hvor mange ganger|fikk .*tak|solgte|brukte|brukt|dyrere|billigere|innom|sammenlign)/u.test(
        text,
      )) ||
    /abonnement|budsjett|inntekt|overfør|kategori|konto|bolig|faste utgift|registrer|slett|endre|opprett|legg til/.test(
      text,
    )
  )
    return null;

  if (/forrige måned/.test(text) && !/\bmat(?:varer|butikk\w*)?\b|dagligvare/.test(text)) return null;
  const clarify = 'Hvilken butikk eller dato mener du?';
  if (follow && !previous) return result(clarify);
  const { rest, price, period, second, comparison } = filters(text, today);
  if (comparison && !second) return null;
  const rows = purchases(user, period?.from ?? '0000-01-01', second?.to ?? period?.to ?? '9999-12-31');
  const grocery =
    /\b(?:matbutikk(?:en|er|ene)?|dagligvarebutikk(?:en|er|ene)?|dagligvarehandel(?:en)?|dagligvarer)\b/;
  const food = /\b(?:mat|matvarer|matvarene|maten)\b/;
  const bookshop = /\bbokhandel(?:en)?\b/;
  const books = bookshop.test(rest);
  const store = grocery.test(rest);
  const items = food.test(rest) && !store;
  const {
    shops,
    matches,
    rest: remaining,
  } = shopsIn(rest.replace(bookshop, ' ').replace(grocery, ' ').replace(food, ' '), rows);
  const country = /\bi (sverige|norge|danmark)\b/.exec(text)?.[1];
  const terms = (follow ? [] : words(remaining)).filter((t) => !filler.has(t) && t !== country);
  const groups = [];
  for (const t of terms) {
    // Consecutive words name a product. A conjunction starts a new product.
    const pos = remaining.indexOf(' ' + t + ' ');
    if (!groups.length || /\bog\s*$/.test(remaining.slice(0, pos))) groups.push(t);
    else groups[groups.length - 1] += t;
  }
  const latest = /\bsist(?:e)?\b/.test(rest);
  const largest = /dyrest|størst|mest penger/.test(text);
  if (
    !books &&
    !store &&
    !items &&
    !groups.length &&
    !price &&
    !period &&
    !shops.length &&
    !latest &&
    !largest &&
    !follow
  )
    return null;
  let found = rows.filter(
    (r) =>
      matches(r) &&
      (!books || /\b(?:akademika|norli|ark|bokhandel)\b/i.test(r.merchant)) &&
      (!store || groceryStore(r)) &&
      (!follow || (previous.receiptId ? r.receiptId === previous.receiptId : r.txId === previous.txId)),
  );
  let uncertain = false;
  let modelUsed = false;
  const interpret = async (question, candidates) => {
    if (!candidates.length) return new Set();
    onStep?.({ label: 'Glimt tolker varetekstene lokalt', done: false });
    const guesses = await suggestLines(user, question, candidates, runModel);
    modelUsed = guesses.size > 0;
    return guesses;
  };
  if (items && !groups.length && !comparison && !price) {
    const unknown = [];
    let missing = false;
    for (const row of found) {
      if (!row.lines.length) row.lines = recentLines(user, row);
      if (groceryStore(row) && !row.lines.length) missing = true;
      row.selected = [];
      for (const line of row.lines) {
        const kind = foodLine(line.text);
        if (kind === true) row.selected.push(line);
        else if (kind === null && groceryStore(row) && line.amount > 0) unknown.push(line);
      }
    }
    const guesses = await interpret(
      'Hvilke er matvarer eller drikke til mennesker? Utelat pant og andre varer.',
      unknown,
    );
    // Semantic suggestions are shown separately. Only classified prices enter the sum.
    const suggestions = guesses.size
      ? ' Mulig mat fra lokal KI, ikke summert: ' + [...guesses].slice(0, 5).join(', ') + '.'
      : '';
    found = found.filter((r) => r.selected.length);
    if (latest) found = found.slice(0, 1);
    if (!found.length)
      return result(
        'Ingen gjenkjennelige matvarer med varelinjer i utvalget. Prøv «siste kjøp i matbutikk» for å se hele bilaget.' +
          suggestions,
      );
    for (const r of found) {
      r.value = r.selected.reduce((v, l) => v + Math.round((l.amount ?? 0) * 100), 0);
      if (r.selected.some((l) => l.amount == null)) missing = true;
      if (
        r.lines.every((l) => r.selected.includes(l) || (l.amount < 0 && /rabatt|avslag/i.test(l.text))) &&
        r.value > r.cents &&
        Math.round(r.lines.reduce((v, l) => v + l.amount, 0) * 100) === r.cents
      ) {
        r.value = r.cents;
        r.discountApplied = true;
      }
    }
    const { display: all, possible, grouped, conflicts } = groupedPurchases(found);
    const display = all.filter((r) => !conflicts.has(r));
    if (!display.length)
      return result('Mulig dobbeltføring med ulike valutaer. Kontroller bilagene før jeg summerer.', found);
    const totals = new Map();
    for (const r of display) {
      const currency = r.currency || 'NOK';
      totals.set(currency, (totals.get(currency) ?? 0) + r.value);
    }
    if (display.every((r) => r.selected.every((l) => l.amount == null)))
      return result('Jeg fant matvarer, men vareprisene mangler.', found);
    const values = [...totals].map(([unit, value]) => amountText(value).replace(/kr$/, unit)).join(' og ');
    const text =
      'Mat og drikke fra varelinjer: ' +
      values +
      '. ' +
      (conflicts.size
        ? 'Mulige duplikater med ulik valuta er holdt utenfor. '
        : possible
          ? grouped
            ? 'Mulig duplikat er telt én gang. '
            : 'Mulig dobbeltføring. Kontroller bilagene. '
          : '') +
      (suggestions ? suggestions + ' ' : '') +
      (missing || unknown.some((l) => !guesses.has(l.text))
        ? 'Ukjente varer eller manglende priser er utelatt. '
        : '') +
      (display.some(
        (r) => !r.discountApplied && r.lines.some((l) => l.amount < 0 && /rabatt|avslag/i.test(l.text)),
      )
        ? 'Ufordelte rabatter er ikke trukket fra. '
        : '') +
      display
        .slice(0, 4)
        .map(
          (r) =>
            r.merchant +
            ' · ' +
            dateText(r, today) +
            ': ' +
            r.selected
              .slice(0, 5)
              .map(
                (l) =>
                  l.text +
                  ' ' +
                  (l.amount == null
                    ? 'uten pris'
                    : amountText(Math.round(l.amount * 100)).replace(/kr$/, r.currency || 'NOK')),
              )
              .join(', '),
        )
        .join('. ');
    return {
      ...result(
        text,
        [...display, ...found.filter((r) => !display.includes(r))].map((r) => ({
          ...r,
          merchant: display.includes(r) ? r.merchant : r.merchant + ' (ikke summert)',
          amount: -r.value / 100,
        })),
      ),
      llmUsed: modelUsed,
      engine: modelUsed ? 'Lokal KI' : 'lokal',
    };
  }
  if (groups.length) {
    const select = (r, terms) => r.lines.filter((l) => terms.some((t) => productMatch(l.text, t)));
    for (const r of found) {
      if (!r.lines.length && r.receiptId) r.lines = recentLines(user, r);
      r.selected = select(r, groups);
    }
    if (!found.some((r) => r.selected.length) && groups.length === 1 && /^lader(en)?$/.test(groups[0])) {
      uncertain = true;
      for (const r of found) r.selected = select(r, ['strømadapter']);
    }
    if (
      !found.some((r) => r.selected.length) &&
      /huske|tror|mener|lurer|leter|til min|til å|fjernkontroll|noe som/i.test(raw) &&
      !/\d/.test(groups.join(''))
    ) {
      const suggested = await interpret(
        raw,
        found.flatMap((r) => r.lines),
      );
      for (const r of found) r.selected = r.lines.filter((l) => suggested.has(l.text));
      if (!modelUsed)
        return result('Ingen sikre treff. Husker du omtrent når det var, butikken eller prisen?');
    }
    found = found.filter((r) => r.selected.length);
    if (
      !found.length &&
      !shops.length &&
      !['aa', 'aaa', 'pant', 'rabatt'].includes(groups[0]) &&
      !/batteri|vannpump|yoghurt/.test(groups[0]) &&
      !/^.*\b(?:på|hos) [\p{L}\d &]+[?.!]*$/u.test(text)
    )
      return null;
    if (
      groups.length > 1 &&
      groups.some((t) => !found.some((r) => r.selected.some((l) => productMatch(l.text, t))))
    ) {
      return result('Jeg finner ikke alle varene. Kan du presisere varenavnene?', found);
    }
  }
  for (const r of found)
    r.value = !r.selected
      ? r.cents
      : r.selected.some((l) => l.amount == null)
        ? null
        : r.selected.reduce((n, l) => n + Math.round(l.amount * 100), 0);
  const discounts = (r) => r.lines.filter((l) => l.amount < 0 && /rabatt|avslag/i.test(l.text));
  for (const r of found) {
    if (!r.selected?.length || r.value == null) continue;
    const rebates = discounts(r);
    if (!rebates.length || !r.lines.every((l) => rebates.includes(l) || r.selected.includes(l))) continue;
    if (r.value + Math.round(rebates.reduce((a, l) => a + l.amount, 0) * 100) === r.cents) {
      r.beforeDiscount = r.value;
      r.value = r.cents;
    }
  }
  if (price) found = found.filter((r) => r.value != null && price(r.value));
  if (largest) found = found.filter((r) => r.value != null).sort((a, b) => b.value - a.value);
  if (largest && /dyreste (?:varen|vare|jeg)/.test(text) && !groups.length) {
    const lines = found
      .flatMap((r) => r.lines.filter((l) => l.amount > 0).map((l) => ({ r, l })))
      .sort((a, b) => b.l.amount - a.l.amount);
    if (!lines.length) return result('Jeg mangler varepriser for dette utvalget.', found);
    const { r, l } = lines[0];
    return result(
      'Dyreste registrerte varelinje er ' +
        l.text +
        ' hos ' +
        r.merchant +
        ' for ' +
        amountText(Math.round(l.amount * 100)) +
        '. Det kan være flere enheter.',
      [r],
    );
  }
  if (latest || largest) found = found.slice(0, 1);
  if (!found.length) return result(follow ? clarify : 'Jeg fant ingen sikre treff i de registrerte kjøpene.');
  if (comparison) {
    const a = found.find((r) => r.date >= period.from && r.date <= period.to);
    const b = found.find((r) => r.date >= second.from && r.date <= second.to);
    if (a?.value == null || b?.value == null) return result('Jeg mangler pris i en av periodene.', found);
    return result(
      'Siste registrerte beløp gikk fra ' +
        amountText(a.value) +
        ' i ' +
        period.label.replace(/^i /, '') +
        ' til ' +
        amountText(b.value) +
        ' i ' +
        second.label.replace(/^i /, '') +
        '. Antall og pakningsstørrelse kan variere.',
      [a, b],
    );
  }
  if (
    !groups.length &&
    found.length === 1 &&
    found[0].receiptId &&
    !found[0].lines.length &&
    /hva .*kjøpte|hva handlet|hvilke varer/.test(text)
  ) {
    const row = found[0];
    row.lines = recentLines(user, row);
    if (!row.lines.length) {
      row.lines = await purchaseItems(user, row);
      if (row.lines.length) rememberLines(user, row);
    }
  }
  if (groups.length === 1 && groups[0] === 'rabatt' && found.every((r) => r.value != null)) {
    return result('Registrert rabatt er ' + amountText(Math.abs(sum(found))) + '.', found);
  }
  const { display, possible, grouped } = groupedPurchases(found);
  if (/\bdobbelt\b/.test(text))
    return result(
      possible
        ? 'Jeg fant flere registreringer med samme butikk, dato og beløp. Sjekk kontoutskriften for å avklare om du ble belastet dobbelt.'
        : 'Jeg finner ikke tegn til dobbeltbetaling i dette utvalget.',
      found,
    );
  const aggregate = /til sammen|totalt|samlet|i alt|sum|hvor mye (?:har |brukte|bruker)/.test(text);
  const currencies = new Set(found.map((r) => r.currency).filter(Boolean));
  if (aggregate && currencies.size > 1)
    return result(
      'Jeg fant kjøp med ulike valutaer (' +
        [...currencies].join(', ') +
        '). Jeg kan ikke gi en sikker sum.' +
        (possible ? ' Sjekk også mulige duplikater.' : ''),
      found,
    );
  if (possible && !grouped && aggregate && found.length === 2 && found.every((r) => r.value != null)) {
    const single =
      found[0].value === found[1].value
        ? amountText(found[0].value)
        : amountText(found[0].value) + ' eller ' + amountText(found[1].value);
    return result(
      'Mulig dobbeltføring hos ' +
        found[0].merchant +
        '. Ett bilag gir ' +
        single +
        '. Hvis det er to separate kjøp er summen ' +
        amountText(sum(found)) +
        '.',
      found,
    );
  }
  const suffix =
    (grouped
      ? ' Mulig duplikat. Jeg har regnet like bilag som ett kjøp. Kontroller begge kvitteringene.'
      : possible
        ? ' Flere poster har samme dato, butikk og beløp. Sjekk om kjøpet er registrert dobbelt.'
        : '') +
    (found.length === 1 && found[0].beforeDiscount != null
      ? ' Før rabatt var summen ' + amountText(found[0].beforeDiscount) + '.'
      : '') +
    (currencies.size === 1 && !currencies.has('NOK')
      ? ' Registrert valuta er ' + [...currencies][0] + '.'
      : '');
  const prefix =
    (groups.includes('knappcelle') ? 'Mulig treff på knappcelle. Bruksområdet er ikke bekreftet. ' : '') +
    (uncertain ? 'Mulig treff for lader. ' : '') +
    (country ? 'Jeg kan ikke bekrefte landet. Mulig treff i kvitteringene. ' : '');
  const answer = result(prefix + describe(display, text, today, groups.length) + suffix, found);
  if (modelUsed)
    return { ...answer, text: 'Mulig treff fra lokal KI. ' + answer.text, llmUsed: true, engine: 'Lokal KI' };
  return answer;
}

// Temporary, per-user OCR results. Require a current matching receipt on every read.
const recent = new Map();
const key = (user, r) => JSON.stringify([user, r.receiptId, r.date, r.cents, r.merchant, r.original]);
function recentLines(user, r) {
  const entry = recent.get(key(user, r));
  return entry && entry.until > Date.now() ? entry.lines : [];
}
function rememberLines(user, r) {
  const id = key(user, r);
  const ttl = 15 * 60 * 1000;
  const entry = { until: Date.now() + ttl, lines: r.lines };
  recent.set(id, entry);
  setTimeout(() => {
    if (recent.get(id) === entry) recent.delete(id);
  }, ttl).unref();
  if (recent.size > 128) recent.delete(recent.keys().next().value);
}
