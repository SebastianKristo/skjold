const {spawn}=require("node:child_process"), {once}=require("node:events")
const {chromium}=require("playwright"),assert=require("node:assert/strict")
;(async()=>{
 const svc=spawn("python3",["-u","-c",`
import tempfile,server
with tempfile.TemporaryDirectory() as d:
    server.cloud=True
    server.database=d+'/data.db'
    server.setup()
    http=server.ThreadingHTTPServer(("127.0.0.1",0),server.partial(server.Handler,directory=str(server.root)))
    server.origin='http://127.0.0.1:'+str(http.server_port)
    server.allowed={server.origin}
    print(server.origin)
    http.serve_forever()
`],{cwd:__dirname})
 svc.stderr.pipe(process.stderr)
 let b
 try{
 const url=String((await once(svc.stdout,"data"))[0]).trim()
 b=await chromium.launch()
 const p=await b.newPage();p.setDefaultTimeout(3500)
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 assert.equal((await p.goto(url)).status(),401)
 async function user(name){await p.setExtraHTTPHeaders({'X-Forwarded-User':name,'X-Forwarded-Email':name+'@example.org'});await p.goto(url)}
 await user('ada');await p.click('#add')
 await p.fill('form input[name=id]','ABC123456');await p.fill('form input[name=carrier]','Posten');await p.fill('form input[name=name]','Pakke til Ada')
 const saved=p.waitForResponse(r=>r.url().endsWith('/api/share/save'))
 await p.locator('form').evaluate(form=>form.requestSubmit())
 const result=await saved;assert.equal(result.status(),200,await result.text())
 await p.reload();await p.getByText('Pakke til Ada').first().waitFor()
 await p.click('#profile');await p.click('[data-do=inboxShares]')
 await p.frameLocator('iframe').getByText('ada@example.org').first().waitFor()
 await user('nora');assert(!await p.locator('body').innerText().then(x=>x.includes('Pakke til Ada')))
 assert.deepEqual(errors,[]);console.log('Cloud web OK')
 }finally{if(b)await b.close();svc.kill()}
})()
