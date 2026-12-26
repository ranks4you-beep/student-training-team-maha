// Short-lived, single-use per-recipient authorization for the local Outlook helper.
// Never receives Outlook credentials or sends email from Cloudflare.
import { createHash, randomBytes } from 'node:crypto';
const hash=value=>createHash('sha256').update(value).digest('hex');
const now=()=>new Date().toISOString();
const emailOK=s=>typeof s==='string'&&s.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
const ident=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const tokenOK=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
class DeliveryError extends Error{constructor(status,message){super(message);this.status=status;}}
const ensure=(yes,msg,status=400)=>{if(!yes)throw new DeliveryError(status,msg);};
const sendable="('issued','simulated','outlook_failed')";
export async function outlookRoute(db,user,path,method,v){
 try{
  const stmt=(sql,...p)=>db.prepare(sql).bind(...p),get=(sql,...p)=>stmt(sql,...p).first(),all=async(sql,...p)=>(await stmt(sql,...p).all()).results;
  const audit=(action,row,actor)=>stmt('INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) VALUES(?,?,?,?,?,?)',action,'certificate_row',row,now(),actor.actor_id,actor.actor_name);
  const actor=user?{actor_id:user.id,actor_name:user.name}:null;
  const job=async(packageId,rowId)=>get('SELECT * FROM certificate_outlook_jobs WHERE package_id=? AND row_id=?',packageId,rowId);
  async function record(j,status){
   ensure(['submitted','failed','review'].includes(status),'Invalid report status');
   if(j.state===status)return true;
   ensure(j.state==='claimed','No active send claim for this certificate',409);
   const result=await db.batch([
    stmt("UPDATE certificate_outlook_jobs SET state=?,updated_at=? WHERE package_id=? AND row_id=? AND state='claimed'",status,now(),j.package_id,j.row_id),
    stmt("UPDATE certificate_rows SET status=? WHERE id=? AND version=? AND status='outlook_claimed' AND EXISTS(SELECT 1 FROM certificate_outlook_jobs WHERE package_id=? AND row_id=? AND state=?)",'outlook_'+status,j.row_id,j.version,j.package_id,j.row_id,status),
   ]);
   if(result[0].meta.changes)await audit('outlook_'+status,j.row_id,j).run();
   return !!result[0].meta.changes;
  }
  if(path==='/api/certificates/outlook-helper'&&method==='POST'){
   ensure(ident(v.package_id)&&ident(v.row_id)&&tokenOK(v.token),'Invalid package',403);
   const j=await job(v.package_id,v.row_id);ensure(j&&j.token_hash===hash(v.token),'Invalid package',403);
   if(v.action==='report'){await record(j,v.status);return json({ok:true});}
   ensure(v.action==='claim','Invalid request');
   ensure(j.sender===String(v.sender??'').trim().toLowerCase(),'Wrong Outlook account',403);
   ensure(j.state==='queued'&&j.expires_at>now(),'Package expired or already used',409);
   const r=await get("SELECT r.email,r.name,r.version,r.filename,r.status,b.title,b.state,f.data FROM certificate_rows r JOIN certificate_batches b ON b.id=r.batch_id JOIN certificate_files f ON f.row_id=r.id AND f.version=r.version WHERE r.id=?",j.row_id);
   ensure(r&&r.version===j.version&&r.state==='approved'&&r.status==='outlook_queued'&&emailOK(r.email),'Certificate no longer available for sending',409);
   const checksum=hash(Buffer.from(r.data,'base64'));
   ensure(v.sha256===checksum,'PDF does not match the issued certificate',409);
   const results=await db.batch([
    stmt("UPDATE certificate_outlook_jobs SET state='claimed',updated_at=? WHERE package_id=? AND row_id=? AND state='queued' AND expires_at>? AND EXISTS (SELECT 1 FROM certificate_rows r JOIN certificate_batches b ON b.id=r.batch_id WHERE r.id=? AND r.version=? AND r.status='outlook_queued' AND b.state='approved')",now(),j.package_id,j.row_id,now(),j.row_id,j.version),
    stmt("UPDATE certificate_rows SET status='outlook_claimed' WHERE id=? AND version=? AND status='outlook_queued' AND EXISTS(SELECT 1 FROM certificate_outlook_jobs WHERE package_id=? AND row_id=? AND state='claimed')",j.row_id,j.version,j.package_id,j.row_id)
   ]);ensure(results[0].meta.changes===1,'Certificate already claimed',409);
   await audit('outlook_claimed',j.row_id,j).run();
   return json({email:r.email,name:r.name,title:r.title,filename:r.filename,sender:j.sender});
  }
  ensure(user?.role==='admin','Outlook sending requires Admin',403);
  const match=path.match(/^\/api\/certificates\/batches\/([a-f0-9]{32})\/outlook\/(prepare|cancel|import|flow-prepare|flow-recover|flow-import)$/);
  ensure(match&&method==='POST','Not found',404);const [,batchId,action]=match;
  const b=await get('SELECT id,state FROM certificate_batches WHERE id=?',batchId);ensure(b,'Batch not found',404);
  // Data-only Power Automate export. Unlike local claims, it cannot be revoked remotely.
  // Keep the rows reserved until the administrator imports the university SharePoint log.
  if(action==='flow-prepare'){
   ensure(b.state==='approved','Approve the batch first',409);
   const sender=String(v.sender??'').trim().toLowerCase();ensure(emailOK(sender),'Enter the official sender address');
   ensure(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=100&&v.rows.every(ident),'Select 1–100 recipients');
   const package_id=randomBytes(16).toString('hex'),created=now(),expires_at=new Date(Date.now()+7*86400e3).toISOString();
   const reserved=await db.batch([
    stmt(`INSERT INTO certificate_outlook_jobs(package_id,row_id,version,token_hash,sender,state,created_at,expires_at,updated_at,actor_id,actor_name)
      SELECT ?,r.id,r.version,?,?,'flow_exported',?,?,?,?,? FROM certificate_rows r JOIN certificate_batches b ON b.id=r.batch_id JOIN certificate_files f ON f.row_id=r.id AND f.version=r.version
      WHERE r.batch_id=? AND b.state='approved' AND r.eligible=1 AND r.email_key IS NOT NULL AND r.status IN ${sendable} AND r.id IN (SELECT value FROM json_each(?))`,package_id,hash(randomBytes(32)),sender,created,expires_at,created,user.id,user.name,batchId,JSON.stringify([...new Set(v.rows)])),
    stmt("UPDATE certificate_rows SET status='flow_exported' WHERE id IN(SELECT row_id FROM certificate_outlook_jobs WHERE package_id=?)",package_id),
    stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'flow_exported','certificate_row',row_id,?,?,? FROM certificate_outlook_jobs WHERE package_id=?",created,user.id,user.name,package_id)
   ]);
   ensure(reserved[0].meta.changes,'No unsent eligible recipients',409);
   return json({package_id,sender,expires_at,rows:await all('SELECT row_id AS id,version FROM certificate_outlook_jobs WHERE package_id=?',package_id)});
  }
  if(action==='flow-recover'){
   ensure(ident(v.package_id),'Invalid package');
   ensure(b.state==='approved','Approve the batch first',409);
   const list=await all("SELECT j.row_id AS id,j.version,j.sender,j.expires_at FROM certificate_outlook_jobs j JOIN certificate_rows r ON r.id=j.row_id WHERE j.package_id=? AND r.batch_id=? AND j.state='flow_exported' AND r.status='flow_exported' AND j.version=r.version",v.package_id,batchId);
   ensure(list.length&&list[0].expires_at>now(),'No active export; reconcile the SharePoint register first',409);
   return json({package_id:v.package_id,sender:list[0].sender,expires_at:list[0].expires_at,rows:list.map(({id,version})=>({id,version}))});
  }
  if(action==='flow-import'){
   ensure(Array.isArray(v.results)&&v.results.length>0&&v.results.length<=500,'Invalid SharePoint receipt');
   const seen=new Set(),entries=[];
   // Validate the whole receipt before recording any row.
   for(const row of v.results){
    ensure(ident(row.package_id)&&ident(row.id)&&Number.isInteger(row.version)&&row.version>0&&['submitted','review'].includes(row.status),'Invalid receipt row');
    ensure(!seen.has(row.id),'Duplicate receipt row');seen.add(row.id);
    const j=await job(row.package_id,row.id),r=await get('SELECT batch_id,version,status FROM certificate_rows WHERE id=?',row.id);
    const state='flow_'+row.status;
    ensure(j&&r?.batch_id===batchId&&j.version===row.version&&r.version===row.version&&['flow_exported','flow_review',state].includes(j.state)&&['flow_exported','flow_review',state].includes(r.status),'Receipt does not match an active Power Automate export',409);
    entries.push({j,state});
   }
   let recorded=0;
   for(const {j,state} of entries){
    if(j.state===state){recorded++;continue;}
    const changes=await db.batch([
     stmt("UPDATE certificate_outlook_jobs SET state=?,updated_at=? WHERE package_id=? AND row_id=? AND state IN ('flow_exported','flow_review')",state,now(),j.package_id,j.row_id),
     stmt("UPDATE certificate_rows SET status=? WHERE id=? AND version=? AND status IN ('flow_exported','flow_review') AND EXISTS(SELECT 1 FROM certificate_outlook_jobs WHERE package_id=? AND row_id=? AND state=?)",state,j.row_id,j.version,j.package_id,j.row_id,state)
    ]);
    if(changes[0].meta.changes){await audit(state,j.row_id,actor).run();recorded++;}
   }
   return json({recorded});
  }
  if(action==='prepare'){
   ensure(b.state==='approved','Approve the batch first',409);
   const sender=String(v.sender??'').trim().toLowerCase();ensure(emailOK(sender),'Enter the exact Outlook sender address');
   ensure(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500&&v.rows.every(ident),'Invalid recipient list');
   const package_id=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex'),created=now(),expires_at=new Date(Date.now()+4*3600e3).toISOString();
   const ss=JSON.stringify([...new Set(v.rows)]);
   const reserved=await db.batch([
    stmt(`INSERT INTO certificate_outlook_jobs(package_id,row_id,version,token_hash,sender,state,created_at,expires_at,updated_at,actor_id,actor_name)
      SELECT ?,r.id,r.version,?,?,'queued',?,?,?,?,? FROM certificate_rows r JOIN certificate_batches b ON b.id=r.batch_id JOIN certificate_files f ON f.row_id=r.id AND f.version=r.version
      WHERE r.batch_id=? AND b.state='approved' AND r.eligible=1 AND r.email_key IS NOT NULL AND r.status IN ${sendable} AND r.id IN (SELECT value FROM json_each(?))`,package_id,hash(token),sender,created,expires_at,created,user.id,user.name,batchId,ss),
    stmt("UPDATE certificate_rows SET status='outlook_queued' WHERE id IN(SELECT row_id FROM certificate_outlook_jobs WHERE package_id=?)",package_id),
    stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'outlook_queued','certificate_row',row_id,?,?,? FROM certificate_outlook_jobs WHERE package_id=?",created,user.id,user.name,package_id)
   ]);
   ensure(reserved[0].meta.changes,'No unsent eligible recipients',409);
   return json({package_id,token,sender,expires_at,rows:await all('SELECT row_id AS id,version FROM certificate_outlook_jobs WHERE package_id=?',package_id)});
  }
  if(action==='cancel'){
   ensure(ident(v.package_id),'Invalid package');
   // Only unclaimed rows can be released. Submitted/uncertain rows are never retried automatically.
   const changes=await db.batch([
    stmt("UPDATE certificate_outlook_jobs SET state='cancelled',updated_at=? WHERE package_id=? AND state='queued' AND row_id IN(SELECT id FROM certificate_rows WHERE batch_id=?)",now(),v.package_id,batchId),
    stmt("UPDATE certificate_rows SET status='issued' WHERE batch_id=? AND status='outlook_queued' AND id IN(SELECT row_id FROM certificate_outlook_jobs WHERE package_id=? AND state='cancelled' AND version=certificate_rows.version) AND NOT EXISTS(SELECT 1 FROM certificate_outlook_jobs j WHERE j.row_id=certificate_rows.id AND j.version=certificate_rows.version AND j.state IN ('queued','claimed'))",batchId,v.package_id)
   ]);return json({cancelled:changes[0].meta.changes});
  }
  ensure(ident(v.package_id)&&Array.isArray(v.results)&&v.results.length<=500,'Invalid receipt');
  let recorded=0;
  for(const row of v.results){
   ensure(ident(row.id)&&['submitted','failed','review'].includes(row.status),'Invalid receipt row');
   const j=await job(v.package_id,row.id),r=await get('SELECT batch_id FROM certificate_rows WHERE id=?',row.id);
   if(!j&&!r&&await get("SELECT 1 FROM audit_logs WHERE entity='certificate_batch' AND entity_id=? AND action LIKE ?",batchId,'delete_certificate:'+row.id+':%'))continue;
   ensure(j&&r?.batch_id===batchId,'Receipt is not for this batch',409);
   if(await record(j,row.status))recorded++;
  }
  return json({recorded});
 }catch(e){if(e instanceof DeliveryError)return json({detail:e.message},e.status);throw e;}
}
