// Skjolds eget oppsett for Jellyfin-plugins (Metadata og plugins › Konfigurer), i stedet for Jellyfins sider.
// Innstillingene hentes og lagres gjennom Skjold (GET/PUT /api/plugins/:id/configuration). Kjente plugins får
// et eget skjema med norske etiketter (pluginForm.ts); resten bygges fra JSON-en: bryter, tall, tekst og lister.
import { useEffect, useMemo, useState } from 'react';
import { engineApi, type InstalledPlugin } from '../../api/engine';
import { pluginVisual } from '../../components/pluginCatalog';
import { PluginIcon } from '../../components/pluginIcons';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../utils/hooks';
import { buildForm, changedFields, cleanList, SECRET_MASK, type FormField } from './pluginForm';
import { Button, Disclosure, Drawer, Empty, ErrorBox, Loading, Note, NumberField, Row, Select, TextField, Toggle, loadSettings, usePoll } from './ui';

type Config = Record<string, unknown>;

export function PluginSettingsDrawer({ p, category, onClose, onOpenSources }: { p: InstalledPlugin; category?: string | null; onClose: () => void; onOpenSources?: () => void }) {
  const notify = useToast();
  const c = usePoll(() => engineApi.configuration(p.id), 0);
  const [original, setOriginal] = useState<Config | null>(null);
  const [draft, setDraft] = useState<Config | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Nøkkelen nullstiller listefeltene ved «Forkast» og etter lagring
  const [gen, setGen] = useState(0);
  const v = pluginVisual({ name: p.name, id: p.id, description: p.description, category });

  useEffect(() => {
    if (c.data && !original) {
      setOriginal(c.data);
      setDraft(c.data);
    }
  }, [c.data, original]);

  const form = useMemo(() => (original ? buildForm(v.glyph, original) : null), [original, v.glyph]);
  const changes = original && draft ? changedFields(original, draft) : {};
  let jsonError: string | null = null;
  let jsonValue: Config | null = null;
  if (json !== null) {
    try {
      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) jsonError = 'Må være et JSON-objekt';
      else jsonValue = parsed;
    } catch (e) {
      jsonError = (e as Error).message;
    }
  }
  const dirty = json !== null ? !!jsonValue && JSON.stringify(jsonValue) !== JSON.stringify(original) : Object.keys(changes).length > 0;

  const set = (key: string, value: unknown) => setDraft((d) => ({ ...(d ?? {}), [key]: value }));
  const discard = () => {
    setDraft(original);
    setJson(null);
    setGen((g) => g + 1);
  };
  const save = async () => {
    if (!original) return;
    setBusy(true);
    try {
      const saved = await engineApi.saveConfiguration(p.id, json !== null && jsonValue ? jsonValue : changes);
      setOriginal(saved);
      setDraft(saved);
      setJson(null);
      setGen((g) => g + 1);
      notify(`${p.name} er lagret. Noen endringer gjelder først når Jellyfin har startet på nytt.`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      title={`${p.name} – innstillinger`}
      onClose={onClose}
      footer={
        draft && (
          <>
            <Button variant="ghost" size="sm" icon="edit" style={{ marginRight: 'auto' }} onClick={() => (json === null ? setJson(JSON.stringify(draft, null, 2)) : setJson(null))}>
              {json === null ? 'Rediger som JSON' : 'Tilbake til skjemaet'}
            </Button>
            <Button onClick={discard} disabled={!dirty || busy}>
              Forkast
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!dirty || busy || !!jsonError}>
              Lagre
            </Button>
          </>
        )
      }
    >
      <div className="a-plugsheet__head">
        <PluginIcon name={p.name} id={p.id} description={p.description} category={category} size={52} />
        <div style={{ minWidth: 0 }}>
          <div className="a-plugsheet__name">{p.name}</div>
          <div className="num a-faint" style={{ fontSize: 12 }}>
            v{p.version} · {v.category === 'verktoy' ? 'Verktøy' : v.category.charAt(0).toUpperCase() + v.category.slice(1)}
          </div>
          <p className="a-plugsheet__desc">{v.known?.description ?? p.description}</p>
        </div>
      </div>

      {c.error && !c.data ? (
        <ErrorBox error={c.error} onRetry={c.reload} />
      ) : !draft || !form ? (
        <Loading />
      ) : json !== null ? (
        <>
          <p className="a-muted" style={{ margin: 0, fontSize: 13 }}>
            Alle innstillingene som JSON. Hemmelige felt står som {SECRET_MASK} og beholdes hvis du ikke endrer dem.
          </p>
          <textarea className="a-pre a-code" spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} aria-label="Plugin-innstillinger (JSON)" />
          {jsonError && <div className="a-error">Ugyldig JSON: {jsonError}</div>}
        </>
      ) : (
        <>
          <PluginNotes glyph={v.glyph} draft={draft} onOpenSources={onOpenSources} />
          {form.sections.map((s) => (
            <section key={s.title} className="a-plugsheet__sec">
              <h3>{s.title}</h3>
              <div className="agroup">
                {s.fields.map((f) => (
                  <ConfigRow key={`${f.key}-${gen}`} f={f} value={draft[f.key]} original={original?.[f.key]} onChange={(x) => set(f.key, x)} />
                ))}
              </div>
            </section>
          ))}
          {form.rest.length > 0 &&
            (form.custom ? (
              <Disclosure title="Flere innstillinger" description={`${form.rest.length} ${form.rest.length === 1 ? 'innstilling' : 'innstillinger'} til uten norsk oppsett ennå`}>
                <div className="agroup">
                  {form.rest.map((f) => (
                    <ConfigRow key={`${f.key}-${gen}`} f={f} value={draft[f.key]} original={original?.[f.key]} onChange={(x) => set(f.key, x)} />
                  ))}
                </div>
              </Disclosure>
            ) : (
              <section className="a-plugsheet__sec">
                <h3>Innstillinger</h3>
                <p className="a-muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
                  Skjold har ikke eget oppsett for denne pluginen ennå. Feltene er hentet rett fra pluginens innstillinger.
                </p>
                <div className="agroup">
                  {form.rest.map((f) => (
                    <ConfigRow key={`${f.key}-${gen}`} f={f} value={draft[f.key]} original={original?.[f.key]} onChange={(x) => set(f.key, x)} />
                  ))}
                </div>
              </section>
            ))}
          {form.sections.length === 0 && form.rest.length === 0 && (
            <div className="agroup">
              <Empty title="Ingen innstillinger">Denne pluginen har ingenting å stille inn.</Empty>
            </div>
          )}
        </>
      )}
    </Drawer>
  );
}

