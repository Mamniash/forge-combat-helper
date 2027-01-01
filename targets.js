import {PREFIX as P,saveModifier,number} from './core.js';

function exhaustionPenalty(metadata){
 const states=metadata['com.mamniash.dice-forge/conditions'];
 const levels=['I','II','III','IV','V'];
 for(let i=levels.length-1;i>=0;i--){
  const sources=states?.['exhaustion'+levels[i]];
  if(Array.isArray(sources)&&sources.length)return 2*(i+1);
 }
 return Array.isArray(states?.exhaustion)&&states.exhaustion.length?2:0;
}

// Forge attaches scene statistics when it fabricates a unit. A plain token may
// already match a library entry but cannot be used until those statistics exist.
export function readTargets(items,ability,previous=[]){
 const targets=[],missing=[];
 for(const item of items){
  const m=item.metadata||{},name=m[P+'name'];
  if(!name||m[P+'Z005']===undefined||m[P+'Z005']===null||String(m[P+'Z005']).trim()===''){
   if(name||item.layer==='CHARACTER'||item.layer==='MOUNT')missing.push(String(item.text?.plainText||item.name||name||'Токен'));
   continue;
  }
  const old=previous.find(t=>t.id===item.id);
  const states=m['com.mamniash.dice-forge/conditions'];
  const has=id=>Array.isArray(states?.[id])&&states[id].length>0;
  const exhaustion=exhaustionPenalty(m);
  targets.push({id:item.id,name,exhaustion,blessed:has('blessed'),cursed:has('cursed'),hp:number(m[P+'Z005'],'Хиты '+name),temp:number(m[P+'Z042']??0,'Временные хиты '+name),mod:saveModifier(m,ability)-exhaustion,mode:old?.mode||0,defense:old?.defense||'normal',notes:`Сопротивления: ${m[P+'Z031']||'—'}; иммунитеты: ${m[P+'Z032']||'—'}; уязвимости: ${m[P+'Z030']||'—'}`});
 }
 return {targets,missing};
}
