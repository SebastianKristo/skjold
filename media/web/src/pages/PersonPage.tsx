// Personsiden (Plex-oppsett i Skjold-stil): portrett til venstre; navn, yrker, født/død og alder, fødested,
// lenker (IMDb, TMDB, Instagram, X …), biografi med «Mer», og titlene personen er med i fra bibliotekene.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { PersonLinkKind } from '../api/types';
import { EmptyState, ErrorState, PageLoader } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { MediaCard } from '../components/MediaCard';
import { Shelf } from '../components/Shelf';
import { formatDate } from '../utils/format';
import { useAsync, useDocumentTitle } from '../utils/hooks';
import { posterVars, usePosterSize } from '../components/PageHeader';

/** Navn på lenkene (vi bruker tekst, ikke tjenestenes logoer). */
const LINK_LABEL: Record<PersonLinkKind, string> = {
  imdb: 'IMDb',
  tmdb: 'TMDB',
  instagram: 'Instagram',
  x: 'X',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  web: 'Nettside',
};

const DEPARTMENT: Record<string, string> = { Acting: 'Skuespiller', Directing: 'Regissør', Writing: 'Manusforfatter', Production: 'Produsent' };

function ageBetween(from: string, to?: string | null): number | null {
  const b = new Date(from);
  const end = to ? new Date(to) : new Date();
  let a = end.getFullYear() - b.getFullYear();
  if (end < new Date(end.getFullYear(), b.getMonth(), b.getDate())) a--;
  return isNaN(a) ? null : a;
}

export function PersonPage() {
  const { id = '' } = useParams();
  const { data: p, error, loading, reload } = useAsync((signal) => api.person(id, signal), [id]);
  const [expanded, setExpanded] = useState(false);
  useDocumentTitle(p?.name);
  const [size] = usePosterSize();

  if (loading && !p) return <PageLoader />;
  if (error) return <div className="page page--padded-top"><ErrorState error={error} onRetry={reload} /></div>;
  if (!p) return null;

  const age = p.birthday ? ageBetween(p.birthday, p.deathday) : null;
  const jobs = p.jobs?.length ? p.jobs : p.knownFor ? [DEPARTMENT[p.knownFor] ?? p.knownFor] : [];
  const bio = p.biography ?? '';
  const long = bio.length > 320;
  const movies = p.items.filter((i) => i.type === 'movie');
  const shows = p.items.filter((i) => i.type !== 'movie');

  return (
    <div className="page page--padded-top person" style={posterVars(size)}>
      <header className="person__header">
        <div className="person__photo">
          <Img src={p.profileUrl} title={p.name} width={500} eager />
        </div>
        <div className="person__info">
          <h1 className="person__name">{p.name}</h1>
          {jobs.length > 0 && <div className="person__jobs">{jobs.join(', ')}</div>}

          <dl className="person__facts">
            {p.birthday && (
              <div>
                <dt>Født</dt>
                <dd>
                  {formatDate(p.birthday)}
                  {!p.deathday && age != null ? ` (${age} år)` : ''}
                </dd>
              </div>
            )}
            {p.deathday && (
              <div>
                <dt>Død</dt>
                <dd>
                  {formatDate(p.deathday)}
                  {age != null ? ` (${age} år)` : ''}
                </dd>
              </div>
            )}
            {p.placeOfBirth && (
              <div>
                <dt>Fødested</dt>
                <dd>{p.placeOfBirth}</dd>
              </div>
            )}
            {!!p.alsoKnownAs?.length && (
              <div>
                <dt>Også kjent som</dt>
                <dd>{p.alsoKnownAs.slice(0, 3).join(', ')}</dd>
              </div>
            )}
          </dl>

          {!!p.links?.length && (
            <div className="person__links">
              {p.links.map((l) => (
                <a key={l.kind} className="person__link" href={l.url} target="_blank" rel="noopener noreferrer">
                  {LINK_LABEL[l.kind] ?? l.kind}
                  <Icon name="link" size={13} />
                </a>
              ))}
            </div>
          )}

          {bio ? (
            <div className="person__bio">
              <p className={!expanded && long ? 'clamp-3' : ''}>{bio}</p>
              {long && (
                <button type="button" className="person__more" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
                  {expanded ? 'Mindre' : 'Mer'}
                  <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
                </button>
              )}
            </div>
          ) : (
            <p className="person__nobio">Ingen biografi ennå. Den hentes fra TMDB – legg inn en TMDB-nøkkel under Innstillinger › Metadata og plugins, eller prøv igjen om litt.</p>
          )}
        </div>
      </header>

      {p.items.length === 0 && <EmptyState icon="film" title="Ingen titler i biblioteket" />}
      {p.items.length > 0 && (
        <Shelf title="Filmer og serier i bibliotekene">
          {p.items.map((it) => (
            <MediaCard key={it.id} item={it} subtitle={it.role || (it.year ? String(it.year) : null)} />
          ))}
        </Shelf>
      )}
      {movies.length > 0 && shows.length > 0 && (
        <>
          <Shelf title="Filmer">
            {movies.map((it) => (
              <MediaCard key={it.id} item={it} subtitle={[it.year, it.role].filter(Boolean).join(' · ')} />
            ))}
          </Shelf>
          <Shelf title="Serier">
            {shows.map((it) => (
              <MediaCard key={it.id} item={it} subtitle={it.role || (it.year ? String(it.year) : null)} />
            ))}
          </Shelf>
        </>
      )}
    </div>
  );
}
