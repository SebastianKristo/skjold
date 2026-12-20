import type { ArtistWithAlbums } from './types';

// Del albumets artistoppslag med artistsiden, også mens forespørselen pågår.
export class ArtistLager {
  private svar = new Map<string, { tid: number; data?: ArtistWithAlbums; jobb: Promise<ArtistWithAlbums> }>();
  private versjon = -1;
  private server = '';
  private token = '';

  forBibliotek(api: { serverUrl: string; token: string }, versjon: number) {
    if (this.server !== api.serverUrl || this.token !== api.token || this.versjon !== versjon) {
      this.svar.clear();
      this.server = api.serverUrl;
      this.token = api.token;
      this.versjon = versjon;
    }
    return this;
  }

  private finn(id: string) {
    const post = this.svar.get(id);
    return post && (!post.data || Date.now() - post.tid < 90_000) ? post : undefined;
  }

  les(id: string) { return this.finn(id)?.data; }
  glem(id: string) { this.svar.delete(id); }

  hent(id: string, last: () => Promise<ArtistWithAlbums>) {
    const funnet = this.finn(id);
    if (funnet) return funnet.jobb;
    const jobb = last();
    this.svar.delete(id);
    if (this.svar.size >= 12) this.svar.delete(this.svar.keys().next().value!);
    this.svar.set(id, { tid: Date.now(), jobb });
    jobb.then(data => {
      if (this.svar.get(id)?.jobb === jobb) this.svar.set(id, { tid: Date.now(), data, jobb });
    }, () => {
      if (this.svar.get(id)?.jobb === jobb) this.glem(id);
    });
    return jobb;
  }
}

export const artistLager = new ArtistLager();
