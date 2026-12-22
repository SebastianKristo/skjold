import test from 'node:test';
import assert from 'node:assert/strict';
import {widgetData,widgetMål} from '../src/widget.mjs';

test('widget sender bare visningsdata, også når nettet er borte',()=>{
  const data={recent:['a','a'],pages:{a:{fav:true,title:'Handleliste',blocks:[
    {type:'todo',done:true,text:'hemmelig'},{type:'todo',text:'hemmelig'}
  ]}}};
  const w=widgetData(data,'x',true,true);
  assert.equal(w.notes.length,1);
  assert.equal(w.offline,true);
  assert.equal(w.pin.sub,'1 av 2 ferdig');
  assert.ok(!JSON.stringify(w).includes('hemmelig'));
  assert.deepEqual(widgetData(data,null,true,true),{state:'out'});
  assert.deepEqual(widgetData(data,'y',false,false),{state:'hidden',scope:'y'});
  assert.equal(widgetData({pages:{}},'x',true,false).state,'empty');
});

test('widget utelater sider under sperrede foreldre og avviser gamle lenker',()=>{
  const url='skjoldnotat://widget/page?scope=x&id=b';
  const pages={a:{},b:{parent:'a',fav:true},'s:1':{}};
  assert.deepEqual(widgetMål(url,'x',pages,true),{action:'page',id:'b'});
  for(const [scope,vis] of [['y',true],['x',false],[null,true]])
    assert.equal(widgetMål(url,scope,pages,vis),null);
  for(const a of [{locked:true},{trashed:true},{private:true},{shared:true},{rowOf:'db'},{arkivert:true},{parent:'b'},null]){
    pages.a=a;
    assert.equal(widgetMål(url,'x',pages,true),null);
    assert.equal(widgetData({pages,recent:['b','s:1']},'x',true,false).state,'empty');
  }
  for(const action of ['list','new','search','settings'])
    assert.deepEqual(widgetMål('skjoldnotat://widget/'+action+'?scope=x','x',{},false),{action});
  assert.equal(widgetMål('https://widget/new?scope=x','x',{},true),null);
});

test('åpne skolefrister følger dato og semesterarkiv',()=>{
  const pages={s:{skole:{type:'skole'}},f:{parent:'s',skole:{type:'fag',semester:'Vår 2027',kode:'TRE1000'}}};
  for(const d of ['18','10','11']) pages[d]={parent:'f',skole:{type:'øving',frist:'2027-01-'+d,ferdig:d==='10'}};
  const frister=()=>widgetData({pages},'x',true,false).due;
  assert.deepEqual(frister().map(x=>x.id),['11','18']);
  assert.equal(frister()[0].sub,'TRE1000');
  pages.s.skole.arkiv=['Vår 2027'];
  assert.deepEqual(frister(),[]);
});
