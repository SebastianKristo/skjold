// Skjoldlabs lokale grensesnitt mot Strata. Kun én eksplisitt LAN-klient.
// Ingen innkommende URL, nøkkel eller modell får velge hvor data sendes.
import http from 'node:http';
import { isIPv4 } from 'node:net';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

export const MODEL = 'qwen3.8-flash-next-q2_0';
const base = 'http://127.0.0.1:8080/v1';
export const peerAllowed = (ip,peer) => ip === peer && isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
function check(ok,message='Ugyldig forespørsel') {
  if (!ok) throw Object.assign(new Error(message),{status:400});
}

export function translate(body,chat) {
  const opts = body.options ?? {};
  const input = chat ? body.messages : [
    ...(body.system ? [{role:'system',content:body.system}] : []),
    {role:'user',content:body.prompt}
  ];
  check(Array.isArray(input) && input.length && input.length<=512);
  check(!body.images?.length,'Strata er satt opp for tekst uten bildeanalyse.');
  const pending=[];
  const messages=input.map((m,i)=>{
    check(['system','user','assistant','tool'].includes(m?.role));
    check(!m.images?.length && typeof m.content==='string','Strata tar bare tekst.');
    const msg={role:m.role,content:m.content};
    if (m.role==='assistant' && m.tool_calls?.length) {
      msg.tool_calls=m.tool_calls.map((c,k)=>{
        const id=c.id || 'call_'+i+'_'+k, fn=c.function;
        check(typeof fn?.name==='string');
        pending.push({id,name:fn.name});
        return {id,type:'function',function:{name:fn.name,arguments:typeof fn.arguments==='string'?fn.arguments:JSON.stringify(fn.arguments??{})}};
      });
    }
    if (m.role==='tool') {
      const index=pending.findIndex(p=>m.tool_call_id?p.id===m.tool_call_id:!m.tool_name||m.tool_name===p.name);
      check(index>=0,'Mangler verktøykall.');
      msg.tool_call_id=pending.splice(index,1)[0].id;
    }
    return msg;
  });
  const out={model:MODEL,messages,stream:true,stream_options:{include_usage:true},
    chat_template_kwargs:{enable_thinking:body.think===true},
    max_tokens:Number.isInteger(opts.num_predict)&&opts.num_predict>0?Math.min(opts.num_predict,2048):1024};
  for(const k of ['temperature','top_p','seed']) if(Number.isFinite(opts[k]))out[k]=opts[k];
  if(Array.isArray(opts.stop)&&opts.stop.length)out.stop=opts.stop;
  if(body.tools?.length)out.tools=body.tools;
  if(body.format==='json')out.response_format={type:'json_object'};
  else if(body.format && typeof body.format==='object')out.response_format={type:'json_schema',json_schema:{name:'svar',schema:body.format}};
  return out;
}

// Den innebygde Strata-klienten bruker OpenAI-format direkte.
export function nativeRequest(b) {
  check(b.model===MODEL && b.stream===true);
  check(Array.isArray(b.messages) && b.messages.length>0 && b.messages.length<=512);
  let count = 0;
  function part(p) {
    if (p?.type === 'text' && typeof p.text === 'string') return { type: 'text', text: p.text };
    const url = p?.image_url?.url;
    check(p?.type === 'image_url' && typeof url === 'string' && ++count <= 4, 'Bruk inntil fire bilder.');
    const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(url);
    check(match && match[2].length <= 12 * 1024 * 1024, 'Bruk et innebygd JPEG-, PNG- eller WebP-bilde.');
    const bytes = Buffer.from(match[2], 'base64');
    check(bytes.length <= 8 * 1024 * 1024 && bytes.toString('base64') === match[2]);
    const type = bytes.subarray(0,3).toString('hex') === 'ffd8ff' ? 'jpeg'
      : bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ? 'png'
      : bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP' ? 'webp' : '';
    check(type === match[1], 'Ugyldig bilde.');
    return { type: 'image_url', image_url: { url } };
  }
  const messages=b.messages.map(m=>{
    if (m?.role === 'user' && Array.isArray(m.content)) {
      check(m.content.length > 0 && m.content.length <= 16);
      return { role: 'user', content: m.content.map(part) };
    }
    check(['user','assistant','system','tool'].includes(m?.role));
    check(typeof m.content==='string'||(m.role==='assistant'&&m.content==null&&m.tool_calls?.length));
    const {role,content,name,tool_calls,tool_call_id}=m;
    return {role,content,name,tool_calls,tool_call_id};
  });
  if(b.tools)check(Array.isArray(b.tools)&&b.tools.every(t=>t?.type==='function'&&typeof t.function?.name==='string'));
  const out={model:MODEL,messages,stream:true,stream_options:{include_usage:true},
    chat_template_kwargs:{enable_thinking:b.chat_template_kwargs?.enable_thinking===true},
    max_tokens:Number.isInteger(b.max_tokens)&&b.max_tokens>0?Math.min(b.max_tokens,2048):1024};
  for(const key of ['temperature','top_p','seed','stop','tools','tool_choice','response_format'])
    if(b[key]!=null)out[key]=b[key];
  return out;
}

