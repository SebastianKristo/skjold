type Entry = { id: string; title: string; runtime: number };
type Record = { id: string; name: string; created: number; items: Entry[] };

export function schedule(row: Record, now: number) {
  const { id, name, items } = row;
  const order = items.map(x => x.id);
  const cycle = items.reduce((sum, x) => sum + x.runtime, 0);
  if (!cycle) throw new Error('Kanalen mangler spillbare titler.');
  let offset = Math.max(0, now - row.created) / 1000 % cycle;
  let i = 0;
  while (i + 1 < items.length && offset >= items[i].runtime) offset -= items[i++].runtime;
  let start = now - Math.round(offset * 1000);
  const programs = Array.from({ length: 8 }, (_, j) => {
    const item = items[(i + j) % items.length];
    const end = start + Math.round(item.runtime * 1000);
    const program = { id: item.id, title: item.title, start, end };
    start = end;
    return program;
  });
  return { id, name, order, count: order.length, programs };
}

// Each Electron server and website has its own origin. Separate profiles within it.
export function localChannels(user?: string) {
  if (!user) throw new Error('Velg en profil først.');
  const key = 'media.channels.v1.' + user;
  const read = (): Record[] => JSON.parse(localStorage.getItem(key) ?? '[]');
  const save = (rows: Record[]) => localStorage.setItem(key, JSON.stringify(rows));
  return {
    list: () => read().map(row => schedule(row, Date.now())),
    remove: (id: string) => save(read().filter(row => row.id !== id)),
    add(name: string, items: Entry[]) {
      const rows = read();
      if (rows.length >= 12) throw new Error('Du kan ha opptil 12 kanaler.');
      if (!name.trim() || name.trim().length > 64 || !items.length || items.length > 100 ||
          items.some(x => !Number.isFinite(x.runtime) || x.runtime <= 0))
        throw new Error('Velg navn og 1–100 titler med kjent varighet.');
      const id = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      save([...rows, { id, name: name.trim(), created: Date.now(), items }]);
    }
  };
}
