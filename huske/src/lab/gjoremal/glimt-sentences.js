// Skjold Huske · feltene placeName, after og mentions fra Glimt (samme utdata som i Skjoldlab, så oppgaver hentet fra
// Skjoldlab beholder dem), og kjedeleddene foran POST/PATCH /api/tasks, som bare slipper forespørselen videre her.
export const extraOut40 = (r) => { let m = []; try { m = JSON.parse(r?.mentions ?? '[]'); } catch { m = []; } return { placeName: r?.place_name ?? null, after: r?.after_id ?? null, mentions: Array.isArray(m) ? m : [] }; };
export async function tasksAfter40(c, next) { await next(); }
export async function tasksCreate40(c, next) { await next(); }
