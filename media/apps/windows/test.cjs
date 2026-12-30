const test = require('node:test')
const assert = require('node:assert/strict')
const {address,asset} = require('./client/address.cjs')
const server='https://media.example.com'
test('Servervelgeren støtter lokal port og HTTPS',()=>{
  assert.equal(address('media.example.com/'),server)
  assert.equal(address('http://localhost:7979'),'http://localhost:7979')
  for (const url of ['file:///etc/passwd','javascript:alert(1)','https://u:p@example.com','https://example.com/api']) assert.throws(()=>address(url))
})
test('Bare egne ressurser og sider hentes fra pakken',()=>{
  const resolve=url=>asset(new Request(url,{headers:{accept:'text/html'}}),server)
  assert.equal(resolve(server+'/item/film'),'index.html')
  assert.equal(resolve(server+'/assets/test.js?x=2'),'assets/test.js')
  for (const url of [server+'/api/stream',server+'/assets/../api/user','https://example.org/assets/test.js']) assert.equal(resolve(url),undefined)
  assert.equal(asset(new Request(server+'/assets/a',{method:'POST'}),server),undefined)
})
