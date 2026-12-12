import React, { useEffect, useState } from 'react';
import { importMarkdownFiles, filesFromZip, makeZip, pageToMd, download, printPages } from './io.js';
import { uploadFile, pickFile, fileUrl } from './api.js';
import { Avatar, loadMe, loadPeople } from './Avatar.jsx';
import { SkjoldRing } from './Auth.jsx';
import { SkjoldCloud } from './SkjoldCloud.jsx';
import { isCapacitor, openLoginWindow, loggInnINettleser, nyInnlogging } from './native.js';

const fmt = d => d ? new Date(d).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
const agentName = a => !a ? 'Ukjent enhet' : /iPhone/.test(a) ? 'iPhone' : /iPad/.test(a) ? 'iPad' : /Android/.test(a) ? 'Android' : /Electron/.test(a) ? 'Skjold Notat for Mac' : /Macintosh/.test(a) ? 'Mac (nettleser)' : /Windows/.test(a) ? 'Windows' : /curl/.test(a) ? 'Skript' : 'Nettleser';

// Små komponenter med egen tilstand (hver innstillingsside)
// «Koble til Skjold-konto» under Min konto: legger Skjold til en lokal konto.
// Vises bare når kontoen ikke har Skjold og serveren har «Logg inn med Skjold».
export function LinkSkjold({ ctx, me }) {
  const { api, Row, Group, btn, toast, base } = ctx;
  const [on, setOn] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/sso/config').then(c => setOn(!!c.skjold)).catch(() => setOn(false)); }, []);
  if (!on || me.skjold || !me.id) return null;
  const link = async () => {
    setBusy(true);
    try {
      // Hemmeligheten blir i appen. Serveren får bare hashen, og kobler først når appen viser hemmeligheten.
      const { verifier, challenge } = nyInnlogging();
      const { state, start } = await api('/api/auth/skjold/link', { method: 'POST', body: JSON.stringify({ challenge }) });
      const j = await loggInnINettleser(base, { start, state, verifier });
      if (j.linked) { await loadMe(true); loadPeople(true); toast('Skjold-kontoen er koblet til'); }
      else toast('Koblingen feilet');
    } catch (e) { if (!e.avbrutt) toast(e.message); } finally { setBusy(false); }
  };
  return <Group title="Skjold">
    <Row label="Koble til Skjold-konto" desc="Bruk samme navn og profilbilde som i de andre Skjold-tjenestene, og logg inn med Skjold neste gang.">
      <button style={{ ...btn(), display: 'flex', alignItems: 'center', gap: 8 }} disabled={busy} onClick={link}><SkjoldRing size={16} />Koble til</button></Row>
  </Group>;
}

// Passord, tofaktor og enheter for den som er logget inn (vises under Min konto).
export function Security({ ctx }) {
  const { api, Row, Group, btn, field, mono, toast } = ctx;
  const [sec, setSec] = useState(null), [pw, setPw] = useState({ current: '', next: '' }), [setup, setSetup] = useState(null), [code, setCode] = useState('');
  const load = () => api('/api/security').then(setSec).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  if (!sec) return <div style={{ color: 'var(--muted)' }}>Henter …</div>;
  return <>
    <Group title="Passord">
      <Row label="Bytt passord" desc="Minst 8 tegn">
        <input type="password" placeholder="Nåværende" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} style={{ ...field, flex: '1 1 110px', minWidth: 0 }} />
        <input type="password" placeholder="Nytt" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} style={{ ...field, flex: '1 1 110px', minWidth: 0 }} />
        <button style={btn()} onClick={() => api('/api/security/password', { method: 'POST', body: JSON.stringify(pw) }).then(() => { setPw({ current: '', next: '' }); toast('Passordet er byttet'); }).catch(e => toast(e.message))}>Lagre</button></Row>
    </Group>
    <Group title="Tofaktorautentisering">
      {sec.totp ? <Row label="Tofaktor er på" desc="Innlogging krever en kode fra autentiseringsappen">
        <input placeholder="Kode" value={code} onChange={e => setCode(e.target.value)} style={{ ...field, width: 100 }} />
        <button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => api('/api/security/totp/disable', { method: 'POST', body: JSON.stringify({ code }) }).then(() => { setCode(''); load(); toast('Tofaktor er slått av'); }).catch(e => toast(e.message))}>Slå av</button></Row>
      : !setup ? <Row label="Autentiseringsapp" desc="Bruk 1Password, Google Authenticator, Authy e.l."><button style={btn()} onClick={() => api('/api/security/totp/setup', { method: 'POST' }).then(setSetup)}>Sett opp</button></Row>
      : <div style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <div style={{ fontSize: 14, marginBottom: 8 }}>1. Legg til denne nøkkelen i appen (eller trykk lenken på telefonen):</div>
        <div style={{ ...mono, fontSize: 15, letterSpacing: 1, background: 'var(--s2)', padding: '8px 10px', borderRadius: 8, wordBreak: 'break-all' }}>{setup.secret.match(/.{1,4}/g).join(' ')}</div>
        <a href={setup.uri} style={{ fontSize: 13, color: 'var(--blue-fg)' }}>Åpne i autentiseringsapp</a>
        <div style={{ fontSize: 14, margin: '12px 0 8px' }}>2. Skriv inn koden appen viser:</div>
        <div style={{ display: 'flex', gap: 8 }}><input value={code} onChange={e => setCode(e.target.value)} placeholder="123456" style={{ ...field, width: 120, ...mono }} />
          <button style={btn('var(--text)', 'var(--bg)')} onClick={() => api('/api/security/totp/enable', { method: 'POST', body: JSON.stringify({ code }) }).then(() => { setSetup(null); setCode(''); load(); toast('Tofaktor er slått på'); }).catch(e => toast(e.message))}>Bekreft</button></div>
      </div>}
    </Group>
    <Group title="Aktive enheter">
      {sec.sessions.map(x => <Row key={x.id} label={<>{agentName(x.agent)}{x.current && <span style={{ fontSize: 11, marginLeft: 8, padding: '1px 6px', borderRadius: 4, background: 'var(--green-bg)', color: 'var(--green-fg)' }}>Denne enheten</span>}</>} desc={`Logget inn ${fmt(x.created)} · sist aktiv ${fmt(x.seen)}`} />)}
      <Row label="Logg ut fra alle andre enheter" desc="Du blir logget ut overalt bortsett fra her"><button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => api('/api/security/logout-others', { method: 'POST' }).then(r => { toast(`Logget ut fra ${r.count} enheter`); load(); })}>Logg ut</button></Row>
    </Group>
  </>;
}

