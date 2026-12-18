// Lag en egen JS-pakke i en tom arbeidsmappe. Musikk-koden i repoet forblir urørt.
const fs=require('node:fs'),path=require('node:path');
const sharp=require('../app/node_modules/sharp');
const dir=fs.mkdtempSync(path.join(__dirname,'.visning.studio-'));
const app=path.resolve(__dirname,'../app');
const ut=path.resolve(process.argv[2]);
fs.mkdirSync(ut,{recursive:true});
process.chdir(dir);
for (const fil of ['app','assets','modules','src','widgets','index.ts','app.config.ts','package.json','tsconfig.json'])
  fs.cpSync(path.join(app,fil),fil,{recursive:true});
require('node:child_process').execFileSync('cp',['-Rc',path.join(app,'node_modules'),'node_modules']);
fs.copyFileSync(path.join(__dirname,'demo.mjs'),'modules/klang-lan/index.ts');
fs.copyFileSync(path.join(__dirname,'bibliotek.mjs'),'src/bibliotek.mjs');
// Verken widgetene eller en tilkoblet klokke skal motta prøvedata.
fs.writeFileSync('src/widgets.ts','export function setWidgetRecent() {}');
const bro='modules/klang-airplay/index.tsx';
fs.writeFileSync(bro,fs.readFileSync(bro,'utf8').replace('watch?.watchSync?.(library, files);','return;'));
fs.writeFileSync('src/storage.ts',`
const minne = new Map<string,string>();
export const getItem = async (k:string) => minne.get(k) ?? null;
export const setItem = async (k:string,v:string|null) => v === null ? minne.delete(k) : minne.set(k,v);
`);
fs.appendFileSync('src/api.ts',`
import { Paths } from 'expo-file-system';
import { bibliotek, bruker } from './bibliotek.mjs';
const demo = bibliotek(Paths.bundle.uri.replace(/\\/$/,'')+'/');
api.load = async () => {
  api.user = bruker;
  api.serverUrl='https://musikk.example.org';
  api.ready=true;
  api.emit();
};
Object.defineProperty(api,'loggedIn',{get:()=>!!api.user});
api.req = async (path,init) => demo.svar(path,init);
api.streamUrl = () => demo.lyd;
api.absolute = p => p.startsWith('/api/books/') ? demo.lyd : '';
api.coverUrl = id => id && /^cover[0-5]$/.test(id) ? demo.bilde(id) : id?.startsWith('file:') ? id : undefined;
api.bookCoverUrl = () => demo.bilde('cover3');
api.pickAddress = async()=>{};
`);
const login=fs.readFileSync('app/login.tsx','utf8');
if (!login.includes('<PrimaryButton title="Kom i gang"')) throw Error('Sjekk velkomstskjermen');
fs.writeFileSync('app/login.tsx',login.replace('<PrimaryButton title="Kom i gang"','<PrimaryButton title="Åpne prøvebibliotek" onPress={() => void api.load()} />\n      <PrimaryButton title="Kom i gang"'));
fs.writeFileSync('metro.config.js',`
const config=require('expo/metro-config').getDefaultConfig(__dirname);

module.exports=config;
`);
// Originale plateomslag og et kort, lokalt klangmotiv for å prøve spilleren.
async function bygg(){
 const palett=[['123942','7be0bc'],['211448','fc7852'],['2d0b1c','ffa1b5'],['131830','7387fc'],['202717','f3cf70'],['40154c','f2af79']];
 for(const [i,[a,b]] of palett.entries()){
  const linjer=Array.from({length:34},(_,n)=>'<ellipse cx="'+(100+n*10)+'" cy="'+(250+100*Math.sin(n/12+i))+'" rx="'+(62+i*7)+'" ry="'+(116+n)+'" transform="rotate('+(i*32+n*2)+' 256 256)"/>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#'+a+'"/><g stroke="#'+b+'" fill="none" stroke-width="3">'+linjer+'</g></svg>';
  await sharp(Buffer.from(svg)).png().toFile(path.join(ut,'cover'+i+'.png'));
 }
 const rate=22050,len=rate*60,w=Buffer.alloc(44+len*2);
 w.write('RIFF');w.writeUInt32LE(w.length-8,4);w.write('WAVEfmt ',8);w.writeUInt32LE(16,16);w.writeUInt16LE(1,20);w.writeUInt16LE(1,22);
 w.writeUInt32LE(rate,24);w.writeUInt32LE(rate*2,28);w.writeUInt16LE(2,32);w.writeUInt16LE(16,34);w.write('data',36);w.writeUInt32LE(len*2,40);
 for(let i=0;i<len;i++){
   const t=i/rate,x=t%1.5,f=[220,330,440,494,392,330,294,247][Math.floor(t/1.5)%8];
   w.writeInt16LE(3200*Math.sin(2*Math.PI*f*x)*Math.exp(-3*x)*Math.min(1,x*15,(1.5-x)*20),44+i*2);
 }
 fs.writeFileSync(path.join(ut,'lyd.wav'),w);
 require('node:child_process').execFileSync(process.execPath,['node_modules/expo/bin/cli','export:embed','--reset-cache','--platform','ios','--entry-file','index.ts','--bundle-output',path.join(ut,'main.jsbundle'),'--assets-dest',ut,'--dev','false','--minify','true'],{stdio:'inherit',env:{...process.env,NODE_ENV:'production',EXPO_OFFLINE:'1',CI:'1'}});
 const pakke=fs.readFileSync(path.join(ut,'main.jsbundle'),'utf8');
 for(const navn of ['skjold-enhet','Kveld i stua','library.tsx','settings.tsx','player.tsx','podcasts.tsx','books.tsx','search.tsx'])
   if(!pakke.includes(navn))throw Error('Mangler '+navn);
}
bygg().finally(()=>{process.chdir(__dirname);fs.rmSync(dir,{recursive:true,force:true})});
