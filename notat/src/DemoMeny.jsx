import React from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import './DemoMeny.css';

export async function hentCloud(endre = false) {
  if (Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('SkjoldDomene')) {
    const { domene } = await registerPlugin('SkjoldDomene').velg({ endre });
    return 'https://hjem.' + domene;
  }
  const key = 'skjold.installasjon.v1';
  const android = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('SkjoldPasskey');
  const gammel = localStorage.getItem(key) || '';
  const svar = android ? (await registerPlugin('SkjoldPasskey').domene({ endre })).domene :
    (!endre && gammel) || window.prompt('Skriv Skjold-domenet ditt, for eksempel eksempel.no', gammel);
  const d = (svar || '').trim().toLowerCase();
  if (!d) throw Error('Avbrutt');
  if (d.length > 248 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) throw Error('Ugyldig domene');
  if (!android) localStorage.setItem(key, d);
  return 'https://hjem.' + d;
}
export function DemoMeny({ skriv = false }) {
  return <div className="demo-meny"><details><summary>Meny</summary>
    <button type="button" onClick={() => location.replace(location.pathname+'?demo=1')}>Prøv demo</button>
    <button type="button" onClick={() => hentCloud().then(url => import('@capacitor/browser').then(({Browser}) => Browser.open({url:url+'/inn?soknad=1'}))).catch(e => { if (e.message !== 'Avbrutt') alert(e.message); })}>Be om konto</button>
    <button type="button" onClick={() => hentCloud(true).catch(e => { if (e.message !== 'Avbrutt') alert(e.message); })}>Endre Skjold-domene</button>
  </details></div>;
}
