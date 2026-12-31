import { bekreft } from '../components/bekreft';
import { useEffect, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import { api, ApiError, type Me, type User } from '../api';
import { bytes, full } from '../format';
import { Icon } from '../components/icons';
import { Avatar, ContextMenu, Modal, toast, type MenuItem } from '../components/ui';
import { Flis, InnstillingerFaner, Merknad, Overstyr, Seksjon, TilkoblingRad, kortAdresse, type Prikk } from '../components/admin';
import { KontorRad, kontorStatus, type KontorAdmin } from './KontorInnstillinger';
import { BoligSeksjon } from './SkannBolig';
import { SmbAdminRad } from './SmbImport';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });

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

interface AdminUser extends User { disabled: boolean; quota_bytes: number | null; used_bytes: number; file_count: number; has_password: boolean; two_factor?: boolean }

interface Stats {
  users: number;
  files: number;
  folders: number;
  bytes: number;
  trash_bytes: number;
  versions: number;
  versions_bytes: number;
  shares: number;
  disk: { total_bytes: number; free_bytes: number } | null;
  version?: string;
}

type AppAdresser = Record<'skriv' | 'notat', { adresser: string[]; fra: 'innstilling' | 'miljo' | 'standard' | 'ingen' }>;

function cloudStatus(s: CloudStatus): { prikk: Prikk; tekst: string } {
  const prikk: Prikk = s.paired ? (s.tunnel === 'running' || !s.remote_url ? 'gronn' : 'gul') : s.auto_state === 'invalid_key' || s.auto_state === 'error' ? 'rod' : 'gra';
  return { prikk, tekst: s.paired ? 'Koblet' : s.state === 'pending' ? 'Venter' : 'Ikke koblet' };
}

/**
 * Administrasjon: oversikt øverst, så Brukere, Tilkoblinger (Skjold Cloud, Kontor, Skriv/Notat, SMB) og Lagring.
 * Brede skjermer: brukerne til venstre, tilkoblinger og lagring til høyre. Smale: én kolonne.
 */
export function Admin({ me }: { me: Me }) {
  const [cloud, setCloud] = useState<CloudStatus | null>(null);
  const [kontor, setKontor] = useState<KontorAdmin | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const tabs = ['Brukere', 'Tilkoblinger', 'Boliger', 'Lagring og gjenoppretting'];
  const [tab, select] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const load = async (label: string, task: () => Promise<void>) => {
    try {
      await task();
      setErrors(old => old.filter(x => x !== label));
    } catch {
      setErrors(old => [...new Set([...old, label])]);
    }
  };
  const loadCloud = () => load('Skjold Cloud', () => api.get<CloudStatus>('/api/admin/cloud').then(setCloud));
  const loadUsers = () => load('brukere', () => api.get<{ users: AdminUser[] }>('/api/admin/users').then(r => setUsers(r.users)));
  const loadStats = () => load('lagring', () => api.get<Stats>('/api/admin/stats').then(setStats));
  const loadOffice = () => load('Kontor', () => api.get<KontorAdmin>('/api/admin/kontor').then(setKontor));
  const loaders = [loadCloud, loadUsers, loadStats, loadOffice];
  useEffect(() => { loaders.forEach(fn => void fn()); }, []);

  return (
    <main class="innhold innstillinger admin">
      <InnstillingerFaner aktiv="admin" admin />
      <Oversikt cloud={cloud} kontor={kontor} users={users} stats={stats} />
      <nav class="admin-valg" aria-label="Administrasjon">
        {tabs.map((label, i) => <button key={label} aria-pressed={tab === i} onClick={() => select(i)}>{label}</button>)}
      </nav>
      {!!errors.length && <div class="admin-feil" role="alert">Kunne ikke hente {errors.join(', ')}.
        <button class="knapp" onClick={() => loaders.forEach(fn => void fn())}>Prøv igjen</button></div>}
      <div class="admin-panel" hidden={tab !== 0}>
        <Users me={me} list={users} reload={async () => { await Promise.all([loadUsers(), loadStats()]); }} />
      </div>
      <div class="admin-panel" hidden={tab !== 1}>
          <Seksjon tittel="Tilkoblinger">
            <div class="tilkoblinger">
              {cloud && <CloudRad s={cloud} setS={setCloud} load={loadCloud} onSync={loadUsers} />}
              {kontor && <KontorRad s={kontor} onChange={setKontor} />}
              <AppsRad />
              <SmbAdminRad />
            </div>
          </Seksjon>
      </div>
      <div class="admin-panel" hidden={tab !== 2}>
          <BoligSeksjon brukere={users} meg={me.id} />
      </div>
      <div class="admin-panel" hidden={tab !== 3}>
        <div class="admin-side">
          <Lagring stats={stats} reload={loadStats} />
          <Sikkerhetsbuffer />
        </div>
      </div>
    </main>
  );
}

