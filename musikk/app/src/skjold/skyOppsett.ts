export type Hjem = { id: string; navn: string };
type Oppsett = {
  aktiv: () => boolean;
  status: () => Promise<{ id: string }>;
  hent: (sti: string) => Promise<unknown>;
  cloud: (sted?: string) => Promise<{ hjem?: Hjem[]; kode?: string }>;
  send: (data: { kode: string; auto: true }) => Promise<unknown>;
};

async function nyEnhet(id: string, o: Oppsett) {
  if (!id || !o.aktiv() || (await o.status()).id !== id) return false;
  const data = await o.hent('/api/settings') as { setupDone?: boolean; settings?: { setupDone?: boolean } } | null;
  if ((data?.settings ?? data)?.setupDone !== false) return false;
  const sky = await o.hent('/api/sky') as { koblet?: boolean; demo?: boolean } | null;
  return sky?.koblet === false && !sky.demo && o.aktiv();
}

export async function kobleNy(id: string, o: Oppsett, valgt?: string) {
  if (!await nyEnhet(id, o)) return {};
  const { hjem } = await o.cloud();
  if (!o.aktiv() || !hjem?.length) return {};
  if (!valgt && hjem.length > 1) return { hjem };
  const sted = valgt ?? hjem[0].id;
  if (!hjem.some(h => h.id === sted)) return {};
  const { kode } = await o.cloud(sted);
  if (!kode || !/^[A-Z0-9]{6}$/.test(kode) || !await nyEnhet(id, o) || !o.aktiv()) return {};
  // Også enheten skal avvise automatisk innmelding hvis den allerede er koblet.
  return { svar: await o.send({ kode, auto: true }) };
}
