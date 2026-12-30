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

test('Exhaustion adjusts each target once, including explicit zero and legacy conditions',()=>{
 const key='com.mamniash.dice-forge/conditions';
 const items=[{}, {exhaustion:['manual']}, {exhaustionII:['manual']}, {exhaustionV:['manual']}].map((state,i)=>({
  id:String(i),layer:'CHARACTER',metadata:{[PREFIX+'name']:'Hero',[PREFIX+'Z005']:30,[PREFIX+'Z024']:'+3',[key]:state},
 }));
 const {targets}=readTargets(items,'dex');
 assert.deepEqual(targets.map(t=>t.mod),[3,1,-1,-7]);
 assert.deepEqual(readTargets(items,'dex',targets).targets.map(t=>t.mod),[3,1,-1,-7]);
});

import {panelPosition,openPanel,enableDragging} from './panel.js';
test('The combat panel stays on screen and cannot be opened by a player',async()=>{
 const view={width:1200,height:800};
 assert.deepEqual(panelPosition(view),{left:778,top:90});
 assert.deepEqual(panelPosition(view,{left:-10,top:400}),{left:0,top:282});
 assert.deepEqual(panelPosition({width:200,height:200}),{left:0,top:0});
 await openPanel({player:{getRole:async()=>'PLAYER'},popover:{open:()=>assert.fail()}});
});

test('Dragging moves the existing panel once on release and keeps its position',async()=>{
 const saved=new Map(), opened=[];
 globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
 const obr={player:{getRole:async()=>'GM'},viewport:{getWidth:async()=>1200,getHeight:async()=>800},
  popover:{open:async options=>opened.push(options)}};
 await openPanel(obr);
 const header={setPointerCapture(){},classList:{add(){},remove(){}}};
 let persisted=0;
 enableDragging(obr,header,()=>persisted++,assert.fail);
 const event={pointerId:1,button:0,target:{closest:()=>false},screenX:900,screenY:100,preventDefault(){}};
 header.onpointerdown(event);
 header.onpointerup({...event,screenX:800,screenY:130});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(persisted,1);
 assert.equal(opened.length,2);
 assert.equal(opened[1].id,opened[0].id);
 assert.equal(opened[1].disableClickAway,true);
 assert.deepEqual(opened[1].anchorPosition,{left:678,top:120});
 await openPanel(obr);
 assert.deepEqual(opened[2].anchorPosition,opened[1].anchorPosition);
 header.onpointerdown({...event,target:{closest:()=>true}});
 header.onpointerup({...event,screenX:700});
 assert.equal(persisted,1);
 delete globalThis.localStorage;
});
