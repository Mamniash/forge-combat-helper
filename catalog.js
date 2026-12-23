import {PREFIX as P,number} from './core.js';

const DB_NAME='forge-combat-helper-catalog';
const STORE='units';
const statKey=key=>key.startsWith(P)&&/^[A-Z0-9]{1,4}$/.test(key.slice(P.length));
const cleanName=value=>typeof value==='string'?value.trim():'';
const hasHp=m=>m[P+'Z005']!==undefined&&m[P+'Z005']!==null&&String(m[P+'Z005']).trim()!=='';

export function parseCatalog(payload,onSkip=()=>{}){
 const records=Array.isArray(payload)?payload:Array.isArray(payload?.units)?payload.units:[payload];
 const entries=new Map();
 for(const record of records){
  const metadata=record?.metadata||record;
  const name=cleanName(metadata?.[P+'name']);
  if(!name||!hasHp(metadata)){onSkip(name||cleanName(record?.name)||'Без имени');continue;}
  try{if(number(metadata[P+'Z005'],'Хиты '+name)<0)throw Error('Некорректные хиты');}
  catch{onSkip(name);continue;}
  const stats=Object.fromEntries(Object.entries(metadata).filter(([key])=>statKey(key)));
  stats[P+'name']=metadata[P+'name'];
  if(entries.has(name)&&JSON.stringify(entries.get(name).stats)!==JSON.stringify(stats))throw Error('В файле две разные карточки с именем '+name);
  entries.set(name,{name,stats});
 }
 if(!entries.size)throw Error('В файле нет готовых карточек Forge с именами и хитами');
 return [...entries.values()];
}

const requestResult=request=>new Promise((resolve,reject)=>{
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});

export async function openCatalog(playerId){
 const request=indexedDB.open(`${DB_NAME}/${playerId}`,1);
 request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'name'});
 const db=await requestResult(request);
 return {
  count:()=>requestResult(db.transaction(STORE).objectStore(STORE).count()),
  find:name=>requestResult(db.transaction(STORE).objectStore(STORE).get(cleanName(name))),
  put(records){
   return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    for(const entry of records)store.put(entry);
   });
  },
 };
}

export function unresolvedUnit(item){
 const m=item.metadata||{};
 // A previously fabricated unit is authoritative even if its data is incomplete.
 return !m[P+'fabd']&&!hasHp(m)&&(item.layer==='CHARACTER'||item.layer==='MOUNT'||!!m[P+'name']);
}

export function unitNames(item){
 const existing=cleanName(item.metadata?.[P+'name']);
 return existing?[existing]:[...new Set([item.text?.plainText,item.name].map(cleanName).filter(Boolean))];
}

export function prepareUnit(item,entry){
 if(!unresolvedUnit(item)||!unitNames(item).includes(entry.name))return false;
 const m=item.metadata||{};
 // Preserve any live fields already written by Forge. Collection-only combat,
 // initiative, party assignment, elevation and other flags are never copied.
 for(const [key,value] of Object.entries(entry.stats))if(m[key]===undefined||m[key]===null||m[key]==='')m[key]=structuredClone(value);
 m[P+'fabd']=true;
 item.metadata=m;
 return true;
}

export async function prepareSelection(obr,items,catalog,active){
 if(!catalog)return items;
 const updates=new Map();
 await Promise.all(items.filter(unresolvedUnit).map(async item=>{
  for(const name of unitNames(item)){
   const entry=await catalog.find(name);
   if(entry){updates.set(item.id,entry);break;}
  }
 }));
 if(!updates.size||!active())return items;
 await obr.scene.items.updateItems([...updates.keys()],current=>{
  if(!active())return;
  for(const item of current){const entry=updates.get(item.id);if(entry)prepareUnit(item,entry);}
 });
 return obr.scene.items.getItems(items.map(item=>item.id));
}
