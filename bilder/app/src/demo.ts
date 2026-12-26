import type { User } from './types';

export function galleri() {
  const user: User = {id:'demo',email:'liv@example.org',name:'Liv Vik',role:'user'};
  const bilder = ['Fjorden','Oslo','Sommer','Skyer','Regnvær','Natt','Vinter'].map((navn,i)=>({
    id:'demo-'+i,original_name:navn+'.jpg',type:'image',city:i===1?'Oslo':'Stryn',country:'Norge',
    taken_at:new Date(Date.now()-Math.floor(i / 4)*86400000*12).toISOString(),width:1200,height:800,
    is_favorite:i===0||i===2,is_archived:false,is_trashed:false,description:navn
  }));
  let neste=3;
  const album=[{id:'a1',name:'Norgesferien',ids:['demo-0','demo-1','demo-2']},{id:'a2',name:'Årstider',ids:['demo-2','demo-4','demo-6']},{id:'a3',name:'På hytta',ids:['demo-0','demo-3','demo-5']}];
  function kall(sti:string, metode:string, q:Record<string,unknown>, b:Record<string,unknown>) {
    const [, , type, id, handling] = sti.split('/');
    const ids = Array.isArray(b.ids) ? b.ids : [];
    const utvalg = bilder.filter(x=>id ? x.id===id : ids.includes(x.id));
    const aktive = bilder.filter(x=>!x.is_trashed);
    if (sti==='/api/me/storage' && metode==='GET') return { used_bytes: bilder.length * 2400000, quota_bytes: 1000000000 };
    if (sti==='/api/me' && metode==='GET') return user;
    if (type==='timeline') {
      const liste = aktive.filter(x=>x.is_archived===!!q.is_archived && (!q.is_favorite || x.is_favorite));
      const maaneder = Array.from(new Set(liste.map(x=>x.taken_at.slice(0,7))));
      if (id==='buckets') return maaneder.map(bucket=>({bucket,count:liste.filter(x=>x.taken_at.startsWith(bucket)).length}));
      return liste.filter(x=>x.taken_at.startsWith(String(q.bucket)));
    }
    if (type==='assets' && utvalg.length) {
      if (metode==='GET') return utvalg[0];
      if (metode==='DELETE' || metode==='PATCH') {
        for (const x of utvalg) {
          if (metode==='DELETE') x.is_trashed=true;
          if (typeof b.is_favorite==='boolean') x.is_favorite=b.is_favorite;
          if (typeof b.is_archived==='boolean') x.is_archived=b.is_archived;
          if (typeof b.description==='string') x.description=b.description;
        }
        return utvalg[0];
      }
    }
    if (sti==='/api/memories' && metode==='GET') {
      return album.map(a => ({
        title: a.name,
        assets: a.ids.map(id => aktive.find(x => x.id === id && !x.is_archived)).filter(Boolean),
      })).filter(m => m.assets.length);
    }
    if (type==='favorites') return aktive.filter(x=>x.is_favorite);
    if (type==='archive') return aktive.filter(x=>x.is_archived);
    if (type==='trash') {
      const slettet=bilder.filter(x=>x.is_trashed && (!b.ids || ids.includes(x.id)));
      if (id==='restore') for (const x of slettet) x.is_trashed=false;
      if (id==='empty') for (const x of slettet) bilder.splice(bilder.indexOf(x),1);
      return slettet;
    }
    if (type==='search') return aktive.filter(x=>(!q.favorite || x.is_favorite) &&
      [x.city,x.original_name,x.description,x.country].join(' ').toLowerCase().includes(String(q.q||'').toLowerCase()));
    if (type==='albums' && (!handling || handling==='assets')) {
      const vis=(a:typeof album[number])=>{
        const assets=aktive.filter(x=>a.ids.includes(x.id));
        return {...a,assets,asset_count:assets.length,cover_asset_id:assets[0]?.id};
      };
      if (!id && metode==='GET') return album.map(vis);
      if (!id && metode==='POST') {
        const a={id:'a'+(++neste),name:String(b.name),ids:Array.isArray(b.asset_ids)?b.asset_ids:[]};
        album.push(a);return vis(a);
      }
      const a=album.find(x=>x.id===id);
      if (a) {
        if (handling==='assets' && metode==='PUT') a.ids.push(...ids);
        if (handling==='assets' && metode==='DELETE') a.ids=a.ids.filter(i=>!ids.includes(i));
        if (!handling && metode==='DELETE') album.splice(album.indexOf(a),1);
        if (metode==='PATCH' && typeof b.name==='string') a.name=b.name;
        return vis(a);
      }
    }
    if (metode==='GET') return [];
    throw Error('Denne handlingen krever en tilkoblet server.');
  }
  return {user,kall};
}
