import { createHash } from 'node:crypto';

// Server-only Firestore Admin adapter. No default quota, no client-supplied limits,
// no provider call inside a retryable transaction. Reservations are never refunded.
export function createAssistantQuota({db,site,perUserDaily,siteDaily,now=Date.now}={}){
  if(!['blackbox','cybertrace'].includes(site)||!db||typeof db.doc!=='function'||typeof db.runTransaction!=='function'||
     !Number.isSafeInteger(perUserDaily)||perUserDaily<1||!Number.isSafeInteger(siteDaily)||siteDaily<perUserDaily||siteDaily>1000||typeof now!=='function')
    throw new Error('Invalid assistant quota configuration');
  function count(snapshot,day){
    if(!snapshot.exists)return 0;
    const data=snapshot.data();
    if(!data||data.day!==day||!Number.isSafeInteger(data.count)||data.count<0)throw new Error('Invalid stored quota');
    return data.count;
  }
  return async function reserve({uid,site:requestedSite}={}){
    if(requestedSite!==site||typeof uid!=='string'||uid.length<1||uid.length>128)return false;
    const time=now();
    if(!Number.isSafeInteger(time)||time<0||time>8640000000000000)throw new Error('Invalid server clock');
    const day=new Date(time).toISOString().slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Invalid quota day');
    const hash=createHash('sha256').update(site+'\0'+uid).digest('hex');
    const user=db.doc('assistantQuotaV1/'+site+'_'+day+'_u_'+hash);
    const global=db.doc('assistantQuotaV1/'+site+'_'+day+'_site');
    return db.runTransaction(async tx=>{
      const [a,b]=await Promise.all([tx.get(user),tx.get(global)]);
      const userCount=count(a,day),siteCount=count(b,day);
      if(userCount>=perUserDaily||siteCount>=siteDaily)return false;
      tx.set(user,{day,count:userCount+1});
      tx.set(global,{day,count:siteCount+1});
      return true;
    });
  };
}
