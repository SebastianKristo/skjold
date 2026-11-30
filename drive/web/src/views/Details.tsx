import { useEffect, useState } from 'preact/hooks';
import { api, type ActivityItem, type Entry, type Info } from '../api';
import { bytes, folderColor, full, kind, KIND_NAME, LABEL_COLORS } from '../format';
import { useDrive } from '../ctx';
import { Icon } from '../components/icons';
import { Avatar } from '../components/ui';
import { FolderArt } from '../components/art';
import { Thumb } from '../components/items';
import { folderUrl, navigate } from '../router';
import { ActivityRow } from './Activity';

/** Detaljpanelet (ⓘ): forhåndsvisning, eier, størrelse, endret, deling, etiketter, prosjekter, versjoner og aktivitet. */
export function Details({ entry, onClose, onVersions, onLabels }: { entry: Entry | null; onClose: () => void; onVersions: (e: Entry) => void; onLabels: (e: Entry) => void }) {
  const d = useDrive();
  const [tab, setTab] = useState<'detaljer' | 'aktivitet'>('detaljer');
  const [info, setInfo] = useState<Info | null>(null);
  const [acts, setActs] = useState<ActivityItem[] | null>(null);
  const id = entry?.id ?? null;

  useEffect(() => {
    setInfo(null);
    setActs(null);
    if (!id || id === 'root') return;
    void api.fileInfo(id).then(setInfo).catch(() => setInfo(null));
  }, [id, d.tick]);
  useEffect(() => {
    if (tab !== 'aktivitet' || !id || id === 'root') return;
    void api.activity({ id, limit: 30 }).then((r) => setActs(r.items)).catch(() => setActs([]));
  }, [tab, id, d.tick]);

  const e = info ?? entry;
  return (
    <aside class="detaljer" aria-label="Detaljer">
      <header>
        {e && e.id !== 'root' ? <TypeHead e={e} /> : <h2>Min Drive</h2>}
        <button class="ikonknapp" onClick={onClose} aria-label="Lukk detaljene"><Icon name="close" /></button>
      </header>
      {!e || e.id === 'root' ? (
        <div class="detaljer-tom">
          <FolderArt color="#8b8b86" size={140} />
          <p class="dempet">Velg en fil eller mappe for å se detaljene.</p>
        </div>
      ) : (
        <>
          <div class="faner" role="tablist">
            <button role="tab" aria-selected={tab === 'detaljer'} class={tab === 'detaljer' ? 'pa' : ''} onClick={() => setTab('detaljer')}>Detaljer</button>
            <button role="tab" aria-selected={tab === 'aktivitet'} class={tab === 'aktivitet' ? 'pa' : ''} onClick={() => setTab('aktivitet')}>Aktivitet</button>
          </div>
          {tab === 'detaljer' ? (
            <div class="detaljer-innhold">
              <div class="detaljer-bilde">{e.type === 'folder' ? <FolderArt color={folderColor(e)} size={150} /> : <Thumb e={e} size={1024} icon={64} />}</div>
              <section>
                <h3 class="smatittel">Hvem har tilgang</h3>
                <div class="tilgang-rad">
                  {e.owner ? <Avatar name={e.owner.name} url={e.owner.avatar_url} ring={e.owner.ring} px={30} /> : <Avatar name={d.me.name} url={d.me.avatar_url} ring={d.me.ring} px={30} />}
                  {info?.shares.filter((s) => s.user).map((s) => <Avatar key={s.id} name={s.user!.name} url={s.user!.avatar_url} ring={s.user!.ring} px={30} />)}
                  {info?.shares.some((s) => s.kind === 'link') && <span class="lenke-ikon" title="Alle med lenken"><Icon name="link" size={16} /></span>}
                </div>
                <p class="dempet liten">
                  {!e.shared ? 'Bare du har tilgang.' : e.link_shared ? 'Alle med lenken kan se den.' : 'Delt med utvalgte personer (begrenset).'}
                </p>
                {!e.owner && <button class="knapp liten" onClick={() => d.share(e)}><Icon name="share" size={16} /> Administrer tilgang</button>}
              </section>
              <section>
                <h3 class="smatittel">Om {e.type === 'folder' ? 'mappa' : 'filen'}</h3>
                <dl class="fakta">
                  <dt>Type</dt><dd>{KIND_NAME[kind(e)]}{e.mime && e.type === 'file' ? <span class="dempet mono"> · {e.mime}</span> : null}</dd>
                  {e.type === 'file' && <><dt>Størrelse</dt><dd>{bytes(e.size)}</dd></>}
                  <dt>Plassering</dt>
                  <dd>
                    {info ? (
                      <a href={folderUrl(info.ancestors.at(-1)?.id ?? 'root')} onClick={(ev) => { ev.preventDefault(); navigate(folderUrl(info.ancestors.at(-1)?.id ?? 'root')); }}>
                        <Icon name="drive" size={15} /> {info.ancestors.at(-1)?.name ?? (e.owner ? 'Delt med meg' : 'Min Drive')}
                      </a>
                    ) : '…'}
                  </dd>
                  <dt>Eier</dt><dd>{e.owner ? e.owner.name : 'meg'}</dd>
                  <dt>Endret</dt><dd>{full(e.mtime)}</dd>
                  <dt>Opplastet</dt><dd>{e.created_at ? full(e.created_at) : '–'}</dd>
                  {info && e.type === 'file' && <><dt>Versjoner</dt><dd>{info.versions ? <button class="lenkeknapp" onClick={() => onVersions(e)}>{info.versions} eldre</button> : 'Bare denne'}</dd></>}
                </dl>
              </section>
              <section>
                <h3 class="smatittel">Etiketter</h3>
                <div class="etikett-brikker">
                  {e.labels.map((l) => <span key={l} class="etikett pa"><i style={{ background: LABEL_COLORS[l]?.color }} /> {LABEL_COLORS[l]?.name}</span>)}
                  {(!e.owner || info?.role === 'editor') && <button class="knapp liten" onClick={() => onLabels(e)}><Icon name="tag" size={15} /> {e.labels.length ? 'Endre' : 'Legg til'}</button>}
                </div>
              </section>
              {info && info.projects.length > 0 && (
                <section>
                  <h3 class="smatittel">Prosjekter</h3>
                  <div class="etikett-brikker">
                    {info.projects.map((p) => (
                      <a key={p.id} class="etikett" href={`/prosjekt/${p.id}`} onClick={(ev) => { ev.preventDefault(); navigate(`/prosjekt/${p.id}`); }}>
                        <i style={{ background: p.color ?? 'var(--aksent)' }} /> {p.name}
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div class="detaljer-innhold">
              {acts === null ? <div class="tomt"><span class="spinner" /></div> : acts.length === 0 ? <p class="dempet">Ingen aktivitet ennå.</p> : (
                <ul class="aktivitet-liste kompakt">{acts.map((a) => <ActivityRow key={a.id} a={a} compact />)}</ul>
              )}
            </div>
          )}
        </>
      )}
    </aside>
  );
}

function TypeHead({ e }: { e: Entry }) {
  return (
    <h2 class="detaljer-tittel">
      {e.type === 'folder' ? <Icon name="drive" fill color={folderColor(e)} size={20} /> : <Icon name="file" size={20} />}
      <span title={e.name}>{e.name}</span>
    </h2>
  );
}
