// Apple Vision kjører på samme private vert som Strata. Ingen ekstern OCR eller egne porter.
import { strataConfig } from '../../ai/strata.js';

export function regroup(boxes) {
  if (!Array.isArray(boxes) || !boxes.length || boxes.length > 2500 ||
      boxes.some(b=>typeof b?.text !== 'string' || ![b.x,b.y,b.h,b.c].every(v=>Number.isFinite(v) && v>=0 && v<=1))) return null;
  const lines = [];
  for (const b of boxes.sort((a,b)=>a.y-b.y)) {
    let line = lines.at(-1);
    if (!line || b.y-line[0].y > Math.min(line[0].h,b.h)*0.48) lines.push(line=[]);
    line.push(b);
  }
  const rows = lines.map(line=>line.sort((a,b)=>a.x-b.x).map(b=>b.text.trim()).join(' '));
  return { rows, sure:boxes.every(b=>b.c>=0.9) };
}

export async function appleRead(image, signal) {
  const conf = strataConfig();
  if (!conf || image.length > 8*1024*1024) return null;
  const timeout = AbortSignal.timeout(8000);
  const res = await fetch(conf.url+'/v1/receipt-ocr',{ method:'POST', redirect:'error',
    headers:{'content-type':'application/json', ...(conf.key ? {authorization:'Bearer '+conf.key} : {})},
    body:JSON.stringify({image:image.toString('base64')}), signal:signal ? AbortSignal.any([signal,timeout]) : timeout });
  return res.ok ? regroup((await res.json()).boxes) : null;
}

const key = s => String(s??'').toUpperCase().replace(/[^A-ZÆØÅ0-9]/g,'');
export function categoryFromHistory(merchant, history) {
  const name = key(merchant);
  if (name.length < 4) return null;
  const matches = history.filter(r=>key(r.merchant)===name);
  const cat = matches[0]?.category;
  return matches.length>=2 && cat && !/^annet$/i.test(cat) && matches.every(r=>r.category===cat) ? cat : null;
}

export function suggestCategory(user, receipt, categories, receiptId, db) {
  if (!user || !receipt?.merchant || !categories.length) return '';
  const history = db.prepare(`SELECT r.merchant,c.name category FROM fh_receipts r
    JOIN fh_categories c ON c.id=r.category_id AND c.user_id=r.user_id
    WHERE r.user_id=? AND r.id<>? AND r.status='booked' AND r.total>0
    ORDER BY r.created DESC LIMIT 400`).all(user,receiptId??'');
  const previous = categoryFromHistory(receipt.merchant,history);
  if (categories.includes(previous)) return previous;
  const shop = receipt.merchant.toLowerCase();
  const rules = [
    [/^(kiwi|rema 1000|coop (extra|prix|mega|marked)|meny|joker|bunnpris|spar)\b/,/dagligvar/],
    [/^(h\s*&\s*m|lindex|kappahl|cubus|dressmann|zara)\b/,/klær|bekledning/],
    [/^(apotek 1|vitusapotek|boots apotek)\b/,/helse|apotek/],
    [/^(elkjøp|power|kjell & company)\b/,/elektronikk/]
  ];
  const rule = rules.find(([pattern])=>pattern.test(shop));
  const groceries = receipt.items?.filter(x=>/\b(melk|brød|grovbrød|yoghurt|eple|tomat|banan|ost|potet|smør|egg)\b/i.test(x.description)) ?? [];
  const type = rule?.[1] ?? (groceries.length>=2 && groceries.length===receipt.items.length ? /dagligvar/ : null);
  const candidates = type ? categories.filter(c=>type.test(c)) : [];
  return candidates.length===1 ? candidates[0] : '';
}

const money = s => Number(s.replace(',','.'));
export function simpleReceipt(rows) {
  const text = rows.join('\n');
  if (/rabatt|kupong|retur|pant|tips|delsum|subtotal|tilbake|[−–]|\b(?:sek|dkk|eur|usd|kg|stk)\b|\d\s*[x×à@]|[?]/i.test(text)) return null;
  const dates = [...text.matchAll(/\b(\d{2})[./-](\d{2})[./-](20\d\d)\b/g)];
  const times = [...text.matchAll(/\b([01]\d|2[0-3]):[0-5]\d\b/g)];
  if (dates.length!==1 || times.length!==1) return null;
  const [,day,month,year] = dates[0];
  const merchant = rows[0];
  if (!/^[a-zæøå][a-zæøå0-9 &.'-]{3,56}$/i.test(merchant) || /kvittering|velkommen|kopi|betaling|terminal|butikk nr/i.test(merchant)) return null;
  const items = [], vat = [];
  let total = null, payment = null;
  for (const line of rows.slice(1)) {
    // Tillat ren bunntekst etter godkjent kortbetaling. Beløp eller avgiftsinformasjon må fortsatt tolkes.
    if (payment && /^[a-zæøå .!–-]+$/i.test(line) && !/mva|avgift|total|sum|beløp|betalt|saldo|kort|kontant/i.test(line)) continue;
    if (!items.length && /^(?:org[. ]*(?:nr)?[.: ]*(?:NO *)?\d{3} *\d{3} *\d{3}(?: *MVA)?|(?:kvittering|kasse|butikk) *(?:nr\.?)?[ :#]+\d+)$/i.test(line)) continue;
    const m = line.match(/^(.+?)\s+(\d{1,6}[.,]\d{2})(?:\s*(?:kr|nok))?$/i);
    if (!m) {
      const stamp = line.replace(/^dato[.: ]+/i,'').replace(/kl[. ]+/i,'');
      if (stamp===dates[0][0] || stamp===times[0][0] || stamp===dates[0][0]+' '+times[0][0] || /^(?:kvittering|takk for handelen[.!]?)$/i.test(line)) continue;
      return null;
    }
    const label = m[1], amount = money(m[2]);
    if (amount<=0 || /[.,]\d{2}|[-+]$/.test(label)) return null;
    const tax = label.match(/^(?:herav )?mva\s*(15|12|25)\s*%$/i);
    if (/^(?:total|sum|å betale)(?: nok)?$/i.test(label)) {
      if (total!==null || !items.length) return null;
      total = amount;
    } else if (/^(?:bankaxept|visa|mastercard|kort|vipps)$/i.test(label)) {
      if (payment || amount!==total) return null;
      payment = label;
    } else if (tax && total!==null && !vat.length) {
      vat.push({rate:Number(tax[1]),amount});
    } else {
      if (total!==null || !/[a-zæøå]/i.test(label) || /total|sum|betalt|mva|kort|kontant|%/i.test(label)) return null;
      items.push({description:label,quantity:null,unit_price:null,amount});
    }
  }
  if (!total || !payment || items.reduce((n,x)=>n+Math.round(x.amount*100),0)!==Math.round(total*100)) return null;
  return {merchant,items,total,vat,payment_method:payment,date:[year,month,day].join('-'),time:times[0][0],currency:'NOK',discounts:[],org_number:null,subtotal:null};
}
