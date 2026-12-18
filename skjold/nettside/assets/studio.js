(() => {
  'use strict';
  const studio = document.querySelector('section.studio');
  const en = document.documentElement.lang === 'en';
  const t = (no, english) => en ? english : no;
  const icon = id => `<img src="/assets/img/apper/ikon/${id}.png" width="42" height="42" alt="">`;

  const groups = [...document.querySelectorAll('.ap-gruppe:has(.ap-kort)')];
  if (!studio && groups.length) {
    const filter = document.createElement('input');
    filter.type = 'search';
    filter.placeholder = 'Søk etter app eller plattform';
    filter.setAttribute('aria-label', filter.placeholder);
    const status = document.createElement('output');
    document.querySelector('.side-topp').append(filter, status);
    filter.oninput = () => {
      let count = 0;
      groups.forEach(group => {
        let matches = 0;
        group.querySelectorAll('.ap-kort').forEach(card => {
          const match = card.textContent.toLowerCase().includes(filter.value.trim().toLowerCase());
          card.parentElement.hidden = !match;
          if (match) matches++;
        });
        group.hidden = !matches;
        count += matches;
      });
      status.textContent = filter.value ? count + ' treff' : '';
    };
  }
  if (!studio) return;
  const view = studio.querySelector('.visning');
  const home = studio.classList.contains('start');
  const choices = [...studio.querySelectorAll('[data-valg]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const film = document.querySelector('.lydfilm video');
  if (film && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) film.pause();
    }).observe(film);
  }
  const covers = [1, 2, 4, 5].map(n => '/assets/univers/k'+n+'.jpg');
  const photos = ['Nordlys','Porten','Stjerneklart','Hjem'];
  const svg = path => `<svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
  const play = svg('M6 3L21 12 6 21Z');
  const pause = svg('M5 4H10V20H5ZM14 4H19V20H14Z');
  const prev = svg('M5 5H8V19H5ZM19 5L8 12 19 19Z');
  const next = svg('M19 5H16V19H19ZM5 5L16 12 5 19Z');
  let cleanup = () => {};
  function music(panel) {
    panel.classList.add('plate');
    panel.innerHTML = `<div class="omslag">
      <div class="cover"><strong></strong><span>SKJOLD LAB</span></div></div>
      <div class="spiller"><div class="spor"><b></b><small>Skjold Lab</small></div>
      <button class="lik" aria-pressed="false" aria-label="${t('Favoritt','Favourite')}"><svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="1.8" fill="none"><path d="M12 21C-10 7 6-2 12 6 18-2 34 7 12 21Z"/></svg></button>
      <div class="tid"><span>0:00</span><span>0:32</span></div>
      <button aria-label="${t('Forrige spor','Previous track')}">${prev}</button>
      <button class="spill"></button>
      <button aria-label="${t('Neste spor','Next track')}">${next}</button>
      <input type="range" min="0" max="32" value="0" step=".1" aria-label="${t('Spol i låten','Seek')}"></div>`;
    const [heart, back, toggle, forward] = panel.querySelectorAll('button');
    const liked = new Set();
    heart.onclick = () => {
      if (liked.has(track)) liked.delete(track);
      else liked.add(track);
      heart.setAttribute('aria-pressed',liked.has(track));
    };
    const time = panel.querySelector('.tid span');
    const range = panel.querySelector('input');
    const cover = panel.querySelector('.cover');
    let track = 0, sound, tick, started, beat;
    const position = () => tick ? sound.currentTime-started : Number(range.value);
    const progress = value => {
      range.value = value;
      time.textContent = '0:'+String(Math.floor(range.value)).padStart(2,'0');
      range.style.setProperty('--progress', value/32*100+'%');
    };
    function stop() {
      progress(position());
      clearInterval(tick);
      tick = null;
      sound?.suspend();
      toggle.innerHTML = play;
      toggle.setAttribute('aria-label', t('Spill av','Play'));
      studio.classList.remove('spiller-naa');
    }
    // Egen liten synth. Ingen lyd før et trykk på spill.
    function update() {
      const pos = position();
      if (pos >= 32) { stop(); progress(0); return; }
      progress(pos);
      const n = Math.floor(pos*2);
      if (beat === n) return;
      beat = n;
      const root = [146.83, 110, 130.81, 164.81][track];
      const note = [0,7,12,16,19,12,7,14, -3,4,9,12,16,9,4,12][n%16];
      const at = sound.currentTime;
      const osc = sound.createOscillator(), gain = sound.createGain();
      osc.frequency.value = root * 2**(note/12);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(.085, at+.08);
      gain.gain.exponentialRampToValueAtTime(.0001, at+1.85);
      osc.connect(gain).connect(sound.destination);
      osc.start(); osc.stop(at+1.9);
    }
    function start() {
      sound ??= new AudioContext();
      sound.resume();
      started = sound.currentTime - Number(range.value);
      tick = setInterval(update, 70);
      toggle.innerHTML = pause;
      toggle.setAttribute('aria-label', t('Pause','Pause'));
      studio.classList.add('spiller-naa');
      update();
    }
    function select(delta) {
      track = (track+delta+4)%4;
      heart.setAttribute('aria-pressed',liked.has(track));
      cover.style.backgroundImage = 'url("'+covers[track]+'")';
      panel.querySelector('strong').textContent = panel.querySelector('b').textContent = photos[track];
      progress(0);
      if (tick) started = sound.currentTime;
      beat = -1;
    }
    range.oninput = () => { progress(range.value); if (tick) started = sound.currentTime-Number(range.value); };
    back.onclick = () => select(-1);
    forward.onclick = () => select(1);
    toggle.onclick = () => tick ? stop() : start();
    stop(); select(0);
    cleanup = () => { clearInterval(tick); if (sound && sound.state !== "closed") sound.close(); };
  }

  function demo(id, panel) {
    if (id === 'musikk') return music(panel);
    if (id === 'media') {
      panel.innerHTML = `<video playsinline controls preload="none" poster="/assets/video/film-plakat${en?'-en':''}.jpg" src="/assets/video/film-${en?'en':'no'}.mp4"></video>`;
      cleanup = () => panel.querySelector('video').pause();
      return;
    }
    if (id === 'bilder' || id === 'presentasjon') {
      panel.innerHTML = `<img class="foto" alt=""><div class="rull"><button aria-label="${t('Forrige','Previous')}">${prev}</button><output></output><button aria-label="${t('Neste','Next')}">${next}</button></div>`;
      let n = 0;
      const show = d => {
        n = (n+d+4)%4;
        const img = panel.querySelector('img');
        img.alt = photos[n]; img.src = covers[n];
        if (!still.matches) img.animate([{opacity:.3,scale:.975},{opacity:1,scale:1}],{duration:450});
        panel.querySelector('output').textContent = photos[n]+'   ·   0'+(n+1)+' / 04';
      };
      panel.querySelectorAll('button').forEach((b,i) => b.onclick = () => show(i?1:-1));
      show(0); return;
    }
    if (id === 'huske') {
      const tasks = en ? ['Pack a thermos','Charge the camera','Bring a map','Buy trail mix'] : ['Pakke termos','Lade kameraet','Ta med kart','Kjøpe turmiks'];
      panel.innerHTML = `<h3>${t('Fjelltur','Mountain hike')} <output></output></h3>`+tasks.map((line,i)=>`<label><input type="checkbox" ${i===0?'checked':''}><span>${line}</span></label>`).join('');
      panel.onchange = () => panel.querySelector('output').textContent = panel.querySelectorAll(':checked').length+' / 4';
      panel.onchange(); return;
    }
    if (id === 'lyd' || id === 'regneark') {
      const lyd = id === 'lyd';
      const fields = lyd ? ['Stue','Kjøkken','Terrasse'] : ['Tog','Hotell','Mat'];
      panel.innerHTML = '<h3>'+(lyd?'Volum per rom':'Reisebudsjett')+'</h3>'+fields.map((v,i)=>`<label>${v}<input type="range" max="${lyd?100:3000}" value="${[47,24,62][i]*(lyd?1:30)}"><output></output></label>`).join('')+'<b></b>';
      panel.oninput = () => {
        let sum=0;
        panel.querySelectorAll('input').forEach(el => { sum+=Number(el.value); el.nextElementSibling.value=el.value+(lyd?' %':' kr'); });
        if (!lyd) panel.querySelector('b').textContent='Sum   '+sum+' kr';
      };
      panel.oninput(); return;
    }
    if (['dokument','notat','skriv'].includes(id)) {
      panel.innerHTML = '<h3>Turdagbok</h3><textarea maxlength="900" aria-label="Rediger eksempeltekst" spellcheck="false">Fredag 18. desember\n\nVi kom frem i skumringen. Over fjorden lå et smalt belte av grønt lys.</textarea><output></output>';
      const area = panel.querySelector('textarea');
      area.oninput = () => panel.querySelector('output').value = (area.value.match(/\S+/g)||[]).length+' ord · Lagres ikke';
      area.oninput(); return;
    }
    const scenes = {
      torden: [t('Værvarsel','Forecast'), ['Oslo','Bergen','Tromsø'], [['12°',t('Lett skyet · 2 m/s','Partly cloudy · 2 m/s')],['9°',t('Regn · 5 m/s','Rain · 5 m/s')],['−3°',t('Snø · 4 m/s','Snow · 4 m/s')]]],
      kalender: [t('Desember','December'), ['17','18','19'], [['08:15',t('Skole · Musikk','School · Music')],['17:30',t('Middag med familien','Family dinner')],['10:00',t('Tur til fjells','Mountain hike')]]],
      glimt: ['Velg et eksempel',['Pakkeliste','Middag','Turmål'],[['Til turen','Termos, kart, hodelykt og en ekstra genser.'],['På primus','Lag en varm suppe med linser og gulrot.'],['Utsikt','Følg stien langs vannet til utsiktspunktet.']]],
      backup: ['Velg en versjon',['I dag','I går','Mandag'],[['18 filer','Siste kopi · 12:40'],['15 filer','I går · 20:00'],['11 filer','Mandag · 20:00']]],
      drive: ['Mine filer',['Bilder','Arbeid','Musikk'],[['Fjelltur','Nordlys.jpg · 4,2 MB'],['Rapporter','Årsplan.pdf · 2 MB'],['Opptak','Fjorden.wav · 24 MB']]],
      lab: ['Dagen min',['Avgang','Timeplan','Pakker'],[['7 min','Buss til sentrum'],['12:15','Naturfag · Rom 6'],['1 pakke','Klar til henting']]],
      stack: ['Oversikt',['Server','Kalender','Vær'],[['32 %','Prosessor · 4 kjerner'],['14:30','Tannlege'],['12°','Oslo · Lett skyet']]],
      bifrost: ['Velg fane',['Start','Lesing','Musikk'],[['Ny fane','Søk eller skriv en adresse'],['Bibliotek','Bokmerker og historikk'],['Skjold Musikk','Spillelister og album']]],
      kontor: ['Åpne en fil',['Dokument','Regneark','Presentasjon'],[['Turplan','Turen.docx','dokument'],['Utgifter','Budsjett.xlsx','regneark'],['Bilder','Turen.pptx','presentasjon']]]
    };
    for (const name of ['cloud','torget','ikoner']) {
      scenes[name] = [{cloud:'Mine tjenester',torget:'I Torget',ikoner:'Ikonpakken'}[name],['Musikk','Bilder','Torden'],
        ['musikk','bilder','torden'].map(x=>[icon(x),{cloud:'Tilkoblet',torget:'Android',ikoner:'Skjold Ikoner'}[name],x])];
    }
    const [title, tabs, states] = scenes[id];
    panel.innerHTML = '<h3>'+title+'</h3><div class="vis" aria-live="polite"></div><div class="faner">'+tabs.map(tab=>'<button>'+tab+'</button>').join('')+'</div>';
    const buttons = panel.querySelectorAll('button');
    const select = i => {
      const [value, line, link] = states[i];
      panel.querySelector('.vis').innerHTML = `<strong>${value}</strong><span>${line}</span>`+(link?`<a href="/apper/${link}/">Se appen ↗</a>`:'');
      panel.dataset.side=i;
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
    };
    buttons.forEach((b,j)=>b.onclick=()=>select(j));
    select(0);
  }
  function render(id) {
    cleanup(); cleanup = () => {};
    studio.classList.remove('spiller-naa');
    studio.dataset.app=id;
    const choice = choices.find(a=>a.dataset.valg===id);
    choices.forEach(a => a.toggleAttribute('data-aktiv',a===choice));
    choices.forEach(a=>a===choice?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'));
    const title = home ? 'Skjold '+choice.textContent : studio.querySelector('h1 img').nextSibling.textContent;
    const label = home ? `<a href="/apper/${id}/">${title} ↗</a>` : title;
    view.innerHTML = `<div class="statuslinje" aria-hidden="true"><b>09:41</b><i></i>
      <svg width="49" height="13" viewBox="0 0 49 13" fill="currentColor">
      <path d="M1 11V8h2v3zm4 0V6h2v5zm4 0V4h2v7zm4 0V2h2v9z"/>
      <path d="M19 5q6-5 12 0m-10 2q4-3 8 0m-6 2q2-2 4 0" stroke="currentColor" stroke-width="1.6" fill="none"/>
      <rect x="34" y="3" width="14" height="7" rx="2"/></svg></div>
      <div class="bildetekst">${icon(id)}${label}</div>
      <div class="instrument"></div>
      <div class="fottekst">${t('Interaktiv demo','Interactive demo')}</div>`;
    demo(id,view.querySelector('.instrument'));
  }
  const tryButton = studio.querySelector('.proev');
  if (tryButton) tryButton.onclick = event => {
    event.preventDefault();
    view.scrollIntoView({block:'center',behavior:still.matches?'instant':'smooth'});
    const control = view.querySelector('.spill') ?? view.querySelector('button,input,video,textarea');
    control?.focus({preventScroll:true});
    if (!still.matches) view.animate([{scale:1},{scale:1.035},{scale:1}],{duration:600});
  };
  choices.forEach(a=>a.onclick = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    render(a.dataset.valg);
    if (view.getBoundingClientRect().top < 0) view.scrollIntoView({block:'center'});
  });
  render(studio.dataset.app);
  addEventListener('pagehide', () => cleanup());
  addEventListener('pageshow', event => { if (event.persisted) render(studio.dataset.app); });
})();

// Linjene følger formen på et lydsignal. Selve telefonen står stille når den brukes.
(() => {
  const main = document.querySelector('section.studio');
  if (!main) return;
  const wave = document.createElement('div');
  wave.className = 'klang';
  wave.setAttribute('aria-hidden','true');
  const lines = Array.from({length:48},(_,i) => {
    const t = i/47;
    const d = `M${142+75*t},${561-100*t} C${-132+180*t},${302+142*t} ${417-170*t},${89-48*t} 556,${118+120*t} S${663-90*t},${453-100*t} 480,${546-62*t} Q${288+90*t},${674-156*t} ${142+75*t},${561-100*t}Z`;
    return `<path d="${d}" stroke-width="3.6" stroke="url(#signal)"/><path d="${d}" stroke-width="1.2" stroke="white" opacity=".58"/>`;
  }).join('');
  wave.innerHTML = `<svg viewBox="0 0 760 720" fill="none"><defs>
    <linearGradient id="signal" x1="0" y1="0" x2="1" y2=".72">
    <stop stop-color="var(--dyp)"/><stop offset=".23" stop-color="var(--glans)"/>
    <stop offset=".45" stop-color="var(--dyp)"/><stop offset=".62" stop-color="white"/>
    <stop offset=".86" stop-color="var(--dyp)"/><stop offset="1" stop-color="var(--glans)"/>
    </linearGradient></defs><g transform="rotate(-14 380 360)">${lines}</g></svg>`;
  main.prepend(wave);
  const full = matchMedia('(min-width: 960px) and (orientation: landscape) and (prefers-reduced-motion: no-preference)');
  function move(x=0,y=0){
    wave.style.setProperty('--mus-x',x+'px');
    wave.style.setProperty('--mus-y',y+'px');
  }
  main.addEventListener('pointermove', e=>{
    if(full.matches && e.pointerType==='mouse') move((e.clientX/innerWidth-.5)*46,(e.clientY/innerHeight-.5)*34);
  });
  main.addEventListener('pointerleave',()=>move());
  function scroll(){
    move();
    wave.style.setProperty('--rull',full.matches ? Math.min(scrollY/24,32)+'deg':'0deg');
  }
  full.addEventListener('change',scroll);
  addEventListener('scroll',scroll,{passive:true});
  scroll();
})();
