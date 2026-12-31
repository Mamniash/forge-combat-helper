import OBR from './sdk.js';
import {number,damage} from './core.js';
import {ready,diceRoll,saveNotation,saveTotals,SOURCE} from './dice.js';
import {historyEvent,publishHistory} from './history.js';
import './theme.js';
import {readTargets} from './targets.js';
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let targets=[],results=[],sceneId=null,busy=false,sceneEpoch=0,targetVersion=0,pendingIds=null,locked=false;
let storageKey=null,totalDamage=0,selectedIds=[],missing=[];
let gm=false;
const fields=['ability','dc','damage','success','visibility'];
const effectInputs=[...$('effects').querySelectorAll('input')];
const selectedEffects=()=>effectInputs.filter(input=>input.checked).map(input=>input.value);
function showEffects(){
 const checked=effectInputs.filter(input=>input.checked);
 $('effect-summary').textContent=checked.length===0?'Без состояний':checked.length===1
  ?checked[0].parentElement.textContent:'Выбрано: '+checked.length;
}
for(const input of effectInputs)input.onchange=()=>{
 if(input.checked&&input.value.startsWith('exhaustion')){
  for(const other of effectInputs)if(other!==input&&other.value.startsWith('exhaustion'))other.checked=false;
 }
 showEffects();
 persist();
};
document.addEventListener('pointerdown',event=>{
 if(!$('effects').contains(event.target))$('effects').open=false;
});
document.addEventListener('keydown',event=>{if(event.key==='Escape')$('effects').open=false;});
function persist(){
 if(!storageKey)return;
 try{localStorage.setItem(storageKey,JSON.stringify({targets,results,locked,totalDamage,effects:selectedEffects(),fields:Object.fromEntries(fields.map(k=>[k,$(k).value]))}));}
 catch{message('Не удалось сохранить панель в браузере');}
}
async function restore(){
 const epoch=sceneEpoch,meta=await OBR.scene.getMetadata(),key=SOURCE+'/scene-id';
 let id=meta[key];
 if(!id&&gm){id=crypto.randomUUID();await OBR.scene.setMetadata({[key]:id});}
 if(!id)return false;
 const player=await OBR.player.getId();if(epoch!==sceneEpoch)return false;
 // Retire only the derived collection cache from the old import feature.
 const cacheKey='forge-combat-helper-catalog/'+player;
 if(!localStorage.getItem(cacheKey+'/retired')&&window.indexedDB){
  const cleanup=indexedDB.deleteDatabase(cacheKey);
  cleanup.onsuccess=()=>localStorage.setItem(cacheKey+'/retired','1');
 }
 storageKey=SOURCE+'/state/'+id+'/'+player;
 let saved;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{return false;}
 if(!saved)return false;
 for(const k of fields)if(typeof saved.fields?.[k]==='string')$(k).value=saved.fields[k];
 for(const input of effectInputs)input.checked=Array.isArray(saved.effects)&&saved.effects.includes(input.value);
 showEffects();
 targets=saved.targets||[];missing=[];results=saved.applied?[]:saved.results||[];
 totalDamage=saved.totalDamage||0;
 renderTargets();if(results.length)renderResults();
 lock(!!results.length);
 return true;
}
function lock(value){locked=value;
 if(value)$('effects').open=false;
 $('effects').hidden=value;if(value){targetVersion++;pendingIds=null;}for(const id of ['ability','dc','damage','success','visibility'])$(id).disabled=value;$('roll').disabled=!!(value&&results.length)||!targets.length||missing.length>0;}
