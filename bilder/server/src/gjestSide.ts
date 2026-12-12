/**
 * Gjestesiden `/g/<nøkkel>` (album delt på e-post, gjest.ts). En egen side uten byggesteg, så den virker også når
 * web-appen ikke er lagt inn. Nøkkelen leses fra adressen i nettleseren og sendes i JSON-kroppen. Alt fra brukere
 * settes med textContent (aldri som HTML).
 */
export function gjestSide(): string {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><meta name="color-scheme" content="dark">
<title>Delt album – Skjold Bilder</title>
<style>
:root{--bg:#0b0b0c;--kort:#151517;--kort2:#1c1c1f;--linje:#26262a;--tekst:#f2f2ee;--dempet:#a1a19b;--gull:#d9a441;--lysgull:#f0c46a}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--tekst);font-family:Sora,'Segoe UI',system-ui,sans-serif}
body{min-height:100vh;background:radial-gradient(800px 320px at 50% -60px,rgba(240,196,106,.10),transparent 70%),var(--bg)}
header{display:flex;align-items:center;gap:12px;padding:18px 20px}
.merke{display:flex;align-items:flex-start;gap:3px;height:22px}.merke i{display:block;width:4px;border-radius:3px;background:var(--tekst)}.merke i:nth-child(3){background:var(--lysgull)}
.ord{font-weight:600;letter-spacing:.22em;font-size:14px}.ord b{font-weight:300;letter-spacing:0;color:var(--lysgull);margin-left:6px;font-size:16px}
main{max-width:1200px;margin:0 auto;padding:8px 16px 80px}
.kort{max-width:440px;margin:7vh auto 0;background:var(--kort);border:1px solid var(--linje);border-radius:20px;padding:28px}
.kort h1{font-size:26px;font-weight:800;margin:20px 0 6px}.dempet{color:var(--dempet)}.liten{font-size:13px}
.eier{display:flex;align-items:center;gap:12px}.avatar{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:rgba(240,196,106,.16);color:var(--lysgull);font-weight:700}
.delt{display:flex;align-items:center;gap:12px;margin-top:18px;padding:12px;border:1px solid var(--linje);border-radius:12px}
.delt span{display:flex;flex-direction:column;gap:2px}
label{display:flex;flex-direction:column;gap:6px;margin:16px 0}label span{font-size:13px;color:var(--dempet)}
input{font:inherit;font-size:16px;padding:12px 14px;border-radius:12px;border:1px solid var(--linje);background:var(--kort2);color:var(--tekst)}
input:focus{outline:2px solid var(--gull);outline-offset:1px}
button,.knapp{font:inherit;font-weight:600;border:0;border-radius:999px;padding:12px 20px;cursor:pointer;background:var(--gull);color:#0b0b0c;text-decoration:none;display:inline-flex;align-items:center;gap:8px}
button.bred{width:100%;justify-content:center}button.sekundaer,.knapp.sekundaer{background:var(--kort2);color:var(--tekst);border:1px solid var(--linje)}
button.lenke{background:none;padding:0;color:var(--lysgull);font-weight:500;border-radius:0}
.topp{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin:12px 0 18px}.topp h1{margin:0;font-size:30px;font-weight:800}.flex{flex:1}
.gjest{display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 12px;border:1px solid var(--linje);border-radius:999px;font-size:13px;color:var(--dempet)}.gjest b{color:var(--tekst)}
.rutenett{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px}
.rute{position:relative;aspect-ratio:1;border-radius:6px;overflow:hidden;background:var(--kort);border:0;padding:0;cursor:pointer}
.rute img{width:100%;height:100%;object-fit:cover;display:block}.rute .video{position:absolute;right:6px;bottom:6px;font-size:11px;padding:2px 7px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff}
.tom{text-align:center;padding:60px 0}
.vis{position:fixed;inset:0;background:rgba(5,5,6,.96);display:none;flex-direction:column;z-index:10}.vis.apen{display:flex}
.vis .linje{display:flex;align-items:center;gap:10px;padding:12px 16px}.vis .bilde{flex:1;display:flex;align-items:center;justify-content:center;min-height:0;padding:0 8px 16px}
.vis img,.vis video{max-width:100%;max-height:100%;object-fit:contain;border-radius:6px}
.rund{width:40px;height:40px;padding:0;justify-content:center;background:var(--kort2);color:var(--tekst);border:1px solid var(--linje)}
.melding{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--kort2);border:1px solid var(--linje);padding:10px 16px;border-radius:999px;display:none}
@media (max-width:600px){.rutenett{grid-template-columns:repeat(3,1fr)}.topp h1{font-size:24px}}
</style></head><body>
<header><span class="merke" aria-hidden="true"><i style="height:12px"></i><i style="height:18px"></i><i style="height:22px"></i><i style="height:18px"></i><i style="height:12px"></i></span><span class="ord">SKJOLD<b>Bilder</b></span></header>
<main id="side"><div class="kort"><p class="dempet">Laster …</p></div></main>
<div class="vis" id="vis" role="dialog" aria-modal="true" aria-label="Bilde">
  <div class="linje"><button class="rund" id="lukk" aria-label="Lukk">✕</button><span class="flex"></span><span id="vis-tekst" class="dempet liten"></span><a class="knapp sekundaer" id="last-ned" download>Last ned</a><button class="rund" id="forrige" aria-label="Forrige">‹</button><button class="rund" id="neste" aria-label="Neste">›</button></div>
  <div class="bilde" id="vis-bilde"></div>
</div>
<div class="melding" id="melding" role="status"></div>
<input type="file" id="fil" accept="image/*,video/*" multiple hidden>
<script>
(function () {
  var nokkel = decodeURIComponent(location.pathname.replace(/^\\/g\\//, '').split('/')[0] || '');
  var side = document.getElementById('side');
  var inv = null, album = null, idx = 0;
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function melding(t) { var m = document.getElementById('melding'); m.textContent = t; m.style.display = 'block'; setTimeout(function () { m.style.display = 'none'; }, 3500); }
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Noe gikk galt'); return j; }); });
  }
  function dato(d) { return new Date(d).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function feil(t) { side.replaceChildren(el('div', { class: 'kort' }, [el('h1', { text: 'Lenken virker ikke' }), el('p', { class: 'dempet', text: t })])); }
  var RETT = { viewer: 'Du kan se albumet.', contributor: 'Du kan se albumet og legge til bilder.' };

  function skjema(info) {
    var input = el('input', { autocomplete: 'name', maxlength: '60', required: '', placeholder: 'Fornavn og etternavn' });
    var knapp = el('button', { class: 'bred', text: 'Åpne' });
    var f = el('form', { class: 'kort' }, [
      el('div', { class: 'eier' }, [el('span', { class: 'avatar', text: (info.eier.name || '?').charAt(0).toUpperCase() }), el('div', {}, [el('div', { class: 'dempet liten', text: info.tjeneste }), el('b', { text: info.eier.name + ' har delt med deg' })])]),
      el('div', { class: 'delt' }, [el('span', {}, [el('b', { text: info.tittel }), el('small', { class: 'dempet', text: info.antall + ' bilder og videoer · ' + RETT[info.rolle] + (info.allow_download ? '' : ' Nedlasting er slått av.') })])]),
      el('h1', { text: 'Hva heter du?' }),
      el('p', { class: 'dempet', text: 'Du trenger ingen konto. Navnet vises for ' + info.eier.name + '.' }),
      el('label', {}, [el('span', { text: 'Navnet ditt' }), input]),
      knapp,
      el('p', { class: 'dempet liten', text: 'Lenken virker til ' + dato(info.utloper) + '.' })
    ]);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!input.value.trim()) return;
      knapp.disabled = true; knapp.textContent = 'Åpner …';
      post('/api/gjest/apne', { nokkel: nokkel, navn: input.value.trim() }).then(function (j) { inv = j.invitasjon; lastAlbum(); })
        .catch(function (err) { knapp.disabled = false; knapp.textContent = 'Åpne'; melding(err.message); });
    });
    side.replaceChildren(f);
    input.focus();
  }

  function fil(a, kind) { return '/api/gjest/album/' + encodeURIComponent(inv) + '/assets/' + encodeURIComponent(a.id) + '/' + kind; }

  function lastAlbum() {
    fetch('/api/gjest/album/' + encodeURIComponent(inv), { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Noe gikk galt'); return j; }); })
      .then(function (j) { album = j; visAlbum(); }).catch(function (e) { feil(e.message); });
  }

  function visAlbum() {
    var glem = el('button', { class: 'lenke', text: 'Glem meg på denne enheten' });
    glem.addEventListener('click', function () { post('/api/gjest/glem').then(function () { location.reload(); }); });
    var knapper = [];
    if (album.rolle === 'contributor') {
      var leggTil = el('button', { text: '+ Legg til bilder' });
      leggTil.addEventListener('click', function () { document.getElementById('fil').click(); });
      knapper.push(leggTil);
    }
    var rutenett = el('div', { class: 'rutenett' });
    album.assets.forEach(function (a, i) {
      var b = el('button', { class: 'rute', 'aria-label': a.original_name || 'Bilde' }, [el('img', { src: fil(a, 'thumb'), alt: '', loading: 'lazy' }), a.type === 'video' ? el('span', { class: 'video', text: 'Video' }) : null]);
      b.addEventListener('click', function () { apne(i); });
      rutenett.appendChild(b);
    });
    side.replaceChildren(
      el('div', { class: 'topp' }, [el('div', {}, [el('div', { class: 'dempet liten', text: 'Delt av ' + album.eier.name }), el('h1', { text: album.album.name })]), el('span', { class: 'flex' })].concat(knapper)),
      el('div', { class: 'gjest' }, [el('span', {}, ['Du er inne som ', el('b', { text: album.navn })]), el('span', { text: '·' }), glem]),
      album.album.description ? el('p', { class: 'dempet', text: album.album.description }) : null,
      el('div', { style: 'height:16px' }),
      album.assets.length ? rutenett : el('div', { class: 'tom dempet', text: 'Albumet er tomt.' })
    );
  }

  function apne(i) {
    idx = (i + album.assets.length) % album.assets.length;
    var a = album.assets[idx];
    var holder = document.getElementById('vis-bilde');
    holder.replaceChildren(a.type === 'video' ? el('video', { src: fil(a, 'video'), controls: '', autoplay: '', playsinline: '' }) : el('img', { src: fil(a, 'preview'), alt: a.original_name || '' }));
    document.getElementById('vis-tekst').textContent = (idx + 1) + ' av ' + album.assets.length + (a.lagt_til_av ? ' · lagt til av ' + a.lagt_til_av : '');
    var ned = document.getElementById('last-ned');
    ned.style.display = album.allow_download ? '' : 'none';
    ned.href = fil(a, 'original');
    document.getElementById('vis').classList.add('apen');
  }
  function lukk() { document.getElementById('vis').classList.remove('apen'); document.getElementById('vis-bilde').replaceChildren(); }
  document.getElementById('lukk').addEventListener('click', lukk);
  document.getElementById('forrige').addEventListener('click', function () { apne(idx - 1); });
  document.getElementById('neste').addEventListener('click', function () { apne(idx + 1); });
  document.addEventListener('keydown', function (e) {
    if (!document.getElementById('vis').classList.contains('apen')) return;
    if (e.key === 'Escape') lukk(); else if (e.key === 'ArrowLeft') apne(idx - 1); else if (e.key === 'ArrowRight') apne(idx + 1);
  });
  document.getElementById('fil').addEventListener('change', function (e) {
    var filer = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    var n = 0;
    melding('Laster opp ' + filer.length + ' …');
    filer.reduce(function (p, f) {
      return p.then(function () {
        var fd = new FormData(); fd.append('filename', f.name); fd.append('file', f, f.name);
        return fetch('/api/gjest/album/' + encodeURIComponent(inv) + '/upload', { method: 'POST', credentials: 'same-origin', body: fd })
          .then(function (r) { if (r.ok) n++; else return r.json().then(function (j) { melding(j.error || 'Opplastingen feilet'); }); });
      });
    }, Promise.resolve()).then(function () { melding(n + ' lagt til'); lastAlbum(); });
  });

  if (!nokkel) return feil('Lenken er ikke hel. Åpne den fra e-posten.');
  post('/api/gjest/info', { nokkel: nokkel }).then(function (info) {
    if (info.invitasjon) { inv = info.invitasjon; lastAlbum(); } else skjema(info);
  }).catch(function (e) { feil(e.message); });
})();
</script></body></html>`;
}
