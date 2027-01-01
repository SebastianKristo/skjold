import { api } from './api';

// Bruk samme nøkkel som Cover og Backdrop når et bilde går via Musikk-serveren.
export function bildeKilde(url: string, size: number) {
  const uri = api.imageUrl(url, size);
  return { uri, cacheKey: api.imageKey(uri) };
}
