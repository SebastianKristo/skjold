// «Innlogginger i verden» i Administrasjon: hvor brukerne logger inn fra, på et verdenskart vi tegner selv (Natural Earth,
// Equal Earth-projeksjon). Stedet er omtrentlig og kommer fra IP-adressen via Cloudflare. Data: GET /api/valhalla/innlogginger.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { A, siden, tidspunkt, type InnLand, type InnSted, type Innlogginger, type Periode } from './api';
import { BREDDE, MAKS_ZOOM, START, begrens, gradnett, landNavn, omriss, prosjekter, stedNavn, tilRamme, zoomRundt, type Visning } from './kart';
import { Ava, Ikon, Laster, Panel, Status, Tom, lesLokal, skrivLokal } from './ui';
import type { Ktx } from './sider';

const PERIODER: [Periode, string][] = [['24t', '24 timer'], ['7d', '7 dager'], ['30d', '30 dager']];
export const STED_TEKST = 'Stedet er omtrentlig og kommer fra IP-adressen (Cloudflare). VPN og mobilnett kan vise feil by.';
const nokkel = (x: { land: string; by: string }) => x.land + '|' + x.by;
const flertall = (n: number, en: string, fler: string) => n + ' ' + (n === 1 ? en : fler);

// ---------- kartdataene lastes for seg (egen fil på ca. 48 kB), og bare når kartet vises ----------
type Kartdata = { LAND: [string, string][]; KART_HOYDE: number };
let KARTDATA: Kartdata | null = null;
function useKartdata(): Kartdata | null {
  const [d, setD] = useState(KARTDATA);
  useEffect(() => { if (!d) void import('./verdenskart-data').then((m) => { KARTDATA = m; setD(m); }); }, []);
  return d;
}
let NETT: { omriss: string; gradnett: string } | null = null;
const nett = () => (NETT = NETT || { omriss: omriss(), gradnett: gradnett() });

