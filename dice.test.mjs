import test from 'node:test';import assert from 'node:assert/strict';import {ready,diceRoll,saveNotation,saveTotals,SOURCE} from './dice.js';
test('Each target gets its own signed d4 dice',()=>{
 const targets=[{mod:2,blessed:true,cursed:true},{mod:-1,cursed:true}];
 assert.equal(saveNotation(targets),'1d20#FC0+2+1d4#Bless0-1d4#Bane0, 1d20#FC1-1-1d4#Bane1');
 const groups=[['FC0',10],['Bless0',4],['Bane0',2],['FC1',15],['Bane1',3]].map(([description,total])=>({
  description,total,diceType:description.startsWith('FC')?'d20':'d4',
 }));
 const rolls=saveTotals({groups},targets);
 assert.deepEqual(rolls.map(r=>r.total),[14,11]);
 assert.deepEqual(rolls[0].d4,[4,-2]);
});
function mock(send){const handlers=new Map();const api={player:{getId:async()=>'gm',getName:async()=>'GM'},broadcast:{onMessage(c,fn){const s=handlers.get(c)||new Set();s.add(fn);handlers.set(c,s);return()=>s.delete(fn);},sendMessage:async(c,d,o)=>send(c,d,o,emit)}};function emit(c,d){for(const fn of handlers.get(c)||[])fn({data:d});}return {api,emit,count:()=>[...handlers.values()].reduce((s,x)=>s+x.size,0)};}
test('ready request only local; matching reply; cleanup',async()=>{const m=mock((c,d,o,emit)=>{assert.equal(o.destination,'LOCAL');emit(c,{requestId:'wrong',ready:true});emit(c,{requestId:d.requestId,ready:true});});await ready(m.api,30);assert.equal(m.count(),0);});
test('missing Dice+ rejects instead of using local dice',async()=>{const m=mock(()=>{});await assert.rejects(ready(m.api,5),/Dice/);assert.equal(m.count(),0);});
test('roll uses dedicated channel and ignores other IDs and players',async()=>{const m=mock((c,d,o,emit)=>{assert.equal(c,'dice-plus/roll-request');assert.equal(d.showResults,false);assert.equal(d.rollTarget,'self');emit(SOURCE+'/roll-result',{rollId:'wrong',playerId:'gm',result:{totalValue:100}});emit(SOURCE+'/roll-result',{rollId:d.rollId,playerId:'other',result:{totalValue:100}});emit(SOURCE+'/roll-result',{rollId:d.rollId,playerId:'gm',result:{totalValue:28}});});assert.equal((await diceRoll(m.api,'8d6','self',30)).totalValue,28);assert.equal(m.count(),0);});
test('roll error rejects and clears listeners',async()=>{const m=mock((c,d,o,emit)=>emit(SOURCE+'/roll-error',{rollId:d.rollId,error:'bad'}));await assert.rejects(diceRoll(m.api,'bad','self',30),/bad/);assert.equal(m.count(),0);});
test('timeout rejects without inventing a result',async()=>{const m=mock(()=>{});await assert.rejects(diceRoll(m.api,'1d20','self',5),/не ответил/);assert.equal(m.count(),0);});
test('batch targets matched by labels even if group order differs',()=>{const t=[{mod:2,mode:1},{mod:-1,mode:-1}];assert.equal(saveNotation(t),'2d20kh1#FC0+2, 2d20kl1#FC1-1');assert.deepEqual(saveTotals({groups:[{description:'FC1',diceType:'d20',total:4,dice:[{value:4},{value:18}]},{description:'FC0',diceType:'d20',total:19,dice:[{value:2},{value:19}]}]},t).map(s=>s.total),[21,3]);});
test('missing or ambiguous groups fail closed',()=>{assert.throws(()=>saveTotals({groups:[]},[{mod:2}]),/сопоставить/);const g={description:'FC0',diceType:'d20',total:5};assert.throws(()=>saveTotals({groups:[g,g]},[{mod:2}]));});

import {historyEvent,publishHistory,HISTORY_CHANNEL} from './history.js';
test('history uses the actual roll ID, and public records omit private combat data',async()=>{
 const messages=[];const obr={broadcast:{sendMessage:async(channel,data,opts)=>messages.push({channel,data,opts})}};
 const rows=[{name:'Hero',hp:30,temp:5,amount:7,save:{total:16,success:true}}];
 const event=historyEvent('saves','everyone',rows,{id:'roll1',ability:'dex',dc:15});
 await publishHistory(obr,event);
 assert.equal(event.id,'roll1');assert.equal(messages[0].channel,HISTORY_CHANNEL);
 assert.equal(messages[0].opts.destination,'LOCAL');assert.equal(messages[0].data.dc,15);
 assert.equal(messages[1].opts.destination,'REMOTE');assert.equal(messages[1].data.dc,undefined);
 assert.deepEqual(messages[1].data.rows,[{name:'Hero',total:16,success:true}]);
 messages.length=0;await publishHistory(obr,historyEvent('damage','self',rows));
 assert.equal(messages.length,1);assert.deepEqual(messages[0].data.rows,[{name:'Hero',damage:7}]);
});

test('damage transfers omit hit changes for all viewers',async()=>{
 const sent=[],obr={broadcast:{sendMessage:async(c,data,o)=>sent.push({data,o})}};
 const event=historyEvent('damage','everyone',[{name:'Hero',amount:8,health:{hpBefore:30,hpAfter:25,tempBefore:3,tempAfter:0}}]);
 await publishHistory(obr,event);
 assert.equal('health' in sent[0].data.rows[0],false);assert.equal('health' in sent[1].data.rows[0],false);
 const save=historyEvent('saves','self',[{name:'Hero',mod:3,save:{total:19,success:true,dice:[16,4]}}],{ability:'dex',dc:15});
 assert.deepEqual(save.rows[0].dice,[16,4]);assert.equal(save.rows[0].modifier,3);
});

test('Mass saves send only target IDs and proposed damage for GM confirmation',async()=>{
 const messages=[];
 const obr={broadcast:{sendMessage:async(channel,data,opts)=>messages.push({channel,data,opts})}};
 const rows=[{id:'one',name:'A',amount:23,hp:30,temp:8,save:{total:9,success:false}},
  {id:'two',name:'B',amount:0,hp:40,temp:0,save:{total:15,success:true}}];
 for(const target of ['everyone','self']){
  const event=historyEvent('saves',target,rows,{id:'hit',dc:12,ability:'dex',effects:['prone','restrained']});
  await publishHistory(obr,event,rows);
  const msg=messages.pop();
  assert.equal(msg.channel,HISTORY_CHANNEL);
  assert.equal(msg.opts.destination,target==='everyone'?'ALL':'LOCAL');
  assert.deepEqual(msg.data.proposal,[{id:'one',amount:23},{id:'two',amount:0}]);
  assert.equal(msg.data.dc,undefined);
  assert.deepEqual(msg.data.effects,['prone','restrained']);
  assert.equal(JSON.stringify(msg.data).includes('hp'),false);
  assert.equal(JSON.stringify(msg.data).includes('temp'),false);
 }
});
