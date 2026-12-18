const fs=require('node:fs'),path=require('node:path');
process.chdir(__dirname);
const esbuild=require('../../skjold/app/node_modules/esbuild');
const nm=path.resolve('../app/node_modules');
const filer=['Sora_400Regular','Sora_500Medium','Sora_600SemiBold','Sora_700Bold','Sora_800ExtraBold','IBMPlexMono_400Regular'];
const font=filer.map(n=>{
 const fil=path.join(nm,'@expo-google-fonts',n.startsWith('Sora')?'sora':'ibm-plex-mono',n.split('_')[1],n+'.ttf');
 return '@font-face{font-family:'+n+';src:url(data:font/ttf;base64,'+fs.readFileSync(fil).toString('base64')+')}';
}).join('');
const ut=process.argv[2]||'Skjold-Musikk.html';
esbuild.build({entryPoints:['vis.jsx'],loader:{'.png':'dataurl'},nodePaths:[nm],bundle:true,minify:true,write:false,jsx:'automatic',
 define:{'process.env.NODE_ENV':'"production"',__DEV__:'false',global:'globalThis'},
 alias:{'react-native-svg':path.resolve('vektor.jsx'),'react-native':'react-native-web'},resolveExtensions:['.web.tsx','.web.ts','.web.js','.tsx','.ts','.js','.jsx','.mjs'],
 plugins:[{name:'demo',setup(b){
  b.onResolve({filter:/klang-lan$/},()=>({path:path.resolve('demo.mjs')}));
  b.onResolve({filter:/^(react-native-safe-area-context|expo-router|expo-blur|expo-glass-effect|expo-image|expo-intent-launcher|expo-linear-gradient)$|\/(haptics|api|player|toast|offline|logos|storage|components\/Menu|components\/Screen)$/},args=>args.path.startsWith('expo-')||!args.importer.includes('node_modules')?{path:path.resolve('bro.jsx')}:undefined);
 }}]}).then(({outputFiles})=>{
 const js=outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
 fs.writeFileSync(ut,'<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';font-src data:;img-src data: blob:;style-src \'unsafe-inline\';script-src \'unsafe-inline\'"><title>Skjold Musikk · Prøverom</title><style>'+font+fs.readFileSync('stil.css','utf8')+'</style><body><div id="root"></div><script>'+js+'</script></body></html>');
}).catch(()=>process.exitCode=1);
