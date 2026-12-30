const fs = require('node:fs')
const path = require('node:path')
const {name, productName, version, devDependencies} = require('./package.json')
const dir = path.resolve('dist/source')
fs.mkdirSync(dir, {recursive:true})
fs.cpSync('client',dir,{recursive:true})
fs.cpSync('../../web/dist',path.join(dir,'web'),{recursive:true})
fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name,productName,version,main:'main.cjs'}))
// Ett PNG-bilde i ICO-beholder for Windows.
const png = fs.readFileSync('../../web/public/icon-192.png')
const header = Buffer.from([0,0,1,0,1,0,192,192,0,0,1,0,32,0,0,0,0,0,22,0,0,0])
header.writeUInt32LE(png.length,14)
const icon = path.resolve('dist/Media.ico')
fs.writeFileSync(icon,Buffer.concat([header,png]))
if (!process.argv.includes('--prepare')) {
  import('@electron/packager').then(({packager})=>packager({
    dir, name:productName, out:path.resolve('dist'), electronVersion:devDependencies.electron,
    arch:'x64',platform:'win32',overwrite:true,asar:true,prune:false,icon,
    win32metadata:{CompanyName:'Skjold',FileDescription:productName}
  })).then(console.log).catch(e=>{console.error(e);process.exitCode=1})
}
