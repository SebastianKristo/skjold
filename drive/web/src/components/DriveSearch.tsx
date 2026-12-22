import { useEffect, useRef, useState } from 'preact/hooks';
import { api, type Entry } from '../api';
import { useDrive } from '../ctx';
import { CATEGORIES, kind } from '../format';
import { navigate, searchUrl } from '../router';
import { Icon } from './icons';

export function DriveSearch({ q, setQ, onFilters }: { q: string; setQ: (q:string) => void; onFilters: () => void }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<Entry[]>([]);
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const drive = useDrive();
  const query = q.trim();
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFiles([]);
    setStatus('Søker …');
    const id = setTimeout(async () => {
      try {
        const data = query ? (await api.search({ q: query })).entries : (await api.home()).files;
        if (live) {
          setFiles(data.slice(0, 6));
          setStatus(data.length ? '' : query ? 'Ingen treff' : 'Ingen nylige filer');
        }
      } catch { if (live) setStatus('Kunne ikke hente forslag'); }
    }, query ? 200 : 0);
    return () => { clearTimeout(id); live = false; };
  }, [query, open]);
  function close() { setOpen(false); input.current?.blur(); }
  function search(type?: string) { close(); navigate(searchUrl({ q: query, type })); }
  return <form class="sok drive-sok" role="search" onSubmit={e => { e.preventDefault(); if (query) search(); }}
    onFocusIn={() => setOpen(true)} onFocusOut={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}
    onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}>
    <Icon name="search" size={21}/>
    <input ref={input} type="search" placeholder="Søk i Drive" aria-label="Søk i Drive" value={q}
      onInput={e => { setQ(e.currentTarget.value); setOpen(true); }} />
    {q && <button type="button" class="ikonknapp" aria-label="Tøm søket" onClick={() => { setQ(''); input.current?.focus(); }}><Icon name="close"/></button>}
    <button type="button" class="ikonknapp" onClick={() => { close(); onFilters(); }} title="Søkefiltre" aria-label="Søkefiltre"><Icon name="filter" size={19}/></button>
    {open && <div class="sokeforslag" onMouseDown={e => e.preventDefault()}>
      <div class="soketyper">{CATEGORIES.map(c => <button type="button" key={c.key} onClick={() => search(c.key)}><Icon name={c.icon} size={17}/>{c.name}</button>)}</div>
      <strong>{query ? 'Søkeresultater' : 'Nylige filer'}</strong>
      {status && <p role="status">{status}</p>}
      {files.map(file => <button key={file.id} type="button" onClick={() => { close(); drive.open(file, files); }}>
        <Icon name={file.type==='folder'?'drive':kind(file)==='image'?'image':'file'}/><span class="navn">{file.name}</span></button>)}
      {query && <button type="submit"><Icon name="search"/>Vis alle treff</button>}
    </div>}
  </form>;
}
