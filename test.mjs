import test from 'node:test';import assert from 'node:assert/strict';import {roll,save,damage,health,number} from './core.js';
test('one shared damage roll',()=>assert.equal(roll('8d6',()=>4).total,32));
test('safe expression parsing',()=>{assert.equal(roll('2d8+3',()=>5).total,13);assert.throws(()=>roll('alert(1)'));assert.throws(()=>roll('10000d6'));});
test('save ties succeed; natural 1/20 do not override totals',()=>{assert.equal(save(5,15,0,()=>10).success,true);assert.equal(save(0,25,0,()=>20).success,false);assert.equal(save(20,15,0,()=>1).success,true);});
test('advantage and disadvantage',()=>{let a=[2,17];assert.equal(save(2,15,1,()=>a.shift()).total,19);a=[2,17];assert.equal(save(2,15,-1,()=>a.shift()).total,4);});
test('half then resistance rounding',()=>assert.equal(damage(31,true,'half','resist'),7));
test('immunity and vulnerability',()=>{assert.equal(damage(31,false,'half','immune'),0);assert.equal(damage(31,true,'half','vulnerable'),30);});
test('temporary hp absorbed first, zero floor',()=>{assert.deepEqual(health(38,6,28),{hp:16,temp:0});assert.deepEqual(health(38,6,4),{hp:38,temp:2});assert.deepEqual(health(5,0,28),{hp:0,temp:0});});
test('missing data never becomes zero silently',()=>{assert.throws(()=>number('','HP'));assert.throws(()=>number(undefined,'save'));assert.equal(number('+5','save'),5);});

import {saveModifier,PREFIX,ABILITIES,SAVES} from './core.js';
test('explicit saves including numeric/string zero take priority',()=>{
 for(const value of [0,'0','+0',5,'+5',-2,'-2'])assert.equal(saveModifier({[PREFIX+'Z024']:value,[PREFIX+'Z018']:18},'dex'),Number(value));
});
test('all six missing saves derive from ability score and round down',()=>{
 for(const ability of Object.keys(SAVES))for(const score of [8,9,10,11,14,19])assert.equal(saveModifier({[PREFIX+ABILITIES[ability]]:String(score)},ability),Math.floor((score-10)/2));
});
test('empty, invalid and missing saves fall through; absent abilities use zero',()=>{
 for(const value of [undefined,null,'','  ','—','abc',false,[],{},1.5,Infinity]){
  assert.equal(saveModifier({[PREFIX+'Z024']:value,[PREFIX+'Z018']:14},'dex'),2);
  assert.equal(saveModifier({[PREFIX+'Z024']:value,[PREFIX+'Z018']:value},'dex'),0);
 }
 assert.equal(saveModifier({},'con'),0);
});

import {readTargets} from './targets.js';
test('selected characters with no Forge scene stats are reported, even with usable tokens in the selection',()=>{
 const raw={id:'a',layer:'CHARACTER',name:'Ашёт',metadata:{}};
 const map={id:'map',layer:'MAP',name:'Map',metadata:{}};
 const ready={id:'b',layer:'CHARACTER',metadata:{[PREFIX+'name']:'Гон',[PREFIX+'Z005']:32,[PREFIX+'Z024']:'+3'}};
 const selection=readTargets([raw,map,ready],'dex');
 assert.deepEqual(selection.missing,['Ашёт']);assert.equal(selection.targets.length,1);
 raw.metadata={[PREFIX+'name']:'Ашёт',[PREFIX+'Z005']:20,[PREFIX+'Z024']:2};
 selection.targets[0].mode=-1;selection.targets[0].defense='resist';
 const loaded=readTargets([raw,map,ready],'dex',selection.targets);
 assert.deepEqual(loaded.missing,[]);assert.equal(loaded.targets[0].hp,20);
 assert.equal(loaded.targets[1].mode,-1);assert.equal(loaded.targets[1].defense,'resist');
});

import {parseCatalog,prepareUnit,prepareSelection} from './catalog.js';
test('catalog preparation copies Forge attributes once, without initiative and party flags',async()=>{
 const raw={name:'Hero',metadata:{[PREFIX+'name']:'Hero',[PREFIX+'Z005']:43,[PREFIX+'Z006']:43,[PREFIX+'Z024']:2,[PREFIX+'in-party']:true,[PREFIX+'on-list']:true,[PREFIX+'init']:19}};
 const [entry]=parseCatalog([raw]);
 const token={id:'a',layer:'CHARACTER',name:'Hero',metadata:{'other/setting':true}};
 assert.equal(prepareUnit(token,entry),true);
 assert.equal(token.metadata[PREFIX+'Z005'],43);assert.equal(token.metadata[PREFIX+'fabd'],true);assert.equal(token.metadata['other/setting'],true);
 assert.equal(token.metadata[PREFIX+'in-party'],undefined);assert.equal(token.metadata[PREFIX+'init'],undefined);assert.equal(token.metadata[PREFIX+'on-list'],undefined);
 token.metadata[PREFIX+'Z005']=8;assert.equal(prepareUnit(token,entry),false);assert.equal(token.metadata[PREFIX+'Z005'],8);
 const fresh={id:'b',layer:'CHARACTER',name:'Hero',metadata:{}};
 const obr={scene:{items:{updateItems:async(ids,fn)=>fn([fresh]),getItems:async()=>[fresh]}}};
 const catalog={find:async name=>name==='Hero'?entry:undefined};
 await prepareSelection(obr,[fresh],catalog,()=>false);assert.deepEqual(fresh.metadata,{});
 await prepareSelection(obr,[fresh],catalog,()=>true);assert.equal(fresh.metadata[PREFIX+'Z005'],43);
 assert.throws(()=>parseCatalog([{metadata:{[PREFIX+'name']:'Bad'}}]));
});

test('native collection import skips incomplete records and preserves distinct Unicode spellings',()=>{
 const good=name=>({name,metadata:{[PREFIX+'name']:name,[PREFIX+'Z005']:5}});
 const skipped=[];const entries=parseCatalog([good('Кон_Чен_Ый'),good('Кон_Чен_Ыи\u0306'),{name:'Тассел',metadata:{[PREFIX+'name']:'Тассел'}}],name=>skipped.push(name));
 assert.equal(entries.length,2);assert.deepEqual(skipped,['Тассел']);
});
