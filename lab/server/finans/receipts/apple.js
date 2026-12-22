// Apple Vision kjører på samme private vert som Strata. Ingen ekstern OCR eller egne porter.
import { strataConfig } from '../../ai/strata.js';
import { localAiOnly } from '../../ai/local-only.js';
import { sniffImage50, toJpeg50 } from '../../bilder/convert.js';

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
  const request = async input => {
  const res = await fetch(conf.url+'/v1/receipt-ocr',{ method:'POST', redirect:'error',
    headers:{'content-type':'application/json', ...(conf.key ? {authorization:'Bearer '+conf.key} : {})},
    body:JSON.stringify({image:input.toString('base64')}), signal:signal ? AbortSignal.any([signal,timeout]) : timeout });
  return res.ok ? regroup((await res.json()).boxes) : null;
  };
  // Noen palett-PNG-er gir ingen bokser i Vision. Behold originalen og send en JPEG-kopi.
  if (localAiOnly() && sniffImage50(image) === 'image/png') {
    const jpeg = await toJpeg50(image, 2400, 93);
    if (jpeg?.buf && jpeg.buf.length <= 8 * 1024 * 1024) return request(jpeg.buf);
  }
  return request(image);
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
  const goods=(receipt.items??[]).map(i=>i.description).join(' ');
  const signals=[
    [/\b(?:tr[äe]skruv|skruer|ankarskruv|balksko|bräckjärn|hammer|borhammer|skrutrekker)\b/i,/verktøy|jernvare/i],
    [/\b(?:stickpropp|reflektorlampa|flexr[öø]r|stikkontakt|downlight)\b/i,/^bolig$/i],
    [/\b(?:iphone|smarttelefon|mobiltelefon|macbook)\b/i,/elektronikk/i],
    [/\b(?:motorolje|spylervæske|vindusvisker|bremseklosser)\b/i,/^bil\b/i]
  ].filter(([pattern])=>pattern.test(goods));
  if(signals.length>1)return '';
  if(signals.length===1){
    const options=categories.filter(c=>signals[0][1].test(c));
    if(options.length===1)return options[0];
  }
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
  const candidates = type ? categories.filter(c=>type.test(c.toLowerCase())) : [];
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

// Korte nordiske kassedatoer må stå rett foran klokkeslettet.
// Et utskriftsår med fire sifre først behandles som ISO.
export function printedDate(rows) {
  const found=new Set();
  for (const row of rows) {
    for (const m of row.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b|\b(\d\d)[./-](\d\d)[./-](20\d\d)\b|\b(\d\d)[ ./-](\d\d)[ ./-](\d\d)(?=\s+(?:[01]\d|2[0-3]):[0-5]\d\b)/g)) {
      const iso=[m[1]||m[6]||'20'+m[9],m[2]||m[5]||m[8],m[3]||m[4]||m[7]].join('-');
      const date=new Date(iso+'T12:00:00Z');
      if(!Number.isFinite(+date)||!date.toISOString().startsWith(iso))return null;
      found.add(iso);
    }
  }
  return found.size===1?[...found][0]:null;
}

const norm=s=>String(s).normalize('NFKD').replace(/ø/gi,'o').toLowerCase().replace(/[^a-z0-9]/g,'');
export function traceItems(rows,items) {
  const end=rows.findIndex(s=>/^\s*(?:total(?:t)?|å betale|sum|betalt)\b/i.test(s));
  if(end<1||!items?.length)return false;
  let start=0;
  for(const item of items){
    const name=norm(item.description);
    if(name.length<2||!Number.isFinite(item.amount))return false;
    let found=false;
    for(let i=start;i<end;i++){
      const price=rows[i].match(/(-?\d+(?:[ \u00a0]\d{3})*[,.]\d\d)\s*(?:[A-Z]|NOK|SEK)?\s*$/i);
      if(!price)continue;
      const before=rows[i].slice(0,price.index);
      const label=norm(before);
      const previous=i>start&&!/\d[,.]\d\d\s*$/.test(rows[i-1])?norm(rows[i-1]):'';
      if(Math.round(money(price[1].replace(/\s/g,''))*100)!==Math.round(item.amount*100))continue;
      if(!(label.includes(name)||previous.includes(name)))continue;
      start=i+1;found=true;break;
    }
    if(!found)return false;
  }
  return true;
}

// Behold opprinnelig OCR separat. Slå bare sammen entydige beløpsrader.
export function joinPrices(rows) {
  const out=[];
  for(const raw of rows) {
    const s=raw.trim().replace(/(\d[,.])\s+(\d{2})(?=\s|$)/g,'$1$2');
    if(/^(TOTAL|BANKKORT|BANKAXEPT|KONTANT|REST)$/i.test(out.at(-1)) && /^\d+[,.]\d{2}$/.test(s)) out[out.length-1]+=' '+s;
    else out.push(s);
  }
  return out;
}