// Innlogging med egen OIDC-tjeneste (bare administrator).
function SsoSettings({ ctx }) {
  const { Row, Group, btn, field, mono } = ctx;
  return <>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 18, lineHeight: 1.5 }}>Er serveren koblet til Skjold Cloud, logger medlemmene inn med Skjold (se Skjold Cloud). Her kan du i tillegg sette opp en egen innloggingstjeneste.</div>
    <Group title="Single sign-on (OIDC)">
      <div style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px', lineHeight: 1.5 }}>Fungerer med Authentik, Keycloak, Google m.fl. Opprett en OAuth2/OpenID-klient med redirect-adressen <code>{ctx.base}/api/sso/callback</code>.</div>
      {[['oidc_name', 'Navn på knappen', 'Authentik'], ['oidc_issuer', 'Issuer-adresse', 'https://auth.eksempel.no/application/o/skjold-notat/'], ['oidc_client_id', 'Client ID', ''], ['oidc_client_secret', 'Client secret', ctx.s?.oidc_client_secret_set ? '••••••••  (lagret)' : ''], ['public_url', 'Offentlig adresse til Skjold Notat', ctx.base]].map(([k, l, ph]) =>
        <Row key={k} label={l}><input type={k.includes('secret') ? 'password' : 'text'} value={ctx.v(k)} placeholder={ph} onChange={e => ctx.set(k, e.target.value)} style={{ ...field, ...(k === 'oidc_name' ? {} : mono), maxWidth: 280 }} /></Row>)}
      <Row label="Lag konto automatisk ved første innlogging" desc="Av: bare personer som allerede er lagt til kan logge inn med SSO"><ctx.Toggle on={ctx.v('oidc_auto_create') === 'true'} onChange={x => ctx.set('oidc_auto_create', String(x))} /></Row>
      {ctx.dirty(['oidc_', 'public_url']) && <button style={btn('var(--text)', 'var(--bg)')} onClick={() => ctx.save(['oidc_', 'public_url'])}>Lagre</button>}
    </Group>
  </>;
}

