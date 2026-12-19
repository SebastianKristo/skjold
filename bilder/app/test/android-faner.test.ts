import { test } from 'node:test';
import assert from 'node:assert/strict';
import { androidSidebredde, androidFaner, faneAvstand, faneHoyde } from '../src/android-faner.ts';

test('Android har plass til knapper og beholder samme bredde ved fanebytte', () => {
  for (const skjerm of [272, 320, 360, 384, 412, 600]) {
    for (const skrift of [0.85, 1, 1.15, 1.4, 2]) {
      const total = (valgt: number) => {
        const { bredder, venstre } = androidFaner(skjerm, skrift, valgt);
        assert.ok(bredder.every((b) => b >= 48));
        const sum = bredder.reduce((a, b) => a + b, 0);
        assert.ok(sum + 16 + faneAvstand + faneHoyde + 24 <= skjerm + 0.01);
        if (valgt >= 0) assert.ok(venstre + bredder[valgt] <= sum + 0.01);
        return Math.round(sum);
      };
      assert.equal(new Set([-1, 0, 1, 2].map(total)).size, 1);
    }
  }
  assert.equal(androidFaner(360, 1, 0).kompakt, false);
  assert.equal(androidFaner(360, 2, 0).kompakt, true);
});

test('Åpen Fold får sidemeny, smale vinduer og lav liggende telefon får bunnmeny', () => {
  for (const [w, h] of [[740, 830], [830, 740], [600, 480], [1024, 800]] as const) assert.equal(androidSidebredde(w, h), 88);
  for (const [w, h] of [[390, 840], [599, 900], [860, 400]] as const) assert.equal(androidSidebredde(w, h), 0);
});
