import test from 'node:test';
import assert from 'node:assert/strict';
import { kanaler, overlapper, tillegg, utstyr } from '../src/skjold/utstyr.ts';

test('vis bare støttet maskinvare og respekter av-status', () => {
  assert.equal(utstyr(null).rele, undefined);
  assert.equal(utstyr({ night: { on: false } }).natt, false);
  assert.equal(utstyr({ night: { on: true } }).natt, true);
  assert.equal(utstyr({ product: 'node', speakers: true }).rele, undefined);
  assert.equal(utstyr({ usb_pc: 1 }).usb, undefined);
  assert.deepEqual(utstyr({ product: 's1', speakers: false, night: true, usbsw: true, usb_pc: 2, usb_names: ['A','B'] }),
    { rele: false, natt: true, usb: 2, navnUsb: ['A','B'] });
});
test('vis kun Skjold-tillegg og behold ikke hele konfigurasjonen', () => {
  const plugins = [{ id:'xtc', src:'skjold', enabled:true, name:'Lyd', cfg:{ mode:'surround', surround:35, ekstra:123 } },
    { id:'test', src:'lyrion', enabled:true, name:'Annet' }, { id:'../', src:'skjold', enabled:true, name:'Ukjent' }];
  assert.deepEqual(tillegg({ plugins }), [{ id:'xtc', navn:'Lyd', pa:true, modus:'surround', stereo:{}, styrke:35 }]);
});
test('behold eksisterende utganger og avvis dobbeltbruk', () => {
  const par = kanaler('2.0', []);
  assert.equal(overlapper(par),false);
  const rom = kanaler('5.1', par);
  assert.equal(overlapper(rom),true);
  assert.equal(rom[0],par[0]);
  rom[1].host = 'senter.eksempel.no';
  rom[3].host = rom[4].host = 'bak.eksempel.no';
  rom[3].channel = 'L'; rom[4].channel = 'R';
  assert.equal(overlapper(rom),false);
});
