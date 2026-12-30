const fs = require('node:fs')
const path = require('node:path')
const {name, productName, version, devDependencies} = require('./package.json')
const mac = process.argv.includes('--mac')
fs.mkdirSync('dist',{recursive:true})
const dir = process.argv.includes('--prepare') ? path.resolve('dist/source') : fs.mkdtempSync(path.join(path.resolve('dist'),'source-'))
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
  if (mac) {
    const set = path.resolve('dist/Media.iconset')
    fs.mkdirSync(set,{recursive:true})
    for (const size of [16,32,128,256,512]) for (const scale of [1,2]) {
      fs.copyFileSync('../apple/Resources/Assets.xcassets/AppIcon.appiconset/icon-mac-'+(size*scale)+'.png',
        path.join(set,'icon_'+size+'x'+size+(scale===2?'@2x':'')+'.png'))
    }
    require('node:child_process').execFileSync('iconutil',['-c','icns',set])
  }
  import('@electron/packager').then(({packager})=>packager({
    dir, name:productName, out:path.resolve('dist'), electronVersion:devDependencies.electron,
    arch:mac?'arm64':'x64',platform:mac?'darwin':'win32',overwrite:true,asar:true,prune:false,
    appBundleId:'no.skjold.media.desktop',icon:mac?path.resolve('dist/Media.icns'):icon,
    win32metadata:{CompanyName:'Skjold',FileDescription:productName}
  })).then(output=>{fs.rmSync(dir,{recursive:true,force:true});console.log(output)}).catch(e=>{console.error(e);process.exitCode=1})
}
