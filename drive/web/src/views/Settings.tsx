import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Me, type User } from '../api';
import { bytes, full, when } from '../format';
import { Icon } from '../components/icons';
import { Avatar, Modal, toast } from '../components/ui';
import { useDrive } from '../ctx';
import { GodkjennKort } from './Godkjenn';
import { KontorKort } from './KontorInnstillinger';
import { ConnectDiskDialog, useDisks } from './Disk';
import { navigate } from '../router';
import { SmbAdminKort, SmbKort } from './SmbImport';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });

export function Settings({ me, onChange }: { me: Me; onChange: () => void }) {
  return (
    <main class="innhold innstillinger">
      <h1 class="sidetittel">Innstillinger</h1>
      <Profile me={me} onChange={onChange} />
      <Godkjenn me={me} />
      <DisksCard />
      <SmbSettings />
      <AppPasswords me={me} />
      <Theme onChange={onChange} />
    </main>
  );
}

/** Administrasjon: Skjold Cloud, brukere og skanning av /filer. */
export function Admin({ me }: { me: Me }) {
  const scan = () => void api.post<{ added?: number; updated?: number; removed?: number }>('/api/admin/scan').then(() => toast('Skanningen er ferdig')).catch(fail);
  return (
    <main class="innhold innstillinger">
      <h1 class="sidetittel">Administrasjon</h1>
      <CloudCard />
      <KontorKort />
      <AppsCard />
      <SmbAdminKort />
      <Users me={me} />
      <Card icon="refresh" title="Filene på disken">
        <p class="dempet">Endringer gjort rett i fil-mappa (f.eks. over SMB) oppdages av seg selv. Skann nå hvis du har flyttet mye.</p>
        <button class="knapp" onClick={scan}>Skann nå</button>
      </Card>
    </main>
  );
}

/** Eksterne disker: «Koble til en disk» (TrueNAS eller en annen maskin med Skjold Drive Lager). */
function DisksCard() {
  const { enabled, disks, reload } = useDisks();
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  return (
    <Card icon="disk" title="Disker">
      <p class="dempet">
        Koble en disk på din egen maskin (f.eks. TrueNAS) til Drive. Filene blir på disken og teller ikke i kvoten.
        {disks.length ? ` Du har ${disks.length} ${disks.length === 1 ? 'disk' : 'disker'}: ${disks.map((d) => d.name).join(', ')}.` : ''}
      </p>
      <div class="knapperad">
        <button class="knapp" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> Koble til en disk</button>
        {disks.length > 0 && <button class="knapp kontur" onClick={() => navigate('/lagring')}>Se diskene</button>}
      </div>
      {open && <ConnectDiskDialog onClose={() => { setOpen(false); reload(); }} />}
    </Card>
  );
}

function SmbSettings() {
  const { importerSmb } = useDrive();
  return <SmbKort onImport={(d) => importerSmb(d)} />;
}

function Godkjenn({ me }: { me: Me }) {
  const { godkjenn, oppdaterGodkjenn } = useDrive();
  return <GodkjennKort data={godkjenn} oppdater={oppdaterGodkjenn} skjold={me.skjold} />;
}

function Theme({ onChange }: { onChange: () => void }) {
  const cur = document.documentElement.dataset.theme ?? 'system';
  const set = (t: string) => {
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try {
      if (t === 'system') localStorage.removeItem('drive-tema');
      else localStorage.setItem('drive-tema', t === 'light' ? 'lys' : 'mork');
    } catch {
      /* ingen lagring */
    }
    onChange();
  };
  return (
    <Card icon="sun" title="Utseende">
      <div class="segment tekst" role="group" aria-label="Tema">
        {[['system', 'Som systemet'], ['dark', 'Mørkt'], ['light', 'Lyst']].map(([k, l]) => (
          <button key={k} class={cur === k ? 'pa' : ''} aria-pressed={cur === k} onClick={() => set(k!)}>{l}</button>
        ))}
      </div>
    </Card>
  );
}

function Card({ icon, title, children, right }: { icon: string; title: string; children: preact.ComponentChildren; right?: preact.ComponentChildren }) {
  return (
    <section class="kort">
      <header><Icon name={icon} /><h2>{title}</h2>{right}</header>
      {children}
    </section>
  );
}

