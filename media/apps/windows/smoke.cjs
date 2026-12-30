const { _electron } = require('playwright-core')
const { createServer } = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'skjold-media-test-'))
let setupRequired = true
const server = createServer((req,res)=>{
  if (req.url !== '/api/system/info') {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({name:'Test',version:'0.6.1',setupRequired,auth:{passkeys:false,deviceLogin:true},engine:{mode:'builtin'}}))
})
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  const args=['--user-data-dir='+profile]
  let app
  try {
    const mac = process.platform === 'darwin' && process.env.MEDIA_PACKAGED_MAC === '1'
    const packaged = mac || process.platform === 'win32'
    const executablePath = mac ? path.resolve('dist/Skjold Media-darwin-arm64/Skjold Media.app/Contents/MacOS/Skjold Media') : packaged ? path.resolve('dist/Skjold Media-win32-x64/Skjold Media.exe') : require('electron')
    if (!packaged) args.push(path.resolve('dist/source'))
    app = await _electron.launch({executablePath,args,timeout:30000})
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    await page.locator('input').fill(url+'/api/private')
    await page.locator('button').click()
    await page.getByText(/Bruk en serveradresse/).waitFor()
    await page.locator('input').fill(url)
    await page.locator('button').click()
    await page.getByText('Sett opp manuelt',{exact:true}).click()
    await page.getByRole('button',{name:'Opprett konto'}).waitFor()
    assert.equal(new URL(page.url()).origin,url)
    assert.equal(await page.evaluate(()=>typeof window.media),'undefined')
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined')
    setupRequired = false
    await page.reload()
    await page.getByPlaceholder('Brukernavn').waitFor()
    await page.getByText(url,{exact:true}).waitFor()
    const bg = await page.locator('.onb__bg').evaluate(el=>getComputedStyle(el).backgroundImage)
    assert.match(bg,/fjord.jpg/)
    await page.evaluate(async()=>{const img=new Image();img.src='/fjord.jpg';await img.decode()})
    if (process.env.MEDIA_AUTH_SCREEN) {
      await page.waitForTimeout(2500)
      await page.screenshot({path:process.env.MEDIA_AUTH_SCREEN,scale:'css'})
    }
    await page.getByRole('button',{name:'Bytt server'}).click()
    await page.getByText('Koble til Media',{exact:true}).waitFor()
    await page.waitForFunction(saved=>document.querySelector('input').value===saved,url)
    console.log('Servervalg, isolasjon, oppsett, innlogging og serverbytte OK')
  } finally {
    if (app) await app.close()
    server.close()
  }
}
run().catch(err=>{console.error(err);process.exitCode=1})