/* ---------- oversikt ---------- */

function Oversikt({ cloud, kontor, users, stats }: { cloud: CloudStatus | null; kontor: KontorAdmin | null; users: AdminUser[] | null; stats: Stats | null }) {
  const cs = cloud && cloudStatus(cloud);
  const ks = kontor && kontorStatus(kontor);
  const admins = users?.filter((u) => u.role === 'admin').length ?? 0;
  const sperret = users?.filter((u) => u.disabled).length ?? 0;
  const disk = stats?.disk;
  return (
    <div class="oversikt">
      <Flis etikett="Skjold Cloud" prikk={cs?.prikk ?? 'gra'} verdi={cs?.tekst ?? '–'}>
        {!cloud ? 'Status ukjent' : cloud.paired && cloud.remote_url ? <a href={cloud.remote_url} target="_blank" rel="noreferrer">{kortAdresse(cloud.remote_url)}</a> : cloud?.paired ? 'Uten Skjold-adresse' : 'Logg inn med Skjold er av'}
      </Flis>
      <Flis etikett="Kontor" prikk={ks?.prikk ?? 'gra'} verdi={ks?.tekst ?? '–'}>
        {!kontor ? 'Status ukjent' : kontor.url ? kortAdresse(kontor.url) : 'Skjult i Drive'}
      </Flis>
      <Flis etikett="Brukere" verdi={users ? users.length : '–'}>
        {users ? `${admins} ${admins === 1 ? 'administrator' : 'administratorer'}${sperret ? ` · ${sperret} sperret` : ''}` : ''}
      </Flis>
      <Flis etikett="Lagring" verdi={stats ? <>{bytes(stats.bytes)} <span class="dempet">brukt</span></> : '–'}>
        {disk ? (
          <>
            <span>{bytes(disk.free_bytes)} ledig av {bytes(disk.total_bytes)}</span>
            <span class="maaler tynn"><i style={{ width: `${Math.min(100, ((disk.total_bytes - disk.free_bytes) / Math.max(1, disk.total_bytes)) * 100)}%` }} /></span>
          </>
        ) : stats ? `${stats.files} filer` : ''}
      </Flis>
    </div>
  );
}

/* ---------- brukere ---------- */

