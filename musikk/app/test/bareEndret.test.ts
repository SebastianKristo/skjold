import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bareEndret } from '../src/bareEndret.ts';

test('sender bare feltene du har endret, aldri en verdi du ikke har skrevet inn', () => {
  const gamle = { streamBase: 'https://musikk.eksempel.no', streamBaseEnhet: null, lmsUrl: '192.168.1.20:9000' };
  // Ingenting endret: ingenting sendes (heller ikke den gamle offentlige adressen).
  assert.deepEqual(bareEndret({ streamBase: 'https://musikk.eksempel.no', streamBaseEnhet: '', lmsUrl: '192.168.1.20:9000' }, gamle), {});
  // Tømt feltet: sendes som tomt.
  assert.deepEqual(bareEndret({ streamBase: '', streamBaseEnhet: '', lmsUrl: '192.168.1.20:9000' }, gamle), { streamBase: '' });
  // Skrevet inn adressen for Skjold-enhetene: bare den.
  assert.deepEqual(bareEndret({ streamBase: 'https://musikk.eksempel.no', streamBaseEnhet: 'http://192.168.1.20:4747', lmsUrl: '192.168.1.20:9000' }, gamle), { streamBaseEnhet: 'http://192.168.1.20:4747' });
  // Uten innstillinger fra serveren: det som står i feltene.
  assert.deepEqual(bareEndret({ streamBase: 'http://192.168.1.20:4747' }, null), { streamBase: 'http://192.168.1.20:4747' });
});
