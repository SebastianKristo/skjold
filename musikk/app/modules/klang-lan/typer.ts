/** En tjeneste funnet med mDNS/Bonjour på nettet appen er på. */
export type LanTjeneste = { type: string; name: string; host: string; port: number; txt?: Record<string, string> };
/** Svar på Lyrions UDP-oppdagelse (port 3483). */
export type LanLyrion = { host: string; port: number; name?: string };
