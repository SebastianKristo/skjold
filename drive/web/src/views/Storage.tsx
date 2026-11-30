import { useState } from 'preact/hooks';
import { api } from '../api';
import { bytes, when } from '../format';
import { Icon } from '../components/icons';
import { diskUrl, navigate } from '../router';
import { useDrive } from '../ctx';
import { Browser } from './Browser';
import { Usage } from './Settings';
import { ConnectDiskDialog, useDisks } from './Disk';

/** Eksterne disker: listen, og «Koble til en disk» (TrueNAS eller en annen maskin med Skjold Drive Lager). */
export function DisksSection() {
  const { tick } = useDrive();
  const { enabled, disks, reload } = useDisks(tick);
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  return (
    <section class="disk-seksjon">
      <div class="seksjon-topp">
        <h2 class="seksjonstittel">Disker</h2>
        <button class="knapp kontur liten" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> Koble til en disk</button>
      </div>
      {disks.length === 0 ? (
        <p class="dempet">Har du en egen maskin med en disk, f.eks. TrueNAS? Koble den til, så ligger den her i Drive. Filene blir på disken og teller ikke i kvoten.</p>
      ) : (
        <ul class="disk-liste">
          {disks.map((d) => (
            <li key={d.id}>
              <a href={diskUrl(d.id)} onClick={(e) => { e.preventDefault(); navigate(diskUrl(d.id)); }}>
                <Icon name="disk" size={22} />
                <span class="navn-stabel">
                  <b>{d.name}</b>
                  <small class="dempet">
                    {d.online ? 'Tilkoblet' : `Ikke tilkoblet${d.last_seen_at ? `, sist sett ${when(d.last_seen_at)}` : ''}`}
                    {d.total_bytes ? ` · ${bytes(d.free_bytes)} ledig av ${bytes(d.total_bytes)}` : ''}
                    {d.backup ? ' · med i backup' : ''}
                  </small>
                </span>
                <i class={`disk-prikk${d.online ? ' pa' : ''}`} />
              </a>
            </li>
          ))}
        </ul>
      )}
      {open && <ConnectDiskDialog onClose={() => { setOpen(false); reload(); }} />}
    </section>
  );
}

/** Lagring: fordelingen per type, og de største filene. */
export function Storage() {
  return (
    <Browser
      id="lagring"
      title={<h1 class="sidetittel">Lagring</h1>}
      load={() => api.search({ type: 'file', sort: 'size' }).then((r) => r.entries.slice(0, 100))}
      filters={['type', 'modified']}
      info={<><Usage /><DisksSection /><h2 class="seksjonstittel">De største filene</h2></>}
      defaultSort={{ by: 'size', order: 'desc' }}
      foldersFirst={false}
      empty={{ title: 'Ingen filer ennå', text: 'Når du laster opp filer, ser du her hva som tar plass.' }}
    />
  );
}
