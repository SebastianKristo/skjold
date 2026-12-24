import html from "./StudioIntro.html?raw";
// Only the packaged application may adopt a device grant. Keep it in memory.
const platform=window.Capacitor;
const service=({"Notater":"notat","Skriv":"skriv"})["Notater"];
const native=service && platform?.isNativePlatform?.();
const port=service==="notat"?18181:18080;
let active;
let resolveBoot;
window.studioBoot = new Promise(resolve=>{resolveBoot=resolve});
window.studioDevice = {
  get server(){return active?.server},
  get user(){return active?.user},
  get workspace(){return active?.workspace},
  headers(server){
    if(!active || server!==active.server)throw Error("Serveren stemmer ikke.");
    return {Authorization:"Bearer "+active.token};
  },
  logout(){
    const d=active;
    active=undefined;
    if(d)fetch(d.server+"/studio/logout",{method:"POST",headers:{Authorization:"Bearer "+d.token},credentials:"omit",redirect:"error"}).catch(()=>{});
  }
};
async function pair(url){
  async function post(action,data){
    const r=await platform.nativePromise("CapacitorHttp","request",{
      method:"POST",url:url.origin+"/api/pair-"+action,headers:{"Content-Type":"application/json"},
      data,disableRedirects:true,responseType:"json",connectTimeout:8000,readTimeout:10000
    });
    if(r.status===202)return null;
    if(r.status!==200)throw Error("Avvist");
    return r.data;
  }
  const {ref,proof,code}=await post("start",{app:service});
  if(!/^[0-9a-f]{32}$/.test(ref)||!/^[0-9a-f]{64}$/.test(proof)||!/^\d{6}$/.test(code))throw Error("Ugyldig kode");
  const deadline=Date.now()+180000;
  if(!confirm("Skriv inn "+code+" på "+url.host+" og gå tilbake til Notater innen tre minutter."))return false;
  url.hash="pair-"+ref;
  await platform.nativePromise("Browser","open",{url:url.href});
  while(Date.now()<deadline){
    await new Promise(done=>setTimeout(done,1700));
    if(document.hidden)continue;
    const grant=await post("claim",{ref,proof});
    if(!grant)continue;
    if(grant.app!==service||!/^skm_[a-f0-9]{64}$/.test(grant.token))throw Error("Feil tilgang");
    url.port=String(port);
    const server=url.origin;
    async function load(path){
      const res=await fetch(server+path,{headers:{Authorization:"Bearer "+grant.token},credentials:"omit",redirect:"error"});
      if(!res.ok||res.redirected)throw Error("Kunne ikke åpne tjenesten");
      return res.json();
    }
    const user=await load("/api/me");
    const workspace=service==="notat"?await load("/api/workspace"):null;
    if(service==="notat"&&(!Number.isSafeInteger(user.id)||!user.email||!Number.isSafeInteger(workspace.version)))throw Error("Feil profil");
    if(service==="skriv"&&!user.user)throw Error("Feil profil");
    active={server,user,workspace,token:grant.token};
    platform.nativePromise("Browser","close",{}).catch(()=>{});
    return true;
  }
  throw Error("Tiden er ute");
}

const key = "skjold.intro.v5.Notater";
function present() {
  if (!native)resolveBoot();
  if (!native && !matchMedia("(max-width: 679px)").matches) return;
  try { if (localStorage.getItem(key) && (!native || !JSON.parse(localStorage.getItem(key)).device)) return resolveBoot(); } catch {}
  const frame = document.createElement("iframe");
  frame.title = "Sett opp Notater";
  frame.sandbox = "allow-scripts allow-forms";
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483646;border:0;background:#111";
  let pending=false;
  const receive = async event => {
    if(pending)return;
    if (event.source !== frame.contentWindow || event.origin !== "null" || typeof event.data !== "string" || event.data.length>1024) return;
    let data;
    try { data = JSON.parse(event.data); } catch { return; }
    if (data?.app !== "Notater") return;
    if (data.target) {
      let url;
      try { url = new URL(data.target); } catch { return; }
      if (url.protocol !== "https:" || url.username || url.password || url.search ||
          url.pathname !== "/mobil/Notater" || url.hash !== "#connect") return;
      if(!native){window.location.assign(url.href);return;}
      pending=true;
      try {
        if(!await pair(url))return;
        localStorage.setItem(key,JSON.stringify({device:true}));
      } catch {
        alert("Kunne ikke koble til. Sjekk adressen, sertifikatet og tilgangen til Notater.");
        return;
      } finally {pending=false;}
    }
    if(!data.target)try { localStorage.setItem(key,event.data); } catch {}
    window.removeEventListener("message",receive);
    frame.remove();
    resolveBoot();
  };
  window.addEventListener("message",receive);
  frame.srcdoc = html.replace("<meta",'<meta http-equiv="Content-Security-Policy" content="form-action \'none\'"><meta');
  document.body.append(frame);
}
present();
