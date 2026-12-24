import type { Parcel, Address } from "./data";
import { ruter } from "./skjoldPlassholder";

type Entry = {
  id: string; carrier: string; name: string; stage: 0 | 3; created: number;
  sender?: Address; recipient?: Address; delivery?: Address; archive?: boolean;
  date: string; title: string; icon: string;
};
type Library = { account:string; revision:number; items: Entry[] };
type Device = {origin:string; token:string};
let current: (Device & {library:Library}) | undefined;
let listener: ((items: Parcel[] | null)=>void) | undefined;

async function send(device:Device, path:string, body:object) {
  const response=await fetch(device.origin+path, {
    method:"POST", redirect:"error", credentials:"omit",
    headers:{Authorization:"Bearer "+device.token,"Content-Type":"application/json"},
    body:JSON.stringify(body)
  });
  if(response.status===401 || response.status===403) {
    if(device===current) disconnect();
    throw Error("Tilgangen er utløpt. Logg inn igjen.");
  }
  if(response.status===400) throw Error("Kontroller pakkedataene. Hvis biblioteket er endret på en annen enhet, hent det på nytt.");
  if(!response.ok || response.redirected) throw Error("Fikk ikke kontakt med Skjold OS.");
  return response.json();
}
function disconnect(){
  current=undefined;
  listener?.(null);
}
async function read(device:Device) {
  const library:Library=await send(device,"/api/share/library",{});
  if(!Array.isArray(library.items)||!Number.isSafeInteger(library.revision)||!library.account)
    throw Error("Ugyldig bibliotek");
  const rows=library.items.map((p):Parcel=>({
    id:p.id,carrier:p.carrier,name:p.name,stage:p.stage,archived:p.archive,
    day:Math.floor((p.created-Date.now())/86400000),origin:"Skjold OS",
    addresses:{sender:p.sender,recipient:p.recipient,delivery:p.delivery},
    event:p.stage===3?"home":"label",seen:true,
  }));
  return {library,rows};
}
export const api = {
  subscribe(fn:NonNullable<typeof listener>){
    listener=fn;
    return ()=>{if(listener===fn)listener=undefined};
  },
  async useSkjoldDevice(origin:string,token:string,_profile:unknown) {
    const device={origin,token};
    const {library,rows}=await read(device);
    if(!listener || current)throw Error("Kan ikke åpne biblioteket");
    current={...device,library};
    listener(rows);
  },
  async reload(){
    const d=current;
    if(!d)return;
    const {library,rows}=await read(d);
    if(d!==current)return;
    if(library.account!==d.library.account){disconnect();return;}
    d.library=library;
    listener?.(rows);
  },
  async save(rows:Parcel[]){
    const d=current;
    if(!d)throw Error("Logg inn igjen");
    const previous=new Map(d.library.items.map(p=>[p.id,p]));
    const items=rows.map((p):Entry=>{
      if(p.step!=null)throw Error("Demopakker kan ikke lagres i Skjold OS.");
      const old=previous.get(p.id);
      const delivered=p.stage===3;
      return {...old,id:p.id,carrier:p.carrier,name:p.name,archive:!!p.archived,
        sender:p.addresses?.sender,recipient:p.addresses?.recipient,delivery:p.addresses?.delivery,
        stage:delivered?3:0,icon:delivered?"package-check":"package",created:old?.created??Date.now(),
        title:delivered?"Levert":"Venter på sporing",date:delivered?"Levert":"Lagret"};
    });
    const data={...d.library,items};
    const result=await send(d,"/api/share/save",data);
    if(result.revision!==data.revision+1)throw Error("Ukjent lagringsstatus");
    d.library={...data,revision:result.revision};
  },
  async logout(){
    const d=current;
    disconnect();
    if(d)await send(d,ruter.F9tjeneste,{});
  }
};