// ===================================================== siden =====================================================
export function VerdenSide({ k }: { k: Ktx }) {
  const [periode, setPeriode] = useState<Periode>(() => lesLokal<Periode>('verden-periode', '7d'));
  const [d, setD] = useState<Innlogginger | null>(null), [feil, setFeil] = useState('');
  const [valgt, setValgt] = useState<string | null>(null);
  const [fokus, setFokus] = useState<{ n: number; land?: string; sted?: string }>({ n: 0 });
  useEffect(() => {
    let ute = false; setD(null);
    A.innlogginger(periode).then((x) => { if (!ute) { setD(x); setFeil(''); } }, (e: Error) => { if (!ute) setFeil(e.message); });
    return () => { ute = true; };
  }, [periode]);
  const velgPeriode = (p: Periode) => { setPeriode(p); skrivLokal('verden-periode', p); setValgt(null); };
  const sted = d && valgt ? d.steder.find((x) => nokkel(x) === valgt) || null : null;
  const t = d?.totalt;
  return (<>
    <div class="vh-sidetopp">
      <div><h1>Innlogginger i verden</h1><p>Hvor brukerne logger inn fra, med vellykkede og mislykkede forsøk, og kontoer som logger inn fra et nytt land.</p></div>
      <div class="vh-handl"><div class="vh-segment" role="group" aria-label="Periode">
        {PERIODER.map(([p, n]) => <button key={p} aria-pressed={periode === p} onClick={() => velgPeriode(p)}>{n}</button>)}</div></div>
    </div>
    {feil && <div class="vh-varsel feil" role="alert"><span class="ik"><Ikon n="varsel" /></span><span class="f">{feil}</span></div>}
    <div class="vh-verden-tall" aria-live="polite">
      <Tall t="Land" v={t?.land} ik="verden" />
      <Tall t="Byer" v={t?.byer} ik="sted" />
      <Tall t="Innlogginger" v={t?.innlogginger} ik="person" u={t ? flertall(t.kontoer, 'konto', 'kontoer') : ''} />
      <Tall t="Mislykkede" v={t?.mislykkede} ik="varsel" tone={t && t.mislykkede ? 'feil' : undefined} />
      <Tall t="Nye land" v={t?.nyeLand} ik="ny" tone={t && t.nyeLand ? 'adv' : undefined} />
    </div>
    <div class="vh-rutenett">
      <section class="vh-kort vh-s8 vh-kart-kort" aria-label="Verdenskart">
        {!d ? <div class="vh-kart-laster"><Laster rader={4} /></div>
          : <Verdenskart steder={d.steder} land={d.land} valgt={valgt} velg={(s) => setValgt(nokkel(s))} fokus={fokus} />}
        <div class="vh-kart-fot">
          <span class="vh-forklaring"><i class="pr ok" />Vellykket<i class="pr feil" />Noen mislyktes<span class="vh-liten">Størrelsen viser antall</span></span>
          <span class="vh-liten"><Ikon n="info" px={13} /> {STED_TEKST}</span>
        </div>
      </section>
      <section class="vh-kort vh-s4 vh-stedliste-kort">
        {d ? <Stedliste d={d} valgt={valgt} velg={(s) => { setValgt(nokkel(s)); setFokus((f) => ({ n: f.n + 1, sted: nokkel(s) })); }}
          zoomLand={(l) => setFokus((f) => ({ n: f.n + 1, land: l }))} /> : <Laster rader={8} />}
      </section>
    </div>
    <div class="vh-rutenett">
      <section class="vh-kort vh-s12">
        <h2><Ikon n="ny" />Nye land <small>første innlogging fra et land kontoen ikke har brukt de siste 90 dagene</small>
          <button class="vh-knapp liten" style="margin-left:auto" onClick={() => k.gå('logg', 'type:nytt_land')}>Alle i loggen</button></h2>
        {!d ? <Laster rader={3} /> : d.nyeLand.length ? <div class="vh-liste">{d.nyeLand.map((x) => (
          <div key={x.seq}>
            <span class="mono vh-liten" style="width:92px;flex-shrink:0" title={tidspunkt(x.t)}>{siden(x.t)}</span>
            <Status t="adv">{landNavn(x.land)}</Status>
            <span class="f vh-liten"><button class="vh-lenke" onClick={() => k.gå('brukere', x.epost)}>{x.epost}</button>{x.by ? ' · ' + x.by : ''}</span>
            <button class="vh-knapp liten" onClick={() => { setValgt(nokkel(x)); setFokus((f) => ({ n: f.n + 1, sted: nokkel(x) })); }} aria-label={'Vis ' + stedNavn(x.land, x.by) + ' på kartet'}><Ikon n="sted" px={14} />Vis</button>
          </div>))}</div>
          : <Tom ik="ny" tittel="Ingen nye land i perioden">Ingen kontoer har logget inn fra et land de ikke har brukt før.</Tom>}
      </section>
    </div>
    {sted && <StedPanel s={sted} k={k} lukk={() => setValgt(null)} />}
  </>);
}

function Tall({ t, v, ik, u, tone }: { t: string; v: number | undefined; ik: 'verden' | 'sted' | 'person' | 'varsel' | 'ny'; u?: string; tone?: 'feil' | 'adv' }) {
  return <div class="vh-tall-kort"><span class="t"><Ikon n={ik} px={14} />{t}</span>
    <span class="v" style={tone ? `color:var(--vh-${tone})` : ''}>{v === undefined ? <span class="vh-skjelett" style="display:block;width:48px;height:26px;margin:2px 0" /> : v.toLocaleString('nb-NO')}</span>
    {u !== undefined && <span class="u">{u}</span>}</div>;
}

