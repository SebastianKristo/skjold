type Spor = { id: string; sourceId: string };

export function spillerAllerede(spiller: boolean, aktiv?: Spor, valgt?: Spor) {
  return spiller && !!aktiv && !!valgt && aktiv.id === valgt.id && aktiv.sourceId === valgt.sourceId;
}