// SSE kan dele tegn, JSON og argumentene til et verktøykall mellom flere nettverkspakker.
export async function* chunks(input) {
  const dec=new TextDecoder(), tools=new Map();
  let buf='',usage={},finish='',done=false;
  for await (const data of input) {
    buf+=dec.decode(data,{stream:true});
    let pos;
    while((pos=buf.indexOf('\n'))>=0) {
      const line=buf.slice(0,pos).trim();buf=buf.slice(pos+1);
      if(!line.startsWith('data:'))continue;
      const raw=line.slice(5).trim();
      if(raw==='[DONE]'){done=true;break;}
      const event=JSON.parse(raw);
      if(event.error)throw Error('Strata-feil');
      if(event.usage)usage=event.usage;
      const choice=event.choices?.[0],d=choice?.delta;
      if(choice?.finish_reason)finish=choice.finish_reason;
      if(d?.content||d?.reasoning_content)yield {content:d.content||'',thinking:d.reasoning_content||''};
      for(const call of d?.tool_calls??[]) {
        const index=call.index??0, t=tools.get(index)??{name:'',args:''};
        t.name+=call.function?.name||''; t.args+=call.function?.arguments||'';
        tools.set(index,t);
      }
    }
    if(done)break;
  }
  if(!done||!finish)throw Error('Ufullstendig svar');
  const calls=Array.from(tools.values(),t=>({function:{name:t.name,arguments:JSON.parse(t.args||'{}')}}));
  yield {done:true,finish,calls,usage};
}

const details={format:'gguf',family:'qwen3',parameter_size:'125B',quantization_level:'Q2_0'};
const model={name:MODEL,model:MODEL,details};
const answer=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
async function readBody(req) {
  check(/^application\/json\b/i.test(req.headers['content-type']??''));
  let len=0;const parts=[];
  for await(const part of req){len+=part.length;check(len<=16*1024*1024,'For stor forespørsel');parts.push(part);}
  try {return JSON.parse(Buffer.concat(parts).toString());}catch{check(false);}
}
export function publicStatus(s) {
  const loaded = s.loaded === true && s.model === MODEL;
  const num = v => Number.isFinite(v) && v >= 0 ? v : null;
  return { loaded, vision: loaded && s.vision?.enabled === true && s.vision?.available === true, model: MODEL, activity: { in_flight: num(s.activity?.in_flight) },
    machine: { ram: { used_gib: num(s.machine?.ram?.used_gib), total_gib: num(s.machine?.ram?.total_gib) },
      gpu: { used_mib: num(s.machine?.gpu?.used_mib) } },
    last_timings: { predicted_per_second: loaded ? num(s.last_timings?.predicted_per_second) : null } };
}

async function readStatus() {
  const r=await fetch(base+'/status',{redirect:'error',signal:AbortSignal.timeout(3000)});
  if (!r.ok) throw Error('Strata svarer ikke');
  return publicStatus(await r.json());
}
async function status() {
  return (await readStatus()).loaded;
}

// Glimt og eldre tekstklienter kan ha hver sin kø på serveren.
// Del den ene aktive modellplassen, også ved samtidige kall fra ulike prosesser.
export function serialQueue(limit=3) {
  const waiting=[];
  let occupied=false;
  function release() {
    const next=waiting.shift();
    if(next)next.start();
    else occupied=false;
  }
  return async signal=>{
    signal.throwIfAborted();
    if(!occupied){occupied=true;return release;}
    if(waiting.length>=limit)throw Object.assign(Error('Køen er full'),{status:429});
    return new Promise((resolve,reject)=>{
      const entry={start(){signal.removeEventListener('abort',cancel);resolve(release);}};
      function cancel(){
        const i=waiting.indexOf(entry);
        if(i>=0)waiting.splice(i,1);
        reject(signal.reason);
      }
      waiting.push(entry);
      signal.addEventListener('abort',cancel,{once:true});
    });
  };
}

