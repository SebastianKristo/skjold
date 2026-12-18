// Én lagring per delt side om gangen. En ny kladd venter på forrige svar.
// Ved nettfeil blir teksten i minnet til neste forsøk så lenge siden er åpen.
export function lagDeltKø(lagre, feil, vent = 900) {
  const kø = new Map();
  let versjon = 0;
  const send = id => {
    const post = kø.get(id);
    if (!post) return;
    clearTimeout(post.timer);
    if (post.sender) return post.sender;
    const kladd = post.kladd;
    post.sender = (async () => {
      try {
        await lagre(kladd);
        versjon++;
        if (post.kladd === kladd) kø.delete(id);
      } catch (e) { if (kø.has(id)) feil(e); }
      finally { post.sender = null; }
      if (post.kladd !== kladd) return send(id);
    })();
    return post.sender;
  };
  return {
    endre(id, kladd) {
      const post = kø.get(id) || {};
      clearTimeout(post.timer);
      post.kladd = kladd;
      kø.set(id, post);
      post.timer = setTimeout(() => send(id), vent);
    },
    venter: id => kø.has(id),
    versjon: () => versjon,
    async sendAlle() { await Promise.all([...kø.keys()].map(send)); return !kø.size; },
    stopp() { for (const post of kø.values()) clearTimeout(post.timer); kø.clear(); }
  };
}
