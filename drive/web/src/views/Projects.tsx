import { bekreft } from '../components/bekreft';
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Project } from '../api';
import { bytes, shortDate } from '../format';
import { useDrive } from '../ctx';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';
import { ProjectsArt } from '../components/art';
import { BarButton, Thumb } from '../components/items';
import { navigate } from '../router';
import { Browser } from './Browser';
import { AddFilesDialog, ColorDialog, ProjectForm } from './dialogs';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });

/** Prosjekter: samlinger av filer fra hvor som helst i Drive. Én fil kan være med i flere. */
export function Projects() {
  const d = useDrive();
  const [list, setList] = useState<Project[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.projects().then((r) => setList(r.projects)).catch((e) => setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren'));
  }, [d.tick]);
  const menu = (p: Project, ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    d.showMenu(ev.clientX, ev.clientY, [
      { label: 'Åpne', icon: 'project', onClick: () => navigate(`/prosjekt/${p.id}`) },
      { label: 'Slett prosjektet', icon: 'trash', danger: true, onClick: async () => await bekreft(`Slette prosjektet «${p.name}»? Filene blir der de er.`, 'Slett prosjektet') && void api.deleteProject(p.id).then(d.refresh).catch(fail) },
    ]);
  };
  return (
    <main class="innhold">
      <div class="tittelrad"><h1 class="sidetittel">Prosjekter</h1></div>
      {list && list.length > 0 && (
        <div class="filterrad">
          <button class="knapp kontur" onClick={() => d.newProject()}><Icon name="project" size={18} /> Lag et prosjekt</button>
        </div>
      )}
      {list === null ? (
        error ? <div class="tomt"><p class="feilmelding">{error}</p></div> : <div class="tomt"><span class="spinner" /></div>
      ) : list.length === 0 ? (
        <div class="tomt">
          <ProjectsArt />
          <h2>Samle det som hører sammen</h2>
          <p class="dempet">Et prosjekt samler filer og mapper fra hele Drive på ett sted, uten å flytte dem. Én fil kan være med i flere prosjekter.</p>
          <button class="knapp hoved" onClick={() => d.newProject()}><Icon name="project" size={18} /> Lag et prosjekt</button>
        </div>
      ) : (
        <div class="prosjekt-rutenett">
          {list.map((p) => (
            <a key={p.id} class="prosjektkort" href={`/prosjekt/${p.id}`} onClick={(e) => { e.preventDefault(); navigate(`/prosjekt/${p.id}`); }} onContextMenu={(e) => menu(p, e)}
              style={{ '--pfarge': p.color ?? 'var(--aksent)' }}>
              <div class="prosjekt-bilder">
                {p.preview.length ? p.preview.slice(0, 3).map((e) => <span key={e.id} class="prosjekt-bilde"><Thumb e={e} icon={26} /></span>) : <span class="prosjekt-bilde tom"><Icon name="project" size={28} /></span>}
              </div>
              <div class="prosjekt-tekst">
                <b>{p.name}</b>
                {p.description && <span class="dempet beskrivelse">{p.description}</span>}
                <small class="dempet mono">{p.file_count} {p.file_count === 1 ? 'ELEMENT' : 'ELEMENTER'} · {bytes(p.size)} · {shortDate(p.updated_at)}</small>
              </div>
              <button class="ikonknapp mer" aria-label={`Mer for ${p.name}`} onClick={(e) => menu(p, e)}><Icon name="more" size={18} /></button>
            </a>
          ))}
        </div>
      )}
    </main>
  );
}

export function ProjectView({ id }: { id: string }) {
  const d = useDrive();
  const [p, setP] = useState<Project | null>(null);
  const [dialog, setDialog] = useState<'legg' | 'endre' | 'farge' | null>(null);
  useEffect(() => void api.project(id).then(setP).catch(() => setP(null)), [id, d.tick]);
  if (!p) return <main class="innhold"><div class="tomt"><span class="spinner" /></div></main>;
  const head = (
    <div class="prosjekt-hode">
      <span class="prosjekt-prikk stor" style={{ background: p.color ?? 'var(--aksent)' }} />
      <nav class="smuler" aria-label="Plassering">
        <a href="/prosjekter" onClick={(e) => { e.preventDefault(); navigate('/prosjekter'); }}>Prosjekter</a>
        <Icon name="chevron" size={16} />
        <button class="smule-meny" onClick={(ev) => {
          const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
          d.showMenu(r.left, r.bottom + 6, [
            { label: 'Legg til filer', icon: 'plus', onClick: () => setDialog('legg') },
            { label: 'Endre navn og beskrivelse', icon: 'edit', onClick: () => setDialog('endre') },
            { label: 'Farge', icon: 'palette', onClick: () => setDialog('farge') },
            'skille',
            { label: 'Slett prosjektet', icon: 'trash', danger: true, onClick: async () => await bekreft(`Slette prosjektet «${p.name}»? Filene blir der de er.`, 'Slett prosjektet') && void api.deleteProject(p.id).then(() => navigate('/prosjekter')).catch(fail) },
          ]);
        }}>
          <h1 class="sidetittel">{p.name}</h1><Icon name="caret" size={20} />
        </button>
      </nav>
    </div>
  );
  return (
    <>
      <Browser
        id={`prosjekt:${id}`}
        title={head}
        load={() => api.project(id).then((r) => r.entries)}
        filters={['type', 'people', 'modified']}
        info={p.description ? <p class="dempet info-linje">{p.description}</p> : undefined}
        actions={<button class="knapp kontur liten" onClick={() => setDialog('legg')}><Icon name="plus" size={16} /> Legg til filer</button>}
        empty={{ title: 'Prosjektet er tomt', text: 'Legg til filer og mapper fra hele Drive. De blir der de er.', art: <ProjectsArt />, action: <button class="knapp hoved" onClick={() => setDialog('legg')}><Icon name="plus" size={18} /> Legg til filer</button> }}
        menuOpts={{ project: p }}
        barExtra={(items, clear) => (
          <BarButton icon="close" label="Fjern fra prosjektet" onClick={() => void api.removeFromProject(p.id, items.map((e) => e.id)).then(() => { clear(); d.refresh(); }).catch(fail)} />
        )}
      />
      {dialog === 'legg' && <AddFilesDialog project={p} onClose={() => setDialog(null)} onDone={() => { setDialog(null); d.refresh(); }} />}
      {dialog === 'endre' && <ProjectForm project={p} onClose={() => setDialog(null)} onDone={(np) => { setDialog(null); setP({ ...p, ...np }); d.refresh(); }} />}
      {dialog === 'farge' && <ColorDialog title="Farge på prosjektet" current={p.color} onClose={() => setDialog(null)}
        onPick={(c) => void api.editProject(p.id, { color: c }).then((np) => { setDialog(null); setP({ ...p, ...np }); }).catch(fail)} />}
    </>
  );
}