function message(text){
 const error=$('error');
 error.textContent=text;
 error.hidden=!text;
}
function reset(){message('');results=[];$('panel').dataset.phase='setup';$('results').replaceChildren();$('targets').hidden=false;$('empty-targets').hidden=targets.length>0;}
async function check(){if(!await OBR.scene.isReady())throw Error('Открой сцену');const id=String(sceneEpoch);if(sceneId&&sceneId!==id){targets=[];missing=[];reset();throw Error('Сцена изменилась');}sceneId=id;}
function bind(id,fn){$(id).onclick=async()=>{if(busy)return;message('');busy=true;const version=sceneEpoch;$('controls').disabled=true;$('controls').setAttribute('aria-busy','true');$(id).classList.add('working');try{await check();await fn();}catch(e){if(id==='roll'){lock(false);reset();}message(e.message);}finally{busy=false;$(id).classList.remove('working');$('controls').setAttribute('aria-busy','false');$('controls').disabled=false;if(version!==sceneEpoch){targets=[];missing=[];reset();}lock(locked);if(pendingIds&&!locked){const ids=pendingIds;pendingIds=null;await loadTargets(ids).catch(e=>message(e.message));}persist();}};}
$('close').onclick=()=>{persist();return OBR.action.close();};
$('visibility').onchange=persist;
for(const k of ['ability','dc','damage','success'])$(k).oninput=()=>{reset();persist();if(k==='ability'&&selectedIds.length)loadTargets(selectedIds,true).catch(e=>message(e.message));};
function renderTargets(){
 $('count').textContent=String(targets.length);$('empty-targets').hidden=targets.length>0;
 $('empty-message').textContent=missing.length?'Forge ещё не загрузил характеристики':'Выдели токены на карте';
 $('roll').disabled=!targets.length||missing.length>0;
 $('targets').innerHTML=targets.map((t,i)=>`<div class="target"><strong title="${esc(t.notes)}">${esc(t.name)} <small>${t.mod>=0?'+':''}${t.mod}</small></strong><select data-i="${i}" data-field="mode" aria-label="Бросок ${esc(t.name)}"><option value="0">Обыч.</option><option value="1">Преим.</option><option value="-1">Помеха</option></select><select data-i="${i}" data-field="defense" aria-label="Защита ${esc(t.name)}"><option value="normal">×1</option><option value="resist">½</option><option value="immune">0</option><option value="vulnerable">×2</option></select></div>`).join('');
 $('targets').querySelectorAll('select').forEach(el=>{el.value=String(targets[+el.dataset.i][el.dataset.field]);el.onchange=()=>{targets[+el.dataset.i][el.dataset.field]=el.dataset.field==='mode'?+el.value:el.value;reset();persist();};});
}
function selectionMessage(){
 if(missing.length){const names=missing.slice(0,3).join(', ')+(missing.length>3?` и ещё ${missing.length-3}`:'');return "Forge ещё не загрузил характеристики для "+names+".";}
 return '';
}
async function loadTargets(ids,force=false){
 if(locked)return;const version=++targetVersion,epoch=sceneEpoch;await check();const items=ids.length?await OBR.scene.items.getItems(ids):[];
 const active=()=>version===targetVersion&&epoch===sceneEpoch&&!locked;
 if(!active())return;
 const next=readTargets(items,$('ability').value,targets);
 if(!gm)for(const target of next.targets){
  delete target.hp;delete target.temp;target.notes='';
 }
 if(!force&&JSON.stringify(next.targets)===JSON.stringify(targets)&&JSON.stringify(next.missing)===JSON.stringify(missing))return;
 targets=next.targets;missing=next.missing;reset();renderTargets();message(selectionMessage());persist();
}
function renderResults(){
 $('targets').hidden=true;
 $('empty-targets').hidden=true;
 $('panel').dataset.phase='rolled';
 $('results').innerHTML=`<div class="result-banner"><span>Базовый урон</span><strong>${totalDamage}</strong><span>${results.filter(r=>r.save.success).length}/${results.length} спаслись</span></div>
 <table><thead><tr><th>Цель</th><th>Спас</th><th>Урон</th></tr></thead><tbody>${results.map(r=>`<tr>
 <td>${esc(r.name)}</td><td class="${r.save.success?'ok':'fail'}">${r.save.total} ${r.save.success?'✓':'×'}</td>
 <td>${r.amount}</td></tr>`).join('')}</tbody></table>`;
}
bind('roll',async()=>{
 if(results.length)return;
 if(!gm&&!(await OBR.party.getPlayers()).some(player=>player.role==='GM'))throw Error('В комнате нет мастера для подтверждения');
 await loadTargets(selectedIds,true);if(missing.length||!targets.length)throw Error(selectionMessage()||'Выдели токены на карте');lock(true);persist();await check();reset();const epoch=sceneEpoch,snapshot=targets.map(t=>({...t})),dc=number($('dc').value,'СЛ'),onSuccess=$('success').value,visibility=$('visibility').value;
 if(dc<1||dc>100)throw Error('СЛ: 1–100');
 const notation=$('damage').value.toLowerCase().replaceAll('к','d').replace(/\s/g,'');
 if(!/^(?:\d+d\d+|\d+)(?:[+-](?:\d+d\d+|\d+))*$/.test(notation))throw Error('Урон: например 8d6+2');
 for(const [full,n,d] of notation.matchAll(/(\d+)d(\d+)/g))if(+n<1||+n>100||+d<2||+d>1000)throw Error('Слишком много костей');
 await ready(OBR);
 const d=/^\d+$/.test(notation)?{totalValue:Number(notation)}:await diceRoll(OBR,notation,visibility);if(epoch!==sceneEpoch)throw Error('Сцена изменилась');
 if(!Number.isSafeInteger(d.totalValue)||d.totalValue<0)throw Error('Некорректный результат урона');
 const sr=await diceRoll(OBR,saveNotation(snapshot),visibility);if(epoch!==sceneEpoch)throw Error('Сцена изменилась');
 const saves=saveTotals(sr,snapshot);
 results=snapshot.map((t,i)=>{const s={...saves[i],success:saves[i].total>=dc};return {...t,save:s,amount:damage(d.totalValue,s.success,onSuccess,t.defense)};});
 totalDamage=d.totalValue;renderResults();
 const event=historyEvent('saves',visibility,results,{id:sr.rollId,ability:$('ability').value,dc,effects:selectedEffects()});
 await publishHistory(OBR,event,results);
 persist();
});
bind('clear',async()=>{for(const input of effectInputs)input.checked=false;showEffects();lock(false);pendingIds=null;reset();selectedIds=await OBR.player.getSelection()||[];await loadTargets(selectedIds,true);});
OBR.onReady(async()=>{
 gm=await OBR.player.getRole()==='GM';
 if(!gm){
  $('visibility').value='everyone';
  $('visibility').querySelector('[value="self"]').remove();
 }
 let initializing=true;
 const refresh=async()=>{
  const epoch=sceneEpoch;initializing=true;
  try{
   await check();$('controls').disabled=false;await restore();
   if(epoch!==sceneEpoch)return;
   selectedIds=await OBR.player.getSelection()||[];
   if(!gm)$("visibility").value="everyone";
   if(!locked)await loadTargets(selectedIds,true);
  }catch(e){if(epoch===sceneEpoch)message(e.message);}
  finally{if(epoch===sceneEpoch)initializing=false;}
 };
 OBR.scene.onReadyChange(async ready=>{
  for(const input of effectInputs)input.checked=false;showEffects();
  storageKey=null;sceneEpoch++;targetVersion++;lock(false);sceneId=null;targets=[];missing=[];selectedIds=[];pendingIds=null;reset();renderTargets();message('');
  if(ready)await refresh();
 });
 function updateSelection(ids){
  if(initializing)return;
  if(busy){pendingIds=ids;return;}
  loadTargets(ids).catch(e=>{targets=[];missing=[];reset();renderTargets();message(e.message);});
 }
 OBR.player.onChange(player=>{
  if((player.role==='GM')!==gm){void OBR.action.close();return;}
  const ids=player.selection||[];
  if(JSON.stringify([...ids].sort())===JSON.stringify([...selectedIds].sort()))return;
  selectedIds=ids;
  if(locked&&!busy)lock(false);
  updateSelection(ids);
 });
 // The selected token can acquire Forge attributes without a selection change.
 OBR.scene.items.onChange(()=>{if(!locked&&selectedIds.length)updateSelection(selectedIds);});
 await refresh();
});
