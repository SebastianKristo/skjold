import test from 'node:test';
import assert from 'node:assert/strict';
import { translate, peerAllowed, chunks, MODEL } from '../tools/strata/bridge.mjs';

test('Bare den valgte private maskinen kan bruke Strata', () => {
  assert.equal(peerAllowed('192.168.1.20','192.168.1.20'), true);
  for (const addr of ['8.8.8.8','0.0.0.0','127.0.0.1','192.168.1.20.example','::1'])
    assert.equal(peerAllowed(addr,addr), false);
  assert.equal(peerAllowed('192.168.1.21','192.168.1.20'), false);
});
test('Tekst bruker faktisk modell og fast endepunkt, uten skjulte ekstrafelt', () => {
  const out = translate({model:'eldre',system:'Kort',prompt:'Hei',options:{num_predict:54,temperature:0},url:'https://example.com'},false);
  assert.equal(out.model,MODEL);
  assert.deepEqual(out.messages,[{role:'system',content:'Kort'},{role:'user',content:'Hei'}]);
  assert.equal(out.max_tokens,54);
  assert.equal(out.temperature,0);
  assert.equal(out.url,undefined);
  assert.equal(out.chat_template_kwargs.enable_thinking,false);
});
test('Bildeforespørsler og tomme meldinger avvises',()=>{
  assert.throws(()=>translate({messages:[{role:'user',content:'hei',images:['abc']}]},true));
  assert.throws(()=>translate({messages:[]},true));
  assert.throws(()=>translate({images:['abc'],prompt:'hei'},false));
});
test('Skjemakrav og funksjonskall bevares',()=>{
  const messages=[{role:'assistant',content:'',tool_calls:[{function:{name:'sum',arguments:{a:2}}}]},{role:'tool',tool_name:'sum',content:'2'}];
  const out=translate({messages,format:{type:'object'}},true);
  assert.equal(out.messages[0].tool_calls[0].function.arguments,'{"a":2}');
  assert.equal(out.messages[1].tool_call_id,out.messages[0].tool_calls[0].id);
  assert.equal(out.response_format.json_schema.schema.type,'object');
});
test('Strømmen håndterer delte verktøykall og norske bokstaver',async()=>{
  const items=[{choices:[{delta:{content:'ø',tool_calls:[{index:0,function:{name:'test',arguments:'{"n":'}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'2}'}}]},finish_reason:'tool_calls'}]},{usage:{completion_tokens:3,prompt_tokens:5},choices:[]}];
  const bytes=Buffer.from(items.map(i=>'data: '+JSON.stringify(i)+'\r\n\r\n').join('')+'data: [DONE]\n\n');
  const out=[];for await(const v of chunks(Array.from(bytes,b=>Buffer.from([b]))))out.push(v);
  assert.equal(out[0].content,'ø');assert.equal(out.at(-1).calls[0].function.arguments.n,2);assert.equal(out.at(-1).usage.prompt_tokens,5);
});
test('Brutt strøm blir ikke rapportert som ferdig',async()=>{
  await assert.rejects(async()=>{for await(const v of chunks([Buffer.from('data: {"choices":[]}\n')]))assert.fail(v)});
});

test('Direkte Strata-rute tillater bare den lokale tekstmodellen og kjente felter',async()=>{
  const {nativeRequest}=await import('../tools/strata/bridge.mjs');
  const b={model:MODEL,messages:[{role:'user',content:'Hei'}],stream:true};
  const out=nativeRequest({...b,max_tokens:8000,strata_mcp:true,extra_body:{url:'https://example.com'}});
  assert.equal(out.strata_mcp,undefined);
  assert.equal(out.extra_body,undefined);
  assert.equal(out.max_tokens,2048);
  assert.equal(out.chat_template_kwargs.enable_thinking,false);
  assert.throws(()=>nativeRequest({...b,model:'annet'}));
  assert.throws(()=>nativeRequest({...b,messages:[{role:'user',content:[{type:'image_url'}]}]}));
  assert.throws(()=>nativeRequest({...b,tools:[{type:'computer'}]}));
});

test('Begge protokoller deler én plass. Avbrutte kall fjernes fra køen',async()=>{
  const {serialQueue}=await import('../tools/strata/bridge.mjs');
  const enter=serialQueue(2), signal=new AbortController(), cancel=new AbortController();
  const leave=await enter(signal.signal);
  let started=false;
  const second=enter(cancel.signal);
  const third=enter(signal.signal).then(release=>{started=true;return release;});
  await assert.rejects(enter(signal.signal),{status:429});
  cancel.abort();
  await assert.rejects(second,{name:'AbortError'});
  assert.equal(started,false);
  leave();
  const release=await third;
  assert.equal(started,true);
  release();
  (await enter(signal.signal))();
  await assert.rejects(enter(cancel.signal),{name:'AbortError'});
});

test('Status fra Mac utelater maskinnavn, forespørsler og øvrige felt', async () => {
  const { publicStatus } = await import('../tools/strata/bridge.mjs');
  const s = publicStatus({ loaded: true, model: MODEL, secret: 'hidden', machine: { gpu: { name: 'hidden', used_mib: 123 } },
    activity: { requests: 14, in_flight: 1 }, last_timings: { predicted_per_second: 3.8 } });
  assert.equal(JSON.stringify(s).includes('hidden'), false);
  assert.equal(s.machine.gpu.used_mib, 123);
  assert.equal(s.last_timings.predicted_per_second, 3.8);
  assert.equal(publicStatus({ loaded: true, model: 'annet' }).loaded, false);
});

test('Bilder sendes innebygd fra bruker, aldri som filsti eller ekstern URL', async () => {
  const { nativeRequest } = await import('../tools/strata/bridge.mjs');
  const url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const req = (src, role = 'user') => nativeRequest({ model: MODEL, stream: true, messages: [{ role, content: [
    { type: 'text', text: 'Les bildet' }, { type: 'image_url', image_url: { url: src } }] }] });
  assert.equal(req(url).messages[0].content[1].image_url.url, url);
  for (const s of ['https://example.com/1.jpg', 'file:///tmp/1.png', 'data:image/png;base64,YWJj', '/tmp/1.png']) assert.throws(() => req(s));
  assert.throws(() => req(url, 'system'));
});
