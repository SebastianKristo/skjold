import { S, api, esc, icon, uploadReceipt, today, shiftMonth, monthName } from './core.js';
import { orb } from './ui-felles.js';
import { calendarIcon } from './kalender.js';

export const setupNeeded = () => S.boot.firstRun && !S.boot.settings.webSetupDone;
export const serviceEnabled = page => page === 'ai' ? S.boot.settings.webGlimt !== false
  : page === 'finn' ? (S.boot.settings.webFinn ?? !setupNeeded()) : true;

const steps = ['Tjenester','Kalender','Bolig','Kvitteringer'];
const titles = ['Velkommen til Skjold Finans','Når starter måneden din?','Hvilken bolig gjelder det?','Legg til din første kvittering'];
const descriptions = [
  'Velg hva du vil bruke. Du kan endre valgene i Innstillinger.',
  'Bruk kalendermåneden, eller start på lønningsdagen. Oversikten grupperer utgiftene etter datoen du velger.',
  'Samle utgifter for en bolig du eier eller leier. Du kan også dele en bolig med andre.',
  'Last opp bilder eller PDF-filer. Du kan kontrollere beløp og kategori under Kvitteringer før du bokfører.'
];

function period(day) {
  const now = today();
  const start = shiftMonth(now.slice(0,7), Number(now.slice(-2)) < day ? -1 : 0);
  const [year,month] = start.split('-').map(Number);
  const last = new Date(Date.UTC(year,month,day-1)).toISOString();
  return `${day}. ${monthName(start)} – ${Number(last.slice(8,10))}. ${monthName(last.slice(0,7))}`;
}

