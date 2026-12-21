// Innstillinger › Skjold Cloud: koble Skriv til Skjold Cloud med kode (som TV-innlogging) eller automatisk med en
// koblingsnøkkel (SKJOLD_CLOUD_KEY), og slå på Skjold-adressen (https://skriv-<navn>.skjold-lab.com).
// Serveren gjør kallene mot Skjold Cloud; her vises bare status. Nøkkelen sendes aldri tilbake hit.
import React from 'react';
import qrcode from 'qrcode-generator';
import { api } from './api';
import { SkjoldAvatar } from './SkjoldRing';

type Pair = { status: 'pending' | 'done' | 'expired' | 'denied' | 'error'; userCode: string; verificationUri: string; verificationUriComplete: string; expiresAt: number; error: string };
type State = {
  connected: boolean;
  issuer: string;
  account: { email: string; name: string; picture?: string } | null;
  remote: { enabled: boolean; hostname: string; url: string; error: string };
  name: string;
  tunnel: { running: boolean; available: boolean; lastError: string } | null;
  pair: Pair | null;
  log: { t: number; ok: boolean; txt: string }[];
  link: { url: string; via: string };
  autoPaired?: boolean;
  auto?: Auto;
};
type Auto = { source: 'env' | 'settings' | ''; keySet: boolean; envKey: boolean; keyHint: string; status: 'off' | 'connecting' | 'waiting' | 'done' | 'invalid' | 'error'; error: string; nextAt: number };

const NAME_RE = /^(?!.*--)[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;
const C = {
  ink: 'var(--k1f1e1c,#1f1e1c)', mute: 'var(--k6b6862,#6b6862)', faint: 'var(--k8d8982,#8d8982)', line: 'var(--ke2dfd9,#e2dfd9)',
  card: 'var(--kfff,#fff)', soft: 'var(--kf6f4f0,#f6f4f0)', ok: 'var(--k4d8a5a,#4d8a5a)', bad: 'var(--kb3261e,#b3261e)', warn: 'var(--kb26a1e,#b26a1e)'
};
const mono = "'IBM Plex Mono',monospace";
const box: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14, padding: 16, border: '1px solid ' + C.line, borderRadius: 12, background: C.soft };
const btn = (primary = false, disabled = false): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', fontFamily: 'inherit',
  background: primary ? 'var(--acc,#d9a441)' : C.card, color: primary ? 'var(--acc-on,#0b0b0c)' : C.ink,
  border: '1px solid ' + (primary ? 'var(--acc,#d9a441)' : 'var(--kd6d2cb,#d6d2cb)'), opacity: disabled ? 0.45 : 1, cursor: disabled ? 'default' : 'pointer'
});
const head: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: C.faint, letterSpacing: '.04em' };

// QR-koden tegnes som SVG-stier (ingen innerHTML).
export function QrCode({ text, size = 168 }: { text: string; size?: number }) {
  const { d, n } = React.useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { d, n: n + 8 };
  }, [text]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label="QR-kode for koblingen" style={{ display: 'block', borderRadius: 8, background: '#fff', flex: 'none' }}>
      <path d={d} fill="#0b0b0c" />
    </svg>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
    <span style={{ color: C.mute }}>{label}</span>
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>{children}</span>
  </div>
);
const Dot = ({ color }: { color: string }) => <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none' }} />;

