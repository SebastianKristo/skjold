import {Alert, AppState, Linking} from 'react-native';
import {api} from './account';

const app = 'huske';
const port = 18383;
async function post(base:string, method:string, body:Record<string,string>, signal:AbortSignal) {
  const result=await fetch(base+'/api/pair-'+method,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    credentials:'omit',redirect:'error',signal
  });
  if (!result.ok || result.redirected) throw Error('Avvist');
  return result.status===202 ? null : result.json();
}

export async function pair(target:string, signal:AbortSignal) {
  const base=target.split('/mobil/')[0];
  const endpoint=base.replace(/:\d+$/,'')+':'+port;
  const {code,proof,ref}=await post(base,'start',{app},signal);
  if(!/^[0-9]{6}$/.test(code)||!/^[a-f0-9]{64}$/.test(proof)||!/^[a-f0-9]{32}$/.test(ref))throw Error('Ugyldig svar');
  const deadline=Date.now()+180000;
  if(signal.aborted)return false;
  const accepted=await new Promise<boolean>(resolve=>{
    Alert.alert('Koden din er '+code,'Skriv inn koden på '+base+' og gå tilbake til appen. Den er gyldig i tre minutter.',[
      {text:'Avbryt',style:'cancel',onPress:()=>resolve(false)},
      {text:'Åpne Skjold OS',onPress:()=>resolve(true)}
    ],{cancelable:false});
  });
  if(!accepted||signal.aborted)return false;
  await Linking.openURL(target.replace('#connect','#pair-'+ref));
  while(Date.now()<deadline&&!signal.aborted) {
    await new Promise<void>(resolve=>setTimeout(resolve,1800));
    if(AppState.currentState!=='active'||signal.aborted)continue;
    const grant=await post(base,'claim',{ref,proof},signal);
    if(!grant)continue;
    if(grant.app!==app||!/^skm_[a-f0-9]{64}$/.test(grant.token))throw Error('Ugyldig tilgang');
    const me=await fetch(endpoint+'/api/me',{headers:{Authorization:'Bearer '+grant.token},credentials:'omit',redirect:'error',signal});
    if(!me.ok||me.redirected)throw Error('Kan ikke hente konto');
    const profile=await me.json();
    if(signal.aborted)return false;
    await api.useSkjoldDevice(endpoint,grant.token,profile);
    return true;
  }
  throw Error('Tiden er ute');
}