export function openSetup(onDone) {
  if (document.querySelector('.web-setup')) return;
  const first = setupNeeded();
  const options = {webGlimt:serviceEnabled('ai'),webFinn:serviceEnabled('finn'),monthStart:S.boot.settings.monthStart || 1};
  const dialog = document.createElement('dialog');
  dialog.className = 'web-setup';
  dialog.setAttribute('aria-labelledby','setup-title');
  document.body.append(dialog);
  let step = 0, mode = '', name = '', type = 'Leilighet', busy = false;
  let homes = S.txFolders ?? [], created = '', files = [], uploaded = 0;
  const request = `Hei! Kan du invitere meg til boligen i Skjold Finans? Velg boligen og åpne Tilganger. Brukernavnet mitt er ${S.boot.me.username || S.boot.me.name}.`;
  const find = selector => dialog.querySelector(selector);
  const action = (key,label,cls='') => `<button type="button" class="${cls}" data-setup="${key}">${label}</button>`;
  function service(key,mark,title,subtitle) {
    return `<button type="button" class="setup-service" data-setup="${key}" role="switch" aria-checked="${options[key]}">
      <span class="setup-mark">${mark}</span><span><b>${title}</b><small>${subtitle}</small></span><i></i></button>`;
  }
  function content() {
    if (step === 0) return service('webGlimt',orb(32),'Glimt i søk','Still spørsmål om utgiftene dine i søkefeltet.') +
      service('webFinn','<svg viewBox="0 0 32 20" width="32" aria-hidden="true"><path fill="#0865ed" d="M1 19V1h4q11 0 11 12v6Z"/><path fill="#00baf4" d="M17 1h14v18H17z"/></svg>','FINN-handler','Få en egen side for kjøp og salg på FINN.') +
      '<small>Vanlig søk og kvitteringslesing fungerer uansett hva du velger.</small>';
    if (step === 1) return `<label class="setup-field">Første dag i måneden<select name="start">${Array.from({length:28},(_,i)=>
      `<option value="${i+1}" ${i+1===options.monthStart?'selected':''}>${i+1}. hver måned</option>`).join('')}</select></label>
      <div class="setup-period">${calendarIcon}<span>Gjeldende periode<strong aria-live="polite">${period(options.monthStart)}</strong></span></div>`;
    if (step === 2) {
      if (created) return `<div class="setup-period">${icon('home',24)}<span>Boligen er opprettet<strong>${esc(created)}</strong></span></div>`;
      return `${homes.length ? `<small>Dine boliger · ${homes.map(h=>esc(h.name)).join(', ')}</small>` : ''}
        <div class="setup-choices">${action('new','Opprett bolig',mode==='new'?'chosen':'')}${action('invite','Be om invitasjon',mode==='invite'?'chosen':'')}</div>
        ${mode==='new' ? `<label class="setup-field">Navn på bolig<input name="home" maxlength="60" placeholder="F.eks. Leiligheten i Oslo" value="${esc(name)}"></label>
          <label class="setup-field">Boligtype<select name="type">${['Leilighet','Enebolig','Rekkehus','Hytte','Annet'].map(t=>`<option ${type===t?'selected':''}>${t}</option>`).join('')}</select></label>` : ''}
        ${mode==='invite' ? `<label class="setup-field">Send denne meldingen til eieren<textarea readonly>${esc(request)}</textarea></label>${action('copy','Kopier melding')}` : ''}`;
    }
    return `<label class="setup-upload">${icon('scan',30)}<b>Velg kvitteringer</b><small>Bilder eller PDF · én fil per kvittering</small>
      <input type="file" multiple accept="image/*,application/pdf" aria-label="Velg kvitteringer"></label>
      ${uploaded ? `<small>Sendt til behandling · ${uploaded}</small>` : ''}
      ${files.map((file,i)=>`<div class="setup-file"><span>${esc(file.name)}</span><button data-remove="${i}" aria-label="Fjern ${esc(file.name)}">×</button></div>`).join('')}`;
  }
  function draw() {
    const last = step === steps.length-1;
    const title = last && (uploaded || S.boot.reviewCount || S.boot.hasData) ? 'Legg til kvitteringer' : titles[step];
    const next = last ? (files.length ? 'Last opp og fullfør' : 'Fullfør') : step===2 && mode==='new' && !created ? 'Opprett og fortsett' : 'Fortsett';
    dialog.innerHTML = `<div class="setup-shell">
      <header><span><img src="/assets/finans/icons/icon-192.png" alt="">Skjold Finans</span>${action('close',first?'Hopp over oppsett':'Lukk','quiet')}</header>
      <main>
        <div class="setup-progress"><span>Steg ${step+1} av ${steps.length}</span><b>${steps[step]}</b></div>
        <ol>${steps.map((label,i)=>`<li ${i===step?'aria-current="step"':''} class="${i<=step?'reached':''}"><span>${label}</span></li>`).join('')}</ol>
        <section>
          <div class="setup-symbol">${[icon('ov',28),calendarIcon,icon('home',26),icon('kv',27)][step]}</div>
          <h1 tabindex="-1" id="setup-title">${title}</h1><p>${descriptions[step]}</p>
          <div class="setup-content">${content()}</div>
          <div role="status"></div>
          <footer>${step ? action('back','Tilbake','quiet') : ''}<span></span>${step===2 && !created && mode==='new' ? action('skip','Hopp over','quiet') : ''}${action('next',next,'primary')}</footer>
        </section>
      </main></div>`;
    dialog.scrollTop = 0;
    find('h1').focus({preventScroll:true});
  }
  function status(text) { find('[role=status]').textContent = text; }
  async function finish(skip) {
    if (!skip) {
      while (files.length) {
        status(`Laster opp ${uploaded+1} av ${uploaded+files.length} …`);
        const result = await uploadReceipt(files[0]);
        if (!result.id && !result.pending48) throw new Error('Kontroller opplastingen under Kvitteringer.');
        uploaded++;
        files.shift();
      }
    }
    const json = skip ? {webSetupDone:true,webFinn:false} : {...options,webSetupDone:true};
    const saved = await api('/settings',{method:'PUT',json});
    if (!saved.webSetupDone) throw new Error('Serveren støtter ikke lagring av oppsett ennå.');
    S.boot.settings = saved;
    await onDone();
    dialog.close();
  }
  dialog.onchange = e => {
    const field = e.target;
    if (field.name === 'start') {
      options.monthStart = Number(field.value);
      find('.setup-period strong').textContent = period(options.monthStart);
    }
    if (field.name === 'type') type = field.value;
    if (field.type === 'file') { files.push(...field.files); draw(); }
  };
  dialog.oninput = e => { if (e.target.name === 'home') name = e.target.value; };
  dialog.onclick = async e => {
    const button = e.target.closest('button');
    if (!button || busy) return;
    const key = button.dataset.setup;
    if (button.dataset.remove != null) { files.splice(Number(button.dataset.remove),1); return draw(); }
    if (key === 'webGlimt' || key === 'webFinn') {
      options[key] = !options[key];
      button.setAttribute('aria-checked',String(options[key]));
      return;
    }
    if (key === 'new' || key === 'invite') { mode=key; draw(); find('input,textarea')?.focus(); return; }
    if (key === 'copy') {
      try { await navigator.clipboard.writeText(request); status('Meldingen er kopiert. Send den til eieren av boligen.'); }
      catch { find('textarea').select(); status('Kopier den markerte teksten og send den til eieren.'); }
      return;
    }
    if (key === 'back') { step--; return draw(); }
    if (key === 'close' && !first) return dialog.close();
    busy = true;
    dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
    try {
      if (key === 'close' || step === 3) {
        status('Lagrer oppsett …');
        return await finish(key==='close');
      }
      if (step===2 && mode==='new' && key==='next' && !created) {
        if (!name.trim()) throw new Error('Gi boligen et navn før du fortsetter.');
        status('Oppretter bolig …');
        await api('/folders',{method:'POST',json:{name:name.trim(),type}});
        created = name.trim();
      }
      step++;
      draw();
    } catch (error) {
      draw();
      status(error.message || 'Prøv igjen.');
    } finally {
      busy=false;
      dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);
    }
  };
  dialog.oncancel = e => {
    if (busy || first) e.preventDefault();
    if (first && !busy && step > 0) { step--; draw(); }
  };
  dialog.onclose = () => dialog.remove();
  draw();
  dialog.showModal();
  find('h1').focus();
  api('/folders').then(list=>{
    homes = list;
    if (dialog.open && !busy && step===2 && !mode) draw();
  }).catch(()=>{});
}