export function bridge(host,peer,port=11435) {
  check(peerAllowed(host,host)&&peerAllowed(peer,peer)&&host!==peer,'Velg to ulike private IPv4-adresser');
  const enter=serialQueue();
  const server=http.createServer(async(req,res)=>{
    let timer,leave;
    const start=Date.now(), ctrl=new AbortController();
    res.on('close',()=>ctrl.abort());
    try {
      if(!peerAllowed(req.socket.remoteAddress,peer)||req.headers.host!==host+':'+port||req.headers.origin||req.headers.forwarded||req.headers['x-forwarded-for'])
        return answer(res,403,{error:'Ingen tilgang'});
      const path=req.url;
      if(req.method==='GET' && path==='/v1/status')return answer(res,200,await readStatus());
      if(req.method==='GET' && ['/v1/models','/api/version','/api/ps','/api/tags'].includes(path)){
        const state=await readStatus();
        if(!state.loaded)return answer(res,503,{error:'Strata er ikke klar'});
        if(path==='/v1/models')return answer(res,200,{object:'list',data:[{id:MODEL,object:'model',owned_by:'strata',vision:state.vision}]});
        return answer(res,200,path==='/api/version'?{version:'Strata · Qwen 125B'}:{models:[model]});
      }
      if(req.method!=='POST'||!['/v1/chat/completions','/api/chat','/api/generate','/api/show'].includes(path))
        return answer(res,404,{error:'Ukjent Strata-rute.'});
      if(path==='/api/show')return answer(res,200,{details,capabilities:['completion','tools'],model_info:{'qwen3.context_length':8192}});
      const native=path==='/v1/chat/completions',chat=path==='/api/chat',b=await readBody(req);
      check(b&&typeof b==='object');
      if(!native&&!b.prompt&&!b.messages?.length){
        if(b.keep_alive===0)return answer(res,409,{error:'Strata administreres på verten.'});
        return answer(res,200,{model:MODEL,done:await status(),done_reason:'load'});
      }
      const payload=native?nativeRequest(b):translate(b,chat);
      leave=await enter(AbortSignal.any([ctrl.signal,AbortSignal.timeout(210000)]));
      ctrl.signal.throwIfAborted();
      if (native && payload.messages.some(m => Array.isArray(m.content) && m.content.some(p => p.type === 'image_url')) && !(await readStatus()).vision)
        return answer(res,503,{error:'Strata kan ikke lese bilder nå.'});
      const stream=b.stream!==false;
      if(stream&&!native){
        res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'});
        res.flushHeaders();
        // Tomme linjer holder leseren aktiv mens Strata leser inn konteksten.
        timer=setInterval(()=>{if(!res.writableNeedDrain)res.write('\n');},5000);
      }
      const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(600000)]);
      const result=await fetch(base+'/chat/completions',{method:'POST',redirect:'error',signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!result.ok)throw Object.assign(Error('Strata avviste forespørselen'),{status:result.status===400?400:502});
      if(native){
        check(result.headers.get('content-type')?.includes('text/event-stream'),'Strata returnerte feil format');
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
        for await(const bytes of result.body)if(!res.write(bytes))await once(res,'drain',{signal});
        return res.end();
      }
      let content='',thinking='',first=0;
      for await(const item of chunks(result.body)){
        first ||= Date.now();
        if(!stream){content+=item.content||'';thinking+=item.thinking||'';if(!item.done)continue;}
        const text=stream?item.content||'':content,thought=stream?item.thinking:thinking;
        const message={role:'assistant',content:text,...(thought?{thinking:thought}:{}),...(item.calls?.length?{tool_calls:item.calls}:{})};
        const now=Date.now(),obj={model:MODEL,created_at:new Date(now).toISOString(),done:!!item.done,
          ...(chat?{message}:{response:text,...(thought?{thinking:thought}:{})})};
        if(item.done)Object.assign(obj,{done_reason:item.finish==='length'?'length':'stop',prompt_eval_count:item.usage.prompt_tokens,
          eval_count:item.usage.completion_tokens,total_duration:(now-start)*1e6,prompt_eval_duration:(first-start)*1e6,eval_duration:(now-first)*1e6});
        if(!stream)return answer(res,200,obj);
        if(!res.write(JSON.stringify(obj)+'\n'))await once(res,'drain',{signal});
      }
      res.end();
    }catch(e){
      if(res.destroyed)return;
      const error=e.status===400?e.message:'Strata kunne ikke fullføre forespørselen.';
      if(res.headersSent && req.url==='/v1/chat/completions')res.end('data: '+JSON.stringify({error:{message:error}})+'\n\n');
      else if(res.headersSent)res.end(JSON.stringify({error})+'\n');
      else answer(res,e.status??502,{error});
    }finally{
      clearInterval(timer);leave?.();
    }
  });
  server.on('connection',s=>{if(!peerAllowed(s.remoteAddress,peer))s.destroy();});
  server.requestTimeout=15000;
  return server.listen(port,host);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  bridge(process.env.STRATA_BIND,process.env.SKJOLDLAB_HOST);
