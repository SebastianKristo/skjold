import type { Entry, Me } from './types';

export function nyDemo(kontor = false) {
  let teller = 0;
  const rader: (Entry & { innhold: string; slettet?: boolean })[] = [];
  function leggTil(path: string, innhold = '') {
    const rad: typeof rader[number] = { id:'demo-'+ (++teller), path, name:path.split('/').pop() || 'Mine filer',
      type:innhold ? 'file' as const : 'folder' as const, size:innhold.length, mime:innhold ? 'text/plain' : '',
      mtime:Date.now(), etag:String(teller), starred:false, shared:false, has_thumb:false, innhold };
    rader.push(rad);
    return rad;
  }
  leggTil('/');
  leggTil('/Fjelltur').starred = true;
  leggTil('/Fjelltur/Pakkeliste.txt','Hodelykt, kart, ullgenser og termos.\nHusk å fylle vann ved hytta.').starred = true;
  leggTil('/Fjelltur/Rute.txt','Fredag kl. 17 møtes vi på stasjonen. Lørdag går vi langs vannet til utsiktspunktet.');
  leggTil('/Hjem');
  leggTil('/Hjem/Hageplan.txt','Så sukkererter og reddiker i mai. Flytt tomatene ut i juni.');
  leggTil('/Velkommen.txt','Her kan du prøve Skjold Drive. Lag mapper, søk, merk favoritter og gjenopprett filer. Alt nullstilles når du går ut av demoen.');
  leggTil('/Utkast.txt','Tidligere utkast').slettet = true;
  if (kontor) {
    for (const navn of ['Turplan.docx','Reisebrev.docx','Turbudsjett.xlsx','Utstyr.xlsx','Fjordtur.pptx','Sommer.pptx'])
      leggTil('/'+navn,navn).starred = true;
  }
  const user: Me = { id:'demo', username:'liv', email:'liv@example.org', name:'Liv Vik', role:'user',
    avatar_url:null, skjold:false, skjold_session:false, ring:false, quota_bytes:10485760, used_bytes:rader.reduce((n,r)=>n+r.size,0) };
  const pins = new Set(['demo-2']);
  const lokal: typeof fetch = async (input, init) => {
    const u = new URL(String(input)), q = u.searchParams, sti = u.pathname, metode = init?.method || 'GET';
    const svar = (data:unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    const feil = () => svar({error:'Krever en tilkoblet server.'},400);
    const b = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    const id = b.id || q.get('id'), path = b.path || q.get('path');
    const rad = rader.find(r => id ? r.id===id : r.path===path);
    const aktive = rader.filter(r=>!r.slettet && r.path!=='/');
    const filer = aktive.filter(r=>r.type==='file');
    const festet = () => aktive.filter(r=>pins.has(r.id));
    const lagring = { used_bytes:user.used_bytes, quota_bytes:user.quota_bytes };
    if (kontor && sti==='/api/kontor') return svar({aktiv:true,ny:['dokument','regneark','presentasjon'],typer:['docx','xlsx','pptx']});
    if (kontor && sti==='/api/kontor/nylige') return svar({entries:filer});
    if (kontor && sti==='/api/kontor/ny') {
      const type = b.slag==='regneark'?'xlsx':b.slag==='presentasjon'?'pptx':'docx';
      const navn = String(b.navn || 'Ny fil '+(teller+1)).replace(/\.(docx|pptx|xlsx)$/i,'');
      const fil = leggTil('/'+navn+'.'+type,navn);
      fil.id = 'ny-'+teller;
      return svar(fil);
    }
    if (sti==='/api/me' && metode==='GET') return svar(user);
    if (sti==='/api/usage') return svar(lagring);
    if (sti==='/api/home') return svar({folders:aktive.filter(r=>r.type==='folder'), files:filer, pins:festet(), storage:lagring});
    if (sti==='/api/recent') return svar(filer);
    if (sti==='/api/starred') return svar(aktive.filter(r=>r.starred));
    if (sti==='/api/search') return svar(aktive.filter(r=>r.name.toLowerCase().includes((q.get('q')||'').toLowerCase())));
    if (sti==='/api/pins' || sti.startsWith('/api/pins/')) {
      if (metode==='POST') pins.add(b.id);
      if (metode==='DELETE') pins.delete(sti.split('/').pop()!);
      return svar(festet());
    }
    if (sti==='/api/files/folder') {
      const forelder = rader.find(r=>r.id===b.parent_id);
      const ny = path || (forelder?.path || '').replace(/\/$/,'')+'/'+b.name;
      if (rader.some(r=>r.path===ny)) return svar({error:'Navnet er i bruk'},409);
      return svar(leggTil(ny));
    }
    if (sti==='/api/trash' || sti==='/api/trash/restore') {
      if (metode==='GET') return svar(rader.filter(r=>r.slettet));
      for (const r of rader.slice()) if (r.slettet && (!b.ids || b.ids.includes(r.id))) {
        if (metode==='DELETE') rader.splice(rader.indexOf(r),1);
        else r.slettet=false;
      }
      return svar({});
    }
    if (sti==='/api/files' && metode==='DELETE') {
      const ids = q.get('ids')?.split(',') || [rad?.id];
      for (const x of aktive.filter(r=>ids.includes(r.id)))
        for (const r of aktive) if (r===x || r.path.startsWith(x.path+'/')) r.slettet=true;
      return svar({});
    }
    if (rad) {
      if (sti==='/api/files' && metode==='GET') return svar({folder:rad,entries:aktive.filter(r=>(r.path.slice(0,r.path.lastIndexOf('/')) || '/')===rad.path)});
      if (sti==='/api/files/download') return new Response(rad.innhold);
      if (sti==='/api/files/info') return svar({ ...rad, pinned: pins.has(rad.id) });
      if (sti==='/api/files/star') { rad.starred=b.starred; return svar(rad); }
      if (sti==='/api/files' && metode==='PATCH') {
        if ('color' in b) rad.color = b.color;
        if ('labels' in b) rad.labels = b.labels;
        if ('starred' in b) rad.starred = b.starred;
        return svar(rad);
      }
      if (sti==='/api/files/rename') {
        const fra=rad.path, til=fra.slice(0,fra.lastIndexOf('/')+1)+b.name;
        if (aktive.some(r=>r.path===til)) return svar({error:'Navnet er i bruk'},409);
        for (const r of aktive) if (r===rad || r.path.startsWith(fra+'/')) r.path=til+r.path.slice(fra.length);
        rad.name=b.name;
        return svar(rad);
      }
    }
    return metode==='GET' ? svar([]) : feil();
  };
  return {user, lokal};
}
