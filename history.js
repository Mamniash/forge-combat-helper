export const HISTORY_CHANNEL='com.mamniash.dice-forge/combat-history';

export function historyEvent(kind,visibility,rows,{id=crypto.randomUUID(),ability,dc,effects=[]}={}){
 const saves=kind==='saves';
 return {id,kind,target:visibility,timestamp:Date.now(),...(saves?{ability,dc}:{}),...(saves&&effects.length?{effects}:{}),rows:rows.map(r=>{
  if(saves)return {name:r.name,total:r.save.total,success:r.save.success,...(Array.isArray(r.save.dice)&&Number.isSafeInteger(r.mod)?{dice:r.save.dice,modifier:r.mod,...(r.exhaustion?{exhaustion:r.exhaustion}:{}),...(r.save.d4?.length?{d4:r.save.d4}:{})}: {})};
  return {name:r.name,damage:r.amount};
 })};
}

export async function publishHistory(obr,event,targets=[]){
 if(event.kind==='saves'&&targets.length){
  const {dc,...visible}=event;
  const proposal=targets.map(row=>({id:row.id,amount:row.amount}));
  await obr.broadcast.sendMessage(HISTORY_CHANNEL,{...visible,proposal},{
   destination:event.target==='everyone'?'ALL':'LOCAL',
  });
  return;
 }
 // The local GM gets the DC; public records contain the same results players can see in the viewer.
 const local=obr.broadcast.sendMessage(HISTORY_CHANNEL,event,{destination:'LOCAL'});
 if(event.target!=='everyone')return local;
 const {dc,...publicEvent}=event;
 await Promise.all([local,obr.broadcast.sendMessage(HISTORY_CHANNEL,publicEvent,{destination:'REMOTE'})]);
}
