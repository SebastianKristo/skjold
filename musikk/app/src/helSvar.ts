// Et avkuttet svar er ikke et tomt svar: sidene stopper på feltene som mangler.
export class HalvtSvar extends Error {}

/** Leser JSON fra serveren. Et tomt svar er lov. Er `krevHelt` satt, kastes HalvtSvar når teksten er brutt eller ikke er JSON. */
export async function lesJson(res: { text(): Promise<string> }, krevHelt: boolean): Promise<Record<string, unknown>> {
  try {
    const tekst = await res.text();
    return tekst.trim() ? JSON.parse(tekst) : {};
  } catch {
    if (krevHelt) throw new HalvtSvar();
    return {};
  }
}
