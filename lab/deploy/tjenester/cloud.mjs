export function returer(o) {
  const adresser = [o.origin];
  if (o.remote?.enabled) {
    const u = new URL(o.remote.url);
    if (u.protocol !== 'https:' || u.origin !== o.offentlig) throw Error('Uventet tunneladresse');
    adresser.push(u.origin);
  }
  return [...new Set(adresser)].map(a => a+'/api/auth/skjold/callback');
}

export async function puls(o, settTunnel) {
  const res = await fetch(o.issuer+'/api/cloud/servers/'+encodeURIComponent(o.serverId), {
    method:'PUT', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json', Authorization:'Basic '+Buffer.from(o.serverId+':'+o.serverSecret).toString('base64')},
    body:JSON.stringify({name:o.rolle==='kalender'?'Skjold Kalender':'Skjold Finans', port:3000,
      upstream:'127.0.0.1', urls:{local:[o.origin],remote:o.remote?.enabled ? o.remote.url : ''}, redirect_uris:returer(o)})
  });
  await res.body?.cancel();
  if (res.status===401 || res.status===404) settTunnel(o.rolle,null);
  if (!res.ok) throw Error('Cloud svarte med '+res.status);
  if (o.remote?.enabled) settTunnel(o.rolle,o.remote.tunnel_token);
}