// ---------- panelet for et sted: kontoene derfra og lenke til hendelsesloggen ----------
function StedPanel({ s, k, lukk }: { s: InnSted; k: Ktx; lukk: () => void }) {
  return (
    <Panel lukk={lukk} tittel={s.by || landNavn(s.land)} under={s.by ? landNavn(s.land) : 'By ukjent'}
      handlinger={<button class="vh-knapp" onClick={() => k.gå('logg', 'fra:' + s.land + '|' + s.by)}><Ikon n="logg" px={15} />Se i hendelsesloggen</button>}>
      <dl class="vh-dl">
        <dt>Innlogginger</dt><dd>{s.antall}</dd>
        <dt>Mislykkede</dt><dd>{s.mislykket ? <Status t="feil">{s.mislykket}</Status> : 0}</dd>
        <dt>Kontoer</dt><dd>{s.unikeKontoer}</dd>
        <dt>Siste</dt><dd>{tidspunkt(s.sist)} <span class="vh-liten">({siden(s.sist)})</span></dd>
        <dt>Posisjon</dt><dd>{s.lat === null ? 'Ukjent' : s.presis ? `Omtrent ${s.lat}°, ${s.lon}°` : 'Midt i landet (eldre hendelser uten koordinater)'}</dd>
      </dl>
      <div class="vh-seksjon"><h3>Kontoer herfra</h3>
        {s.kontoer.length ? <div class="vh-liste">{s.kontoer.map((x) => (
          <div key={x.epost}>
            <Ava epost={x.epost} />
            <span class="f"><button class="vh-lenke" onClick={() => k.gå('brukere', x.epost)}>{x.epost}</button><br />
              <span class="vh-liten">{flertall(x.antall, 'innlogging', 'innlogginger')}{x.mislykket ? ` · ${x.mislykket} mislyktes` : ''} · {siden(x.sist)}</span></span>
            {x.nyttLand && <Status t="adv">Nytt land</Status>}
            {x.mislykket > 0 && <Status t="feil">Mislykket</Status>}
          </div>))}</div> : <span class="vh-liten">Ingen kontoer.</span>}
        {s.unikeKontoer > s.kontoer.length && <span class="vh-liten">Viser {s.kontoer.length} av {s.unikeKontoer}.</span>}
      </div>
      <p class="vh-liten" style="margin:0">{STED_TEKST}</p>
    </Panel>);
}

// ---------- lista over land og byer, med søk ----------
function Stedliste({ d, valgt, velg, zoomLand }: { d: Innlogginger; valgt: string | null; velg: (s: InnSted) => void; zoomLand: (l: string) => void }) {
  const [fane, setFane] = useState<'byer' | 'land'>('byer'), [q, setQ] = useState(''), [landFilter, setLandFilter] = useState('');
  const ord = q.trim().toLowerCase();
  const byer = useMemo(() => d.steder.filter((x) => (!landFilter || x.land === landFilter) && (!ord || stedNavn(x.land, x.by).toLowerCase().includes(ord) || x.kontoer.some((k) => k.epost.includes(ord)))), [d, ord, landFilter]);
  const land = useMemo(() => d.land.filter((x) => !ord || landNavn(x.land).toLowerCase().includes(ord) || x.land.toLowerCase() === ord), [d, ord]);
  const maks = Math.max(1, ...(fane === 'byer' ? byer : land).map((x) => x.antall));
  const velgLand = (x: InnLand) => { setLandFilter(x.land); setFane('byer'); setQ(''); zoomLand(x.land); };
  return (<>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <h2 style="margin-right:auto"><Ikon n="sted" />Steder</h2>
      <div class="vh-segment" role="group" aria-label="Vis">
        <button aria-pressed={fane === 'byer'} onClick={() => setFane('byer')}>Byer</button>
        <button aria-pressed={fane === 'land'} onClick={() => setFane('land')}>Land</button></div>
    </div>
    <input class="vh-felt" type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder={fane === 'byer' ? 'Søk etter by, land eller konto' : 'Søk etter land'} aria-label="Søk i stedene" />
    {landFilter && fane === 'byer' && <div><button class="vh-merke-s gull vh-brikke" onClick={() => setLandFilter('')} aria-label={'Fjern filteret ' + landNavn(landFilter)}>{landNavn(landFilter)}<Ikon n="lukk" px={12} /></button></div>}
    <ul class="vh-stedliste" aria-label={fane === 'byer' ? 'Byer sortert etter antall innlogginger' : 'Land sortert etter antall innlogginger'}>
      {fane === 'byer' ? byer.map((x) => (
        <li key={nokkel(x)}><button aria-current={valgt === nokkel(x) ? 'true' : undefined} onClick={() => velg(x)}>
          <span class="f"><b>{x.by || 'Ukjent by'}</b><span>{landNavn(x.land)} · {flertall(x.unikeKontoer, 'konto', 'kontoer')} · {siden(x.sist)}</span>
            <span class="vh-stolpe"><i style={`width:${(x.antall / maks) * 100}%`} /></span></span>
          <span class="n mono">{x.antall}{x.mislykket > 0 && <small class="feil" title={x.mislykket + ' mislyktes'}>{x.mislykket} feil</small>}</span>
        </button></li>))
        : land.map((x) => (
          <li key={x.land}><button onClick={() => velgLand(x)}>
            <span class="f"><b>{landNavn(x.land)}</b><span>{flertall(x.byer, 'by', 'byer')} · {flertall(x.unikeKontoer, 'konto', 'kontoer')} · {siden(x.sist)}</span>
              <span class="vh-stolpe"><i style={`width:${(x.antall / maks) * 100}%`} /></span></span>
            <span class="n mono">{x.antall}{x.mislykket > 0 && <small class="feil">{x.mislykket} feil</small>}</span>
          </button></li>))}
    </ul>
    {(fane === 'byer' ? byer : land).length === 0 && <Tom ik={ord ? 'sok' : 'verden'} tittel={ord ? 'Ingen treff' : 'Ingen innlogginger i perioden'} />}
  </>);
}