function Profile({ me, onChange }: { me: Me; onChange: () => void }) {
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email ?? '');
  const [pw, setPw] = useState('');
  const [cur, setCur] = useState('');
  const save = async () => {
    try {
      await api.patchUrl('/api/me', { name, email: email || undefined, ...(pw ? { password: pw, current_password: cur } : {}) });
      setPw('');
      setCur('');
      toast('Lagret');
      onChange();
    } catch (e) {
      fail(e);
    }
  };
  const link = async () => {
    try {
      const r = await api.post<{ url: string }>('/api/auth/skjold/link', { return_to: '/innstillinger' });
      location.assign(r.url);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Card icon="users" title="Profil">
      <div class="profil-topp">
        <Avatar name={me.name} url={me.avatar_url} ring={me.ring} px={64} />
        <div>
          <b>{me.name}</b>
          <div class="dempet mono">{me.username}{me.role === 'admin' ? ' · ADMIN' : ''}</div>
          <div class="dempet">
            {me.skjold ? (me.skjold_session ? 'Logget inn med Skjold' : 'Koblet til en Skjold-konto') : 'Ikke koblet til Skjold'}
          </div>
        </div>
        {!me.skjold && <button class="knapp skjold" onClick={() => void link()}><span class="skjold-prikk" /> Koble til Skjold-konto</button>}
      </div>
      <div class="skjema">
        <label class="felt"><span>Navn</span><input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        <label class="felt"><span>E-post</span><input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></label>
        {me.has_password && <label class="felt"><span>Nåværende passord</span><input type="password" value={cur} autoComplete="current-password" onInput={(e) => setCur((e.target as HTMLInputElement).value)} /></label>}
        <label class="felt"><span>{me.has_password ? 'Nytt passord' : 'Sett et passord'}</span><input type="password" value={pw} autoComplete="new-password" onInput={(e) => setPw((e.target as HTMLInputElement).value)} /></label>
      </div>
      <button class="knapp hoved" onClick={() => void save()}>Lagre</button>
    </Card>
  );
}

export function Usage() {
  const [u, setU] = useState<{ used_bytes: number; quota_bytes: number | null; by_type: Record<string, number>; trash_bytes: number; versions_bytes: number } | null>(null);
  useEffect(() => void api.get<typeof u>('/api/usage').then(setU), []);
  if (!u) return null;
  const names: Record<string, string> = { image: 'Bilder', video: 'Video', audio: 'Lyd', pdf: 'PDF', document: 'Dokumenter', archive: 'Arkiver', other: 'Annet' };
  const colors: Record<string, string> = { image: '#e0705a', video: '#b04a9a', audio: '#5fb3a1', pdf: '#f0c46a', document: '#7a8cff', archive: '#8b8b86', other: '#5a5a56' };
  const total = u.quota_bytes ?? Math.max(u.used_bytes, 1);
  return (
    <Card icon="storage" title="Lagring">
      <p class="stor-tall">{bytes(u.used_bytes)}<small class="dempet"> {u.quota_bytes ? `av ${bytes(u.quota_bytes)}` : 'brukt'}</small></p>
      <div class="stablet">
        {Object.entries(u.by_type).map(([k, v]) => <i key={k} title={`${names[k] ?? k}: ${bytes(v)}`} style={{ width: `${(v / total) * 100}%`, background: colors[k] ?? '#8b8b86' }} />)}
      </div>
      <ul class="forklaring">
        {Object.entries(u.by_type).map(([k, v]) => <li key={k}><i style={{ background: colors[k] ?? '#8b8b86' }} />{names[k] ?? k} <span class="mono dempet">{bytes(v)}</span></li>)}
        <li><i style={{ background: 'var(--linje)' }} />Papirkurv <span class="mono dempet">{bytes(u.trash_bytes)}</span></li>
        <li><i style={{ background: 'var(--linje)' }} />Eldre versjoner <span class="mono dempet">{bytes(u.versions_bytes)}</span></li>
      </ul>
    </Card>
  );
}

interface AppPw { id: string; name: string; created_at: number; last_used_at: number | null }

