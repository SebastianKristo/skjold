import { labels, labeledFields } from "./trackingAddresses";
import { trackingURL } from "./tracking";
import { locationFor, type Snapshot } from "./posten";

const domains: Record<string, string[]> = {
  Helthjem: ["helthjem.no"],
  Porterbuddy: ["porterbuddy.com", "porterbuddy.no"],
  "DHL Express": ["dhl.com"],
  DHL: ["dhl.com"],
  "DHL Paket": ["dhl.de"],
  UPS: ["ups.com"],
  FedEx: ["fedex.com"],
};
export function trusted(carrier: string, url: string) {
  const host = /^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i
    .exec(url)?.[1]
    .toLowerCase();
  return (
    !!host &&
    !/[\\\s]/.test(url) &&
    domains[carrier]?.some((d) => host === d || host.endsWith("." + d)) === true
  );
}
export function pageURL(carrier: string, id: string, link?: string) {
  const url = carrier === "Porterbuddy" ? link : trackingURL(carrier, id);
  if (!url || !trusted(carrier, url))
    throw Error("Legg inn den originale sporingslenken fra Porterbuddy.");
  return url;
}

// Read rendered history only. Never inspect cookies, forms, requests or account data.
export const readerScript = String.raw`
(function(){
 if(window.__pakkerReading)return;
 window.__pakkerReading=true;
 var previous="",rounds=0,expanded=false;
 var timer=setInterval(function(){
   if(++rounds>32){clearInterval(timer);return}
   var root=document.querySelector("main,[role=main]")||document.body;
   if(!root)return;
   if(!expanded){
     var more=Array.from(root.querySelectorAll("button,summary,[role=button]")).find(function(el){
       return !el.closest("form")&&el.getAttribute('aria-expanded')!=='true'&&el.offsetHeight&&/^(show (all )?(tracking )?(details|events|history)|view (all )?(tracking details|travel history|shipping progress|all updates)|travel history|shipment progress|vis (alle )?(hendelser|sporingsdetaljer|sporingshistorikk|oppdateringer)|se hele historikken)$/i.test((el.innerText||"").trim())
     });
     if(more){expanded=true;more.click();return}
   }
   var rows=[],seen=new Set();
   function collect(el){
     if(!el.offsetHeight)return;
     var text=(el.innerText||"").trim();
     if(text.length<4||text.length>550||seen.has(text))return;
     seen.add(text);
     if(!/\d[:.]\d\d|delivered|levert|under transport|out for delivery|in transit|under transport|på vei|utkjøring|on the way|forsinket|på veg|ankommet|klar til henting|avvik|shipment|package received/i.test(text))return;
     var group=el.closest('section,tbody,ul,ol,[class*="group"]');
     var head=group&&group.querySelector(':scope > h2,:scope > h3,:scope > h4,:scope > thead,:scope > [class*="date"]');
     var day=head&&(head.innerText||"").trim();
     rows.push(day&&day.length<60&&!/\b(?:19|20)\d{2}\b/.test(text)&&/\d/.test(day)&&!text.includes(day)?day+"\n"+text:text);
   }
   root.querySelectorAll('tr,li,article,h1,h2,h3,[role=row],[role=listitem],[class*="event" i],[class*="scan" i],[class*="history" i],[class*="timeline" i],[class*="status" i],[data-testid*="tracking" i]').forEach(collect);
   Array.from(root.querySelectorAll("time,span,p,div")).slice(0,3000).forEach(function(n){
     if(n.children.length||!/(^|\s)\d{1,2}[:.]\d\d(?:\s|$)/.test(n.textContent||""))return;
     for(var i=0;i<4&&n.parentElement;i++){n=n.parentElement;if((n.innerText||"").length>550)break;collect(n)}
   });
   if(!rows.length)return;
   var contacts=[],label=${labels};
   root.querySelectorAll("dt,th,td,h2,h3,h4,h5,strong,b,span,p,div").forEach(function(el){
     if(contacts.length>=24||el.childElementCount>1||el.closest("form,header,nav,footer,[hidden],[aria-hidden=true]"))return;
     var raw=(el.textContent||"").trim();
     if(raw.length>400||!label.test(raw.split(":")[0].trim())||!el.offsetHeight)return;
     var parts=(el.innerText||"").trim().split(":");
     var key=parts.shift().trim(),next=el.nextElementSibling;
     if(!label.test(key))return;
     var val=parts.join(":").trim();
     if(!val&&next&&next.offsetHeight&&!next.matches("form,nav,footer,button,input,[aria-hidden=true]")&&!next.querySelector("form,input,button")&&getComputedStyle(next).visibility==="visible")val=(next.innerText||"").trim();
     if(val&&val.length<=400)contacts.push([key,val]);
   });
   var msg=JSON.stringify({rows:rows.slice(0,180),contacts:contacts});
   if(msg===previous&&rounds>=4)window.ReactNativeWebView.postMessage(msg);
   previous=msg;
 },500);
})();true;`;