/** Merknader for enkelte plugins: Skjolds egen TMDB-nøkkel, avvist innlogging, Skjolds egne markører. */
function PluginNotes({ glyph, draft, onOpenSources }: { glyph: string; draft: Config; onOpenSources?: () => void }) {
  const [skjoldKey, setSkjoldKey] = useState<boolean | null>(null);
  useEffect(() => {
    if (glyph !== 'tmdb') return;
    loadSettings().then(
      (s) => setSkjoldKey(!!s.tmdbApiKey),
      () => setSkjoldKey(null),
    );
  }, [glyph]);
  if (glyph === 'tmdb')
    return (
      <div className="agroup">
        <div className="arow">
          <Note
            tone={skjoldKey === false ? 'amber' : undefined}
            action={
              onOpenSources && (
                <Button size="sm" onClick={onOpenSources}>
                  Til Kilder
                </Button>
              )
            }
          >
            <b>Skjolds egen TMDB-nøkkel</b> brukes til episodenavn, personsider og trailere, i tillegg til Jellyfin.{' '}
            {skjoldKey === true ? 'Den er lagt inn.' : skjoldKey === false ? 'Den er ikke lagt inn ennå.' : ''} Den legges inn under Kilder.
          </Note>
        </div>
      </div>
    );
  if (glyph === 'opensubtitles' && draft.CredentialsInvalid === true)
    return (
      <div className="agroup">
        <div className="arow">
          <Note tone="red">OpenSubtitles avviste brukernavnet eller passordet. Skriv dem inn på nytt og lagre.</Note>
        </div>
      </div>
    );
  if (glyph === 'introskipper')
    return (
      <div className="agroup">
        <div className="arow">
          <Note>Skjold finner også intro og rulletekst selv (Intro og forhåndsbilder). Markørene fra Intro Skipper kommer i tillegg.</Note>
        </div>
      </div>
    );
  return null;
}

