// Himmelen bak appen (samme uttrykk som Apple-appen): natteblå, lys dag, skyet dag eller skumring, med stjerner,
// snø eller regn, lyn ved torden og to lag grantrær nederst. Vises bare i mørkt tema. Står stille med «Reduser bevegelse».

const SCENER = {
  natt: { topp: '#060b1f', midt: '#0d1a3f', bunn: '#1b2d5c', glød: 'rgba(110,140,255,.18)', skog: ['#0a1230', '#050817'], stjerner: 1 },
  dag: { topp: '#1d4f9a', midt: '#3f7cc7', bunn: '#8db8e6', glød: 'rgba(240,196,106,.28)', skog: ['#1b3348', '#0e1c2a'], stjerner: 0 },
  skyetDag: { topp: '#2b3a52', midt: '#4a5d78', bunn: '#7d8ea6', glød: 'rgba(220,226,236,.14)', skog: ['#1c2736', '#0f1620'], stjerner: 0 },
  skumring: { topp: '#141c45', midt: '#4b3a74', bunn: '#d98a5c', glød: 'rgba(240,170,90,.35)', skog: ['#1a1633', '#0b0a1a'], stjerner: 0.5 },
};

/** Velger scene og nedfall ut fra været nå og sola. */
export function himmelValg(v) {
  const nå = Date.now();
  const kode = String(v?.nå?.symbol || '');
  const sol = v?.sol || {};
  let scene;
  if (sol.tilstand === 'mørketid') scene = 'natt';
  else if (sol.tilstand === 'midnattssol') scene = 'dag';
  else if (sol.opp && sol.ned) {
    const nær = (t) => Math.abs(nå - t) < 45 * 60e3;
    if (nær(sol.opp) || nær(sol.ned)) scene = 'skumring';
    else scene = nå > sol.opp && nå < sol.ned ? 'dag' : 'natt';
  } else scene = /_night/.test(kode) ? 'natt' : 'dag';
  if (scene === 'dag' && /cloudy|fog|rain|snow|sleet/.test(kode) && !/fair|partly/.test(kode)) scene = 'skyetDag';
  const nedfall = /snow/.test(kode) ? 'snø' : /sleet/.test(kode) ? 'sludd' : /rain/.test(kode) ? 'regn' : null;
  return { scene, nedfall, lyn: /thunder/.test(kode), tett: /heavy/.test(kode) ? 1.8 : /light/.test(kode) ? 0.6 : 1 };
}

let lerret, ctx, valg = { scene: 'natt', nedfall: null, lyn: false, tett: 1 }, partikler = [], stjerner = [], trær = [], ramme = 0, sist = 0;
const stille = matchMedia('(prefers-reduced-motion: reduce)');

