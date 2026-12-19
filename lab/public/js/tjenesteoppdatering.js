const app = location.pathname.split('/').pop();
const navn = new Map('Backup Bilder Drive Glimt Huske Kontor Media Musikk Notat Skriv Stack Torden'.split(' ').map(n => [n.toLowerCase(), n]));
navn.set('notat-api', 'Notat API');
navn.set('bilder-ml', 'Bilder ML');
const finn = s => document.querySelector(s);
const knapp = finn('button'), passord = finn('input'), status = finn('#status');
const sti = '/api/system/update/tjeneste/' + encodeURIComponent(app);
const tittel = navn.get(app);
if (tittel) {
  finn('#navn').textContent = 'Skjold ' + tittel;
  knapp.textContent = 'Oppdater ' + tittel + '-serveren';
  sjekk();
} else status.textContent = 'Ukjent server.';

async function sjekk(start = false) {
  knapp.disabled = true;
  try {
    const svar = await fetch(sti, start ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passord.value }) } : { cache: 'no-store' });
    const data = await svar.json();
    if (!svar.ok) {
      status.textContent = data.error || 'Klarte ikke å oppdatere serveren.';
      if (data.needsPassword) { finn('label').hidden = false; knapp.disabled = false; }
      return;
    }
    finn('label').hidden = !data.passord;
    if (data.versjon) finn('#info').textContent = 'Installert bygg ' + data.versjon + (data.gammel ? ' · Eldre pakkekanal' : '');
    if (app === 'bilder' || (app === 'notat' && data.gammel)) {
      const lenke = finn('#ekstra');
      lenke.hidden = false;
      lenke.href = '/oppdater/' + (app === 'bilder' ? 'bilder-ml' : 'notat-api');
      lenke.textContent = app === 'bilder' ? 'Oppdater også Bilder ML' : 'Oppdater også Notat API';
    }
    const j = data.jobb;
    if (data.opptatt) {
      status.textContent = !j || j.ferdig ? 'Venter på en annen oppdatering …' :
        ({ henter: 'Henter siste versjon …', lager: 'Klargjør …', bytter: 'Bytter versjon …', starter: 'Kontrollerer oppstart …' })[j.steg] || 'Venter …';
      setTimeout(() => sjekk(), 2000);
      return;
    }
    knapp.disabled = false;
    status.textContent = !j ? 'Klar til å sjekke og installere siste versjon.' :
      j.feil ? 'Oppdateringen feilet. Kontroller serveren og loggen til Skjold Oppdaterer.' :
      j.samme ? 'Siste sjekk fant ingen nyere versjon.' : 'Siste oppdatering er fullført. Du kan gå tilbake til appen.';
  } catch { status.textContent = 'Mistet kontakten. Last siden på nytt for å sjekke status.'; }
  finally { passord.value = ''; }
}
finn('form').addEventListener('submit', e => {
  e.preventDefault();
  if (!knapp.disabled && tittel) { status.textContent = 'Starter …'; sjekk(true); }
});
