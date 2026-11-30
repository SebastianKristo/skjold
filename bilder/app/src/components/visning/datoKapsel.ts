// Teksten i kapselen øverst i visningen: «I dag / 17:48», «I går / 09:05» eller «19. nov. 2026 / 12:01».
// Ren logikk, så den kan testes.

const MND = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];

const samme = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function datoKapsel(iso: string, na = new Date()): { dag: string; tid: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { dag: '', tid: '' };
  const igar = new Date(na.getFullYear(), na.getMonth(), na.getDate() - 1);
  const dag = samme(d, na) ? 'I dag' : samme(d, igar) ? 'I går' : `${d.getDate()}. ${MND[d.getMonth()]} ${d.getFullYear()}`;
  const tid = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { dag, tid };
}