function Users({ me, list, reload }: { me: Me; list: AdminUser[] | null; reload: () => void }) {
  const [adding, setAdding] = useState(false);
  const [quota, setQuota] = useState<AdminUser | null>(null);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = async (u: AdminUser, body: object) => {
    if (busy) return false;
    setBusy(true);
    try {
      await api.patchUrl(`/api/admin/users/${encodeURIComponent(u.id)}`, body);
      await reload();
      return true;
    } catch (e) { fail(e); return false; }
    finally { setBusy(false); }
  };
  /** «Send lenke for nytt passord» (Skjold Post via Skjold Cloud). */
  const sendLenke = (u: AdminUser) =>
    void api.post<{ email: { sent: boolean; reason?: string } }>(`/api/admin/users/${u.id}/tilbakestill`)
      .then((r) => toast(r.email.sent ? `Lenke for nytt passord er sendt til ${u.email}` : `E-posten ble ikke sendt (${r.email.reason})`, { error: !r.email.sent }))
      .catch(fail);
  const openMenu = (ev: MouseEvent, u: AdminUser) => {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: r.right - 240,
      y: r.bottom + 4,
      items: [
        { label: 'Lagringsgrense', icon: 'storage', onClick: () => setQuota(u) },
        { label: 'Send lenke for nytt passord', icon: 'key', onClick: () => sendLenke(u), hidden: !u.email || u.disabled },
        // Brukeren har mistet telefonen og reservekodene. Brukeren kan slå det på igjen selv.
        { label: 'Slå av tofaktor', icon: 'phone', onClick: async () => { if (await bekreft(`Slå av tofaktor for ${u.name}? Da holder passordet alene for å logge inn.`, 'Slå av tofaktor')) void patch(u, { two_factor: false }); }, hidden: !u.two_factor },
        { label: u.disabled ? 'Opphev sperren' : 'Sperr brukeren', icon: 'lock', danger: !u.disabled, onClick: async () => {
          if (u.disabled || await bekreft(`Sperre tilgangen til ${u.name}?`, 'Sperr brukeren')) await patch(u, { disabled: !u.disabled });
        }, hidden: u.id === me.id },
      ],
    });
  };
  const s = q.trim().toLowerCase();
  const shown = (list ?? []).filter((u) => !s || [u.name, u.username, u.email ?? ''].some((v) => v.toLowerCase().includes(s)));
  return (
    <Seksjon tittel="Brukere" antall={list?.length}
      right={
        <div class="brukere-verktoy">
          <label class="admin-sok">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Søk etter bruker" aria-label="Søk etter bruker" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          </label>
          <button class="knapp hoved liten" disabled={busy} onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Ny bruker</button>
        </div>
      }>
      <div class="brukertabell" role="table" aria-label="Brukere">
        <div class="bruker-rad hode" role="row">
          <span role="columnheader">Navn</span>
          <span role="columnheader">Rolle</span>
          <span role="columnheader">Lagring</span>
          <span role="columnheader">Kilde</span>
          <span role="columnheader"><span class="skjult">Handlinger</span></span>
        </div>
        {shown.map((u) => (
          <div key={u.id} role="row" class={`bruker-rad${u.disabled ? ' sperret' : ''}`}>
            <span class="bruker-navn" role="cell">
              <Avatar name={u.name} url={u.avatar_url} ring={u.ring} px={34} />
              <span class="hvem">
                <b>{u.name}{u.id === me.id && <span class="dempet"> (deg)</span>}</b>
                <small class="dempet">{u.email || u.username}</small>
              </span>
            </span>
            <span class="bruker-rolle" role="cell">
              <select aria-label={`Rolle for ${u.name}`} value={u.role} disabled={busy || u.id === me.id} onChange={async e => {
                const role = e.currentTarget.value;
                e.currentTarget.value = u.role;
                if (role !== u.role && await bekreft(`Endre rollen til ${u.name} til ${role === 'admin' ? 'administrator' : 'bruker'}?`, 'Endre rolle', false)) await patch(u, { role });
              }}>
                <option value="user">Bruker</option>
                <option value="admin">Admin</option>
              </select>
            </span>
            <span class="bruker-lagring" role="cell">
              <span class="mono">{bytes(u.used_bytes)}{u.quota_bytes ? <span class="dempet"> av {bytes(u.quota_bytes)}</span> : ''}</span>
              {u.quota_bytes ? <span class="maaler tynn"><i style={{ width: `${Math.min(100, (u.used_bytes / u.quota_bytes) * 100)}%` }} /></span> : null}
            </span>
            <span class="bruker-kilde" role="cell">
              {u.disabled ? <span class="pille rod">Sperret</span> : u.skjold ? <span class="pille"><span class="skjold-prikk" />Skjold</span> : <span class="pille">Lokal</span>}
            </span>
            <span class="bruker-meny" role="cell">
              <button class="ikonknapp" disabled={busy} title="Flere valg" aria-label={`Flere valg for ${u.name}`} onClick={(e) => openMenu(e, u)}><Icon name="more" size={18} /></button>
            </span>
          </div>
        ))}
        {list && !shown.length && <p class="dempet liten tom-sok">Ingen brukere passer «{q}».</p>}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
      {adding && <NewUser onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
      {quota && <QuotaDialog u={quota} onClose={() => setQuota(null)} busy={busy} onSave={async qb => { if (await patch(quota, { quota_bytes: qb })) setQuota(null); }} />}
    </Seksjon>
  );
}

function NewUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ username: '', name: '', email: '', password: '', role: 'user' });
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const [saving, save] = useState(false);
  const go = async () => {
    if (saving || !f.username.trim()) return;
    save(true);
    try {
      await api.post('/api/admin/users', { ...f, username: f.username.trim(), email: f.email.trim() || undefined, password: f.password || undefined });
      onDone();
    } catch (e) { fail(e); }
    finally { save(false); }
  };
  return (
    <Modal title="Ny bruker" onClose={onClose} actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" disabled={saving || !f.username.trim()} onClick={go}>{saving ? 'Oppretter …' : 'Lag bruker'}</button></>}>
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

function QuotaDialog({ u, busy, onClose, onSave }: { busy: boolean; u: AdminUser; onClose: () => void; onSave: (q: number | null) => void }) {
  const [gb, setGb] = useState(u.quota_bytes ? String(u.quota_bytes / 1024 ** 3) : '');
  const value = gb.trim().replace(',', '.');
  const amount = value ? Math.round(Number(value) * 1024 ** 3) : null;
  const invalid = amount !== null && (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isSafeInteger(amount) || amount <= 0);
  return (
    <Modal title={`Lagringsgrense for ${u.name}`} onClose={onClose}
      actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" disabled={busy || invalid || amount === (u.quota_bytes ?? null)} onClick={() => onSave(amount)}>{busy ? 'Lagrer …' : 'Lagre'}</button></>}>
      <label class="felt"><span>Gigabyte (tomt = ingen grense)</span><input type="text" inputMode="decimal" disabled={busy} aria-invalid={invalid} value={gb} onInput={(e) => setGb((e.target as HTMLInputElement).value)} /></label>
      {invalid && <p role="alert">Skriv et positivt tall, for eksempel 1,5.</p>}
      <p class="dempet">Bruker nå {bytes(u.used_bytes)} i {u.file_count} filer.</p>
    </Modal>
  );
}

/* ---------- tilkoblinger ---------- */

/** Skjold Cloud: status, koblingsnøkkel, kobling med kode, synk av brukere og frakobling. */
function CloudRad({ s, setS, load, onSync }: { s: CloudStatus; setS: (s: CloudStatus) => void; load: () => void; onSync: () => void }) {
  const [key, setKey] = useState('');
  const [apen, setApen] = useState(false);
  useEffect(() => {
    if (s.state !== 'pending' && s.auto_state !== 'pairing' && s.auto_state !== 'waiting') return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [s.state, s.auto_state]);
  const st = cloudStatus(s);
  const venter = s.state === 'pending' && Boolean(s.user_code);
  const feil = s.auto_state === 'invalid_key' || s.auto_state === 'error';
  const linje = s.paired
    ? s.remote_url ? <a class="mono" href={s.remote_url} target="_blank" rel="noreferrer">{kortAdresse(s.remote_url)}</a> : (s.remote_error ?? 'Ingen Skjold-adresse')
    : venter ? 'Godkjenn koden i Skjold Cloud' : feil && s.message ? <span class="feilmelding">{s.message}</span> : 'Logg inn med Skjold og en adresse utenfor hjemmenettet';
  return (
    <TilkoblingRad ikon="cloud" farge="#f0c46a" tittel="Skjold Cloud" prikk={st.prikk} status={st.tekst} linje={linje}
      hjelp="Med Skjold Cloud kan brukerne logge inn med Skjold, brukerne følger Skjold-kontoene, og Drive får en Skjold-adresse som virker utenfor hjemmenettet."
      handling={s.paired ? 'Detaljer' : 'Koble til'} apen={apen || venter} settApen={setApen}>
      {s.paired ? (
        <>
          <dl class="fakta liten">
            {s.account?.email && <><dt>Konto</dt><dd>{s.account.name ? `${s.account.name} · ` : ''}{s.account.email}</dd></>}
            {s.remote_url && <><dt>Tunnel</dt><dd>{{ running: 'Kjører', restarting: 'Starter på nytt', missing: 'cloudflared mangler', off: 'Av' }[s.tunnel] ?? s.tunnel}</dd></>}
            <dt>Logg inn med Skjold</dt><dd>{s.oidc ? 'På' : 'Av'}</dd>
            <dt>Brukere synket</dt><dd>{s.last_sync_at ? full(Date.parse(s.last_sync_at)) : 'Ikke ennå'}</dd>
            <dt>Koblet med</dt><dd>{s.auto ? (s.env_key ? 'SKJOLD_CLOUD_KEY' : 'koblingsnøkkel') : 'kode'}</dd>
          </dl>
          <div class="knapperad">
            <button class="knapp liten" onClick={() => void api.post<{ created: number; updated: number }>('/api/admin/cloud/sync').then((r) => { toast(`Synket: ${r.created} nye, ${r.updated} oppdatert`); void load(); onSync(); }).catch(fail)}>Synk brukere nå</button>
            <button class="knapp liten fare" onClick={async () => await bekreft('Koble serveren fra Skjold Cloud? «Logg inn med Skjold» og Skjold-adressen slutter å virke.', 'Koble fra') && void api.del<CloudStatus>('/api/admin/cloud').then(setS).catch(fail)}>Koble fra</button>
          </div>
        </>
      ) : venter ? (
        <div class="kode-boks">
          <p class="dempet liten">Åpne lenken og godkjenn koden i Skjold Cloud:</p>
          <p class="kode mono">{s.user_code}</p>
          <a class="knapp hoved liten" href={s.verification_uri_complete} target="_blank" rel="noreferrer">Åpne Skjold Cloud</a>
        </div>
      ) : (
        <>
          {s.message && !feil && <p class="dempet liten">{s.message}</p>}
          <div class="ny-lenke">
            <input placeholder="Koblingsnøkkel fra Skjold Cloud" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value)} />
            <button class="knapp hoved liten" disabled={!key.trim()} onClick={() => void api.put<CloudStatus>('/api/admin/cloud/key', { key }).then((r) => { setS(r); setKey(''); }).catch(fail)}>Koble til</button>
          </div>
          <p class="dempet liten">Eller <button class="lenkeknapp" onClick={() => void api.post<CloudStatus>('/api/admin/cloud/pair', { name: 'Skjold Drive' }).then(setS).catch(fail)}>koble med en kode</button>.</p>
        </>
      )}
    </TilkoblingRad>
  );
}