// To kasseformater med egen kontrollsum for betaling og moms.
// Uforklarte varelinjer gir alltid vanlig tolkning.
export function tillReceipt(rows) {
  const org=rows.findIndex(s=>/^ORG[. ]*NR[.: ]/i.test(s));
  if(org<1)return null;
  const header=rows.slice(0,org).map(s=>s.replace(/\s/g,'').toLowerCase());
  const se=header.includes('www.jemfix.se'), no=header.includes('www.bauhaus.no');
  const date=printedDate(rows), times=rows.join('\n').match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g);
  if(se===no||!date||times?.length!==1)return null;
  const totals=rows.filter(s=>/^TOTAL\b/i.test(s));
  if(totals.length!==1||!/^TOTAL\s+\d+[.,]\d\d$/i.test(totals[0]))return null;
  const cents=s=>Math.round(money(s)*100);
  const total=cents(totals[0].split(/\s+/)[1]);
  const end=rows.indexOf(totals[0]);
  const tail=rows.slice(end+1);
  const items=[];
  for(let i=org+1;i<end;i++){
    const item=rows[i];
    if(/rabatt|retur|kupong|saldo|delsum|subtotal|betaling|[-−]\s*\d+[.,]\d\d$/i.test(item))return null;
    const next=i+1<end?rows[i+1]:'';
    const multi=next.match(/^[AÀÁ@]\s+(\d+[,.]\d\d)\s+(\d+[,.]\d\d)$/i);
    const count=item.match(/^(\d+)\s+(.+)$/);
    const weight=next.match(/^1\s*[x×]\s*(\d+[,.]\d{3})\s*[aà@]\s*(\d+[,.]\d\d)$/i);
    let description, amount, quantity=null, unit_price=null;
    if(multi && count){
      quantity=Number(count[1]);description=count[2];unit_price=money(multi[1]);amount=money(multi[2]);i++;
    }else{
      const priced=item.match(/^(.+?)\s+(\d+[,.]\d\d)(?:[^\p{ASCII}\d\s]{1,2})?$/u);
      if(!priced)return null;
      description=priced[1];amount=money(priced[2]);
      if(weight){
        quantity=money(weight[1]);unit_price=money(weight[2]);i++;
      }
    }
    if(!/\p{L}/u.test(description)||amount<=0||quantity!==null&&(quantity<=0||Math.round(quantity*unit_price*100)!==Math.round(amount*100)))return null;
    items.push({description,quantity,unit_price,amount});
  }
  if(!items.length||items.reduce((sum,x)=>sum+Math.round(x.amount*100),0)!==total)return null;
  const paid=tail.filter(x=>/^(bankkort|bankaxept|kontant|rest)\b/i.test(x));
  const card=paid.at(-1)?.match(/^(BANKKORT|BankAxept)\s+(\d+[,.]\d\d)$/i);
  if(!card)return null;
  if(paid.length===3){
    const cash=paid[0].match(/^KONTANT\s+(\d+[,.]\d\d)$/i), rest=paid[1].match(/^REST\s+(\d+[,.]\d\d)$/i);
    if(!cash||!rest||cents(cash[1])+cents(card[2])!==total||cents(rest[1])!==cents(card[2]))return null;
  }else if(paid.length!==1||cents(card[2])!==total)return null;
  const taxes=tail.map(s=>s.match(se?/^\(\s*DÄRAV MOMS\s+(\d+[.,]\d\d)\s*\)$/i:/^25%\s+(\d+[.,]\d\d)\s+(\d+[.,]\d\d)$/)).filter(Boolean);
  if(taxes.length!==1||Math.abs(cents(taxes[0][1])-Math.round(total/5))>1||no&&cents(taxes[0][2])!==total)return null;
  return {merchant:se?'Jem & Fix':'BAUHAUS',items,date,time:times[0],currency:se?'SEK':'NOK',discounts:[],org_number:null,
    payment_method:paid.length===3?'Kontant og kort':card[1],total:total/100,subtotal:null,vat:[{rate:25,amount:money(taxes[0][1])}]};
}

// Både DD MM ÅÅ og ÅÅ MM DD kan være gyldige på eldre kvitteringer.
export function ambiguousStamp(rows,today) {
  for (const row of rows) {
    const match=row.match(/\b(\d\d)[ ./-](\d\d)[ ./-](\d\d)(?=\s+(?:[01]\d|2[0-3]):[0-5]\d\b)/);
    if(!match || match[1]===match[3])continue;
    const reverse='20'+match[1]+'-'+match[2]+'-'+match[3];
    const d=new Date(reverse+'T12:00:00Z');
    if(reverse>='2020-01-01' && reverse<=today && Number.isFinite(+d) && d.toISOString().startsWith(reverse))return true;
  }
  return false;
}