// Automatisk kobling med nøkkel: status, og felt for nøkkelen når den ikke er satt med miljøvariabel.
function AutoKey({ a, connected, busy, onSave, onRemove }: { a: Auto; connected: boolean; busy: string; onSave: (k: string) => void; onRemove: () => void }) {
  const [key, setKey] = React.useState('');
  const keyOk = /^skk_\S{4,}$/.test(key.trim());
  const when = a.nextAt ? Math.max(0, Math.round((a.nextAt - Date.now()) / 1000)) : 0;
  const st: Record<Auto['status'], [string, string]> = {
    off: [a.keySet ? (connected ? 'Nøkkelen er lagret. Skriv er koblet med kode.' : 'Nøkkelen er lagret.') : 'Ingen nøkkel', C.faint],
    connecting: ['Kobler til …', C.warn],
    waiting: [(a.error || 'Venter') + ' Prøver igjen om ' + (when >= 60 ? Math.round(when / 60) + ' min' : when + ' s') + '.', C.warn],
    done: ['Koblet automatisk', C.ok],
    invalid: [a.error || 'Skjold Cloud avviste nøkkelen.', C.bad],
    error: [a.error || 'Feil', C.bad]
  };
  const [txt, color] = st[a.status] || st.off;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ ...head, paddingTop: 4 }}>AUTOMATISK KOBLING</div>
      <div style={{ color: C.mute, fontSize: 13, lineHeight: 1.5 }}>
        Lag en koblingsnøkkel (<span style={{ fontFamily: mono }}>skk_…</span>) i Skjold Cloud. Med nøkkelen kobler Skriv seg til av seg selv,
        ved oppstart og når du lagrer den her. Miljøvariabelen <span style={{ fontFamily: mono }}>SKJOLD_CLOUD_KEY</span> går foran nøkkelen som er lagret her.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
        <Row label="Nøkkel">
          {a.keySet ? <span style={{ fontFamily: mono, fontSize: 12.5 }}>{a.keyHint}</span> : <span style={{ color: C.faint }}>Ikke satt</span>}
          {a.envKey ? <span style={{ color: C.faint, fontSize: 12 }}>· fra SKJOLD_CLOUD_KEY</span> : null}
        </Row>
        <Row label="Status"><Dot color={color} /><span style={{ color, textAlign: 'right' }}>{txt}</span></Row>
      </div>
      {a.envKey ? null : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="skk_…" spellCheck={false} autoComplete="off" aria-label="Skjold Cloud-nøkkel"
            style={{ flex: 1, minWidth: 180, border: '1px solid ' + C.line, borderRadius: 7, padding: '7px 10px', fontFamily: mono, fontSize: 13, background: C.card, color: C.ink, outline: 'none' }} />
          <span onClick={busy || !keyOk ? undefined : () => { onSave(key.trim()); setKey('') }} style={btn(!connected, !!busy || !keyOk)}>{busy === 'key' ? 'Lagrer …' : connected ? 'Lagre nøkkel' : 'Lagre og koble til'}</span>
          {a.keySet ? <span onClick={busy ? undefined : onRemove} style={btn(false, !!busy)}>Fjern nøkkel</span> : null}
        </div>
      )}
    </div>
  );
}

