import { describe, expect, it } from 'vitest';
import { adresseFra, rettInn } from '../src/egenAdresse.js';

describe('Serverens egen adresse fra forespørselen', () => {
  it('godtar bare http og https med vert og port', () => {
    expect(adresseFra('http', '192.168.1.20:4747')).toBe('http://192.168.1.20:4747');
    expect(adresseFra('https', 'Musikk.Eksempel.no')).toBe('https://musikk.eksempel.no');
    expect(adresseFra('https', 'musikk.eksempel.no:443')).toBe('https://musikk.eksempel.no');
    expect(adresseFra('http', '[fd00::1]:4747')).toBe('http://[fd00::1]:4747');
    expect(adresseFra('https,http', 'musikk.eksempel.no, annen.eksempel.no')).toBe('https://musikk.eksempel.no');
    expect(adresseFra('javascript', 'x')).toBeNull();
    expect(adresseFra('ftp', 'musikk.eksempel.no')).toBeNull();
    expect(adresseFra('http', 'bruker:pw@192.168.1.20')).toBeNull();
    expect(adresseFra('http', '192.168.1.20/ond')).toBeNull();
    expect(adresseFra('http', 'ond.eksempel.no?x=1')).toBeNull();
    expect(adresseFra('http', '192.168.1.20:99999')).toBeNull();
    expect(adresseFra('http', '')).toBeNull();
    expect(adresseFra(undefined, '192.168.1.20')).toBeNull();
  });

  it('rett inn: vert og port må være der forespørselen kom inn, uten proxy', () => {
    expect(rettInn('http://192.168.1.20:4747', { address: '192.168.1.20', port: 4747 }, false)).toBe(true);
    expect(rettInn('http://192.168.1.20:4747', { address: '::ffff:192.168.1.20', port: 4747 }, false)).toBe(true);
    expect(rettInn('http://192.168.1.20:4747', { address: '192.168.1.20', port: 4747 }, true)).toBe(false);
    expect(rettInn('http://192.168.1.21:4747', { address: '192.168.1.20', port: 4747 }, false)).toBe(false);
    expect(rettInn('http://192.168.1.20:80', { address: '192.168.1.20', port: 4747 }, false)).toBe(false);
    expect(rettInn('https://192.168.1.20:4747', { address: '192.168.1.20', port: 4747 }, false)).toBe(false);
    expect(rettInn('http://ond.eksempel.no:4747', { address: '192.168.1.20', port: 4747 }, false)).toBe(false);
  });
});
