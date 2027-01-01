// Valgt utgang følger avspilleren, andre følger sist mottatte enhetsstatus.
export function spillerstatus(o: { connected?: boolean; tilgjengelig?: boolean; playing?: boolean }, aktiv: boolean, aktivLyd: boolean) {
  const av = !aktiv && (!o.connected || o.tilgjengelig === false);
  const spiller = !av && (aktiv ? aktivLyd : !!o.playing);
  const status = av ? 'Frakoblet' : spiller ? 'Spiller nå' : aktiv ? 'Valgt' : 'Tilgjengelig';
  return { av, spiller, status };
}
