// Kun for designvisningen. Ingen forespørsler forlater prosessen.
export const LAN_SOK = true, I_MAC_APPEN = false;
export const udpLyrion = async () => [], ssdp = async () => [];
const rom = [
  ['s1', 'Stue', 'Nordlys', 'Eira', 34],
  ['touch', 'Kjøkken', 'Nordlys', 'Eira', 24],
  ['node', 'Arbeidsrom', 'Etter regnet', 'Myr', 19],
  ['core', 'Ny spiller', '', '', 12],
];
const spillere = rom.map(([product, name, title, artist, volume], i) => ({
  product, name, title, artist, volume, id: product, power: true, playing: i < 2,
  input: 'airplay', position: 74, duration: 243, inputs: ['airplay', 'bt', 'radio', ...(i ? [] : ['usb', 'aux'])],
  speakers: true, usbsw: !i, usb_pc: 1, night: false, mute: false,
  auto_input: true, bt_pairing: false, mix: false, voice: true, hp_automute: true,
  voice_profiles: { no: 'Norsk', trondersk: 'Trøndersk', en: 'Engelsk' }, voice_profile: 'no',
  levels: { airplay: 90, bt: 80, radio: 75, usb: 90, aux: 65 },
  lyrion_player: product, lyrion_server: 'musikk.example.org:9000',
  settings: { setupDone: i !== 3, vmax: 1, vstart: 0, wake: true, clock: true, dim: 1, off: 2,
    ledLevel: 65, ledMode: 'press', nightLight: true, dblPower: 0, saver: 0, tRole: 0, tStandby: 2,
    tOut: 2, tStart: 1, tIdle: 0, tNightMode: 0, tBell: 1, tLydP: 2 },
  stripe: { aktiv: true, on: true, modus: 'rolig', farge: '#D9A441', fart: 4, lysstyrke: 55, snu: false, hjul_snu: false },
  radio: ['Fjord FM', 'Kveldsklang', 'Studio 4'],
  plugins: [['roomeq','Romkorreksjon'],['xtc','Romlig lyd'],['placement','Høyttalerplassering'],['sleep','Sovetimer']].map(([id,name]) =>
    ({ src:'skjold', id, name, enabled: id === 'roomeq', cfg:{ filters:[{}], mode:'stereo', surround:60 } })),
  placement: { layout:'2.0', speakers:[], speakers_eff:[] },
}));
export const browse = async (_type, ms) => {
  if (ms === 3000) await new Promise(resolve => setTimeout(resolve, 1300));
  return spillere.map(d => ({
    name: d.name, host: d.id + '.example.org', port: 8765, type: '_kipultamp._tcp', txt: { id:d.id, product:d.product },
  }));
};
const hjem = new Set();
const versjoner = new Map();
let grupper = [['s1','touch']];
function forlat(id) {
  grupper = grupper.map(g => g.filter(x => x !== id)).filter(g => g.length > 1);
}
function folg(kilde, rom) {
  for (const felt of ['playing','artist','title','input']) rom[felt] = kilde[felt];
}
const svar = value => ({ ok:true, status:200, json:async () => JSON.parse(JSON.stringify(value)) });
const radio = { mode: 'play', time: 60, duration: 243, 'mixer volume': 32, playlist_loop: [{ title: 'Nordlys', artist: 'Eira' }] };
export async function lanFetch(url, init = {}) {
  const { hostname, pathname:p } = new URL(url);
  const b = JSON.parse(init.body || '{}');
  if (p === '/jsonrpc.js') {
    const [spiller, [cmd, mål]] = b.params;
    if (cmd === 'players' && hostname === 'lyrion.local') {
      return svar({result:{players_loop:[{playerid:'radio-demo',name:'Hytteradio',model:'baby',connected:1}]}});
    }
    if (hostname === 'lyrion.local' && spiller === 'radio-demo') {
      if (cmd === 'mixer' && mål === 'volume') radio['mixer volume'] = Number(b.params[1][2]);
      if (cmd === 'pause') radio.mode = Number(mål) ? 'pause' : 'play';
      if (cmd === 'time') radio.time = Number(mål);
      if (cmd === 'playlist') radio.time = 0;
      return svar({result:radio});
    }
    if (cmd === 'sync') {
      if (mål === '-') forlat(spiller);
      else {
        forlat(mål);
        const gruppe = grupper.find(g => g.includes(spiller));
        if (gruppe) gruppe.push(mål);
        else grupper.push([spiller, mål]);
        folg(spillere.find(d => d.id === spiller), spillere.find(d => d.id === mål));
      }
    }
    return svar({result:{syncgroups_loop:grupper.map(g => ({sync_members:g.join(',')}))}});
  }
  const d = spillere.find(s => hostname === s.id + '.example.org') ?? spillere[3];
  if (p === '/api/status') return svar(d);
  if (p === '/api/oppsett') return svar({active:false, ethernet:{state:'connected'}});
  if (p === '/api/sky') {
    if (b.kode === 'DEMO01') hjem.add(d.id);
    return svar({demo:true, koblet:hjem.has(d.id), tilkoblet:hjem.has(d.id), stedNavn:'Prøvehjem'});
  }
  if (p === '/api/settings') {
    Object.assign(d.settings,b);
    if (b.nameCustom) d.name = b.nameCustom;
    return svar({settings:d.settings});
  }
  if (p === '/api/wifi') return svar({ networks:[{ssid:'Skjold Demo',signal:97,active:true,security:'open'}] });
  if (p === '/api/stripe') return svar(Object.assign(d.stripe,b));
  if (p === '/api/update') {
    // Egen prøvestatus per rom. Ingen installasjon på enheten.
    if (init.method === 'POST') versjoner.set(d.id, 'starter');
    const status = versjoner.get(d.id);
    const running = status === 'starter' || status === 'kjører';
    if (running) versjoner.set(d.id, status === 'starter' ? 'kjører' : 'klar');
    const klar = status === 'klar';
    return svar({ current:klar ? '1.4.1' : '1.4.0', latest:'1.4.1', available:!klar,
      running, result:klar ? 'ok' : '', log:running ? ['Simulerer oppdatering …'] : [], can_update:true, demo:true });
  }
  if (p === '/api/plugins') return svar({plugins:d.plugins});
  if (p.startsWith('/api/plugins/')) {
    const plugin = d.plugins.find(v => v.id === p.split('/').pop());
    if (plugin) Object.assign(plugin,b);
  }
  if (p === '/api/placement') return svar(Object.assign(d.placement,b));
  if (p === '/api/placement/devices') return svar({devices:[]});
  if (p === '/api/speakers/search') return svar({results:[]});
  if (p === '/api/speakers') return svar({enabled:false});
  if (p === '/api/presets/order') d.radio = b.order.map(n => d.radio[n-1]);
  if (init.method === 'DELETE') d.radio.splice(Number(p.split('/').pop())-1,1);
  if (p === '/api/presets') {
    if (b.title) d.radio.push(b.title);
    return svar({items:d.radio.map((title,i) => ({n:i+1,title}))});
  }
  if (p === '/api/preset') { d.input='radio'; d.title=d.radio[b.n-1]; d.artist=''; d.playing=true; }
  if (p === '/api/seek' && d.input === 'radio' && d.duration) d.position = Math.max(0, Math.min(d.duration, b.pos));
  if (p === '/api/volume') d.volume=Math.max(0,Math.min(100-d.settings.vmax*10,b.volume ?? d.volume+b.delta));
  if (p === '/api/level') d.levels[b.source]=b.level;
  if (p === '/api/transport') {
    if (b.action === 'playpause') d.playing=!d.playing;
    else [d.title,d.artist]=rom[d.title === 'Nordlys' ? 2 : 0].slice(2,4);
  }
  if (p === '/api/transport' || p === '/api/preset') {
    const gruppe = grupper.find(g => g.includes(d.id));
    for (const rom of spillere) if (gruppe?.includes(rom.id)) folg(d, rom);
  }
  if (p === '/api/voice' && b.profile) d.voice_profile=b.profile;
  if (p === '/api/bt') d.bt_pairing=b.pairing;
  if (p === '/api/usbsw') d.usb_pc=b.pc;
  if (p === '/api/input') d.input=b.input;
  if (p === '/api/mute') d.mute=b.mute;
  if (p === '/api/speaker_relay') d.speakers=b.on;
  if (['power','night','voice','mix','auto_input','hp_automute'].includes(p.slice(5)) && typeof b.on === 'boolean') d[p.slice(5)]=b.on;
  return svar({ok:true});
}