function ConfigRow({ f, value, original, onChange }: { f: FormField; value: unknown; original: unknown; onChange: (v: unknown) => void }) {
  const stack = f.kind === 'list' || f.kind === 'json' || f.kind === 'url';
  return (
    <Row label={f.label} help={f.help} stack={stack}>
      <ConfigControl f={f} value={value} original={original} onChange={onChange} />
    </Row>
  );
}

function ConfigControl({ f, value, original, onChange }: { f: FormField; value: unknown; original: unknown; onChange: (v: unknown) => void }) {
  // Et felt som var null hos Jellyfin, blir null igjen når det tømmes
  const text = (x: string) => onChange(x === '' && original === null ? null : x);
  switch (f.kind) {
    case 'bool':
      return <Toggle checked={value === true} onChange={onChange} label={f.label} />;
    case 'number':
      return <NumberField value={typeof value === 'number' ? value : Number(value) || 0} onChange={onChange} min={f.min} max={f.max} unit={f.unit} label={f.label} />;
    case 'secret':
      return <TextField secret label={f.label} value={String(value ?? '')} onChange={text} placeholder={f.placeholder} />;
    case 'url':
      return <TextField wide mono inputMode="url" label={f.label} value={String(value ?? '')} onChange={text} placeholder={f.placeholder} />;
    case 'select': {
      const opts = f.options ?? [];
      // Jellyfin sender oppramstyper som tekst; eldre versjoner kan sende tallet
      const cur = value === null || value === undefined ? '' : typeof value === 'number' ? (opts.filter((o) => o.value !== '')[value]?.value ?? String(value)) : String(value);
      const list = opts.some((o) => o.value === cur) ? opts : [...opts, { value: cur, label: cur }];
      return <Select label={f.label} value={cur} options={list} onChange={(x) => onChange(x === '' ? null : x)} />;
    }
    case 'list':
      return <ListEditor label={f.label} value={Array.isArray(value) ? value : []} placeholder={f.placeholder} onChange={onChange} />;
    case 'json':
      return <JsonEditor label={f.label} value={value} onChange={onChange} />;
    default:
      return <TextField label={f.label} value={value === null || value === undefined ? '' : String(value)} onChange={text} placeholder={f.placeholder} suffix={f.unit} />;
  }
}

/** Enkel liste: én linje per verdi, med «Legg til» og «Fjern». */
function ListEditor({ label, value, placeholder, onChange }: { label: string; value: unknown[]; placeholder?: string; onChange: (v: unknown[]) => void }) {
  const numeric = value.length > 0 && value.every((x) => typeof x === 'number');
  const [items, setItems] = useState<string[]>(() => value.map(String));
  const update = (next: string[]) => {
    setItems(next);
    onChange(cleanList(next, numeric));
  };
  return (
    <div className="a-plist">
      {items.length === 0 && <div className="a-faint" style={{ fontSize: 13 }}>Ingen ennå.</div>}
      {items.map((x, i) => (
        <div key={i} className="a-plist__row">
          <TextField wide mono label={`${label} ${i + 1}`} value={x} placeholder={placeholder} onChange={(v) => update(items.map((y, j) => (j === i ? v : y)))} />
          <Button size="sm" variant="ghost" iconOnly icon="trash" aria-label={`Fjern ${x || 'linjen'}`} onClick={() => update(items.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div>
        <Button size="sm" icon="plus" onClick={() => setItems([...items, ''])}>
          Legg til
        </Button>
      </div>
    </div>
  );
}

function JsonEditor({ label, value, onChange }: { label: string; value: unknown; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <textarea
        className="a-pre a-code a-code--small"
        spellCheck={false}
        aria-label={label}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setError(null);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      />
      {error && <div className="a-error">Ugyldig JSON: {error}</div>}
    </>
  );
}
