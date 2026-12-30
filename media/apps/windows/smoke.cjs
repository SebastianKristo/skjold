const { _electron } = require('playwright-core')
const { createServer } = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'skjold-media-test-'))
const server = createServer((req,res)=>{
  if (req.url !== '/api/system/info') {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({name:'Test',version:'0.6.1',setupRequired:true,auth:{},engine:{mode:'builtin'}}))
})
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  const args=['--user-data-dir='+profile]
  let app
  try {
    const packaged = process.platform === 'win32'
    const executablePath = packaged ? path.resolve('dist/Skjold Media-win32-x64/Skjold Media.exe') : require('electron')
    if (!packaged) args.push(path.resolve('dist/source'))
    app = await _electron.launch({executablePath,args,timeout:30000})
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    await page.locator('input').fill(url)
    await page.locator('button').click()
    await page.getByText('Sett opp manuelt',{exact:true}).click()
    await page.getByRole('button',{name:'Opprett konto'}).waitFor()
    assert.equal(new URL(page.url()).origin,url)
    assert.equal(await page.evaluate(()=>typeof window.media),'undefined')
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined')
    console.log('Servervalg, pakket klient, isolasjon og oppsett OK')
  } finally {
    if (app) await app.close()
    server.close()
  }
}
run().catch(err=>{console.error(err);process.exitCode=1})
