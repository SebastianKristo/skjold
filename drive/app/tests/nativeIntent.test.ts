import { expect, test } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';

test.each(['skjolddrive://auth?code=a&state=b', 'skjolddrive://finn?state=b', 'skjolddrive://auth?error=access_denied'])('bare nettleserøkten leser %s i åpen app', path => {
  expect(redirectSystemPath({path, initial:false})).toBeNull();
  expect(redirectSystemPath({path, initial:true})).toBe(path);
});

test.each(['skjolddrive://fil/12', 'skjolddrive://authentic', 'https://drive.example/auth'])('beholder andre lenker %s', path => {
  expect(redirectSystemPath({path, initial:false})).toBe(path);
});
