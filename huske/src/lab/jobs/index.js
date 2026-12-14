// Skjold Huske · bakgrunnsjobbene (påminnelsene hvert minutt), med samme form som registerJob i Skjoldlab.
// Ingenting kjører før server.js kaller startJobs(), og aldri i tester (NODE_ENV=test).
const jobs = new Map();
let started = false;
export const jobsAllowed = (env = process.env) => env.NODE_ENV !== 'test';

export function registerJob(name, everyMs, run, { note = '', firstRunAfterMs = null } = {}) {
  const old = jobs.get(name);
  if (old) stop(old);
  const job = { name, everyMs, run, note, firstRunAfterMs, timer: null, first: null, running: false, runs: 0, lastRun: null, lastError: null };
  jobs.set(name, job);
  if (started) schedule(job);
  return job;
}
async function tick(job) {
  if (job.running) return;
  job.running = true;
  try { await job.run(); job.lastError = null; } catch (e) { job.lastError = String(e?.message ?? e).slice(0, 200); console.warn(`[jobber] ${job.name}:`, job.lastError); }
  finally { job.running = false; job.runs++; job.lastRun = Date.now(); }
}
function schedule(job) {
  const start = () => { tick(job); if (job.everyMs) { job.timer = setInterval(() => tick(job), job.everyMs); job.timer.unref?.(); } };
  if (job.firstRunAfterMs != null) { job.first = setTimeout(start, job.firstRunAfterMs); job.first.unref?.(); }
  else if (job.everyMs) { job.timer = setInterval(() => tick(job), job.everyMs); job.timer.unref?.(); }
}
function stop(job) { clearTimeout(job.first); clearInterval(job.timer); job.first = job.timer = null; }
export function startJobs() { if (started || !jobsAllowed()) return false; started = true; for (const j of jobs.values()) schedule(j); return true; }
export function stopJobs() { started = false; for (const j of jobs.values()) stop(j); }
export const jobList = () => [...jobs.values()].map(({ name, everyMs, note, runs, lastRun, lastError }) => ({ name, everyMs, note, runs, lastRun, lastError }));