const rules: [RegExp, string][] = [
  [
    /not yet delivered|not delivered|was not delivered|ikke utlevert|could not be delivered|delivery attempted|ikke levert|kunne ikke lever|leveringsforsøk|delivery exception|mislykket|forsinket|delayed/i,
    "Avvik",
  ],
  [
    /out for delivery|on vehicle for delivery|ute (for|til) levering|ute (på|for) utkjøring|sjåføren er på vei|på vei til deg|lastet for levering/i,
    "Ute for levering",
  ],
  [
    /ready for pick.?up|available for pickup|klar (for|til) henting|kan hentes/i,
    "Klar til henting",
  ],
  [
    /\bdelivered\b|\butlevert\b|\blevert\b|delivery completed|hentet av mottaker/i,
    "Levert",
  ],
  [/customs|fortolling|tollbehandling|clearance/i, "I tollen"],
  [
    /label created|shipment information (received|sent)|opplysninger om|informasjon om (en |din |denne )?pakke|forhåndsmeldt|sendingen er registrert/i,
    "Forhåndsmeldt",
  ],
  [
    /departed|in transit|on the way|under transport|på vei|på veg|forlot|videresendt|sendt videre|processed|picked up|hentet av|pakken er hentet|we have your package|mottatt|shipped/i,
    "Underveis",
  ],
  [
    /arrived|at local|at fedex|at ups|at destination|ankommet|sortert|terminal|sortering|lastet om/i,
    "På terminal",
  ],
];
const dateRe =
  /\b(?:\d{4}-\d\d-\d\d|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\.?\s+[a-zæøå]{3,10}\.?[,]?\s+\d{4}|[a-z]{3,10}\s+\d{1,2},?\s+\d{4})\b/i;
const clockRe = /\b\d{1,2}:\d{2}(?:\s?[AP]M)?\b/i;
// Carrier pages differ in whether the first row is the oldest or newest.
const months = [
  "jan",
  "feb",
  "mar",
  "apr",
  "mai",
  "jun",
  "jul",
  "aug",
  "sep",
  "okt",
  "nov",
  "des",
];
function sortTime(date: string, clock: string | undefined) {
  const [a, b, c] = date.toLowerCase().split(/[\s.,/-]+/);
  const word = (x: string) =>
    months.indexOf(
      x
        .slice(0, 3)
        .replace("may", "mai")
        .replace("oct", "okt")
        .replace("dec", "des"),
    ) + 1;
  const us = date.includes("/") && Number(a) <= 12;
  const [year, month, day] =
    a.length === 4 && Number(a)
      ? [+a, +b, +c]
      : [
          Number(c) < 100 ? 2000 + Number(c) : Number(c),
          word(a) || word(b) || Number(us ? a : b),
          Number(word(a) || us ? b : a),
        ];
  const [h, m] = (clock ?? "00:00").split(/[:.]/);
  const hour = /[ap]m/i.test(clock ?? "")
    ? (Number(h) % 12) + (/pm/i.test(clock!) ? 12 : 0)
    : Number(h);
  return Date.UTC(year, month - 1, day, hour, parseInt(m, 10));
}

export function readRows(
  rows: string[],
  contacts?: unknown,
): Snapshot | undefined {
  const events: {
    scan: Snapshot["scans"][number];
    heading: string;
    order: number;
  }[] = [];
  for (const raw of rows) {
    if (typeof raw !== "string" || raw.length > 620) continue;
    const text = raw.replace(/\u00a0/g, " ").trim();
    if (
      /estimated|expected|scheduled|once delivered|until delivered|not yet delivered|when delivered|to be delivered|will be delivered|forventet|estimert|planlagt|skal leveres|blir levert|leveres innen|track a package|often asked|what if|how to|\?|https?:|@|\bpin\b|hentekode/i.test(
        text,
      )
    )
      continue;
    const date = text.match(dateRe)?.[0];
    const stripped = date ? text.replace(date, " ") : text;
    const clocks = stripped.match(/\b\d{1,2}:\d{2}\b/g);
    if ((clocks?.length ?? 0) > 1 || stripped.match(dateRe)) continue;
    const clock =
      stripped.match(clockRe)?.[0] ??
      stripped.match(/kl\.?\s*(\d{1,2}\.\d{2})/i)?.[1];
    const lines = stripped
      .split(/[\n\t|]+/)
      .map((l) =>
        l
          .replace(clock || "", "")
          .trim()
          .replace(
            /^(?:kl\.?(?=\s|$)|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*[,·-]?/i,
            "",
          )
          .trim(),
      )
      .filter(Boolean);
    const title = lines.find(
      (l) => l.length < 220 && rules.some(([r]) => r.test(l)),
    );
    if (!title) continue;
    const heading = rules.find(([r]) => r.test(title))![1];
    if (
      !date &&
      (!/^(delivered|levert|pakken er levert|out for delivery|on the way|in transit|ute for levering|under transport|klar til henting|på vei|forsinket)[.!]?$/i.test(
        title,
      ) ||
        lines.length !== 1)
    )
      continue;
    let location: ReturnType<typeof locationFor> = { place: "" };
    for (const line of lines) {
      const place = line
        .replace(/,?\s+(NO|Norge|Norway)$/i, "")
        .replace(/^.*(?:\s+at |\s+i |\s+fra |\s+- |:\s+)/i, "")
        .trim();
      const found = locationFor(place);
      if (found.point) {
        location = found;
        break;
      }
      if (line !== title && /^[A-Za-zÀ-ž .-]{2,45},\s*[A-Z]{2,3}$/.test(line))
        location = { place: line };
    }
    const time = date
      ? date + (clock ? " kl. " + clock : "")
      : "Tid ikke oppgitt";
    const prev = events.find(
      (e) => e.scan.time === time && e.scan.title === title,
    );
    if (prev) {
      if (location.point) Object.assign(prev.scan, location);
      continue;
    }
    events.push({
      heading,
      order: date ? sortTime(date, clock) : 0,
      scan: { title, time, ...location },
    });
  }
  if (!events.length) return;
  const dated = events.filter((e) => e.scan.time !== "Tid ikke oppgitt");
  dated.sort((a, b) => b.order - a.order);
  const visible = dated.length ? dated : [events[0]];
  const heading =
    events[0].scan.time === "Tid ikke oppgitt"
      ? events[0].heading
      : visible[0].heading;
  return {
    heading,
    addresses: labeledFields(contacts),
    scans: visible.map((e) => e.scan),
    checked: Date.now(),
    version: 2,
    delivered: heading === "Levert",
  };
}
