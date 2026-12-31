export const HISTORY_CHANNEL='com.mamniash.dice-forge/combat-history';

export function historyEvent(kind,visibility,rows,{id=crypto.randomUUID(),ability,dc}={}){
 const saves=kind==='saves';
 return {id,kind,target:visibility,timestamp:Date.now(),...(saves?{ability,dc}:{}),rows:rows.map(r=>{
  if(saves)return {name:r.name,total:r.save.total,success:r.save.success,...(Array.isArray(r.save.dice)&&Number.isSafeInteger(r.mod)?{dice:r.save.dice,modifier:r.mod}: {})};
  return {name:r.name,damage:r.amount};
 })};
}

export async function publishHistory(obr,event,targets=[]){
 if(event.kind==='damage'){
  for(const row of targets){
   if(row.amount<=0)continue;
   await obr.broadcast.sendMessage('com.mamniash.dice-forge/concentration',{
    id:event.id+'/'+row.id,targetId:row.id,amount:row.amount,target:event.target,
   },{destination:'LOCAL'});
  }
 }
 // The local GM gets the DC; public records contain the same results players can see in the viewer.
 const local=obr.broadcast.sendMessage(HISTORY_CHANNEL,event,{destination:'LOCAL'});
 if(event.target!=='everyone')return local;
 const {dc,...publicEvent}=event;
 await Promise.all([local,obr.broadcast.sendMessage(HISTORY_CHANNEL,publicEvent,{destination:'REMOTE'})]);
}
