// Fragmentet leses og fjernes i iOS-spilleren. Serveren får samme forespørsel.
export function mp3Start(url: string, codec?: string): string {
  return /^(mp3|audio\/mpeg)$/i.test(codec?.trim() ?? '') && /^https?:\/\//i.test(url) && !url.includes('#')
    ? url + '#skjold-mp3' : url;
}