function AppPasswords({ me }: { me: Me }) {
  const [list, setList] = useState<AppPw[]>([]);
  const [name, setName] = useState('');
  const [made, setMade] = useState<{ password: string; name: string } | null>(null);
  const load = () => api.get<{ app_passwords: AppPw[] }>('/api/me/app-passwords').then((r) => setList(r.app_passwords));
  useEffect(() => void load(), []);
  const create = async () => {
    try {
      const r = await api.post<{ password: string; name: string }>('/api/me/app-passwords', { name: name || 'WebDAV' });
      setMade(r);
      setName('');
      void load();
    } catch (e) {
      fail(e);
    }
  };
  const dav = `${location.origin}/dav/`;
  return (
    <Card icon="key" title="App-passord og WebDAV">
      <p class="dempet">
        Med WebDAV kan Finder (Gå → Koble til tjener), Windows Utforsker (Tilordne nettverksstasjon) og Filer-appen på iPhone og iPad
        åpne Drive direkte. Logg inn med brukernavnet <b class="mono">{me.username}</b> og et app-passord.
      </p>
      <div class="adresse"><code class="mono">{dav}</code><button class="ikonknapp" onClick={() => void navigator.clipboard.writeText(dav).then(() => toast('Kopiert'))}><Icon name="copy" size={18} /></button></div>
      <ul class="delinger">
        {list.map((a) => (
          <li key={a.id}>
            <span class="lenke-ikon"><Icon name="key" size={18} /></span>
            <span class="hvem"><b>{a.name}</b><small class="dempet">laget {when(a.created_at)} · {a.last_used_at ? `sist brukt ${when(a.last_used_at)}` : 'ikke brukt ennå'}</small></span>
            <button class="ikonknapp" title="Slett" onClick={() => void api.del(`/api/me/app-passwords/${a.id}`).then(load).catch(fail)}><Icon name="trash" size={18} /></button>
          </li>
        ))}
      </ul>
      <div class="ny-lenke">
        <input placeholder="Navn, f.eks. «Mac på kontoret»" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <button class="knapp hoved" onClick={() => void create()}><Icon name="plus" size={18} /> Lag app-passord</button>
      </div>
      {made && (
        <Modal title="Nytt app-passord" onClose={() => setMade(null)} actions={<button class="knapp hoved" onClick={() => setMade(null)}>Ferdig</button>}>
          <p>Kopier passordet nå. Det vises bare denne ene gangen.</p>
          <div class="adresse stor"><code class="mono">{made.password}</code><button class="ikonknapp" onClick={() => void navigator.clipboard.writeText(made.password).then(() => toast('Kopiert'))}><Icon name="copy" size={18} /></button></div>
        </Modal>
      )}
    </Card>
  );
}

interface CloudStatus {
  state: string;
  paired: boolean;
  user_code?: string;
  verification_uri_complete?: string;
  account?: { email?: string; name?: string };
  last_sync_at?: string;
  auto: boolean;
  auto_state: string;
  message: string | null;
  env_key: boolean;
  key_saved: boolean;
  remote_url: string | null;
  remote_error: string | null;
  tunnel: string;
  oidc: boolean;
}

type AppAdresser = Record<'skriv' | 'notat', { adresser: string[]; fra: 'innstilling' | 'miljo' | 'standard' | 'ingen' }>;

/** Adressene til Skjold Skriv og Skjold Notat: for «Ny» i Drive og for snarveiene til dokumentene. */
function AppsCard() {
  const [s, setS] = useState<AppAdresser | null>(null);
  const [f, setF] = useState({ skriv: '', notat: '' });
  const vis = (r: AppAdresser) => {
    setS(r);
    setF({ skriv: r.skriv.fra === 'innstilling' ? r.skriv.adresser.join(', ') : '', notat: r.notat.fra === 'innstilling' ? r.notat.adresser.join(', ') : '' });
  };
  useEffect(() => void api.get<AppAdresser>('/api/admin/apper').then(vis).catch(() => undefined), []);
  if (!s) return null;
  const lagre = () => void api.put<AppAdresser>('/api/admin/apper', { skriv: f.skriv.trim() || null, notat: f.notat.trim() || null })
    .then((r) => { vis(r); toast('Adressene er lagret'); }).catch(fail);
  const rad = (k: 'skriv' | 'notat', navn: string) => (
    <label class="felt">
      <span>{navn}</span>
      <input inputMode="url" placeholder={s[k].fra === 'miljo' ? `${s[k].adresser.join(', ')} (fra miljøet)` : s[k].fra === 'standard' ? `${s[k].adresser.join(', ')} (standard)` : `https://${k}.eksempel.no`} value={f[k]}
        onInput={(e) => setF({ ...f, [k]: (e.target as HTMLInputElement).value })} />
    </label>
  );
  return (
    <Card icon="link" title="Skjold Skriv og Skjold Notat">
      <p class="dempet">
        Dokumenter fra Skriv og Notat vises i Drive som snarveier, og «Ny» kan lage dem. Står feltet tomt, brukes standardadressen ved siden av Drive (skriv.… og notat.…). Skriv en annen adresse bare hvis appene kjører et annet sted.
        Flere adresser (f.eks. hjemme og ute) skilles med komma. Bare snarveier til disse adressene godtas.
      </p>
      {rad('skriv', 'Skjold Skriv')}
      {rad('notat', 'Skjold Notat')}
      <div class="knapperad"><button class="knapp hoved" onClick={lagre}>Lagre</button></div>
    </Card>
  );
}