export function SkjoldCloud({ toast, onChange }: { toast: (m: string) => void; onChange?: () => void }) {
  const [s, setS] = React.useState<State | null>(null);
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState('');
  const [name, setName] = React.useState('');
  const [left, setLeft] = React.useState(0);
  const was = React.useRef<boolean | null>(null);

  const load = React.useCallback(async () => {
    try {
      const r = await api<State>('GET', '/api/admin/cloud');
      setS(r);
      setErr('');
      if (was.current !== null && was.current !== r.connected) onChange?.();
      was.current = r.connected;
    } catch (e: any) { setErr(e.message) }
  }, [onChange]);

  React.useEffect(() => { load() }, [load]);
  const pending = s?.pair?.status === 'pending';
  const autoBusy = s?.auto?.status === 'connecting' || s?.auto?.status === 'waiting';
  // Mens koden venter, spør serveren om status hvert annet sekund.
  React.useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [pending, load]);
  // Mens den automatiske koblingen prøver, spør serveren hvert femte sekund.
  React.useEffect(() => {
    if (!autoBusy || pending) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [autoBusy, pending, load]);
  React.useEffect(() => {
    if (!pending || !s?.pair) return;
    const tick = () => setLeft(Math.max(0, Math.round((s.pair!.expiresAt - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [pending, s?.pair?.expiresAt]);
  React.useEffect(() => {
    if (s && !name) setName(s.name || (s.remote.hostname || '').replace(/^skriv-/, '').split('.')[0] || '');
  }, [s]);

  const run = async (what: string, fn: () => Promise<State>, ok?: (r: State) => string) => {
    setBusy(what);
    setErr('');
    try {
      const r = await fn();
      setS(r);
      if (was.current !== r.connected) onChange?.();
      was.current = r.connected;
      if (ok) toast(ok(r));
    } catch (e: any) { setErr(e.message) } finally { setBusy('') }
  };
  const pair = () => run('pair', () => api('POST', '/api/admin/cloud/pair', {}));
  const cancel = () => run('cancel', () => api('DELETE', '/api/admin/cloud/pair'));
  const setRemote = (enabled: boolean) => {
    const n = name.trim().toLowerCase();
    if (enabled && !NAME_RE.test(n)) return setErr('Navnet kan bare ha små bokstaver, tall og bindestrek (3–30 tegn, ikke to bindestreker etter hverandre).');
    run('remote', () => api('POST', '/api/admin/cloud/remote', enabled ? { enabled, name: n } : { enabled }), r => (r.remote.enabled ? 'Skjold-adressen er ' + r.remote.url.replace(/^https?:\/\//, '') : 'Fjerntilgang er slått av'))
      .then(() => onChange?.());
  };
  const saveKey = (key: string) => run('key', () => api('POST', '/api/admin/cloud/key', { key }), r => (r.connected && r.autoPaired ? 'Koblet automatisk til Skjold Cloud' : 'Nøkkelen er lagret'));
  const removeKey = () => run('key', () => api('DELETE', '/api/admin/cloud/key'), () => 'Nøkkelen er fjernet');
  const autoBox = s?.auto ? <AutoKey a={s.auto} connected={s.connected} busy={busy} onSave={saveKey} onRemove={removeKey} /> : null;
  const disconnect = () => {
    const again = s?.auto?.keySet ? ' Nøkkelen er fortsatt satt, så Skriv kobler seg til igjen ved neste oppstart.' : '';
    if (!window.confirm('Koble Skriv fra Skjold Cloud? Skjold-adressen slutter å virke, og delingslenkene bruker serveradressen igjen.' + again)) return;
    run('disconnect', () => api('DELETE', '/api/admin/cloud'), () => 'Koblet fra Skjold Cloud');
  };

  if (!s) return <div style={{ color: err ? C.bad : C.faint, fontSize: 13 }}>{err || 'Henter status …'}</div>;
  const p = s.pair;
  const nameOk = NAME_RE.test(name.trim().toLowerCase());
  const errBox = err ? <div style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--koklch09600325,oklch(0.96 0.03 25))', color: C.bad, fontSize: 13 }}>{err}</div> : null;

  if (!s.connected) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={box}>
          <div style={{ fontWeight: 600 }}>Del dokumenter utenfor hjemmenettet</div>
          <div style={{ color: C.mute, fontSize: 13, lineHeight: 1.5 }}>
            Koble Skriv til Skjold Cloud, så får serveren en Skjold-adresse som <span style={{ fontFamily: mono }}>skriv-navn.eksempel.no</span>.
            Delingslenker og invitasjoner bruker den. Du trenger ikke åpne porter i ruteren.
          </div>
          {pending && p ? (
            <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', padding: 14, borderRadius: 10, background: C.card, border: '1px solid var(--acc-line,#e8cf94)' }}>
              <QrCode text={p.verificationUriComplete} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 200, flex: 1 }}>
                <span style={head}>KODE</span>
                <span style={{ fontFamily: mono, fontSize: 34, fontWeight: 600, letterSpacing: '.08em', color: C.ink }}>{p.userCode}</span>
                <span style={{ color: C.mute, fontSize: 13, lineHeight: 1.5 }}>
                  Skann QR-koden, eller åpne <a href={p.verificationUriComplete} target="_blank" rel="noreferrer" style={{ fontFamily: mono, fontSize: 12.5, wordBreak: 'break-all' }}>{p.verificationUriComplete.replace(/^https?:\/\//, '')}</a> og
                  logg inn. Der kan du også slå på fjerntilgang og velge navn.
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: C.warn }}>
                  <Dot color={C.warn} />Venter på godkjenning … koden gjelder i {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
                </span>
                <div><span onClick={busy ? undefined : cancel} style={btn(false, !!busy)}>Avbryt</span></div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span onClick={busy ? undefined : pair} style={btn(true, !!busy)}>{busy === 'pair' ? 'Starter …' : 'Koble til Skjold Cloud'}</span>
              {p && p.status !== 'done' && p.error ? <span style={{ fontSize: 12.5, color: C.bad }}>{p.error}</span> : null}
            </div>
          )}
        </div>
        {errBox}
        {autoBox}
      </div>
    );
  }

  const r = s.remote, t = s.tunnel;
  const same = r.hostname.startsWith('skriv-' + name + '.');
  const tunnelTxt = !r.enabled ? 'Av' : !t ? 'Styres av serveren' : !t.available ? 'cloudflared mangler' : t.running ? 'Kjører' : 'Starter på nytt …';
  const tunnelColor = !r.enabled ? C.faint : t && t.running ? C.ok : C.warn;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={box}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Dot color={C.ok} /><span style={{ fontWeight: 600 }}>Koblet til Skjold Cloud</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
          <Row label="Kobling">{s.autoPaired ? <><Dot color={C.ok} /><span>Koblet automatisk</span></> : <span>Med kode</span>}</Row>
          <Row label="Konto">
            {s.account ? <SkjoldAvatar ring size={24} src={s.account.picture || ''} bg={C.soft} color="var(--acc,#d9a441)" fontSize={10}
              initials={(s.account.name || s.account.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('')} /> : null}
            <span>{s.account ? (s.account.name ? s.account.name + ' · ' : '') + s.account.email : '–'}</span>
          </Row>
          <Row label="Skjold-adressen">
            {r.enabled && r.url
              ? <a href={r.url} target="_blank" rel="noreferrer" style={{ fontFamily: mono, fontSize: 12.5 }}>{r.url.replace(/^https?:\/\//, '')}</a>
              : <span style={{ color: C.faint }}>Fjerntilgang er av</span>}
          </Row>
          <Row label="Tunnel"><Dot color={tunnelColor} /><span style={{ color: tunnelColor }}>{tunnelTxt}</span></Row>
          <Row label="Delingslenker"><span style={{ fontFamily: mono, fontSize: 12.5 }}>{(s.link?.url || '–').replace(/^https?:\/\//, '')}</span></Row>
        </div>
        {r.error ? <div style={{ fontSize: 12.5, color: C.bad }}>{r.error}</div> : null}
        {t && r.enabled && !t.running && t.lastError ? <div style={{ fontSize: 12, color: C.warn, fontFamily: mono, wordBreak: 'break-all' }}>{t.lastError}</div> : null}
      </div>

      <div style={{ ...head, paddingTop: 4 }}>FJERNTILGANG</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '170px minmax(0,1fr)', alignItems: 'center', gap: 12 }}>
          <span>Navn</span>
          <div style={{ display: 'flex', alignItems: 'center', border: '1px solid ' + (name && !nameOk ? C.bad : C.line), borderRadius: 7, background: C.card, overflow: 'hidden' }}>
            <span style={{ padding: '7px 0 7px 10px', color: C.faint, fontFamily: mono, fontSize: 13 }}>skriv-</span>
            <input value={name} onChange={e => setName(e.target.value.trim().toLowerCase())} placeholder="navn" spellCheck={false} autoComplete="off"
              style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', padding: '7px 2px', fontFamily: mono, fontSize: 13, background: 'transparent', color: C.ink }} />
            <span style={{ padding: '7px 10px 7px 0', color: C.faint, fontFamily: mono, fontSize: 13 }}>.{s.issuer.replace(/^https?:\/\/(hjem\.)?/, '').split('/')[0] || 'eksempel.no'}</span>
          </div>
        </div>
        {name && !nameOk ? <div style={{ paddingLeft: 182, fontSize: 12, color: C.bad }}>Bare små bokstaver, tall og bindestrek.</div> : null}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {r.enabled ? (
          <>
            <span onClick={busy || !nameOk || same ? undefined : () => setRemote(true)} style={btn(false, !!busy || !nameOk || same)}>{busy === 'remote' ? 'Lagrer …' : 'Bytt navn'}</span>
            <span onClick={busy ? undefined : () => setRemote(false)} style={btn(false, !!busy)}>Slå av fjerntilgang</span>
          </>
        ) : (
          <span onClick={busy || !nameOk ? undefined : () => setRemote(true)} style={btn(true, !!busy || !nameOk)}>{busy === 'remote' ? 'Slår på …' : 'Slå på fjerntilgang'}</span>
        )}
      </div>
      <div style={{ color: C.mute, fontSize: 13, lineHeight: 1.5 }}>
        Bare administratorer i Skjold Cloud kan slå på fjerntilgang og bytte navn. Når den er på, går delingslenker og invitasjoner via Skjold-adressen, også når DuckDNS er på.
      </div>
      {errBox}

      <div style={{ ...head, paddingTop: 4 }}>KOBLING</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <span onClick={busy ? undefined : disconnect} style={{ ...btn(false, !!busy), color: C.bad }}>{busy === 'disconnect' ? 'Kobler fra …' : 'Koble fra'}</span>
      </div>
      {autoBox}
      {s.log.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={head}>LOGG</div>
          {s.log.map((l, i) => {
            const d = new Date(l.t);
            return <div key={i} style={{ fontFamily: mono, fontSize: 11.5, color: l.ok ? 'var(--k3d6b47,#3d6b47)' : C.bad, wordBreak: 'break-all' }}>{String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')}  {l.txt}</div>;
          })}
        </div>
      ) : null}
    </div>
  );
}