const APP_FRA = { innstilling: 'satt her', miljo: 'fra miljøet', standard: 'standard', ingen: '' };

/** Adressene til Skjold Skriv og Skjold Notat: for «Ny» i Drive og for snarveiene til dokumentene. */
function AppsRad() {
  const [s, setS] = useState<AppAdresser | null>(null);
  const [f, setF] = useState({ skriv: '', notat: '' });
  const [apen, setApen] = useState(false);
  const vis = (r: AppAdresser) => {
    setS(r);
    setF({ skriv: r.skriv.fra === 'innstilling' ? r.skriv.adresser.join(', ') : '', notat: r.notat.fra === 'innstilling' ? r.notat.adresser.join(', ') : '' });
  };
  const [loadFailed, failed] = useState(false);
  const last = () => void api.get<AppAdresser>('/api/admin/apper').then(vis).then(() => failed(false)).catch(() => failed(true));
  useEffect(last, []);
  if (loadFailed) return <div class="admin-feil" role="alert">Kunne ikke hente appadressene. <button class="knapp" onClick={last}>Prøv igjen</button></div>;
  if (!s) return null;
  const lagre = () => void api.put<AppAdresser>('/api/admin/apper', { skriv: f.skriv.trim() || null, notat: f.notat.trim() || null })
    .then((r) => { vis(r); toast('Adressene er lagret'); }).catch(fail);
  const begge = s.skriv.adresser.length > 0 && s.notat.adresser.length > 0;
  const ingen = !s.skriv.adresser.length && !s.notat.adresser.length;
  const adr = (k: 'skriv' | 'notat') => s[k].adresser.length ? s[k].adresser.map(kortAdresse).join(', ') : 'Ingen';
  const navn = { skriv: 'Skjold Skriv', notat: 'Skjold Notat' };
  return (
    <TilkoblingRad ikon="edit" farge="#b04a9a" tittel="Skjold Skriv og Notat" prikk={begge ? 'gronn' : ingen ? 'gra' : 'gul'} status={begge ? 'Klar' : ingen ? 'Ikke satt opp' : 'Delvis'}
      hjelp="Dokumenter fra Skriv og Notat vises i Drive som snarveier, og «Ny» kan lage dem. Bare snarveier til disse adressene godtas."
      linje={<><span class="mono">{s.skriv.adresser[0] ? kortAdresse(s.skriv.adresser[0]) : 'Skriv: ingen'}</span><span class="skille">·</span><span class="mono">{s.notat.adresser[0] ? kortAdresse(s.notat.adresser[0]) : 'Notat: ingen'}</span></>}
      apen={apen} settApen={setApen}>
      <dl class="fakta liten">
        {(['skriv', 'notat'] as const).map((k) => <Fragment key={k}><dt>{navn[k]}</dt><dd>{adr(k)}{APP_FRA[s[k].fra] && <Merknad>{APP_FRA[s[k].fra]}</Merknad>}</dd></Fragment>)}
      </dl>
      <Overstyr open={s.skriv.fra === 'innstilling' || s.notat.fra === 'innstilling'}>
        <p class="dempet liten">Tomt felt bruker standardadressen. Flere adresser (f.eks. hjemme og ute) skilles med komma.</p>
        {(['skriv', 'notat'] as const).map((k) => (
          <label key={k} class="felt">
            <span>{navn[k]}</span>
            <input inputMode="url" placeholder={s[k].adresser.join(', ') || `https://${k}.eksempel.no`} value={f[k]}
              onInput={(e) => setF({ ...f, [k]: (e.target as HTMLInputElement).value })} />
          </label>
        ))}
        <div class="knapperad"><button class="knapp hoved liten" onClick={lagre}>Lagre</button></div>
      </Overstyr>
    </TilkoblingRad>
  );
}