function frø(n) { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function lagTrær(b, h) {
  const r = frø(7);
  trær = [0, 1].map((lag) => {
    const liste = [];
    for (let x = -20; x < b + 40; x += (lag ? 26 : 34) + r() * 22) liste.push({ x, h: (lag ? 70 : 110) + r() * (lag ? 60 : 90), b: (lag ? 22 : 30) + r() * 14 });
    return liste;
  });
  const rs = frø(3);
  stjerner = Array.from({ length: Math.round((b * h) / 5200) }, () => ({ x: rs() * b, y: rs() * h * 0.62, r: 0.4 + rs() * 1.2, f: rs() * 6.28 }));
}

function lagPartikler() {
  const b = lerret.clientWidth, h = lerret.clientHeight;
  const n = valg.nedfall ? Math.round(Math.min(260, (b * h) / 9000) * valg.tett) : 0;
  const r = frø(11);
  partikler = Array.from({ length: n }, () => ({ x: r() * b, y: r() * h, v: 0.6 + r() * 0.8, s: r() * 6.28, st: 1 + r() * 2 }));
}

function tegnTre(x, bunn, høyde, bredde) {
  ctx.beginPath();
  ctx.moveTo(x, bunn - høyde);
  const trinn = 5;
  for (let i = 1; i <= trinn; i++) {
    const y = bunn - høyde + (høyde * 0.85 * i) / trinn, w = (bredde * i) / trinn;
    ctx.lineTo(x + w, y); ctx.lineTo(x + w * 0.45, y);
  }
  ctx.lineTo(x + bredde * 0.12, bunn); ctx.lineTo(x - bredde * 0.12, bunn);
  for (let i = trinn; i >= 1; i--) {
    const y = bunn - høyde + (høyde * 0.85 * i) / trinn, w = (bredde * i) / trinn;
    ctx.lineTo(x - w * 0.45, y); ctx.lineTo(x - w, y);
  }
  ctx.closePath(); ctx.fill();
}

function tegn(t) {
  const b = lerret.clientWidth, h = lerret.clientHeight, s = SCENER[valg.scene];
  ctx.clearRect(0, 0, b, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, s.topp); g.addColorStop(0.55, s.midt); g.addColorStop(1, s.bunn);
  ctx.fillStyle = g; ctx.fillRect(0, 0, b, h);
  const gl = ctx.createRadialGradient(b * 0.78, h * 0.12, 0, b * 0.78, h * 0.12, Math.max(b, h) * 0.6);
  gl.addColorStop(0, s.glød); gl.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gl; ctx.fillRect(0, 0, b, h);
  if (s.stjerner && !(valg.nedfall && valg.tett > 1)) {
    for (const st of stjerner) {
      ctx.globalAlpha = s.stjerner * (0.45 + 0.55 * Math.abs(Math.sin(st.f + t / 1400)));
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 6.28); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (valg.lyn && (t % 7000) < 140) { ctx.fillStyle = 'rgba(230,235,255,.22)'; ctx.fillRect(0, 0, b, h); }
  for (const p of partikler) {
    if (valg.nedfall === 'regn') {
      p.y += p.v * 9; p.x -= p.v * 1.5;
      ctx.strokeStyle = 'rgba(160,200,255,.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 3, p.y + 14); ctx.stroke();
    } else {
      p.y += p.v * (valg.nedfall === 'sludd' ? 2.5 : 1.1); p.x += Math.sin(t / 900 + p.s) * 0.5;
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.st, 0, 6.28); ctx.fill();
    }
    if (p.y > h + 10) { p.y = -10; p.x = Math.random() * b; }
    if (p.x < -10) p.x = b + 10;
  }
  const hm = Math.min(1, h / 900);
  trær.forEach((liste, lag) => {
    ctx.fillStyle = s.skog[lag];
    for (const tr of liste) tegnTre(tr.x, h + 2, tr.h * hm * (lag ? 1 : 1.25), tr.b * hm * (lag ? 1 : 1.2));
  });
}

function løkke(t) {
  ramme = requestAnimationFrame(løkke);
  if (t - sist < 33) return;
  sist = t;
  tegn(t);
}

function tilpass() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  lerret.width = lerret.clientWidth * dpr; lerret.height = lerret.clientHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lagTrær(lerret.clientWidth, lerret.clientHeight);
  lagPartikler();
  if (stille.matches) tegn(0);
}

/** Lager lerretet én gang. */
export function startHimmel() {
  if (lerret) { if (!lerret.isConnected) document.body.prepend(lerret); return; }
  lerret = document.createElement('canvas');
  lerret.className = 'himmel';
  lerret.setAttribute('aria-hidden', 'true');
  document.body.prepend(lerret);
  ctx = lerret.getContext('2d');
  tilpass();
  addEventListener('resize', tilpass, { passive: true });
  if (!stille.matches) ramme = requestAnimationFrame(løkke);
}

/** Bytter scene når været eller stedet endres. */
export function settHimmel(v) {
  if (!lerret) startHimmel();
  const ny = himmelValg(v);
  const nyttNedfall = ny.nedfall !== valg.nedfall || ny.tett !== valg.tett;
  valg = ny;
  document.documentElement.dataset.himmel = ny.scene;
  if (nyttNedfall) lagPartikler();
  if (stille.matches || !ramme) tegn(0);
}
