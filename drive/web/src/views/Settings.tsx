import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Me } from '../api';
import { bytes, when } from '../format';
import { Icon } from '../components/icons';
import { Avatar, Modal, toast } from '../components/ui';
import { useDrive } from '../ctx';
import { GodkjennKort } from './Godkjenn';
import { ConnectDiskDialog, useDisks } from './Disk';
import { navigate } from '../router';
import { SmbKort } from './SmbImport';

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
