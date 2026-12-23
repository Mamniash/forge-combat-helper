import OBR from './sdk.js';
import {PREFIX as P,number,damage,health} from './core.js';
import {ready,diceRoll,saveNotation,saveTotals,SOURCE} from './dice.js';
import {RESULT_KEY,publicResults} from './shared.js';
import {historyEvent,publishHistory} from './history.js';
import './theme.js';
import {readTargets} from './targets.js';
import {openCatalog,parseCatalog,prepareSelection} from './catalog.js';
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let targets=[],results=[],undo=null,sceneId=null,busy=false,sceneEpoch=0,targetVersion=0,pendingIds=null,locked=false;
let storageKey=null,totalDamage=0,selectedIds=[],missing=[],catalog=null,catalogCount=0;
let publicState='rolled',publishQueue=Promise.resolve();
const fields=['ability','dc','damage','success','visibility'];
function persist(){
 if(!storageKey)return;
 try{localStorage.setItem(storageKey,JSON.stringify({targets,results,applied:!!results.applied,undo,locked,totalDamage,publicState,fields:Object.fromEntries(fields.map(k=>[k,$(k).value])),status:$('status').textContent}));}
 catch{message('Не удалось сохранить панель в браузере');}
}
async function restore(){
 const epoch=sceneEpoch,meta=await OBR.scene.getMetadata(),key=SOURCE+'/scene-id';
 let id=meta[key];
 if(!id){id=crypto.randomUUID();await OBR.scene.setMetadata({[key]:id});}
 const player=await OBR.player.getId();if(epoch!==sceneEpoch)return false;
 storageKey=SOURCE+'/state/'+id+'/'+player;
 let saved;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{return false;}
 if(!saved)return false;
 for(const k of fields)if(typeof saved.fields?.[k]==='string')$(k).value=saved.fields[k];
 targets=saved.targets||[];missing=[];results=saved.results||[];results.applied=!!saved.applied;
 undo=saved.undo;sceneId=String(sceneEpoch);if(undo)undo.sceneId=sceneId;
 totalDamage=saved.totalDamage||0;publicState=saved.publicState||'rolled';
 renderTargets();if(results.length)renderResults();
 if(publicState==='undone')$('panel').dataset.phase='undone';lock(!!saved.locked);$('apply').disabled=!results.length||!!results.applied;$('undo').disabled=!undo;
 message(saved.status==='Выдели токены на карте'?'':saved.status||'');return true;
}
function publish(){
 persist(); const epoch=sceneEpoch,data=results.length?publicResults(results,publicState):null;
 publishQueue=publishQueue.catch(()=>{}).then(async()=>{if(epoch!==sceneEpoch||!await OBR.scene.isReady()||await OBR.player.getRole()!=='GM')return;await OBR.scene.setMetadata({[RESULT_KEY]:data});});
 return publishQueue.catch(()=>message('Не удалось обновить результаты для игроков'));
}
function lock(value){locked=value;if(value){targetVersion++;pendingIds=null;}for(const id of ['ability','dc','damage','success','visibility'])$(id).disabled=value;$('roll').disabled=!!(value&&results.length)||!targets.length||missing.length>0;}
function message(s){$('status').textContent=s;}
async function record(event,successMessage){
 try{await publishHistory(OBR,event);message(successMessage);}
 catch(e){console.warn('Dice Forge history',e);message([successMessage,'Не удалось обновить историю'].filter(Boolean).join(' · '));}
}
function reset(){results=[];$('panel').dataset.phase='setup';$('results').replaceChildren();$('apply').disabled=true;$('targets').hidden=false;$('empty-targets').hidden=targets.length>0;}
async function check(){if(await OBR.player.getRole()!=='GM')throw Error('Только для мастера');if(!await OBR.scene.isReady())throw Error('Открой сцену');const id=String(sceneEpoch);if(sceneId&&sceneId!==id){targets=[];missing=[];undo=null;reset();$('undo').disabled=true;throw Error('Сцена изменилась');}sceneId=id;}
function bind(id,fn){$(id).onclick=async()=>{if(busy)return;busy=true;const version=sceneEpoch;$('controls').disabled=true;$('controls').setAttribute('aria-busy','true');$(id).classList.add('working');try{await check();await fn();}catch(e){if(id==='roll'&&!results.length)lock(false);message(e.message);}finally{busy=false;$(id).classList.remove('working');$('controls').setAttribute('aria-busy','false');$('controls').disabled=false;$('apply').disabled=!results.length||!!results.applied;$('undo').disabled=!undo;if(version!==sceneEpoch){targets=[];missing=[];undo=null;reset();$('undo').disabled=true;}lock(locked);if(pendingIds&&!locked){const ids=pendingIds;pendingIds=null;await loadTargets(ids).catch(e=>message(e.message));}persist();}};}
$('close').onclick=()=>{persist();return OBR.popover.close(SOURCE+'/panel');};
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
 if(missing.length){const names=missing.slice(0,3).join(', ')+(missing.length>3?` и ещё ${missing.length-3}`:'');return `Нет карточек: ${names}. ${catalogCount?'Обнови коллекцию через кнопку импорта.':'Импортируй коллекцию Forge через кнопку вверху.'}`;}
 return '';
}
function refreshCatalogLabel(){
 $('catalog').title=catalogCount?`Обновить коллекцию Forge (${catalogCount})`:'Импортировать коллекцию Forge';
 $('catalog').setAttribute('aria-label',$('catalog').title);
 $('catalog').classList.toggle('has-catalog',catalogCount>0);
}
$('catalog').onclick=()=>$('catalog-file').click();
$('catalog-file').onchange=async()=>{
 const files=[...$('catalog-file').files];$('catalog-file').value='';if(!files.length)return;
 $('catalog').disabled=true;
 try{
  if(!catalog)throw Error('Локальное хранилище коллекции недоступно');
  const skipped=[];const entries=(await Promise.all(files.map(async file=>parseCatalog(JSON.parse((await file.text()).replace(/^\uFEFF/,'')),name=>skipped.push(name))))).flat();
  await catalog.put(entries);catalogCount=await catalog.count();refreshCatalogLabel();
  if(!locked&&!busy)await loadTargets(selectedIds,true);
  message(`Коллекция Forge: ${catalogCount} карточек${skipped.length?` · без характеристик: ${skipped.slice(0,3).join(', ')}${skipped.length>3?` и ещё ${skipped.length-3}`:''}`:''}`);
 }catch(e){message(e.message);}finally{$('catalog').disabled=false;}
};
async function loadTargets(ids,force=false){
 if(locked)return;const version=++targetVersion,epoch=sceneEpoch;await check();let items=ids.length?await OBR.scene.items.getItems(ids):[];
 const active=()=>version===targetVersion&&epoch===sceneEpoch&&!locked;
 if(!active())return;
 items=await prepareSelection(OBR,items,catalog,active);if(!active())return;
 const next=readTargets(items,$('ability').value,targets);
 if(!force&&JSON.stringify(next.targets)===JSON.stringify(targets)&&JSON.stringify(next.missing)===JSON.stringify(missing))return;
 targets=next.targets;missing=next.missing;reset();renderTargets();message(selectionMessage());persist();
}
function renderResults(){
 $('targets').hidden=true;$('empty-targets').hidden=true;$('panel').dataset.phase=results.applied?'applied':'rolled';
 $('results').innerHTML=`<div class="result-banner"><span>Базовый урон</span><strong>${totalDamage}</strong><span>${results.filter(r=>r.save.success).length}/${results.length} спаслись</span></div><table><thead><tr><th>Цель</th><th>Спас</th><th>Урон</th><th>Хиты</th></tr></thead><tbody>${results.map((r,i)=>`<tr><td>${esc(r.name)}</td><td class="${r.save.success?'ok':'fail'}" title="${esc(r.save.dice.join('/'))} + ${r.mod}">${r.save.total} ${r.save.success?'✓':'×'}</td><td><input aria-label="Урон ${esc(r.name)}" type="number" min="0" step="1" data-result="${i}" value="${r.amount}"></td><td id="after${i}"></td></tr>`).join('')}</tbody></table>`;
 const preview=(r,i)=>{const h=health(r.hp,r.temp,r.amount);$('after'+i).textContent=`${r.hp}→${h.hp}`;$('after'+i).title=`Временные: ${r.temp}→${h.temp}`;};results.forEach(preview);
 $('results').querySelectorAll('input').forEach(el=>el.oninput=()=>{try{const r=results[+el.dataset.result];r.amount=number(el.value,'Урон');preview(r,+el.dataset.result);publish();$('apply').disabled=false;}catch(e){$('apply').disabled=true;message(e.message);}});
 $('results').querySelectorAll('input').forEach(el=>el.disabled=!!results.applied);
}
bind('roll',async()=>{
 if(results.length)return;await loadTargets(selectedIds,true);if(missing.length||!targets.length)throw Error(selectionMessage()||'Выдели токены на карте');lock(true);persist();await check();reset();const epoch=sceneEpoch,snapshot=targets.map(t=>({...t})),dc=number($('dc').value,'СЛ'),onSuccess=$('success').value,visibility=$('visibility').value;
 if(dc<1||dc>100)throw Error('СЛ: 1–100');
 const notation=$('damage').value.toLowerCase().replaceAll('к','d').replace(/\s/g,'');
 if(!/^(?:\d+d\d+|\d+)(?:[+-](?:\d+d\d+|\d+))*$/.test(notation))throw Error('Урон: например 8d6+2');
 for(const [full,n,d] of notation.matchAll(/(\d+)d(\d+)/g))if(+n<1||+n>100||+d<2||+d>1000)throw Error('Слишком много костей');
 await ready(OBR);message('Бросок кубиков…');
 const d=/^\d+$/.test(notation)?{totalValue:Number(notation)}:await diceRoll(OBR,notation,visibility);if(epoch!==sceneEpoch)throw Error('Сцена изменилась');
 if(!Number.isSafeInteger(d.totalValue)||d.totalValue<0)throw Error('Некорректный результат урона');
 const sr=await diceRoll(OBR,saveNotation(snapshot),visibility);if(epoch!==sceneEpoch)throw Error('Сцена изменилась');
 const saves=saveTotals(sr,snapshot);
 results=snapshot.map((t,i)=>{const s={...saves[i],success:saves[i].total>=dc};return {...t,save:s,amount:damage(d.totalValue,s.success,onSuccess,t.defense)};});
 totalDamage=d.totalValue;renderResults();
 publicState='rolled';const event=historyEvent('saves',visibility,results,{id:sr.rollId,ability:$('ability').value,dc});await publish();await record(event,'');
});
bind('apply',async()=>{await check();if(!results.length||results.applied)throw Error('Нет новых результатов');for(const el of $('results').querySelectorAll('input')){const r=results[+el.dataset.result];r.amount=number(el.value,'Урон');health(r.hp,r.temp,r.amount);}const ids=results.map(r=>r.id);const current=await OBR.scene.items.getItems(ids);if(current.length!==ids.length)throw Error('Одна из целей удалена. Загрузите цели заново.');const changes=[];await OBR.scene.items.updateItems(ids,items=>{for(const r of results){const item=items.find(t=>t.id===r.id);const m=item.metadata;if(number(m[P+'Z005'],'Хиты')!==r.hp||number(m[P+'Z042']??0,'Временные хиты')!==r.temp)throw Error('Хиты изменились: '+r.name+'. Загрузите цели заново.');}for(const r of results){const item=items.find(t=>t.id===r.id),m=item.metadata,h=health(r.hp,r.temp,r.amount);changes.push({id:r.id,before:{hp:m[P+'Z005'],temp:m[P+'Z042']},after:h});m[P+'Z005']=h.hp;m[P+'Z042']=h.temp;}});undo={sceneId,changes,visibility:$('visibility').value,historyRows:results.map((r,i)=>({name:r.name,amount:r.amount,health:{hpBefore:r.hp,hpAfter:changes[i].after.hp,tempBefore:r.temp,tempAfter:changes[i].after.temp}}))};results.applied=true;$('panel').dataset.phase='applied';$('results').querySelectorAll('input').forEach(el=>el.disabled=true);$('undo').disabled=false;publicState='applied';const event=historyEvent('damage',undo.visibility,undo.historyRows);await publish();await record(event,'Урон применён');});
bind('undo',async()=>{await check();if(!undo||undo.sceneId!==sceneId)throw Error('Нет применения для отмены');const ids=undo.changes.map(x=>x.id);if((await OBR.scene.items.getItems(ids)).length!==ids.length)throw Error('Цель удалена — отмена невозможна');await OBR.scene.items.updateItems(ids,items=>{for(const c of undo.changes){const m=items.find(i=>i.id===c.id).metadata;if(Number(m[P+'Z005'])!==c.after.hp||Number(m[P+'Z042']??0)!==c.after.temp)throw Error('После применения хиты изменились. Отмена остановлена.');}for(const c of undo.changes){const m=items.find(i=>i.id===c.id).metadata;m[P+'Z005']=c.before.hp;if(c.before.temp===undefined)delete m[P+'Z042'];else m[P+'Z042']=c.before.temp;}});const restored=undo.changes.map((c,i)=>({name:undo.historyRows?.[i]?.name||results.find(r=>r.id===c.id)?.name||'Цель',amount:Number(c.before.hp)-c.after.hp+Number(c.before.temp??0)-c.after.temp,health:{hpBefore:c.after.hp,hpAfter:Number(c.before.hp),tempBefore:c.after.temp,tempAfter:Number(c.before.temp??0)}}));const visibility=undo.visibility||$('visibility').value;undo=null;publicState='undone';$('panel').dataset.phase='undone';await publish();await record(historyEvent('undo',visibility,restored),'Урон отменён');});
bind('clear',async()=>{lock(false);pendingIds=null;undo=null;reset();await publish();selectedIds=await OBR.player.getSelection()||[];await loadTargets(selectedIds,true);});
OBR.onReady(async()=>{
 if(await OBR.player.getRole()!=='GM'){location.replace('./viewer.html');return;}
 let initializing=true;
 const refresh=async()=>{
  const epoch=sceneEpoch;initializing=true;
  try{
   await check();$('controls').disabled=false;await restore();
   if(!catalog){try{catalog=await openCatalog(await OBR.player.getId());catalogCount=await catalog.count();refreshCatalogLabel();}catch(e){console.warn('Forge collection',e);}}
   if(epoch!==sceneEpoch)return;
   selectedIds=await OBR.player.getSelection()||[];
   if(!locked)await loadTargets(selectedIds,true);
  }catch(e){if(epoch===sceneEpoch)message(e.message);}
  finally{if(epoch===sceneEpoch)initializing=false;}
 };
 OBR.scene.onReadyChange(async ready=>{
  storageKey=null;sceneEpoch++;targetVersion++;lock(false);sceneId=null;targets=[];missing=[];selectedIds=[];pendingIds=null;undo=null;reset();renderTargets();$('undo').disabled=true;message('Сцена изменилась');
  if(ready)await refresh();
 });
 function updateSelection(ids){
  if(locked||initializing)return;
  if(busy){pendingIds=ids;return;}
  loadTargets(ids).catch(e=>{targets=[];missing=[];reset();renderTargets();message(e.message);});
 }
 OBR.player.onChange(player=>{
  const ids=player.selection||[];
  if(JSON.stringify([...ids].sort())===JSON.stringify([...selectedIds].sort()))return;
  selectedIds=ids;updateSelection(ids);
 });
 // The selected token can acquire Forge attributes without a selection change.
 OBR.scene.items.onChange(()=>{if(selectedIds.length)updateSelection(selectedIds);});
 await refresh();
});
