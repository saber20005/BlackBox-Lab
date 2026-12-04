// Fictional decoded packet metadata, not real capture or networking.
const packet=(id,time,src,dst,protocol,port,bytes,info)=>Object.freeze({id,time,src,dst,protocol,port,bytes,info});
export const PACKETS=Object.freeze([
 packet(1,'0.000','192.0.2.17','192.0.2.53','DNS',53,74,'Query docs.example'),
 packet(2,'0.012','192.0.2.53','192.0.2.17','DNS',53000,90,'Answer docs.example 203.0.113.10'),
 packet(3,'0.020','192.0.2.17','203.0.113.10','TCP',443,60,'SYN'),
 packet(4,'0.031','203.0.113.10','192.0.2.17','TCP',51000,60,'SYN ACK'),
 packet(5,'0.032','192.0.2.17','203.0.113.10','TCP',443,52,'ACK'),
 packet(6,'0.100','192.0.2.17','203.0.113.10','TLS',443,256,'Client hello'),
 packet(7,'1.000','192.0.2.17','192.0.2.53','DNS',53,78,'Query sync-check.example'),
 packet(8,'1.010','192.0.2.53','192.0.2.17','DNS',53001,95,'Answer sync-check.example 198.51.100.21'),
 packet(9,'1.040','192.0.2.17','198.51.100.21','TCP',443,60,'SYN'),
 packet(10,'1.050','198.51.100.21','192.0.2.17','TCP',51001,60,'SYN ACK'),
 packet(11,'1.051','192.0.2.17','198.51.100.21','TCP',443,52,'ACK'),
 packet(12,'1.120','192.0.2.17','198.51.100.21','TLS',443,1400,'Encrypted application data'),
 packet(13,'1.130','192.0.2.17','198.51.100.21','TLS',443,1400,'Encrypted application data'),
 packet(14,'1.200','192.0.2.22','203.0.113.10','TLS',443,900,'Normal application data')
]);
export function filterPackets(query){
 if(typeof query!=='string'||query.length>160)throw Error('invalid-filter');
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 if(tokens.length>6)throw Error('invalid-filter');
 const pairs=tokens.map(t=>{
  const match=/^(protocol|src|dst|port|id)=([a-z0-9.]+)$/.exec(t);
  if(!match)throw Error('invalid-filter');return match.slice(1);
 });
 return PACKETS.filter(p=>pairs.every(([k,v])=>String(p[k]).toLowerCase()===v));
}
export function replayPolicy(rule){
 if(!['none','block-suspicious','block-all-443','block-dns'].includes(rule))throw Error('invalid-policy');
 // Counterfactual per-packet policy matching, not a TCP state machine or live firewall.
 const rows=PACKETS.map(p=>({...p,blocked:rule==='block-suspicious'?p.dst==='198.51.100.21'&&p.port===443:rule==='block-all-443'?p.port===443:rule==='block-dns'?p.protocol==='DNS':false}));
 return {rows,blocked:rows.filter(p=>p.blocked).length,suspiciousBytes:rows.filter(p=>!p.blocked&&p.dst==='198.51.100.21'&&p.protocol==='TLS').reduce((n,p)=>n+p.bytes,0),legitimateBlocked:rows.filter(p=>p.blocked&&p.dst!=='198.51.100.21').length};
}
export function assessPackets(ids,rule){
 if(!Array.isArray(ids)||ids.length>PACKETS.length||new Set(ids).size!==ids.length||ids.some(id=>!PACKETS.some(p=>p.id===id)))throw Error('invalid-evidence');
 const target=[7,8,9,10,11,12,13],found=target.filter(id=>ids.includes(id)).length,noise=ids.length-found;
 const policy=replayPolicy(rule);
 return {found,total:target.length,noise,score:Math.max(0,Math.round(found/target.length*70)-noise*10+(policy.suspiciousBytes===0&&policy.legitimateBlocked===0?30:0)),complete:found===target.length&&noise===0&&policy.suspiciousBytes===0&&policy.legitimateBlocked===0};
}
