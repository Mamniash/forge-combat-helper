export const HISTORY_CHANNEL='com.mamniash.dice-forge/combat-history';

export function historyEvent(kind,visibility,rows,{id=crypto.randomUUID(),ability,dc}={}){
 const saves=kind==='saves';
 return {id,kind,target:visibility,timestamp:Date.now(),...(saves?{ability,dc}:{}),rows:rows.map(r=>saves?{name:r.name,total:r.save.total,success:r.save.success}:{name:r.name,damage:r.amount})};
}

export async function publishHistory(obr,event){
 // The local GM gets the DC; public records contain the same results players can see in the viewer.
 const local=obr.broadcast.sendMessage(HISTORY_CHANNEL,event,{destination:'LOCAL'});
 if(event.target!=='everyone')return local;
 const {dc,...publicEvent}=event;
 await Promise.all([local,obr.broadcast.sendMessage(HISTORY_CHANNEL,publicEvent,{destination:'REMOTE'})]);
}
