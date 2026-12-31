import { bekreft } from '../components/bekreft';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, uploadToDisk, type Disk, type Entry, type UploadJob } from '../api';
import { bytes, canPreview, collator, when } from '../format';
import { Icon } from '../components/icons';
import { Modal, Prompt, toast } from '../components/ui';
import { Thumb } from '../components/items';
import { EmptyArt } from '../components/art';
import { diskUrl, navigate } from '../router';
import { Preview } from './Preview';

/*
 * Eksterne disker (Skjold Drive Lager): en mappe på en annen maskin, f.eks. et datasett på TrueNAS hjemme, vist som
 * en egen rot i Drive. Filene blir på disken. Drive leser og skriver gjennom Lager-appen, som kobler seg UT til Drive.
 */

const go = (to: string) => (e: Event) => {
  e.preventDefault();
  navigate(to);
};

/** Diskene til brukeren, hentet på nytt hvert 20. sekund (statusprikken). */
export function useDisks(tick = 0): { enabled: boolean; disks: Disk[]; reload: () => void } {
  const [state, setState] = useState<{ enabled: boolean; disks: Disk[] }>({ enabled: false, disks: [] });
  const load = () => void api.disks().then(setState).catch(() => undefined);
  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    const on = () => load();
    window.addEventListener('drive:disker', on);
    return () => {
      clearInterval(t);
      window.removeEventListener('drive:disker', on);
    };
  }, [tick]);
  return { ...state, reload: load };
}
export const disksChanged = () => window.dispatchEvent(new Event('drive:disker'));

/** Diskene i sidestolpen, med grønn (tilkoblet) eller grå (ikke tilkoblet) prikk. */
export function DiskNav({ disks, current }: { disks: Disk[]; current: string | null }) {
  if (!disks.length) return null;
  return (
    <>
      <div class="nav-overskrift mono">DISKER</div>
      {disks.map((d) => (
        <a key={d.id} href={diskUrl(d.id)} class={`nav${current === d.id ? ' aktiv' : ''}`} onClick={go(diskUrl(d.id))} aria-current={current === d.id ? 'page' : undefined}
          title={d.online ? `${d.name}: tilkoblet` : `${d.name}: ikke tilkoblet`}>
          <Icon name="disk" /> <span>{d.name}</span>
          <i class={`disk-prikk${d.online ? ' pa' : ''}`} aria-label={d.online ? 'Tilkoblet' : 'Ikke tilkoblet'} />
        </a>
      ))}
    </>
  );
}

const join = (dir: string, name: string) => (dir === '/' ? `/${name}` : `${dir}/${name}`);
const parentOf = (p: string) => p.slice(0, p.lastIndexOf('/')) || '/';