function People({ ctx }) {
  const { api, Row, Group, btn, field, toast, admin, v, set, save, dirty } = ctx;
  const [users, setUsers] = useState(null), [f, setF] = useState({ email: '', password: '', role: 'member' });
  const load = () => api('/api/users').then(setUsers).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  const ROLE = { admin: 'Administrator', member: 'Medlem', guest: 'Gjest' };
  const roleSelect = (value, onChange) => <select value={value} onChange={e => onChange(e.target.value)} style={{ ...field, width: 'auto' }}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  const signup = v('allow_signup') === 'true' ? 'open' : v('allow_guests') === 'true' ? 'guests' : 'closed';
  return <>
    <Group title="Medlemmer">
      {!users ? <div style={{ color: 'var(--muted)' }}>Henter …</div> : users.map(u => <Row key={u.id} label={<span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}><Avatar src={u.picture} name={u.name} email={u.email} size={30} bg="var(--s1)" ring={!!u.skjold} /><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.name || u.email}{u.me && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> (deg)</span>}</span></span>} desc={`${u.name ? u.email + ' · ' : ''}${ROLE[u.role]}${u.skjold ? ' · Skjold' : ''}${u.totp_enabled ? ' · tofaktor' : ''} · sist aktiv ${fmt(u.last_seen)}`}>
        {admin && !u.me && <>
          {roleSelect(u.role, role => api(`/api/users/${u.id}`, { method: 'POST', body: JSON.stringify({ role }) }).then(load).catch(e => toast(e.message)))}
          <button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => confirm(`Fjerne ${u.email}? Kontoen og sidene deres slettes.`) && api(`/api/users/${u.id}`, { method: 'POST', body: JSON.stringify({ remove: true }) }).then(load)}>Fjern</button></>}
      </Row>)}
    </Group>
    {admin && <Group title="Inviter">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <input placeholder="E-post" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} style={{ ...field, width: 200 }} />
        <input type="password" placeholder="Startpassord" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} style={{ ...field, width: 150 }} />
        {roleSelect(f.role, role => setF({ ...f, role }))}
        <button style={btn('var(--text)', 'var(--bg)')} onClick={() => api('/api/users', { method: 'POST', body: JSON.stringify(f) }).then(() => { setF({ email: '', password: '', role: 'member' }); load(); toast('Lagt til · del e-post og passord med personen'); }).catch(e => toast(e.message))}>Legg til</button>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>Del e-post og startpassord med personen. Er serveren koblet til Skjold Cloud, får medlemmene der konto av seg selv og logger inn med Skjold.</div>
    </Group>}
    {admin && <Group title="Registrering">
      <Row label="Hvem kan lage konto selv" desc="Gjester kan ikke endre serverinnstillinger. ALLOW_SIGNUP=true i server/.env åpner for alle uansett.">
        <select value={signup} onChange={e => { const x = e.target.value; set('allow_signup', String(x === 'open')); set('allow_guests', String(x === 'guests')); }} style={{ ...field, width: 'auto' }}>
          <option value="closed">Ingen (bare invitasjon)</option><option value="guests">Alle, som gjest</option><option value="open">Alle, som medlem</option></select></Row>
      {dirty(['allow_guests', 'allow_signup']) && <button style={btn('var(--text)', 'var(--bg)')} onClick={() => save(['allow_guests', 'allow_signup'])}>Lagre</button>}
    </Group>}
  </>;
}

const ACCESS_NAME = { public: 'alle med lenken', password: 'passord', skjold: 'Skjold-brukere' };
function Published({ ctx }) {
  const { api, Row, Group, btn, toast, base, data } = ctx;
  const [list, setList] = useState(null);
  const load = () => api('/api/publish').then(setList).catch(e => toast(e.message));
  const post = (path, body, msg) => api(path, { method: 'POST', body: JSON.stringify(body) }).then(() => { load(); toast(msg); }).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  return <>
    <Group title="Domene">
      <Row label="Offentlig adresse" desc="Publiserte sider ligger under denne adressen. Er Notat koblet til Skjold Cloud, brukes Skjold-adressen. Ellers kan du sette DOMAIN i server/.env for eget domene med HTTPS."><code style={{ fontSize: 13 }}>{ctx.s?.public_base || base}/p/…</code></Row>
    </Group>
    <Group title="Publiserte sider">
      {!list ? <div style={{ color: 'var(--muted)' }}>Henter …</div> : !list.length ? <div style={{ color: 'var(--muted)', fontSize: 14, padding: '8px 0' }}>Ingen publiserte sider. Åpne en side og velg Del og publiser.</div>
        : list.map(p => <Row key={p.slug} label={data.pages[p.page_id]?.title || p.title || 'Uten tittel'} desc={[`/p/${p.slug}`, ACCESS_NAME[p.access] || ACCESS_NAME.public, p.subpages && 'med undersider', p.indexable && 'indekseres',
          p.mode === 'manual' ? `manuell${p.snapshot_at ? ', publisert ' + fmt(p.snapshot_at) : ''}` : 'oppdateres automatisk', p.expires && 'utløper ' + fmt(p.expires), `${p.views} visninger (28 d)`].filter(Boolean).join(' · ')}>
          <button style={btn()} onClick={() => { navigator.clipboard?.writeText(p.url || `${base}/p/${p.slug}`); toast('Lenke kopiert'); }}>Kopier</button>
          {p.mode === 'manual' && <button style={btn()} onClick={() => post('/api/publish/refresh', { pageId: p.page_id }, 'Endringene er publisert')}>Publiser endringer</button>}
          <button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => post('/api/unpublish', { slug: p.slug }, 'Publiseringen er stoppet')}>Stopp publisering</button></Row>)}
    </Group>
  </>;
}