/* ---------- lagring ---------- */

function Lagring({ stats, reload }: { stats: Stats | null; reload: () => void }) {
  const [skanner, setSkanner] = useState(false);
  const scan = () => {
    setSkanner(true);
    void api.post<{ added?: number; updated?: number; removed?: number }>('/api/admin/scan')
      .then(() => { toast('Skanningen er ferdig'); reload(); })
      .catch(fail)
      .finally(() => setSkanner(false));
  };
  return (
    <Seksjon tittel="Lagring">
      {stats && (
        <dl class="fakta liten">
          <dt>Filer</dt><dd>{stats.files.toLocaleString('nb-NO')} filer i {stats.folders.toLocaleString('nb-NO')} mapper · <span class="mono">{bytes(stats.bytes)}</span></dd>
          <dt>Papirkurv</dt><dd class="mono">{bytes(stats.trash_bytes)}</dd>
          <dt>Eldre versjoner</dt><dd>{stats.versions.toLocaleString('nb-NO')} · <span class="mono">{bytes(stats.versions_bytes)}</span></dd>
          <dt>Delinger</dt><dd>{stats.shares.toLocaleString('nb-NO')}</dd>
          {stats.disk && <><dt>Disken</dt><dd><span class="mono">{bytes(stats.disk.free_bytes)}</span> ledig av <span class="mono">{bytes(stats.disk.total_bytes)}</span></dd></>}
        </dl>
      )}
      <div class="lagring-skann">
        <span class="dempet liten">Endringer rett i fil-mappa (f.eks. over SMB) oppdages av seg selv. Skann hvis du har flyttet mye.</span>
        <button class="knapp liten" disabled={skanner} onClick={scan}><Icon name="refresh" size={16} /> {skanner ? 'Skanner …' : 'Skann nå'}</button>
      </div>
      {stats?.version && <p class="dempet liten mono versjon">Skjold Drive {stats.version}</p>}
    </Seksjon>
  );
}

/* ---------- sikkerhetsbuffer (slettet for godt, se server/src/slettevern.ts) ---------- */

interface Buffret {
  id: string;
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  purged_at: number;
  slettes_at: number;
  owner: { id: string; username: string | null };
}
interface Massevakt { at: number; antall: number; hva: string; owner: { id: string; username: string | null } }