/** Skjold Cloud-kortet: status, koblingsnøkkel, kobling med kode, synk av brukere og frakobling. */
function CloudCard() {
  const [s, setS] = useState<CloudStatus | null>(null);
  const [key, setKey] = useState('');
  const load = () => api.get<CloudStatus>('/api/admin/cloud').then(setS).catch(() => undefined);
  useEffect(() => void load(), []);
  useEffect(() => {
    if (s?.state !== 'pending' && s?.auto_state !== 'pairing' && s?.auto_state !== 'waiting') return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [s?.state, s?.auto_state]);
  if (!s) return null;
  const dot = s.paired ? (s.tunnel === 'running' || !s.remote_url ? 'gronn' : 'gul') : s.auto_state === 'invalid_key' || s.auto_state === 'error' ? 'rod' : 'gra';
  return (
    <Card icon="cloud" title="Skjold Cloud" right={<span class={`status-prikk ${dot}`}>{s.paired ? 'Koblet' : s.state === 'pending' ? 'Venter' : 'Ikke koblet'}</span>}>
      {s.paired ? (
        <>
          <dl class="fakta">
            {s.account?.email && <><dt>Konto</dt><dd>{s.account.name ? `${s.account.name} · ` : ''}{s.account.email}</dd></>}
            <dt>Skjold-adresse</dt><dd>{s.remote_url ? <a href={s.remote_url} target="_blank" rel="noreferrer">{s.remote_url}</a> : s.remote_error ?? 'Ingen'}</dd>
            {s.remote_url && <><dt>Tunnel</dt><dd>{{ running: 'Kjører', restarting: 'Starter på nytt', missing: 'cloudflared mangler', off: 'Av' }[s.tunnel] ?? s.tunnel}</dd></>}
            <dt>Logg inn med Skjold</dt><dd>{s.oidc ? 'På' : 'Av'}</dd>
            <dt>Brukere synket</dt><dd>{s.last_sync_at ? full(Date.parse(s.last_sync_at)) : 'Ikke ennå'}</dd>
            <dt>Koblet med</dt><dd>{s.auto ? (s.env_key ? 'SKJOLD_CLOUD_KEY' : 'koblingsnøkkel') : 'kode'}</dd>
          </dl>
          <div class="knapperad">
            <button class="knapp" onClick={() => void api.post('/api/admin/cloud/sync').then((r: any) => { toast(`Synket: ${r.created} nye, ${r.updated} oppdatert`); void load(); }).catch(fail)}>Synk brukere nå</button>
            <button class="knapp fare" onClick={() => confirm('Koble serveren fra Skjold Cloud? «Logg inn med Skjold» og Skjold-adressen slutter å virke.') && void api.del<CloudStatus>('/api/admin/cloud').then(setS).catch(fail)}>Koble fra</button>
          </div>
        </>
      ) : s.state === 'pending' && s.user_code ? (
        <div class="kode-boks">
          <p>Åpne lenken og godkjenn koden i Skjold Cloud:</p>
          <p class="kode mono">{s.user_code}</p>
          <a class="knapp hoved" href={s.verification_uri_complete} target="_blank" rel="noreferrer">Åpne Skjold Cloud</a>
        </div>
      ) : (
        <>
          <p class="dempet">
            Koble serveren til Skjold Cloud for «Logg inn med Skjold», brukere som følger Skjold-kontoene og en Skjold-adresse
            som virker utenfor hjemmenettet.
          </p>
          {s.message && <p class={s.auto_state === 'invalid_key' || s.auto_state === 'error' ? 'feilmelding' : 'dempet'}>{s.message}</p>}
          <div class="ny-lenke">
            <input placeholder="Koblingsnøkkel fra Skjold Cloud" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value)} />
            <button class="knapp hoved" disabled={!key.trim()} onClick={() => void api.put<CloudStatus>('/api/admin/cloud/key', { key }).then((r) => { setS(r); setKey(''); }).catch(fail)}>Koble til</button>
          </div>
          <p class="dempet liten">Eller: <button class="lenkeknapp" onClick={() => void api.post<CloudStatus>('/api/admin/cloud/pair', { name: 'Skjold Drive' }).then(setS).catch(fail)}>koble med en kode</button></p>
        </>
      )}
    </Card>
  );
}

interface AdminUser extends User { disabled: boolean; quota_bytes: number | null; used_bytes: number; file_count: number; has_password: boolean }