function Webhooks({ ctx }) {
  const { api, Row, Group, btn, field, toast, Toggle, mono } = ctx;
  const [list, setList] = useState(null), [url, setUrl] = useState(''), [secret, setSecret] = useState('');
  const load = () => api('/api/webhooks').then(setList).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  const call = b => api('/api/webhooks', { method: 'POST', body: JSON.stringify(b) });
  return <Group title="Webhooks">
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 8 }}>Skjold Notat sender en POST med <code>page.created</code>, <code>page.updated</code> og <code>page.deleted</code> når sidene dine endres. Signatur i <code>X-Marg-Signature</code> (HMAC-SHA256).</div>
    {(list || []).map(h => <Row key={h.id} label={<span style={{ ...mono, fontSize: 13 }}>{h.url}</span>} desc={'Lagt til ' + fmt(h.created_at)}>
      <Toggle on={h.enabled} onChange={x => call({ id: h.id, enabled: x }).then(load)} />
      <button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => call({ id: h.id, remove: true }).then(load)}>Fjern</button></Row>)}
    <div style={{ display: 'flex', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" style={{ ...field, flex: 1, ...mono }} />
      <button style={btn('var(--text)', 'var(--bg)')} onClick={() => call({ url }).then(r => { setUrl(''); setSecret(r.secret); load(); }).catch(e => toast(e.message))}>Legg til</button></div>
    {secret && <div style={{ fontSize: 13.5, background: 'var(--yellow-bg)', color: 'var(--yellow-fg)', padding: 10, borderRadius: 8 }}>Signeringsnøkkel (vises én gang): <code style={{ wordBreak: 'break-all' }}>{secret}</code></div>}
  </Group>;
}

function Mcp({ ctx }) {
  const { api, Row, Group, btn, field, toast, base, mono } = ctx;
  const [list, setList] = useState(null), [name, setName] = useState('Claude'), [token, setToken] = useState('');
  const load = () => api('/api/tokens').then(setList).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  const cfg = JSON.stringify({ mcpServers: { 'skjold-notat': { type: 'http', url: `${base}/api/mcp`, headers: { Authorization: `Bearer ${token || '<nøkkel>'}` } } } }, null, 2);
  return <>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.5 }}>Koble Claude, Cursor eller andre MCP-klienter til notatene dine. Verktøy: søk i sider, les side, lag side og legg til tekst.</div>
    <Group title="API-nøkler">
      {(list || []).map(t => <Row key={t.id} label={t.name} desc={`Laget ${fmt(t.created_at)} · sist brukt ${fmt(t.last_used)}`}><button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => api('/api/tokens', { method: 'POST', body: JSON.stringify({ removeId: t.id }) }).then(load)}>Slett</button></Row>)}
      <div style={{ display: 'flex', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Navn" style={{ ...field, flex: 1 }} />
        <button style={btn('var(--text)', 'var(--bg)')} onClick={() => api('/api/tokens', { method: 'POST', body: JSON.stringify({ name }) }).then(r => { setToken(r.token); load(); })}>Lag nøkkel</button></div>
      {token && <div style={{ fontSize: 13.5, background: 'var(--yellow-bg)', color: 'var(--yellow-fg)', padding: 10, borderRadius: 8 }}>Kopier nøkkelen nå, den vises bare én gang: <code style={{ wordBreak: 'break-all' }}>{token}</code></div>}
    </Group>
    <Group title="Oppsett">
      <pre style={{ ...mono, fontSize: 12.5, background: 'var(--s2)', padding: 12, borderRadius: 8, overflow: 'auto' }}>{cfg}</pre>
      <button style={btn()} onClick={() => { navigator.clipboard?.writeText(cfg); toast('Kopiert'); }}>Kopier oppsett</button>
    </Group>
  </>;
}

function NotionApi({ ctx }) {
  const { Row, Group, btn, field, toast, onImport, sync, api } = ctx;
  const [token, setToken] = useState(''), [busy, setBusy] = useState(false);
  if (!sync.auth.token) return null;
  return <Group title="Notion API">
    <Row label="Integrasjonsnøkkel" desc={<>Lag en intern integrasjon på notion.so/my-integrations, og del sidene med den (··· → Tilkoblinger). Bilder lagres på serveren din.</>}>
      <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="ntn_… / secret_…" style={{ ...field, width: 180 }} />
      <button style={btn()} disabled={busy || !token} onClick={async () => { setBusy(true); try { const r = await api('/api/import/notion', { method: 'POST', body: JSON.stringify({ token }) }); onImport(r, 'Importert fra Notion API'); setToken(''); } catch (e) { toast(e.message); } setBusy(false); }}>{busy ? 'Henter …' : 'Importer'}</button></Row>
  </Group>;
}

function ImportExport({ ctx }) {
  const { Row, Group, btn, toast, data, onImport, setData } = ctx;
  const [busy, setBusy] = useState('');
  const run = async (label, f) => { setBusy(label); try { await f(); } catch (e) { toast(e.message); } setBusy(''); };
  const pickMany = (opts = {}) => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; Object.assign(i, opts); if (opts.dir) i.webkitdirectory = true; i.onchange = () => ok([...i.files]); i.click(); });
  const live = Object.entries(data.pages).filter(([, p]) => !p.trashed && !p.db);
  return <>
    <NotionApi ctx={ctx} />
    <Group title="Importer">
      <Row label="Notion" desc="Eksporter fra Notion som «Markdown & CSV» (ZIP) og velg filen her"><button style={btn()} disabled={!!busy} onClick={() => run('notion', async () => { const f = await pickFile('.zip'); if (!f) return; const files = await filesFromZip(f); if (!files.length) throw new Error('Fant ingen Markdown-filer i ZIP-filen'); const r = importMarkdownFiles(files, { stripNotionIds: true }); onImport(r, 'Importert fra Notion'); })}>{busy === 'notion' ? 'Importerer …' : 'Importer ZIP'}</button></Row>
      <Row label="Obsidian-hvelv" desc="Velg mappen med .md-filer. Mapper blir sider med undersider"><button style={btn()} disabled={!!busy} onClick={() => run('obs', async () => { const fs = (await pickMany({ dir: true })).filter(f => /\.md$/i.test(f.name)); if (!fs.length) return; const files = await Promise.all(fs.map(async f => ({ path: f.webkitRelativePath || f.name, text: await f.text() }))); onImport(importMarkdownFiles(files), 'Importert fra Obsidian'); })}>{busy === 'obs' ? 'Importerer …' : 'Velg mappe'}</button></Row>
      <Row label="Markdown-filer" desc=".md eller .txt"><button style={btn()} onClick={() => run('md', async () => { const fs = await pickMany({ accept: '.md,.markdown,.txt' }); if (!fs.length) return; const files = await Promise.all(fs.map(async f => ({ path: f.name.replace(/\.txt$/, '.md'), text: await f.text() }))); onImport(importMarkdownFiles(files), 'Importert'); })}>Velg filer</button></Row>
      <Row label="Skjold Notat JSON" desc="Gjenopprett en JSON-eksport (erstatter sidene på denne enheten)"><button style={btn()} onClick={() => run('json', async () => { const f = await pickFile('.json'); if (!f) return; const j = JSON.parse(await f.text()); if (!j.pages) throw new Error('Ugyldig fil'); if (confirm('Erstatte alle sider med innholdet i filen?')) { setData(d => ({ ...d, ...j, server: d.server })); toast('Importert'); } })}>Velg fil</button></Row>
    </Group>
    <Group title="Eksporter">
      <Row label="Markdown (ZIP)" desc={`${live.length} sider, med mapper for undersider`}><button style={btn()} onClick={() => {
        const pathOf = id => { const p = data.pages[id], name = (p.title || 'Uten tittel').replace(/[\\/:*?"<>|]/g, '-'); return p.parent && data.pages[p.parent] ? pathOf(p.parent) + '/' + name : name; };
        download(makeZip(live.map(([id, p]) => [pathOf(id) + '.md', pageToMd(p, data.pages)])), 'skjold-notat-eksport.zip'); }}>Last ned</button></Row>
      <Row label="JSON" desc="Alt innhold, for sikkerhetskopi eller flytting"><button style={btn()} onClick={() => { const { server, ...rest } = data; download(new Blob([JSON.stringify(rest, null, 2)], { type: 'application/json' }), 'skjold-notat.json'); }}>Last ned</button></Row>
      <Row label="PDF" desc="Alle sider i ett dokument via utskriftsdialogen"><button style={btn()} onClick={() => printPages(live.map(([, p]) => p), fileUrl, data.pages) || toast('Tillat popup-vinduer for å skrive ut')}>Skriv ut / lagre som PDF</button></Row>
    </Group>
  </>;
}

function Emojis({ ctx }) {
  const { Row, Group, btn, field, toast, data, setData } = ctx;
  const [name, setName] = useState('');
  const list = data.customEmoji || [];
  return <Group title="Egne emoji">
    {list.map(e => <Row key={e.url} label={<span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><img src={fileUrl(e.url)} alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} />:{e.name}:</span>}>
      <button style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={() => setData(d => ({ ...d, customEmoji: list.filter(x => x !== e) }))}>Fjern</button></Row>)}
    <div style={{ display: 'flex', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <input value={name} onChange={e => setName(e.target.value.replace(/[^\wæøå-]/gi, ''))} placeholder="navn" style={{ ...field, flex: 1 }} />
      <button style={btn('var(--text)', 'var(--bg)')} onClick={async () => { if (!name) return toast('Gi emojien et navn først'); const f = await pickFile('image/*'); if (!f) return; try { const r = await uploadFile(f, 256); setData(d => ({ ...d, customEmoji: [...(d.customEmoji || []), { name, url: r.url }] })); setName(''); } catch (e) { toast(e.message); } }}>Last opp bilde</button></div>
    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Egne emoji vises under «Egne» i ikonvelgeren.</div>
  </Group>;
}

export function Offline({ ctx }) {
  const { Row, Group, btn, toast, data, setData, sync, api } = ctx;
  const size = (() => { try { return Object.keys(localStorage).reduce((a, k) => a + (localStorage.getItem(k) || '').length, 0); } catch { return 0; } })();
  const n = Object.keys(data.pages).length;
  return <Group title="Offline">
    <Row label="Alle sider er tilgjengelige offline" desc={`${n} sider lagres på denne enheten (${(size / 1024).toFixed(0)} kB). Endringer du gjør uten nett synkes når du er tilbake.`} />
    <Row label="Synkstatus" desc={sync.auth.token ? sync.status : 'Ikke logget inn – bare lokalt'} />
    {sync.auth.token && <Row label="Hent alt på nytt fra serveren" desc="Erstatter den lokale kopien med serverens versjon"><button style={btn()} onClick={() => confirm('Erstatte den lokale kopien med serverens?') && api('/api/workspace').then(w => { if (w.data) { setData(d => ({ ...w.data, server: d.server })); toast('Hentet fra serveren'); } })}>Hent</button></Row>}
  </Group>;
}

// Transkripsjon av møtenotater (vises på siden Skjold Notat AI).
export function Whisper({ ctx, ownSave = true }) {
  const { Row, Group, Select, v, set, save, dirty, btn, field, mono } = ctx;
  return <>
    <Group title="Møtenotater (transkripsjon)">
      <Row label="Whisper-adresse" desc={<>Start med <code>docker compose --profile whisper up -d</code> og bruk <code>http://whisper:9000</code>, eller pek til en annen whisper-tjeneste.</>}><input value={v('whisper_url')} placeholder="http://whisper:9000" onChange={e => set('whisper_url', e.target.value)} style={{ ...field, ...mono, maxWidth: 260 }} /></Row>
      <Row label="Språk"><Select value={v('whisper_lang')} onChange={x => set('whisper_lang', x)} options={[['no', 'Norsk'], ['auto', 'Automatisk'], ['en', 'English']]} /></Row>
    </Group>
    {ownSave && dirty(['whisper_']) && <button style={{ ...btn('var(--text)', 'var(--bg)'), marginBottom: 22 }} onClick={() => save(['whisper_'])}>Lagre</button>}
  </>;
}

// «Skjold Kalender» under E-post og kalender: synk med Kalender i Skjoldlab (server/kalender.js).
// To nøkler: én laget her (Kalender leser datoene i databasene), og én laget i Skjold Kalender (Notat leser og lager hendelser der).
// Nøkkelen fra Kalender lagres kryptert på serveren og vises aldri igjen.
export function SkjoldKalender({ ctx }) {
  const { api, Row, Group, btn, field, mono, toast } = ctx;
  const [st, setSt] = useState(null), [url, setUrl] = useState(''), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [mine, setMine] = useState('');
  const load = () => api('/api/kalender/kobling').then(r => { setSt(r); if (r.url) setUrl(r.url); }).catch(e => setSt({ connected: false, error: e.message }));
  useEffect(() => { load(); }, []);
  const connect = async () => {
    setBusy(true);
    try { const r = await api('/api/kalender/kobling', { method: 'POST', body: JSON.stringify({ url, token: key }) }); setSt(r); setKey(''); toast('Skjold Kalender er koblet til'); }
    catch (e) { toast(e.message); }
    setBusy(false);
  };
  const disconnect = async () => { if (!confirm('Koble fra Skjold Kalender?')) return; await api('/api/kalender/kobling', { method: 'POST', body: JSON.stringify({ remove: true }) }).catch(() => {}); setUrl(''); load(); };
  const newKey = async () => {
    if (mine === '' && !confirm('Lage en ny nøkkel for Skjold Kalender? En eldre nøkkel slutter å virke.')) return;
    try { const r = await api('/api/kalender/nokkel', { method: 'POST', body: '{}' }); setMine(r.token); } catch (e) { toast(e.message); }
  };
  if (!st) return null;
  return <Group title="Skjold Kalender">
    <div style={{ fontSize: 13.5, color: 'var(--muted)', margin: '4px 0 10px', lineHeight: 1.5 }}>Synk med Kalender i Skjoldlab. Datoene i databasene dine vises som kalenderen «Notat» i Skjold Kalender, og endrer du tittel eller dato der, endres raden her. Hendelsene fra Skjold Kalender vises under Kalender i Notat, der du også kan lage og endre dem.</div>
    <Row label="1. Nøkkel for Skjold Kalender" desc="Lim den inn i Skjold Kalender → Kalendere → + Skjold Notat, sammen med adressen til denne serveren. Nøkkelen gir bare tilgang til datoene i databasene.">
      <button style={btn()} onClick={newKey}>Lag nøkkel</button></Row>
    {mine && <div style={{ ...mono, fontSize: 12.5, padding: 10, borderRadius: 8, background: 'var(--s2)', wordBreak: 'break-all', margin: '0 0 10px' }}>{mine}<div style={{ fontFamily: 'inherit', color: 'var(--muted)', marginTop: 6 }}>Kopier nøkkelen nå. Den vises ikke igjen.</div></div>}
    {st.connected ? <Row label="2. Koblet til Skjoldlab" desc={<>{st.url}{st.error ? <span style={{ color: 'var(--red-fg)', display: 'block' }}>ⓘ {st.error}</span> : null}</>}>
      <button style={btn()} onClick={disconnect}>Koble fra</button></Row>
      : <>
        <Row label="2. Adressen til Skjoldlab" desc="For eksempel https://lab.eksempel.no. Adresser på lokalnettet må en administrator legge inn første gang."><input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://lab.eksempel.no" autoComplete="off" spellCheck={false} style={{ ...field, ...mono, maxWidth: 260 }} /></Row>
        <Row label="Nøkkel fra Skjold Kalender" desc="Lag den i Skjold Kalender → Kalendere → + Skjold Notat → «Lag nøkkel for Skjold Notat»."><input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="fh_…" autoComplete="off" style={{ ...field, ...mono, maxWidth: 260 }} /></Row>
        <button disabled={busy || !url || !key} style={{ ...btn('var(--text)', 'var(--bg)'), marginTop: 6 }} onClick={connect}>{busy ? 'Kobler til …' : 'Koble til'}</button>
      </>}
  </Group>;
}

// «Google Kalender» under E-post og kalender: Google Kalender fra Skjold-kontoen (server/google.js). Krever at Notat er koblet
// til Skjold Cloud og at kontoen har Skjold. Første gang åpnes samtykkesiden i Skjold Cloud; siden spør serveren til koblingen
// er i bruk. Tokenet blir på serveren.
export function GoogleKonto({ ctx }) {
  const { api, Row, Group, btn, toast } = ctx;
  const [st, setSt] = useState(null), [busy, setBusy] = useState(false);
  const load = () => api('/api/google/konto').then(setSt).catch(() => setSt(null));
  useEffect(() => { load(); }, []);
  if (!st) return null;
  const use = async () => {
    setBusy(true);
    try {
      const r = await api('/api/google/konto', { method: 'POST', body: JSON.stringify({ app: isCapacitor() }) });
      if (!r.consent) { setSt(r); toast('Notat bruker nå Google Kalender fra Skjold-kontoen'); return; }
      const vindu = await openLoginWindow(r.url);
      let lukket = false; vindu.lukket.then(() => { lukket = true; });
      for (let i = 0; i < 300; i++) {
        await new Promise(ok => setTimeout(ok, 2000));
        const s = await api('/api/google/konto').catch(() => null);
        if (s?.connected) { setSt(s); vindu.lukk(); toast('Notat bruker nå Google Kalender fra Skjold-kontoen'); return; }
        if (lukket) { if (s) setSt(s); return; }
      }
      vindu.lukk(); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const stop = async () => {
    if (!confirm('Slutte å bruke Google Kalender fra Skjold-kontoen i Notat? Koblingen på Skjold-kontoen styrer du i Skjold Cloud.')) return;
    try { setSt(await api('/api/google/konto', { method: 'POST', body: JSON.stringify({ remove: true }) })); } catch (e) { toast(e.message); }
  };
  const knapp = <button style={btn(st.connected ? undefined : 'var(--text)', st.connected ? undefined : 'var(--bg)')} disabled={busy || !st.available} onClick={use}>{busy ? 'Venter på Skjold Cloud …' : 'Bruk Google Kalender fra Skjold-kontoen'}</button>;
  return <Group title="Google Kalender">
    <div style={{ fontSize: 13.5, color: 'var(--muted)', margin: '4px 0 10px', lineHeight: 1.5 }}>Koblet én gang på Skjold-kontoen, brukt i alle Skjold-tjenestene du velger. Hendelsene i hovedkalenderen din vises under Kalender i Notat, der du også kan lage og endre dem. Første gang bekrefter du i Skjold Cloud.</div>
    {st.connected ? <Row label="I bruk" desc={st.email || 'Google Kalender fra Skjold-kontoen'}><button style={btn()} onClick={stop}>Slutt å bruke</button></Row>
      : <Row label="Fra Skjold-kontoen" desc={<>{st.reason || 'Ikke i bruk ennå.'}{st.error ? <span style={{ color: 'var(--red-fg)', display: 'block' }}>ⓘ {st.error}</span> : null}</>}>{knapp}</Row>}
  </Group>;
}

export function moreSections(ctx) {
  const { Row, Group, Toggle, Select, prefs, setPref, guardLogin, guard, v, set, save, dirty, btn, field, mono, data, setData, toast } = ctx;
  const notAdmin = <div style={{ color: 'var(--muted)', fontSize: 14, lineHeight: 1.5 }}>Administratoren legger inn kalenderne for serveren.</div>;
  return [
    { id: 'varsler', words: 'varsel påminnelse skrivebord push', render: () => <Group title="Varsler">
      <Row label="Skrivebordsvarsler" desc="Vis et systemvarsel for nye hendelser i innboksen"><Toggle on={prefs.notifyDesktop} onChange={async x => { if (x && 'Notification' in window && Notification.permission !== 'granted') { const p = await Notification.requestPermission(); if (p !== 'granted') return toast('Varsler er blokkert i nettleseren'); } setPref('notifyDesktop', x); }} /></Row>
      <Row label="Kommentarer og omtaler" desc="Når noen kommenterer på sidene dine"><Toggle on={prefs.mentions} onChange={x => setPref('mentions', x)} /></Row>
      <Row label="Påminnelser" desc="Datoer i databaser som er i dag"><Toggle on={prefs.reminders} onChange={x => setPref('reminders', x)} /></Row>
      <Row label="Test varsel"><button style={btn()} onClick={() => { if ('Notification' in window && Notification.permission === 'granted') new Notification('Skjold Notat', { body: 'Varsler fungerer.' }); else toast('Slå på skrivebordsvarsler først'); }}>Send test</button></Row>
    </Group> },
    { id: 'epost', words: 'kalender ics ical google outlook abonnement skjold skjoldlab synk', render: () => guardLogin(!ctx.s ? <div style={{ color: 'var(--muted)' }}>Henter …</div> : <><GoogleKonto ctx={ctx} /><SkjoldKalender ctx={ctx} />{!ctx.admin ? notAdmin : <Group title="Kalenderabonnement">
      <div style={{ fontSize: 13.5, color: 'var(--muted)', margin: '4px 0 10px', lineHeight: 1.5 }}>Lim inn ICS-adresser, én per linje. For eksempel «hemmelig adresse i iCal-format» fra Google Kalender eller en publisert Outlook-kalender. Hendelsene vises i Kalender.</div>
      <textarea value={v('ical_urls')} onChange={e => set('ical_urls', e.target.value)} rows={4} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" style={{ ...field, height: 'auto', padding: 10, ...mono, fontSize: 13 }} />
      {dirty(['ical_urls']) && <button style={{ ...btn('var(--text)', 'var(--bg)'), marginTop: 10 }} onClick={() => save(['ical_urls'])}>Lagre</button>}
    </Group>}</>) },
    { id: 'sidestolpe', words: 'sidestolpe vis skjul sorter', render: () => <>
      <Group title="Vis">{[['sbHome', 'Hjem'], ['sbInbox', 'Innboks'], ['sbCal', 'Kalender'], ['sbFav', 'Favoritter'], ['sbRecent', 'Nylige']].map(([k, l]) => <Row key={k} label={l}><Toggle on={prefs[k]} onChange={x => setPref(k, x)} /></Row>)}</Group>
      <Group title="Rekkefølge"><Row label="Sorter sider"><Select value={prefs.sort} onChange={x => setPref('sort', x)} options={[['manual', 'Manuelt'], ['alpha', 'Alfabetisk'], ['edited', 'Sist redigert']]} /></Row></Group>
    </> },
    { id: 'generelt', words: 'navn arbeidsområde språk emoji egne last opp', render: () => <>
      <Group title="Arbeidsområde">
        <Row label="Navn" desc="Vises øverst i sidestolpen"><input value={data.workspaceName ?? 'Skjold Notat'} onChange={e => setData(d => ({ ...d, workspaceName: e.target.value }))} style={{ ...field, maxWidth: 260 }} /></Row>
        <Row label="Språk" desc="Skjold Notat er på norsk (bokmål)"><span style={{ color: 'var(--muted)', fontSize: 14 }}>Norsk</span></Row>
      </Group>
      <Emojis ctx={ctx} />
    </> },
    { id: 'personer', words: 'medlemmer gjester roller inviter brukere registrering administrator', render: () => guard(<People ctx={ctx} />) },
    { id: 'sikkerhet', words: 'sso oidc authentik keycloak innlogging', render: () => guard(<SsoSettings ctx={ctx} />) },
    { id: 'skjold', words: 'skjold cloud kobling nøkkel skk tunnel adresse logg inn medlemmer', render: () => guard(<SkjoldCloud ctx={ctx} />) },
    { id: 'domener', words: 'domene publiser publisering nettside offentlig side lenke stopp', render: () => guardLogin(<Published ctx={ctx} />) },
    { id: 'import', words: 'notion obsidian markdown json pdf eksport import zip', render: () => <ImportExport ctx={ctx} /> },
    { id: 'tilk', words: 'webhook integrasjon mcp claude cursor api nøkkel token', render: () => guardLogin(<><Mcp ctx={ctx} /><Webhooks ctx={ctx} /></>) }
  ];
}