// ===================================================== kartet =====================================================
export function Verdenskart({ steder, land, valgt, velg, fokus, mini }: {
  steder: InnSted[]; land: InnLand[]; valgt?: string | null; velg?: (s: InnSted) => void; fokus?: { n: number; land?: string; sted?: string }; mini?: boolean;
}) {
  const kd = useKartdata();
  const H = kd?.KART_HOYDE ?? 445;
  const [v, setV] = useState<Visning>(START);
  const vRef = useRef(v); vRef.current = v;
  const svgRef = useRef<SVGSVGElement>(null), boksRef = useRef<HTMLDivElement>(null);
  const [tips, setTips] = useState<{ s: InnSted; x: number; y: number } | null>(null);
  const flyttet = useRef(0);

  const aktive = useMemo(() => new Map(land.map((x) => [x.land, x.antall])), [land]);
  const maksLand = Math.max(1, ...land.map((x) => x.antall));
  const prikker = useMemo(() => {
    const maks = Math.max(1, ...steder.map((x) => x.antall));
    return steder.filter((x) => x.lat !== null && x.lon !== null).map((x) => {
      const [px, py] = prosjekter(x.lon!, x.lat!);
      return { s: x, px, py, r: (mini ? 1.8 : 2.6) + (mini ? 6 : 9) * Math.sqrt(x.antall / maks) };
    }).sort((a, b) => b.r - a.r);   // de store først, så de små ligger øverst og kan treffes
  }, [steder, mini]);

  // pek på et land eller sted fra lista
  useEffect(() => {
    if (!fokus || !fokus.n) return;
    if (fokus.sted) {
      const p = prikker.find((x) => nokkel(x.s) === fokus.sted);
      if (p) setV(tilRamme(p.px - 25, p.py - 12, 50, 24, H, 6));
    } else if (fokus.land) {
      const sti = svgRef.current?.querySelector<SVGPathElement>(`path[data-land="${CSS.escape(fokus.land)}"]`);
      if (sti) { const b = sti.getBBox(); setV(tilRamme(b.x, b.y, b.width, b.height, H)); }
      else { const l = land.find((x) => x.land === fokus.land); if (l && l.lat !== null) { const [x, y] = prosjekter(l.lon!, l.lat); setV(tilRamme(x - 30, y - 15, 60, 30, H)); } }
    }
  }, [fokus?.n]);

  const tilKart = (cx: number, cy: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((cx - r.left) / r.width) * BREDDE, ((cy - r.top) / r.height) * H];
  };
  // hjul: zoom rundt markøren
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || mini) return;
    const hjul = (e: WheelEvent) => {
      e.preventDefault();
      const [x, y] = tilKart(e.clientX, e.clientY);
      setV((v) => zoomRundt(v, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018)), x, y, H));
      setTips(null);
    };
    svg.addEventListener('wheel', hjul, { passive: false });
    return () => svg.removeEventListener('wheel', hjul);
  }, [kd, mini, H]);

  // dra og klyp (pekerhendelser: mus, penn og berøring)
  const pekere = useRef(new Map<number, [number, number]>());
  const start = useRef<{ v: Visning; a: [number, number]; d?: number } | null>(null);
  const nyStart = () => {
    const p = [...pekere.current.values()];
    if (!p.length) { start.current = null; return; }
    if (p.length === 1) start.current = { v: vRef.current, a: tilKart(p[0]![0], p[0]![1]) };
    else { const a = tilKart((p[0]![0] + p[1]![0]) / 2, (p[0]![1] + p[1]![1]) / 2); start.current = { v: vRef.current, a, d: Math.hypot(p[0]![0] - p[1]![0], p[0]![1] - p[1]![1]) }; }
  };
  const flytt = (e: PointerEvent) => {
    if (!pekere.current.has(e.pointerId) || !start.current) return;
    const forrige = pekere.current.get(e.pointerId)!;
    flyttet.current += Math.hypot(e.clientX - forrige[0], e.clientY - forrige[1]);
    pekere.current.set(e.pointerId, [e.clientX, e.clientY]);
    const p = [...pekere.current.values()], s = start.current;
    if (p.length === 1) {
      const [x, y] = tilKart(p[0]![0], p[0]![1]);
      setV(begrens({ s: s.v.s, x: s.v.x + x - s.a[0], y: s.v.y + y - s.a[1] }, H));
    } else if (s.d) {
      const m = tilKart((p[0]![0] + p[1]![0]) / 2, (p[0]![1] + p[1]![1]) / 2), d = Math.hypot(p[0]![0] - p[1]![0], p[0]![1] - p[1]![1]);
      const z = zoomRundt(s.v, d / s.d, s.a[0], s.a[1], H);
      setV(begrens({ s: z.s, x: z.x + m[0] - s.a[0], y: z.y + m[1] - s.a[1] }, H));
    }
    if (flyttet.current > 4) setTips(null);
  };
  // lytterne legges på vinduet mens du drar, så klikk på prikkene fortsatt virker (ingen pointer capture)
  const lyttere = useRef<{ flytt: (e: PointerEvent) => void; slipp: (e: PointerEvent) => void } | null>(null);
  const fjernLyttere = () => {
    const l = lyttere.current; if (!l) return;
    removeEventListener('pointermove', l.flytt); removeEventListener('pointerup', l.slipp); removeEventListener('pointercancel', l.slipp);
    lyttere.current = null;
  };
  const slipp = (e: PointerEvent) => {
    pekere.current.delete(e.pointerId);
    if (!pekere.current.size) fjernLyttere();
    nyStart();
  };
  useEffect(() => fjernLyttere, []);
  const ned = (e: PointerEvent) => {
    if (mini || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (!lyttere.current) { flyttet.current = 0; lyttere.current = { flytt, slipp }; addEventListener('pointermove', flytt); addEventListener('pointerup', slipp); addEventListener('pointercancel', slipp); }
    pekere.current.set(e.pointerId, [e.clientX, e.clientY]);
    nyStart();
  };

  const visTips = (s: InnSted, el: Element) => {
    const b = boksRef.current?.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (b) setTips({ s, x: r.left + r.width / 2 - b.left, y: r.top - b.top });
  };
  const tast = (e: KeyboardEvent) => {
    if (mini || (e.target as Element).closest?.('.vh-prikk')) return;
    const steg = 60 / v.s;
    const nye: Record<string, () => Visning> = {
      ArrowLeft: () => begrens({ ...v, x: v.x + steg * v.s }, H), ArrowRight: () => begrens({ ...v, x: v.x - steg * v.s }, H),
      ArrowUp: () => begrens({ ...v, y: v.y + steg * v.s }, H), ArrowDown: () => begrens({ ...v, y: v.y - steg * v.s }, H),
      '+': () => zoomRundt(v, 1.5, BREDDE / 2, H / 2, H), '=': () => zoomRundt(v, 1.5, BREDDE / 2, H / 2, H),
      '-': () => zoomRundt(v, 1 / 1.5, BREDDE / 2, H / 2, H), '0': () => START,
    };
    if (nye[e.key]) { e.preventDefault(); setV(nye[e.key]!()); setTips(null); }
  };
  const knapp = (k: number) => { setV(zoomRundt(v, k, BREDDE / 2, H / 2, H)); setTips(null); };
  const rk = Math.pow(v.s, 0.8);   // prikkene vokser litt når du zoomer, men mye mindre enn kartet
  const { omriss: om, gradnett: gn } = nett();
  const beskrivelse = `Verdenskart med ${flertall(prikker.length, 'sted', 'steder')}.` + (mini ? '' : ' Piltastene flytter kartet, pluss og minus zoomer, 0 nullstiller. Tab går til stedene.');
  return (
    <div class={'vh-kart' + (mini ? ' mini' : '')} ref={boksRef}>
      <svg ref={svgRef} viewBox={`0 0 ${BREDDE} ${H}`} role={mini ? 'img' : 'group'} aria-label={beskrivelse} tabIndex={mini ? undefined : 0}
        onPointerDown={ned} onKeyDown={tast}>
        <g transform={`translate(${v.x} ${v.y}) scale(${v.s})`}>
          <path d={om} class="hav" />
          <path d={gn} class="nett" vector-effect="non-scaling-stroke" />
          {kd ? <g aria-hidden="true">{kd.LAND.map(([iso, d], i) => {
            const a = aktive.get(iso);
            return <path key={i} d={d} data-land={iso} class={'land' + (a ? ' aktiv' : '')} vector-effect="non-scaling-stroke"
              style={a ? `fill-opacity:${(0.16 + 0.34 * Math.sqrt(a / maksLand)).toFixed(2)}` : undefined} />;
          })}</g> : <path d={om} class="land laster" />}
          {!mini && v.s >= 2.5 && prikker.slice(-40).map((p) => p.s.by && (
            <text key={'t' + nokkel(p.s)} x={p.px + (p.r + 2) / rk} y={p.py + 3.5 / v.s} class="etikett" style={`font-size:${11 / v.s}px`} aria-hidden="true">{p.s.by}</text>))}
          {prikker.map((p) => {
            const n = nokkel(p.s), r = p.r / (mini ? 1 : rk), alleFeil = p.s.mislykket >= p.s.antall;
            const navn = stedNavn(p.s.land, p.s.by);
            return (
              <g key={n} class={'vh-prikk' + (valgt === n ? ' valgt' : '')} role={mini ? undefined : 'button'} tabIndex={mini ? undefined : 0}
                aria-label={mini ? undefined : `${navn}: ${flertall(p.s.antall, 'innlogging', 'innlogginger')}, ${flertall(p.s.unikeKontoer, 'konto', 'kontoer')}${p.s.mislykket ? `, ${p.s.mislykket} mislyktes` : ''}, sist ${siden(p.s.sist)}`}
                onMouseEnter={mini ? undefined : (e) => visTips(p.s, e.currentTarget)} onMouseLeave={mini ? undefined : () => setTips(null)}
                onFocus={mini ? undefined : (e) => visTips(p.s, e.currentTarget)} onBlur={mini ? undefined : () => setTips(null)}
                onClick={mini || !velg ? undefined : (e) => { if (flyttet.current > 5) return; velg(p.s); visTips(p.s, e.currentTarget); }}
                onKeyDown={mini || !velg ? undefined : (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); velg(p.s); } }}>
                {valgt === n && <circle cx={p.px} cy={p.py} r={r + 5 / rk} class="halo" />}
                <circle cx={p.px} cy={p.py} r={Math.max(r, 9 / rk)} class="treff" />
                <circle cx={p.px} cy={p.py} r={r} class={'pr' + (alleFeil ? ' bare-feil' : '')} vector-effect="non-scaling-stroke" />
                {p.s.mislykket > 0 && <circle cx={p.px} cy={p.py} r={r + 1.6 / (mini ? 1 : rk)} class="ring" vector-effect="non-scaling-stroke" />}
              </g>);
          })}
        </g>
      </svg>
      {!mini && <div class="vh-kart-knapper">
        <button class="vh-ikonknapp" onClick={() => knapp(1.6)} aria-label="Zoom inn" disabled={v.s >= MAKS_ZOOM}><Ikon n="pluss" /></button>
        <button class="vh-ikonknapp" onClick={() => knapp(1 / 1.6)} aria-label="Zoom ut" disabled={v.s <= 1}><Ikon n="minus" /></button>
        <button class="vh-ikonknapp" onClick={() => { setV(START); setTips(null); }} aria-label="Nullstill kartet" disabled={v.s === 1}><Ikon n="nullstill" /></button>
      </div>}
      {tips && !mini && <div class={'vh-kart-tips' + (tips.y < 120 ? ' under' : '')} role="tooltip" style={`left:${tips.x}px;top:${tips.y}px`}>
        <b>{tips.s.by || 'Ukjent by'}</b><span>{landNavn(tips.s.land)}</span>
        <span class="mono">{flertall(tips.s.antall, 'innlogging', 'innlogginger')} · {flertall(tips.s.unikeKontoer, 'konto', 'kontoer')}</span>
        {tips.s.mislykket > 0 && <span class="feil">{tips.s.mislykket} mislyktes</span>}
        <span>Sist {tidspunkt(tips.s.sist)}</span>
      </div>}
    </div>);
}

