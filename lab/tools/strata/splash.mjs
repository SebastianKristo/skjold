// Vi slipper én motor før vi laster den neste. Bare adapterens interne kø kan bytte.
import { execFile } from 'node:child_process';
import { readFile, existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
const path = name => fileURLToPath(new URL('./'+name,import.meta.url));
const python='/Applications/Strata.app/Contents/Resources/control/python/bin/python3.12';
const run=async cmd=>(await promisify(execFile)(python,[path('motor.py'),cmd],{timeout:330000})).stdout;
export const enabled=()=>existsSync(path('.splash-enabled'));
export const primary='qwen4-35b-a3b-iq4-xs';
const endpoint='http://127.0.0.1:18084/v1';
const headers=async()=>({Authorization:'Bearer '+(await promisify(readFile)(path('.splash-key'),'utf8')).trim()});
let busy=false, switching=false, retryAt=0, speed=null;
async function ready(){
  try {
    const r=await fetch(endpoint+'/models',{headers:await headers(),signal:AbortSignal.timeout(2500),redirect:'error'});
    return r.ok && (await r.json()).data?.[0]?.id==='local/qwen';
  } catch {return false;}
}
export async function status(other){
  if(!enabled())return other();
  if(await ready())return {loaded:true,vision:true,model:primary,active:'splash',activity:{in_flight:Number(busy)},
    machine:JSON.parse(await run('memory')),last_timings:{predicted_per_second:speed}};
  const s=await other().catch(()=>null);
  return {...s,loaded:!!s?.loaded||switching,model:primary,vision:!!s?.vision||switching,
    active:s?.loaded?'strata':'starting',activity:{in_flight:Number(busy||switching)}};
}
export async function warm(){
  if(!enabled()||busy||Date.now()<retryAt)return;
  switching=true;
  try {if(!await ready())await run('splash');}
  catch {retryAt=Date.now()+300000;}
  finally {switching=false;}
}
export function record(n,ms){if(n>1&&ms>0)speed=(n-1)*1000/ms;}
export function finish(){busy=false;}
export async function request(payload,signal,other){
  busy=true;
  if(!enabled())return other();
  const image=payload.messages.some(m=>Array.isArray(m.content)&&m.content.some(p=>p.type==='image_url'));
  if(!image&&Date.now()>=retryAt){
    try {
      if(!await ready()){
        switching=true;
        await run('splash');
        switching=false;
      }
      signal.throwIfAborted();
      const r=await fetch(endpoint+'/chat/completions',{method:'POST',redirect:'error',
        headers:{...await headers(),'Content-Type':'application/json'},
        signal:AbortSignal.any([signal,AbortSignal.timeout(240000)]),
        body:JSON.stringify({...payload,model:'local/qwen',chat_template_kwargs:{enable_thinking:false}})});
      if(r.ok&&r.headers.get('content-type')?.includes('text/event-stream'))return r;
      await r.body?.cancel();
    }catch{signal.throwIfAborted();}
    finally{switching=false;}
    retryAt=Date.now()+300000;
  }
  signal.throwIfAborted();
  switching=true;
  try {await run('strata');} finally {switching=false;}
  signal.throwIfAborted();
  return other();
}