const dato = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Det brukerne har slettet for godt fra papirkurven, ligger en stund i sikkerhetsbufferen. Bare administratoren ser
 * det og kan legge det tilbake (i eierens papirkurv). Under: de siste gangene massevakten slo til.
 */
function Sikkerhetsbuffer() {
  const [data, setData] = useState<{ dager: number; entries: Buffret[]; massevakt?: Massevakt[] } | null>(null);
  const [opptatt, setOpptatt] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const last = () => api.get<{ dager: number; entries: Buffret[]; massevakt?: Massevakt[] }>('/api/admin/slettet').then(r => { setData(r); setError(false); }).catch(() => setError(true));
  useEffect(() => { void last(); }, []);
  const tilbake = (b: Buffret) => {
    setOpptatt(b.id);
    void api.post(`/api/admin/slettet/${encodeURIComponent(b.id)}/gjenopprett`)
      .then(() => { toast(`«${b.name}» ligger nå i papirkurven til ${b.owner.username ?? 'eieren'}`); void last(); })
      .catch(fail)
      .finally(() => setOpptatt(null));
  };
  const dagerIgjen = (b: Buffret) => Math.max(0, Math.ceil((b.slettes_at - Date.now()) / 86400_000));
  const liste = data?.entries ?? [];
  const vakt = data?.massevakt ?? [];
  return (
    <Seksjon tittel="Sikkerhetsbuffer" antall={data ? liste.length : undefined}
      right={<button class="ikonknapp" title="Oppdater" aria-label="Oppdater sikkerhetsbufferen" onClick={() => void last()}><Icon name="refresh" size={16} /></button>}>
      {error && <div class="admin-feil" role="alert">Kunne ikke oppdatere sikkerhetsbufferen. <button class="knapp" onClick={last}>Prøv igjen</button></div>}
      {data && <p class="dempet liten buffer-hjelp">
        {data && data.dager === 0
          ? 'Sikkerhetsbufferen er slått av (SLETTET_DAGER=0). Det som tømmes fra papirkurven, slettes med en gang.'
          : `Det brukerne tømmer fra papirkurven, ligger her i ${data?.dager ?? 7} dager før det slettes fra disken. Brukerne ser det ikke. «Legg tilbake» flytter det til eierens papirkurv.`}
      </p>}
      {data && !liste.length && data.dager > 0 && <p class="dempet liten">Bufferen er tom.</p>}
      {liste.length > 0 && (
        <ul class="buffer-liste">
          {liste.map((b) => (
            <li key={b.id} class="buffer-rad">
              <Icon name={b.type === 'folder' ? 'folder' : 'file'} size={18} />
              <span class="buffer-tekst">
                <b title={b.path}>{b.name}</b>
                <small class="dempet">
                  <span class="mono">{b.owner.username ?? 'ukjent'}</span> · <span class="mono">{b.path}</span>
                </small>
                <small class="dempet">
                  <span class="mono">{bytes(b.size)}</span> · slettet {dato.format(b.purged_at)} · {dagerIgjen(b) === 1 ? '1 dag igjen' : `${dagerIgjen(b)} dager igjen`}
                </small>
              </span>
              <button class="knapp liten" disabled={opptatt !== null} onClick={() => tilbake(b)}><Icon name="restore" size={16} /> {opptatt === b.id ? 'Legger tilbake …' : 'Legg tilbake'}</button>
            </li>
          ))}
        </ul>
      )}
      {vakt.length > 0 && (
        <div class="massevakt">
          <h3>Massevakt</h3>
          <p class="dempet liten">Mange filer slettet eller overskrevet på kort tid. Kan være innbrudd eller løsepengevirus, eller bare en stor opprydding.</p>
          <ul class="buffer-liste">
            {vakt.slice(0, 10).map((h, i) => (
              <li key={i} class="buffer-rad">
                <Icon name="bell" size={18} />
                <span class="buffer-tekst">
                  <b>{h.antall} filer {h.hva}</b>
                  <small class="dempet"><span class="mono">{h.owner.username ?? 'ukjent'}</span> · {dato.format(h.at)}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Seksjon>
  );
}