function Users({ me }: { me: Me }) {
  const [list, setList] = useState<AdminUser[]>([]);
  const [adding, setAdding] = useState(false);
  const [quota, setQuota] = useState<AdminUser | null>(null);
  const load = () => api.get<{ users: AdminUser[] }>('/api/admin/users').then((r) => setList(r.users));
  useEffect(() => void load(), []);
  const patch = (u: AdminUser, body: object) => api.patchUrl(`/api/admin/users/${u.id}`, body).then(load).catch(fail);
  /** «Send lenke for nytt passord» (Skjold Post via Skjold Cloud). */
  const sendLenke = (u: AdminUser) =>
    void api.post<{ email: { sent: boolean; reason?: string } }>(`/api/admin/users/${u.id}/tilbakestill`)
      .then((r) => toast(r.email.sent ? `Lenke for nytt passord er sendt til ${u.email}` : `E-posten ble ikke sendt (${r.email.reason})`, { error: !r.email.sent }))
      .catch(fail);
  return (
    <Card icon="users" title="Brukere" right={<button class="knapp" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Ny bruker</button>}>
      <ul class="brukere">
        {list.map((u) => (
          <li key={u.id} class={u.disabled ? 'sperret' : ''}>
            <Avatar name={u.name} url={u.avatar_url} ring={u.ring} px={36} />
            <span class="hvem">
              <b>{u.name}</b>
              <small class="dempet mono">{u.username}{u.email ? ` · ${u.email}` : ''}{u.skjold ? ' · SKJOLD' : ''}</small>
            </span>
            <span class="mono dempet bruk">{bytes(u.used_bytes)}{u.quota_bytes ? ` / ${bytes(u.quota_bytes)}` : ''}</span>
            <select value={u.role} disabled={u.id === me.id} onChange={(e) => void patch(u, { role: (e.target as HTMLSelectElement).value })}>
              <option value="user">Bruker</option>
              <option value="admin">Admin</option>
            </select>
            <button class="ikonknapp" title="Kvote" onClick={() => setQuota(u)}><Icon name="storage" size={18} /></button>
            {u.email && !u.disabled && (
              <button class="ikonknapp" title="Send lenke for nytt passord" aria-label="Send lenke for nytt passord" onClick={() => sendLenke(u)}><Icon name="key" size={18} /></button>
            )}
            {u.id !== me.id && (
              <button class="knapp liten" onClick={() => void patch(u, { disabled: !u.disabled })}>{u.disabled ? 'Åpne' : 'Sperr'}</button>
            )}
          </li>
        ))}
      </ul>
      {adding && <NewUser onClose={() => setAdding(false)} onDone={() => { setAdding(false); void load(); }} />}
      {quota && <QuotaDialog u={quota} onClose={() => setQuota(null)} onSave={(q) => { void patch(quota, { quota_bytes: q }); setQuota(null); }} />}
    </Card>
  );
}

function NewUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ username: '', name: '', email: '', password: '', role: 'user' });
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const go = () => void api.post('/api/admin/users', { ...f, email: f.email || undefined, password: f.password || undefined }).then(onDone).catch(fail);
  return (
    <Modal title="Ny bruker" onClose={onClose} actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" onClick={go}>Lag bruker</button></>}>
      <div class="skjema">
        <label class="felt"><span>Brukernavn</span><input value={f.username} onInput={set('username')} placeholder="små bokstaver" /></label>
        <label class="felt"><span>Navn</span><input value={f.name} onInput={set('name')} /></label>
        <label class="felt"><span>E-post</span><input type="email" value={f.email} onInput={set('email')} /></label>
        <label class="felt"><span>Passord (valgfritt med Skjold)</span><input type="password" value={f.password} onInput={set('password')} autoComplete="new-password" /></label>
        <label class="felt"><span>Rolle</span><select value={f.role} onChange={set('role')}><option value="user">Bruker</option><option value="admin">Admin</option></select></label>
      </div>
    </Modal>
  );
}

function QuotaDialog({ u, onClose, onSave }: { u: AdminUser; onClose: () => void; onSave: (q: number | null) => void }) {
  const [gb, setGb] = useState(u.quota_bytes ? String(Math.round(u.quota_bytes / 1024 ** 3)) : '');
  return (
    <Modal title={`Kvote for ${u.name}`} onClose={onClose}
      actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" onClick={() => onSave(gb ? Math.round(Number(gb) * 1024 ** 3) : null)}>Lagre</button></>}>
      <label class="felt"><span>Gigabyte (tomt = ingen grense)</span><input type="number" min="0" value={gb} onInput={(e) => setGb((e.target as HTMLInputElement).value)} /></label>
      <p class="dempet">Bruker nå {bytes(u.used_bytes)} i {u.file_count} filer.</p>
    </Modal>
  );
}