/** Siden for en disk: smuler, liste, opplasting, ny mappe, gi nytt navn, slett og kopier til Min Drive. */
export function DiskView({ id, path }: { id: string; path: string }) {
  const [data, setData] = useState<{ disk: Disk; entries: Entry[] } | null>(null);
  const [disk, setDisk] = useState<Disk | null>(null);
  const [error, setError] = useState<{ text: string; offline: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [preview, setPreview] = useState<{ e: Entry; list: Entry[] } | null>(null);
  const [dialog, setDialog] = useState<null | 'mappe' | 'innstillinger' | { navn: Entry }>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Entry[] | null>(null);
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reload = () => setTick((t) => t + 1);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api.diskList(id, path)
      .then((r) => {
        setData({ disk: r.disk, entries: r.entries.sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : collator.compare(a.name, b.name))) });
        setDisk(r.disk);
      })
      .catch((e) => {
        setData(null);
        setError({ text: e instanceof ApiError ? e.message : 'Kunne ikke åpne disken', offline: e instanceof ApiError && Boolean(e.data?.offline) });
        // Navn og status vises selv om disken er av.
        void api.disks().then((r) => setDisk(r.disks.find((d) => d.id === id) ?? null)).catch(() => undefined);
      })
      .finally(() => setLoading(false));
  }, [id, path, tick]);
  useEffect(() => {
    setHits(null);
    setQ('');
  }, [id, path]);

  const fail = (e: unknown, fallback = 'Noe gikk galt') => toast(e instanceof ApiError ? e.message : fallback, { error: true });
  const canWrite = Boolean(disk && !disk.read_only);

  const upload = async (files: File[]) => {
    if (!canWrite || !files.length) return;
    const list: UploadJob[] = files.map((f, i) => ({ id: `${Date.now()}-${i}`, name: f.name, size: f.size, done: 0, state: 'venter' }));
    setJobs((j) => [...j, ...list]);
    const changed = () => setJobs((j) => [...j]);
    for (let i = 0; i < files.length; i++) {
      try {
        await uploadToDisk(id, path, files[i]!, list[i]!, changed);
        list[i]!.state = 'ferdig';
        list[i]!.done = list[i]!.size;
      } catch (e) {
        list[i]!.state = e instanceof ApiError && e.status === -1 ? 'avbrutt' : 'feil';
        list[i]!.error = e instanceof Error ? e.message : String(e);
      }
      changed();
    }
    reload();
  };

  const remove = async (e: Entry) => {
    if (!await bekreft(`Slette «${e.name}» fra disken? Den legges i papirkurven på disken (.skjold-papirkurv) og slettes for godt etter 30 dager.`, 'Slett fra disken')) return;
    try {
      await api.diskDelete(id, e.path);
      toast(`«${e.name}» er slettet`);
      reload();
    } catch (err) {
      fail(err, 'Kunne ikke slette');
    }
  };

  const toDrive = async (e: Entry) => {
    try {
      const r = await api.diskToDrive(id, e.path);
      toast(`«${r.name}» er kopiert til Min Drive`);
    } catch (err) {
      fail(err, 'Kunne ikke kopiere');
    }
  };

  const open = (e: Entry, list: Entry[]) => {
    if (e.type === 'folder') navigate(diskUrl(id, e.path));
    else if (canPreview(e)) setPreview({ e, list: list.filter((x) => x.type === 'file' && canPreview(x)) });
    else location.assign(api.download(e.id));
  };

  const search = async (ev: Event) => {
    ev.preventDefault();
    if (!q.trim()) return setHits(null);
    try {
      const r = await api.diskSearch(id, q.trim());
      setHits(r.entries);
      if (r.truncated) toast('Søket stoppet etter de første treffene. Skriv mer av navnet for færre treff.');
    } catch (e) {
      fail(e, 'Kunne ikke søke');
    }
  };

  const crumbs = path.split('/').filter(Boolean);
  const entries = hits ?? data?.entries ?? [];
  const name = disk?.name ?? 'Disk';

  return (
    <main class={`innhold${over ? ' slipp' : ''}`}
      onDragOver={(e) => {
        if (canWrite && e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!canWrite) return;
        e.preventDefault();
        void upload([...(e.dataTransfer?.files ?? [])]);
      }}>
      <div class="tittelrad">
        <div class="tittel">
          <nav class="smuler" aria-label="Plassering">
            {crumbs.length > 0 && (
              <>
                <a href={diskUrl(id)} onClick={go(diskUrl(id))}>{name}</a>
                {crumbs.slice(0, -1).map((c, i) => {
                  const p = '/' + crumbs.slice(0, i + 1).join('/');
                  return (
                    <span key={p} class="smule"><Icon name="chevron" size={16} /><a href={diskUrl(id, p)} onClick={go(diskUrl(id, p))}>{c}</a></span>
                  );
                })}
                <Icon name="chevron" size={16} />
              </>
            )}
            <h1 class="sidetittel med-prikk">{crumbs.length ? crumbs[crumbs.length - 1] : name}</h1>
            {disk && <span class={`disk-status${disk.online ? ' pa' : ''}`}>{disk.online ? 'Tilkoblet' : 'Ikke tilkoblet'}</span>}
          </nav>
        </div>
        <div class="verktoy">
          <button class="ikonknapp" onClick={() => setDialog('innstillinger')} title="Innstillinger for disken" aria-label="Innstillinger for disken"><Icon name="settings" /></button>
        </div>
      </div>

      <div class="filterrad">
        {canWrite && (
          <>
            <button class="knapp kontur liten" onClick={() => input.current?.click()} disabled={!data}><Icon name="upload" size={16} /> Last opp</button>
            <button class="knapp kontur liten" onClick={() => setDialog('mappe')} disabled={!data}><Icon name="folderPlus" size={16} /> Ny mappe</button>
          </>
        )}
        {disk?.read_only && <span class="dempet">Skrivebeskyttet: Drive kan bare lese denne disken.</span>}
        <form class="disk-sok" role="search" onSubmit={search}>
          <Icon name="search" size={17} />
          <input type="search" placeholder={`Søk i ${name}`} aria-label={`Søk i ${name}`} value={q}
            onInput={(e) => {
              setQ((e.target as HTMLInputElement).value);
              if (!(e.target as HTMLInputElement).value) setHits(null);
            }} />
        </form>
      </div>
      <p class="dempet info-linje">
        Filene ligger på {disk?.host ? <b>{disk.host}</b> : 'disken'}, ikke i Drive, og teller ikke i kvoten din.
        {disk?.total_bytes ? <> {bytes(disk.free_bytes)} ledig av {bytes(disk.total_bytes)}.</> : null}
        {disk?.backup && <> Med i backup.</>}
      </p>

      {loading ? (
        <div class="tomt"><span class="spinner" /></div>
      ) : error ? (
        <div class="tomt">
          <EmptyArt icon="disk" />
          <h2>{error.offline ? 'Disken er ikke tilkoblet' : 'Kunne ikke åpne disken'}</h2>
          <p class="dempet">
            {error.offline
              ? `Maskinen med «${name}» er av, eller Skjold Drive Lager kjører ikke.${disk?.last_seen_at ? ` Sist sett ${when(disk.last_seen_at)}.` : ''} Resten av Drive virker som vanlig.`
              : error.text}
          </p>
          <button class="knapp" onClick={reload}><Icon name="refresh" size={16} /> Prøv igjen</button>
        </div>
      ) : entries.length === 0 ? (
        <div class="tomt">
          <EmptyArt icon={hits ? 'search' : 'disk'} />
          <h2>{hits ? 'Ingen treff' : 'Mappa er tom'}</h2>
          <p class="dempet">{hits ? 'Prøv en annen del av navnet.' : canWrite ? 'Dra filer hit, eller trykk «Last opp».' : 'Det er ingenting her.'}</p>
        </div>
      ) : (
        <div class="tabell disk-tabell" role="table">
          <div class="tabell-rad hode" role="row">
            <span>Navn</span>
            <span class="skjul-middels">Sist endret</span>
            <span>Størrelse</span>
            <span />
          </div>
          {entries.map((e) => (
            <div key={e.id} role="row" class="tabell-rad" tabIndex={0} onClick={ev => { if (ev.detail < 2 && !(ev.target as Element).closest('.disk-handlinger')) open(e, entries); }} onKeyDown={ev => ev.target === ev.currentTarget && ev.key === 'Enter' && open(e, entries)}>
              <span class="navn-celle" style={{ cursor: 'pointer' }}>
                <span class="liten-bilde"><Thumb e={e} size={256} icon={20} /></span>
                <span class="navn-stabel">
                  <span class="navn" title={e.path}>{e.name}</span>
                  {hits && <span class="under-navn dempet">{parentOf(e.path)}</span>}
                </span>
              </span>
              <span class="dempet skjul-middels">{when(e.mtime)}</span>
              <span class="dempet mono">{e.type === 'folder' ? '–' : bytes(e.size)}</span>
              <span class="disk-handlinger">
                {e.type === 'file' && <a class="ikonknapp" href={api.download(e.id)} download title="Last ned" aria-label={`Last ned ${e.name}`}><Icon name="download" size={18} /></a>}
                {e.type === 'file' && <button class="ikonknapp" onClick={() => void toDrive(e)} title="Kopier til Min Drive (for å dele den)" aria-label={`Kopier ${e.name} til Min Drive`}><Icon name="copy" size={18} /></button>}
                {canWrite && <button class="ikonknapp" onClick={() => setDialog({ navn: e })} title="Gi nytt navn" aria-label={`Gi ${e.name} nytt navn`}><Icon name="edit" size={18} /></button>}
                {canWrite && <button class="ikonknapp" onClick={() => void remove(e)} title="Slett" aria-label={`Slett ${e.name}`}><Icon name="trash" size={18} /></button>}
              </span>
            </div>
          ))}
        </div>
      )}

      <input ref={input} type="file" multiple hidden onChange={(e) => {
        const t = e.target as HTMLInputElement;
        void upload([...(t.files ?? [])]);
        t.value = '';
      }} />
      {over && <div class="slipp-hint"><Icon name="upload" size={22} /> Slipp for å laste opp til {name}</div>}
      {jobs.length > 0 && (
        <div class="opplasting" role="status">
          <header>
            <strong>{jobs.some((j) => j.state === 'laster' || j.state === 'venter') ? `Laster opp til ${name}` : 'Opplastingen er ferdig'}</strong>
            {!jobs.some((j) => j.state === 'laster' || j.state === 'venter') && <button class="ikonknapp" onClick={() => setJobs([])} aria-label="Lukk"><Icon name="close" size={18} /></button>}
          </header>
          <ul>
            {jobs.map((j) => (
              <li key={j.id} class={j.state}>
                <span class="navn" title={j.error ?? j.name}>{j.name}</span>
                <span class="mono dempet">{j.state === 'laster' ? `${Math.round((j.done / (j.size || 1)) * 100)} %` : j.state === 'ferdig' ? <Icon name="check" size={16} color="#5fb3a1" /> : j.state === 'feil' ? 'feil' : j.state === 'avbrutt' ? 'avbrutt' : 'venter'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview && <Preview entry={preview.e} list={preview.list} onClose={() => setPreview(null)} />}
      {dialog === 'mappe' && (
        <Prompt title="Ny mappe" label="Navn" initial="Ny mappe" okLabel="Lag mappe" onClose={() => setDialog(null)}
          onOk={(n) => void api.diskMkdir(id, join(path, n.trim())).then((folder) => {
            setDialog(null);
            reload();
            if (folder.name !== n.trim()) toast(`Mappen «${folder.name}» er laget`);
          }).catch(fail)} />
      )}
      {dialog && typeof dialog === 'object' && (
        <Prompt title="Gi nytt navn" label="Navn" initial={dialog.navn.name} okLabel="Lagre" onClose={() => setDialog(null)}
          onOk={(n) => void api.diskMove(id, dialog.navn.path, { name: n.trim() }).then(() => { setDialog(null); reload(); }).catch(fail)} />
      )}
      {dialog === 'innstillinger' && disk && (
        <DiskSettings disk={disk} onClose={() => setDialog(null)} onChange={(d) => { setDisk(d); disksChanged(); }}
          onRemoved={() => { setDialog(null); disksChanged(); navigate('/lagring'); }} />
      )}
    </main>
  );
}

/** Innstillinger for én disk: navn, «Ta med i backup» og koble fra. */
export function DiskSettings({ disk, onClose, onChange, onRemoved }: { disk: Disk; onClose: () => void; onChange: (d: Disk) => void; onRemoved: () => void }) {
  const [name, setName] = useState(disk.name);
  const [backup, setBackup] = useState(disk.backup);
  const save = async (b: { name?: string; backup?: boolean }) => {
    try {
      const d = await api.diskPatch(disk.id, b);
      onChange(d);
      setBackup(d.backup);
      toast(b.backup !== undefined ? (d.backup ? 'Disken er med i backup' : 'Disken er ikke lenger med i backup') : 'Lagret');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Kunne ikke lagre', { error: true });
    }
  };
  const remove = async () => {
    if (!await bekreft(`Koble fra «${disk.name}»? Filene blir på disken. Skjold Drive Lager slutter å virke til du kobler til på nytt med en ny kode.`, 'Koble fra')) return;
    await api.diskRemove(disk.id).then(onRemoved).catch((e) => toast(e instanceof ApiError ? e.message : 'Kunne ikke koble fra', { error: true }));
  };
  return (
    <Modal title={disk.name} onClose={onClose} actions={<button class="knapp" onClick={onClose}>Lukk</button>}>
      <p class="dempet">
        {disk.online ? 'Tilkoblet' : 'Ikke tilkoblet'}{disk.host ? ` · ${disk.host}` : ''}{disk.version ? ` · Lager ${disk.version}` : ''}
        {disk.total_bytes ? ` · ${bytes(disk.free_bytes)} ledig av ${bytes(disk.total_bytes)}` : ''}
      </p>
      <label class="felt">
        <span>Navn i Drive</span>
        <div class="knapperad">
          <input value={name} maxLength={60} onInput={(e) => setName((e.target as HTMLInputElement).value)} style={{ flex: 1 }} />
          <button class="knapp" disabled={!name.trim() || name.trim() === disk.name} onClick={() => void save({ name: name.trim() })}>Lagre</button>
        </div>
      </label>
      <label class="bryter-rad">
        <input type="checkbox" checked={backup} onChange={(e) => void save({ backup: (e.target as HTMLInputElement).checked })} />
        <span>
          <b>Ta med i backup</b>
          <small class="dempet">
            Skjold Backup hos eieren av denne Drive-serveren tar da en kopi av alt på disken, om natten og med fartsgrense.
            Eieren får altså en kopi av filene dine i sin backup. Backup kan bare lese, aldri endre eller slette. Slår du det av,
            stopper lesingen med en gang (kopiene som allerede er tatt, blir liggende i backupen til de går ut).
          </small>
        </span>
      </label>
      <hr />
      <button class="knapp fare" onClick={() => void remove()}><Icon name="close" size={16} /> Koble fra disken</button>
    </Modal>
  );
}

/** «Koble til en disk»: lag en kode og vis oppskriften for TrueNAS (og Docker ellers). */
export function ConnectDiskDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('PC-disk (TrueNAS)');
  const [code, setCode] = useState<{ code: string; expires_at: number; drive_url: string } | null>(null);
  const [connected, setConnected] = useState<Disk | null>(null);
  const [before] = useState(() => new Set<string>());
  const [, setNow] = useState(0);

  useEffect(() => void api.disks().then((r) => r.disks.forEach((d) => before.add(d.id))).catch(() => undefined), []);
  // Når Lager har brukt koden, dukker disken opp: vis det med en gang.
  useEffect(() => {
    if (!code || connected) return;
    const t = setInterval(() => {
      setNow(Date.now());
      void api.disks().then((r) => {
        const ny = r.disks.find((d) => !before.has(d.id));
        if (ny) {
          setConnected(ny);
          disksChanged();
        }
      }).catch(() => undefined);
    }, 3000);
    return () => clearInterval(t);
  }, [code, connected]);

  const make = async () => {
    try {
      setCode(await api.diskPair(name.trim() || 'PC-disk (TrueNAS)'));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Kunne ikke lage koden', { error: true });
    }
  };
  const yaml = code ? composeYaml(code.drive_url, code.code, name.trim()) : '';
  const left = code ? Math.max(0, Math.round((code.expires_at - Date.now()) / 60_000)) : 0;
  const copy = (t: string, what: string) => void navigator.clipboard.writeText(t).then(() => toast(`${what} er kopiert`)).catch(() => undefined);

  return (
    <Modal title="Koble til en disk" wide onClose={onClose} actions={connected
      ? <button class="knapp hoved" onClick={() => { onClose(); navigate(diskUrl(connected.id)); }}>Åpne {connected.name}</button>
      : <button class="knapp" onClick={onClose}>Lukk</button>}>
      {connected ? (
        <div class="tomt liten">
          <Icon name="check" size={40} color="#5fb3a1" />
          <h2>«{connected.name}» er koblet til</h2>
          <p class="dempet">Disken står under «Disker» i sidestolpen. Filene blir på {connected.host ?? 'maskinen din'}.</p>
        </div>
      ) : !code ? (
        <>
          <p>
            Har du en egen maskin med en disk, f.eks. TrueNAS hjemme? Installer appen <b>Skjold Drive Lager</b> der, så vises
            disken i Drive-en din. Filene blir på disken din og teller ikke i kvoten. Appen åpner ingen porter: den kobler seg
            ut til Drive, så det virker bak ruteren hjemme uten oppsett.
          </p>
          <label class="felt">
            <span>Navnet på disken i Drive</span>
            <input value={name} maxLength={60} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <button class="knapp hoved" onClick={() => void make()}><Icon name="key" size={16} /> Lag koblingskode</button>
        </>
      ) : (
        <>
          <div class="koblingskode">
            <span class="dempet">Koblingskode (gjelder i {left} min, én gang)</span>
            <b class="mono kode">{code.code}</b>
            <span class="dempet">Drive-adresse: <span class="mono">{code.drive_url}</span></span>
          </div>
          <h3>På TrueNAS SCALE (24.10 eller nyere)</h3>
          <ol class="steg">
            <li>Åpne <b>Apps</b> → <b>Discover Apps</b>. Trykk på de tre prikkene (⋮) øverst og velg <b>Install via YAML</b>.</li>
            <li>Navn: <span class="mono">skjold-drive-lager</span>. Lim inn teksten under.</li>
            <li>Bytt <span class="mono">/mnt/tank/filer</span> med datasettet du vil ha i Drive (Datasets → velg datasettet → stien øverst).</li>
            <li>Trykk <b>Save</b>. Etter litt dukker disken opp her med grønn prikk.</li>
          </ol>
          <div class="kodeblokk">
            <pre class="mono">{yaml}</pre>
            <button class="knapp liten" onClick={() => copy(yaml, 'Oppsettet')}><Icon name="copy" size={15} /> Kopier</button>
          </div>
          <p class="dempet">
            Rettigheter: appen kjører som brukeren <span class="mono">apps</span> (568). Gi den lese- og skrivetilgang til
            datasettet under Datasets → Edit Permissions, eller sett <span class="mono">PUID</span>/<span class="mono">PGID</span> til
            en bruker som har det. Vil du bare dele filene for lesing, sett <span class="mono">LESEBESKYTTET: "true"</span>.
          </p>
          <details>
            <summary>Annen maskin (Unraid, Synology, Linux med Docker)</summary>
            <pre class="mono kodeblokk">{dockerRun(code.drive_url, code.code, name.trim())}</pre>
          </details>
          <p class="venter-linje dempet"><span class="spinner liten" /> Venter på at Skjold Drive Lager kobler seg til …</p>
        </>
      )}
    </Modal>
  );
}

/** Compose-oppsettet for TrueNAS (Install via YAML), med adressen og koden fylt inn. */
export function composeYaml(url: string, code: string, name: string) {
  return `services:
  skjold-drive-lager:
    image: ghcr.io/sebastiankristo/skjold/drive-lager:latest
    restart: unless-stopped
    environment:
      SKJOLD_DRIVE_URL: "${url}"
      SKJOLD_DRIVE_KODE: "${code}"
      DISK_NAVN: "${name.replace(/"/g, '')}"
      PUID: "568"
      PGID: "568"
      TZ: "Europe/Oslo"
    volumes:
      - /mnt/tank/filer:/disk
      - lager-config:/config
volumes:
  lager-config:
`;
}

export function dockerRun(url: string, code: string, name: string) {
  return `docker run -d --name skjold-drive-lager --restart unless-stopped \\
  -e SKJOLD_DRIVE_URL="${url}" \\
  -e SKJOLD_DRIVE_KODE="${code}" \\
  -e DISK_NAVN="${name.replace(/"/g, '')}" \\
  -e PUID=1000 -e PGID=1000 \\
  -v /sti/til/mappa:/disk \\
  -v skjold-drive-lager:/config \\
  ghcr.io/sebastiankristo/skjold/drive-lager:latest`;
}