// ---------- lite kort på Oversikt ----------
export function VerdenKort({ k }: { k: Ktx }) {
  const [d, setD] = useState<Innlogginger | null>(null), [feil, setFeil] = useState(false);
  useEffect(() => { A.innlogginger('7d').then(setD, () => setFeil(true)); }, []);
  if (feil) return null;
  return (
    <section class="vh-kort vh-s12">
      <h2><Ikon n="verden" />Innlogginger i verden <small>siste 7 dager</small>
        <button class="vh-knapp liten" style="margin-left:auto" onClick={() => k.gå('verden')}>Åpne kartet<Ikon n="pil" px={14} /></button></h2>
      {!d ? <Laster rader={3} /> : <div class="vh-verden-mini">
        <a href="#verden" class="vh-verden-mini-kart" aria-label="Åpne Innlogginger i verden"><Verdenskart steder={d.steder} land={d.land} mini /></a>
        <div class="vh-verden-mini-tall">
          <span><b>{d.totalt.land}</b> land</span><span><b>{d.totalt.byer}</b> byer</span><span><b>{d.totalt.innlogginger}</b> innlogginger</span>
          <span style={d.totalt.mislykkede ? 'color:var(--vh-feil)' : ''}><b>{d.totalt.mislykkede}</b> mislykkede</span>
          <span style={d.totalt.nyeLand ? 'color:var(--vh-adv)' : ''}><b>{d.totalt.nyeLand}</b> nye land</span>
          {d.land.length > 0 && <ol class="vh-liten">{d.land.slice(0, 4).map((x) => <li key={x.land}>{landNavn(x.land)} <span class="mono">{x.antall}</span></li>)}</ol>}
        </div>
      </div>}
    </section>);
}
