// Innloggingsnøkkelen i adresser (src/tokenUrl.ts): tas ut før lagring, legges på igjen ved bruk, bare for egne servere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bildeNokkel, erEgenAdresse, friskAdresse, utenToken } from '../src/tokenUrl.ts';

const SERVERE = ['http://192.168.1.20:4747', 'https://musikk.eksempel.no/'];

test('tokenUrl: kjenner igjen egne API-adresser', () => {
  assert.equal(erEgenAdresse('http://192.168.1.20:4747/api/stream/1?t=abc', SERVERE), true);
  assert.equal(erEgenAdresse('HTTPS://Musikk.Eksempel.no/api/yt/stream/x?t=abc', SERVERE), true);
  assert.equal(erEgenAdresse('https://musikk.eksempel.no/index.html?t=abc', SERVERE), false);
  assert.equal(erEgenAdresse('https://musikk.eksempel.no.ond.no/api/stream/1?t=abc', SERVERE), false);
  assert.equal(erEgenAdresse('https://pod.eksempel.no/ep.mp3?t=123', SERVERE), false);
  assert.equal(erEgenAdresse('file:///data/offline/a.mp3', SERVERE), false);
});

test('tokenUrl: tar nøkkelen ut, men bare hos egne servere', () => {
  assert.equal(utenToken('http://192.168.1.20:4747/api/stream/1?t=abc&maxBitRate=128', SERVERE), 'http://192.168.1.20:4747/api/stream/1?maxBitRate=128');
  assert.equal(utenToken('https://musikk.eksempel.no/api/yt/stream/x?t=abc', SERVERE), 'https://musikk.eksempel.no/api/yt/stream/x');
  // «t» hos andre er deres egen (f.eks. et tidspunkt), og røres ikke.
  assert.equal(utenToken('https://pod.eksempel.no/ep.mp3?t=123', SERVERE), 'https://pod.eksempel.no/ep.mp3?t=123');
  // Andre parametere som begynner på t, står.
  assert.equal(utenToken('https://musikk.eksempel.no/api/x?title=a&t=b&tt=c', SERVERE), 'https://musikk.eksempel.no/api/x?title=a&tt=c');
});

test('tokenUrl: frisk adresse bruker serveren og nøkkelen som gjelder nå', () => {
  // Lagret hjemme med gammel nøkkel, brukt ute med ny.
  assert.equal(
    friskAdresse('http://192.168.1.20:4747/api/yt/stream/x?t=gammel', SERVERE, 'https://musikk.eksempel.no', 'ny nøkkel'),
    'https://musikk.eksempel.no/api/yt/stream/x?t=ny%20n%C3%B8kkel',
  );
  // Lagret uten nøkkel (fra disken).
  assert.equal(friskAdresse('https://musikk.eksempel.no/api/podme/x?a=1', SERVERE, 'https://musikk.eksempel.no', 'k'), 'https://musikk.eksempel.no/api/podme/x?a=1&t=k');
  // Fremmede verter får aldri nøkkelen.
  assert.equal(friskAdresse('https://pod.eksempel.no/ep.mp3', SERVERE, 'https://musikk.eksempel.no', 'k'), 'https://pod.eksempel.no/ep.mp3');
  // Uten server: som den er.
  assert.equal(friskAdresse('https://musikk.eksempel.no/api/x?t=a', SERVERE, '', 'k'), 'https://musikk.eksempel.no/api/x?t=a');
});

test('tokenUrl: bildenøkkelen er lik hjemme og ute, og uten nøkkel', () => {
  const hjemme = bildeNokkel('http://192.168.1.20:4747/api/cover/al-1?size=300&t=a', SERVERE);
  const ute = bildeNokkel('https://musikk.eksempel.no/api/cover/al-1?size=300&t=b', SERVERE);
  assert.equal(hjemme, '/api/cover/al-1?size=300');
  assert.equal(ute, hjemme);
  assert.equal(bildeNokkel('https://bilde.eksempel.no/a.jpg', SERVERE), 'https://bilde.eksempel.no/a.jpg');
});
