import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type ActivityItem } from '../api';
import { groupBy, shortDate, timeGroup, visNavn, when } from '../format';
import { useDrive } from '../ctx';
import { Icon } from '../components/icons';
import { Avatar } from '../components/ui';
import { CaughtUpArt } from '../components/art';
import { Thumb, TypeIcon } from '../components/items';

const parentName = (p: string | null) => {
  if (!p) return 'Min Drive';
  const dir = p.slice(0, p.lastIndexOf('/'));
  return dir ? dir.slice(dir.lastIndexOf('/') + 1) : 'Min Drive';
};

/** «Du lastet opp 5 filer i Ferie», «Ola delte «rapport.pdf» med deg» … */
export function describe(a: ActivityItem, meId: string): { who: string; text: string } {
  const you = !a.actor || a.actor.id === meId;
  const who = you ? 'Du' : a.actor!.name;
  const many = a.count > 1;
  const what = many ? `${a.count} ${a.type === 'folder_created' ? 'mapper' : 'elementer'}` : `«${a.name}»`;
  const where = parentName(a.path);
  switch (a.type) {
    case 'created': return { who, text: `lastet opp ${many ? `${a.count} filer` : what} i ${where}` };
    case 'folder_created': return { who, text: `laget ${many ? `${a.count} mapper` : `mappa ${what}`} i ${where}` };
    case 'edited': return { who, text: `endret ${what}` };
    case 'renamed': return { who, text: `ga «${a.from_path ? a.from_path.slice(a.from_path.lastIndexOf('/') + 1) : ''}» nytt navn: ${what}` };
    case 'moved': return { who, text: `flyttet ${what} fra ${parentName(a.from_path)} til ${where}` };
    case 'trashed': return { who, text: `la ${what} i papirkurven` };
    case 'shared_link': return { who, text: `laget en lenke til ${what}` };
    case 'shared_user': return { who, text: `delte ${what} med ${a.target?.name ?? 'en annen'}${a.role === 'editor' ? ' (kan redigere)' : ''}` };
    case 'shared_with_you': return { who, text: `delte ${what} med deg${a.role === 'editor' ? ' (du kan redigere)' : ''}` };
  }
}

const TYPE_ICON: Record<ActivityItem['type'], string> = {
  created: 'upload', folder_created: 'folderPlus', edited: 'edit', renamed: 'edit', moved: 'move', trashed: 'trash',
  shared_link: 'link', shared_user: 'share', shared_with_you: 'people',
};

export function ActivityRow({ a, compact }: { a: ActivityItem; compact?: boolean }) {
  const d = useDrive();
  const { who, text } = describe(a, d.me.id);
  const actor = a.actor ?? d.me;
  return (
    <li class="aktivitet-rad">
      <span class="aktivitet-avatar">
        <Avatar name={actor.name} url={actor.avatar_url} ring={actor.ring} px={compact ? 30 : 38} />
        <span class={`aktivitet-merke t-${a.type}`}><Icon name={TYPE_ICON[a.type]} size={12} /></span>
      </span>
      <div class="aktivitet-tekst">
        <p><b>{who}</b> {text}</p>
        <small class="dempet mono">{when(a.at)}</small>
        {!compact && a.entries.length > 0 && (
          <div class="aktivitet-filer">
            {a.entries.map((e) => (
              <button key={e.id} class="aktivitet-fil" onClick={() => d.open(e, a.entries)} title={e.name}>
                {e.has_thumb ? <span class="liten-bilde"><Thumb e={e} icon={16} /></span> : <TypeIcon e={e} size={16} />}
                <span class="navn">{visNavn(e)}</span>
              </button>
            ))}
            {a.count > a.entries.length && <span class="dempet liten">+ {a.count - a.entries.length} til</span>}
          </div>
        )}
      </div>
    </li>
  );
}

export function Activity() {
  const d = useDrive();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.activity({ limit: 40 });
      setItems(r.items);
      setNext(r.next_before);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => void load(), [d.tick]);
  const more = async () => {
    if (!next) return;
    const r = await api.activity({ limit: 40, before: next });
    setItems([...(items ?? []), ...r.items]);
    setNext(r.next_before);
  };
  return (
    <main class="innhold smal-innhold">
      <div class="tittelrad"><h1 class="sidetittel">Aktivitet</h1></div>
      <div class="filterrad">
        <button class="knapp kontur" onClick={() => void load()} disabled={busy}><Icon name="refresh" size={18} /> Oppdater</button>
      </div>
      {items === null ? (
        error ? <div class="tomt"><p class="feilmelding">{error}</p></div> : <div class="tomt"><span class="spinner" /></div>
      ) : items.length === 0 ? (
        <div class="tomt">
          <CaughtUpArt />
          <h2>Du er à jour</h2>
          <p class="dempet">Når du laster opp, endrer eller deler noe, eller noen deler noe med deg, kommer det her.</p>
        </div>
      ) : (
        <>
          {groupBy(items, (a) => timeGroup(a.at)).map(([g, list]) => (
            <section key={g} class="tidsgruppe">
              <h3 class="gruppe">{g}</h3>
              <ul class="aktivitet-liste">{list.map((a) => <ActivityRow key={a.id} a={a} />)}</ul>
            </section>
          ))}
          {next && <button class="knapp" onClick={() => void more()}>Vis eldre (før {shortDate(next)})</button>}
        </>
      )}
    </main>
  );
}
