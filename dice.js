export const SOURCE='local.forge-combat';
export function ready(obr,timeout=2500){const requestId=crypto.randomUUID();return new Promise((resolve,reject)=>{let off=()=>{},timer;const finish=(e)=>{clearTimeout(timer);off();e?reject(e):resolve();};off=obr.broadcast.onMessage('dice-plus/isReady',({data})=>{if(data?.requestId===requestId&&data.ready===true)finish();});timer=setTimeout(()=>finish(Error('Включи Dice Forge в комнате')),timeout);obr.broadcast.sendMessage('dice-plus/isReady',{requestId,timestamp:Date.now()},{destination:'LOCAL'}).catch(finish);});}
export async function diceRoll(obr,notation,rollTarget='everyone',timeout=45000){
 const playerId=await obr.player.getId(),playerName=await obr.player.getName(),rollId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{let done=false,timer;const off=[];const finish=(err,result)=>{if(done)return;done=true;clearTimeout(timer);off.forEach(fn=>fn());err?reject(err):resolve(result);};
 off.push(obr.broadcast.onMessage(SOURCE+'/roll-result',({data})=>{if(data?.rollId!==rollId||data.playerId!==playerId)return;const r=data.result;if(!r||!Number.isFinite(r.totalValue))return finish(Error('Некорректный ответ кубиков'));finish(null,{...r,rollId});}));
 off.push(obr.broadcast.onMessage(SOURCE+'/roll-error',({data})=>{if(data?.rollId===rollId)finish(Error('Кубики: '+data.error));}));
 timer=setTimeout(()=>finish(Error('Кубики не ответили. Хиты не изменены.')),timeout);
 obr.broadcast.sendMessage('dice-plus/roll-request',{rollId,playerId,playerName,rollTarget,diceNotation:notation,showResults:false,timestamp:Date.now(),source:SOURCE},{destination:'ALL'}).catch(e=>finish(e));
 });
}
export function saveNotation(targets){
 return targets.map((t,i)=>{
  const die=t.mode>0?'2d20kh1':t.mode<0?'2d20kl1':'1d20';
  const bonus=t.blessed?'+1d4#Bless'+i:'';
  const penalty=t.cursed?'-1d4#Bane'+i:'';
  return die+'#FC'+i+(t.mod>=0?'+':'')+t.mod+bonus+penalty;
 }).join(', ');
}

export function saveTotals(result,targets){
 return targets.map((t,i)=>{
  function face(label,sides){
   const groups=result.groups?.filter(g=>g.description===label);
   const group=groups?.[0];
   if(groups?.length!==1||group.diceType!=='d'+sides||!Number.isSafeInteger(group.total)||group.total<1||group.total>sides)
    throw Error('Не удалось сопоставить спасы Dice Forge. Хиты не изменены.');
   return group;
  }
  const main=face('FC'+i,20);
  const d4=[];
  if(t.blessed)d4.push(face('Bless'+i,4).total);
  if(t.cursed)d4.push(-face('Bane'+i,4).total);
  const total=main.total+t.mod+d4.reduce((sum,n)=>sum+n,0);
  return {total,dice:main.dice?.map(d=>d.value)||[],...(d4.length?{d4}:{})};
 });
}
