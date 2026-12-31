import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Entry, type LabelKey, type Project } from '../api';
import { FOLDER_COLORS, LABEL_COLORS } from '../format';
import { Icon } from '../components/icons';
import { Modal, toast } from '../components/ui';
import { Thumb } from '../components/items';
import { navigate, searchUrl } from '../router';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });

/** Fargevelger for mapper (og prosjekter). */
export function ColorDialog({ title, current, onPick, onClose }: { title: string; current: string | null; onPick: (c: string | null) => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div class="fargevelger" role="radiogroup" aria-label="Farge">
        {FOLDER_COLORS.map((c) => (
          <button key={c.name} role="radio" aria-checked={c.color === current} class={`fargeprove${c.color === current ? ' pa' : ''}`} title={c.name} onClick={() => onPick(c.color)}>
            <span style={{ background: c.color ?? 'var(--dempet)' }}>{c.color === current && <Icon name="check" size={16} color="#0b0b0c" />}</span>
            <small>{c.name}</small>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Etiketter på ett eller flere elementer. */
export function LabelsDialog({ items, onClose, onDone }: { items: Entry[]; onClose: () => void; onDone: () => void }) {
  const has = (k: LabelKey) => items.every((e) => e.labels.includes(k));
  const toggle = async (k: LabelKey) => {
    const on = !has(k);
    try {
      for (const e of items) {
        const next = on ? [...new Set([...e.labels, k])] : e.labels.filter((l) => l !== k);
        const r = await api.patch(e.id, { labels: next });
        e.labels = r.labels;
      }
      onDone();
    } catch (err) {
      fail(err);
    }
  };
  const [, force] = useState(0);
  return (
    <Modal title={items.length === 1 ? `Etiketter på «${items[0]!.name}»` : `Etiketter på ${items.length} elementer`} onClose={onClose}
      actions={<button class="knapp hoved" onClick={onClose}>Ferdig</button>}>
      <div class="etikettvelger">
        {(Object.keys(LABEL_COLORS) as LabelKey[]).map((k) => (
          <button key={k} class={`etikett${has(k) ? ' pa' : ''}`} aria-pressed={has(k)} onClick={() => void toggle(k).then(() => force((n) => n + 1))}>
            <i style={{ background: LABEL_COLORS[k]!.color }} /> {LABEL_COLORS[k]!.name}
            {has(k) && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
      <p class="dempet liten">Etikettene står i sidestolpen, så du finner alt med samme farge.</p>
    </Modal>
  );
}

/** Nytt prosjekt eller endre et. */
export function ProjectForm({ project, ids, onClose, onDone }: { project?: Project; ids?: string[]; onClose: () => void; onDone: (p: Project) => void }) {
  const [name, setName] = useState(project?.name ?? '');
  const [desc, setDesc] = useState(project?.description ?? '');
  const [color, setColor] = useState<string | null>(project?.color ?? '#e0705a');
  const go = async () => {
    try {
      const p = project ? await api.editProject(project.id, { name, description: desc, color }) : await api.newProject({ name, description: desc, color, ids });
      onDone(p);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={project ? 'Endre prosjektet' : 'Lag et prosjekt'} onClose={onClose}
      actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" disabled={!name.trim()} onClick={() => void go()}>{project ? 'Lagre' : 'Lag prosjekt'}</button></>}>
      <label class="felt"><span>Navn</span><input value={name} autoFocus placeholder="F.eks. «Hytteboka»" onInput={(e) => setName((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && void go()} /></label>
      <label class="felt"><span>Beskrivelse (valgfritt)</span><textarea rows={3} value={desc} onInput={(e) => setDesc((e.target as HTMLTextAreaElement).value)} /></label>
      <div class="felt"><span>Farge</span>
        <div class="fargerad">
          {FOLDER_COLORS.filter((c) => c.color).map((c) => (
            <button key={c.name} class={`prikk${c.color === color ? ' pa' : ''}`} style={{ background: c.color! }} title={c.name} aria-label={c.name} onClick={() => setColor(c.color)} />
          ))}
        </div>
      </div>
      {ids && ids.length > 0 && <p class="dempet liten">{ids.length === 1 ? 'Filen' : `De ${ids.length} filene`} legges i prosjektet.</p>}
    </Modal>
  );
}

/** «Legg i prosjekt»: velg ett eller flere prosjekter. En fil kan være med i mange. */
export function ProjectPicker({ items, onClose, onNew }: { items: Entry[]; onClose: () => void; onNew: () => void }) {
  const [list, setList] = useState<Project[] | null>(null);
  useEffect(() => void api.projects().then((r) => setList(r.projects)).catch(fail), []);
  const add = async (p: Project) => {
    try {
      const r = await api.addToProject(p.id, items.map((e) => e.id));
      toast(r.added ? `Lagt i «${p.name}»` : `Allerede i «${p.name}»`, { action: { label: 'Åpne', run: () => navigate(`/prosjekt/${p.id}`) } });
      onClose();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={items.length === 1 ? `Legg «${items[0]!.name}» i et prosjekt` : `Legg ${items.length} elementer i et prosjekt`} onClose={onClose}>
      <ul class="mappevelger">
        {list === null && <li class="dempet">Henter …</li>}
        {list?.length === 0 && <li class="dempet">Du har ingen prosjekter ennå.</li>}
        {list?.map((p) => (
          <li key={p.id}>
            <button onClick={() => void add(p)}>
              <span class="prosjekt-prikk" style={{ background: p.color ?? 'var(--aksent)' }} />
              <span>{p.name}</span>
              <small class="dempet mono">{p.file_count}</small>
            </button>
          </li>
        ))}
      </ul>
      <button class="knapp" onClick={onNew}><Icon name="plus" size={18} /> Nytt prosjekt</button>
    </Modal>
  );
}

/** Legg filer i et prosjekt fra prosjektsiden: søk i hele Drive. */
export function AddFilesDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Entry[]>([]);
  const [picked, setPicked] = useState<Map<string, Entry>>(new Map());
  useEffect(() => {
    const t = setTimeout(() => {
      const req = q.trim() ? api.search({ q: q.trim(), source: 'all' }) : api.get<{ entries: Entry[] }>('/api/recent');
      void req.then((r) => setHits(r.entries)).catch(() => setHits([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  const toggle = (e: Entry) => {
    const m = new Map(picked);
    if (m.has(e.id)) m.delete(e.id);
    else m.set(e.id, e);
    setPicked(m);
  };
  const go = async () => {
    try {
      await api.addToProject(project.id, [...picked.keys()]);
      onDone();
    } catch (e) {
      fail(e);
    }
  };
  return (
    <Modal title={`Legg til i «${project.name}»`} wide onClose={onClose}
      actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" disabled={!picked.size} onClick={() => void go()}>Legg til {picked.size || ''}</button></>}>
      <div class="sok liten-sok"><Icon name="search" size={18} /><input autoFocus type="search" placeholder="Søk etter filer og mapper" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
      <p class="dempet liten">{q.trim() ? 'Treff i Min Drive og Delt med meg' : 'Nylige filer'}</p>
      <ul class="velgliste">
        {hits.map((e) => (
          <li key={e.id}>
            <button class={picked.has(e.id) ? 'pa' : ''} onClick={() => toggle(e)} aria-pressed={picked.has(e.id)}>
              <span class="liten-bilde"><Thumb e={e} icon={18} /></span>
              <span class="hvem"><b>{e.name}</b><code class="dempet">{e.owner ? `${e.owner.name} · ` : ''}{e.path}</code></span>
              <span class={`avkrysning${picked.has(e.id) ? ' pa' : ''}`}>{picked.has(e.id) && <Icon name="check" size={14} />}</span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** Avansert søk (filterknappen i søkefeltet). */
export function SearchFilters({ initial, onClose }: { initial: { q: string; type: string; source: string; after: number; label: string }; onClose: () => void }) {
  const [v, setV] = useState({ ...initial, after: initial.after ? String(Math.round((Date.now() - initial.after) / 86400_000)) : '' });
  const set = (k: keyof typeof v) => (e: Event) => setV({ ...v, [k]: (e.target as HTMLInputElement).value });
  const go = () => {
    navigate(searchUrl({ q: v.q.trim(), type: v.type, source: v.source, label: v.label, after: v.after ? Date.now() - Number(v.after) * 86400_000 : 0 }));
    onClose();
  };
  return (
    <Modal title="Søk med filtre" onClose={onClose}
      actions={<><button class="knapp" onClick={() => setV({ q: '', type: '', source: '', after: '', label: '' })}>Nullstill</button><button class="knapp hoved" onClick={go}>Søk</button></>}>
      <div class="skjema">
        <label class="felt"><span>Navnet inneholder</span><input value={v.q} onInput={set('q')} onKeyDown={(e) => e.key === 'Enter' && go()} /></label>
        <label class="felt"><span>Type</span>
          <select value={v.type} onChange={set('type')}>
            <option value="">Alle</option><option value="folder">Mapper</option><option value="document">Dokumenter</option><option value="pdf">PDF</option>
            <option value="image">Bilder</option><option value="video">Video</option><option value="audio">Lyd</option><option value="archive">Arkiver</option><option value="other">Annet</option>
          </select>
        </label>
        <label class="felt"><span>Kilde</span>
          <select value={v.source} onChange={set('source')}><option value="">Min Drive</option><option value="shared">Delt med meg</option><option value="all">Alt</option></select>
        </label>
        <label class="felt"><span>Endret</span>
          <select value={v.after} onChange={set('after')}><option value="">Når som helst</option><option value="1">Siste døgn</option><option value="7">Siste 7 dager</option><option value="30">Siste 30 dager</option><option value="365">Siste år</option></select>
        </label>
        <label class="felt"><span>Etikett</span>
          <select value={v.label} onChange={set('label')}><option value="">Ingen</option>{Object.entries(LABEL_COLORS).map(([k, l]) => <option key={k} value={k}>{l.name}</option>)}</select>
        </label>
      </div>
    </Modal>
  );
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['Klikk / Enter', 'Åpne'], ['Hold inne / Mellomrom', 'Marker'], ['Klikk under markering', 'Legg til eller fjern fra utvalget'], ['Cmd/Ctrl + klikk', 'Velg flere'], ['Shift + klikk', 'Velg et område'],
    ['Cmd/Ctrl + A', 'Velg alt'], ['Delete', 'Legg i papirkurven'], ['Esc', 'Fjern valget'], ['← →', 'Bla i forhåndsvisningen'],
  ];
  return (
    <Modal title="Hjelp" onClose={onClose} actions={<button class="knapp hoved" onClick={onClose}>Ferdig</button>}>
      <h3 class="smatittel">Hurtigtaster</h3>
      <dl class="fakta">{rows.map(([k, v]) => <Fragment key={k}><dt class="mono">{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <h3 class="smatittel">Tips</h3>
      <ul class="tips">
        <li>Dra filer og mapper fra maskinen rett inn i vinduet for å laste dem opp.</li>
        <li>Dra en fil til en mappe (eller til Min Drive i sidestolpen) for å flytte den.</li>
        <li>Høyreklikk en mappe for å gi den farge eller etiketter.</li>
        <li>Prosjekter samler filer fra hele Drive. Én fil kan være med i flere prosjekter.</li>
        <li>Med WebDAV kan Finder og Utforsker åpne Drive. Lag et app-passord i innstillingene.</li>
      </ul>
    </Modal>
  );
}
