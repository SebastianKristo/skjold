// Knappen kan stoppe en bestilt start før lydmotoren har meldt avspilling.
// En gammel status med playing=false under innlasting skal ikke gi et ikonbytte.
export function visPause(
  status: { playing: boolean; output: unknown; reconnecting?: boolean },
  starter: boolean, ønskerLyd: boolean, mobil: boolean,
) {
  return status.playing || (mobil && !status.output && !status.reconnecting && starter && ønskerLyd);
}
