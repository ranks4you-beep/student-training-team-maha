// Authenticated certificate module. No live email provider enabled in this stage.
const externalTemplate='00000000000000000000000000000001';
const modes=['name','certificate','both','course'];
const norm=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const mailOk=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const stamp=()=>new Date().toISOString();
const id=()=>crypto.randomUUID().replaceAll('-','');
const ref=()=> 'TC-'+crypto.randomUUID().toUpperCase();
export function safeStem(s){
 let t=String(s).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100).replace(/^[ .]+|[ .]+$/g,'')||'certificate';
 return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i.test(t)?'_'+t:t;
}
export function fileName(mode,name,title,used=new Set(),version=1){
 const root=safeStem(({name,certificate:'شهادة حضور دورة',both:'شهادة حضور - '+name,course:title+' - '+name})[mode]||name)+(version>1?' - v'+version:'');
 let f=root+'.pdf', i=2;
 while(used.has(f.toLowerCase()))f=root+' ('+(i++)+').pdf';used.add(f.toLowerCase());return f;
}
export function evaluateRows(rows,threshold,previous=[],approvedList=false){
 const names=new Set(previous.map(r=>r.name_key).filter(Boolean)),emails=new Set(previous.map(r=>r.email_key).filter(Boolean));
 return rows.map((r,i)=>{
  const name=String(r.name??'').trim().slice(0,200),email=String(r.email??'').trim().slice(0,254),n=norm(name),e=norm(email);
  const a=r.attendance===null||r.attendance===''||r.attendance===undefined?null:Number(r.attendance);
  const attendance=Number.isFinite(a)&&a>=0&&a<=100?a:null;
  const issues=[];let eligible=true;
  if(!name){issues.push('missing_name');eligible=false;}
  if(!mailOk(email))issues.push('invalid_email');
  if(!approvedList){if(attendance===null){issues.push('invalid_attendance');eligible=false;}else if(attendance<threshold){issues.push('below_threshold');eligible=false;}}
  if((n&&names.has(n))||(mailOk(email)&&emails.has(e))){issues.push('duplicate');eligible=false;}
  if(eligible){names.add(n);if(mailOk(email))emails.add(e);}
  return {row_no:i+1,name,email,attendance,eligible:Number(eligible),issues,name_key:n,email_key:mailOk(email)?e:null};
 });
}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
class CertError extends Error {constructor(status,message){super(message);this.status=status;}}
const assert=(condition,msg,status=400)=>{if(!condition)throw new CertError(status,msg)};
function bounded(s,max){assert(typeof s==='string'&&s.trim()&&s.length<=max,'Check required fields');return s.trim();}
function numeric(x,min,max){assert(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max,'Invalid numeric value');return x;}
function positions(p){assert(p&&typeof p==='object','Invalid positions');const out={};for(const k of ['name','title','hours','date']){const x=p[k];assert(x&&/^#[0-9a-f]{6}$/i.test(x.color),'Invalid field');out[k]={x:numeric(x.x,0,1),y:numeric(x.y,0,1),size:numeric(x.size,10,100),color:x.color};}return out;}
const base64=s=>typeof s==='string'&&s.length<=850000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)&&s.length%4===0;
// Links are used in the user's browser, never downloaded by the backend.
export function attendanceLink(value){
 try{
  const u=new URL(value);
  const h=u.hostname.toLowerCase();
  return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&
   (h==='1drv.ms'||h==='onedrive.live.com'||h==='onedrive.com'||h.endsWith('.onedrive.com')||h==='sharepoint.com'||h.endsWith('.sharepoint.com'))?u.href:null;
 }catch{return null;}
}
export async function certificateRoute(db,user,path,method,v){
 try{
  assert(user&&['admin','coordinator'].includes(user.role),'Your role cannot access certificates',403);
  const stmt=(q,...params)=>db.prepare(q).bind(...params),get=(q,...params)=>stmt(q,...params).first(),all=async(q,...params)=>(await stmt(q,...params).all()).results;
  const audit=(action,entity,ident)=>stmt('INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) VALUES(?,?,?,?,?,?)',action,entity,ident,stamp(),user.id,user.name);
  const batch=async ident=>{const b=await get('SELECT * FROM certificate_batches WHERE id=?',ident);assert(b,'Batch not found',404);return b;};
  const sourceHash=async url=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url))),b=>b.toString(16).padStart(2,'0')).join('');
  const approvedSource=async(eventId,linked)=>{
   assert(eventId&&typeof linked==='string'&&linked.length<=2048&&attendanceLink(linked)===linked,'Invalid linked attendance source');
   const doc=await get("SELECT present,approved,url FROM documents WHERE event_id=? AND kind='ملف الحضور'",eventId);
   assert(doc?.present===1&&doc.approved===1&&attendanceLink(doc.url)===linked,'The linked attendance document is no longer approved or its link changed. Import it again after approval.',409);
   return doc.url;
  };
  const rowInsert="INSERT INTO certificate_rows(id,batch_id,row_no,name,email,attendance,eligible,issues,reference,filename,name_key,email_key,course_key) SELECT json_extract(value,'$.id'),json_extract(value,'$.batch_id'),json_extract(value,'$.row_no'),json_extract(value,'$.name'),json_extract(value,'$.email'),json_extract(value,'$.attendance'),json_extract(value,'$.eligible'),json_extract(value,'$.issues'),json_extract(value,'$.reference'),json_extract(value,'$.filename'),json_extract(value,'$.name_key'),json_extract(value,'$.email_key'),json_extract(value,'$.course_key') FROM json_each(?)";
  if(path==='/api/certificates/signing-vault'){
   assert(user.role==='admin','Signing requires Admin',403);
   if(method==='GET'){const item=await get("SELECT payload FROM certificate_signing_vault WHERE id=1");return json(item?JSON.parse(item.payload):null);}
   if(method==='POST'){
    assert(v&&v.version===1&&base64(v.salt)&&v.salt.length===24&&base64(v.iv)&&v.iv.length===16&&base64(v.ciphertext),'Invalid encrypted vault');
    await db.batch([stmt("INSERT INTO certificate_signing_vault(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",JSON.stringify({version:1,salt:v.salt,iv:v.iv,ciphertext:v.ciphertext})),audit('update_signing_vault','certificate_security','vault')]);
    return json({ok:true});
   }
  }
  if(path==='/api/certificates/signing-batches'&&method==='POST'){
   assert(user.role==='admin','Signing requires Admin',403);
   const title=bounded(v.title,200),date=bounded(v.course_date,70),hours=numeric(v.hours,0.01,1000);
   assert(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500,'Invalid certificate group');
   const ident=id(),key='external:'+ident,used=new Set();
   const entries=evaluateRows(v.rows.map(r=>({name:bounded(r.name,200),email:r.email,attendance:null})),0,[],true).map(r=>({...r,id:id(),reference:ref(),filename:fileName('both',r.name,title,used),course_key:key,batch_id:ident,issues:JSON.stringify(r.issues)}));
   assert(entries.every(r=>r.eligible),'Duplicate recipients in group');
   await db.batch([
    stmt("INSERT OR IGNORE INTO certificate_templates VALUES(?,?,?,?,?,?)",externalTemplate,'External certificate — internal','','{}',stamp(),user.id),
    stmt("INSERT INTO certificate_batches(id,course_key,title,course_date,hours,threshold,template_id,naming,state,created_at,actor_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",ident,key,title,date,hours,0,externalTemplate,'both','draft',stamp(),user.id),
    stmt(rowInsert,JSON.stringify(entries)),audit('signing_batch','certificate_batch',ident)
   ]);
   return json({id:ident},201);
  }
  const am=path.match(/^\/api\/certificates\/attendance\/([a-f0-9]{32})$/);
  if(am&&method==='GET'){
   assert(await get("SELECT id FROM events WHERE id=? AND status<>'ملغاة'",am[1]),'Event missing or cancelled',404);
   const d=await get("SELECT present,approved,url FROM documents WHERE event_id=? AND kind='ملف الحضور'",am[1]);
   if(!d||d.present!==1||!d.url)return json({status:'missing'});
   if(d.approved!==1)return json({status:'unapproved'});
   const url=attendanceLink(d.url);
   return json(url?{status:'approved',url}:{status:'unsupported'});
  }
  if(path==='/api/certificates/templates'&&method==='GET')return json(await all("SELECT id,name,positions,created_at FROM certificate_templates WHERE id<>'00000000000000000000000000000001' ORDER BY created_at DESC"));
  if(path==='/api/certificates/templates'&&method==='POST'){
   const name=bounded(v.name,160),image=v.image,p=positions(v.positions);assert(base64(image)&&image.startsWith('/9j/'),'JPEG template too large or invalid');
   const ident=id();await db.batch([stmt('INSERT INTO certificate_templates VALUES(?,?,?,?,?,?)',ident,name,image,JSON.stringify(p),stamp(),user.id),audit('create','certificate_template',ident)]);return json({id:ident},201);
  }
  const tm=path.match(/^\/api\/certificates\/templates\/([a-f0-9]{32})$/);
  if(tm&&method==='GET'){assert(tm[1]!==externalTemplate,'Template not found',404);const t=await get('SELECT * FROM certificate_templates WHERE id=?',tm[1]);assert(t,'Template not found',404);return json(t);}
  if(path==='/api/certificates/batches'&&method==='GET')return json(await all(`SELECT b.*, CASE WHEN b.template_id='00000000000000000000000000000001' THEN 'signed' WHEN EXISTS(SELECT 1 FROM audit_logs a WHERE a.entity='certificate_batch' AND a.entity_id=b.id AND a.action='manual_entry') THEN 'manual' ELSE 'issued' END operation_type, COALESCE(SUM(CASE WHEN r.version>1 THEN 1 ELSE 0 END),0) corrected, COUNT(r.id) total, COALESCE(SUM(r.eligible),0) eligible, SUM(CASE WHEN r.status IN ('issued','approved','simulated','manual_sent','outlook_queued','outlook_claimed','outlook_submitted','outlook_failed','outlook_review','flow_exported','flow_submitted','flow_review') THEN 1 ELSE 0 END) issued, SUM(CASE WHEN r.status='simulated' THEN 1 ELSE 0 END) simulated, SUM(CASE WHEN r.status IN ('outlook_submitted','flow_submitted','manual_sent') THEN 1 ELSE 0 END) submitted FROM certificate_batches b LEFT JOIN certificate_rows r ON r.batch_id=b.id GROUP BY b.id ORDER BY b.created_at DESC`));
  if(path==='/api/certificates/batches'&&method==='POST'){
   const title=bounded(v.title,200),date=bounded(v.course_date,70),hours=numeric(v.hours,0.01,1000),threshold=numeric(v.threshold,0,100);
   assert(modes.includes(v.naming),'Invalid filename option');assert(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500,'Invalid internal attendance group');
   const importing=v.importing===true,approvedList=v.approved_attendance_list===true;
   if(approvedList)assert(v.rows.every(r=>r.attendance===null),'Approved-list mode must not contain recorded percentages');
   assert(v.template_id!==externalTemplate&&await get('SELECT id FROM certificate_templates WHERE id=?',v.template_id),'Template not found');
   const event_id=v.event_id||null;
   if(event_id)assert(await get("SELECT id FROM events WHERE id=? AND status<>'ملغاة'",event_id),'Event missing or cancelled');
   const linked=v.attendance_document_url;let approvedRaw=null;
   if(linked!==undefined&&linked!==null)approvedRaw=await approvedSource(event_id,linked);
   const key=event_id?'event:'+event_id:'course:'+norm(title)+'|'+norm(date);
   const prev=await all('SELECT name_key,email_key FROM certificate_rows WHERE course_key=? AND eligible=1',key);
   const evaluated=evaluateRows(v.rows,threshold,prev,approvedList),used=new Set(),ident=id();assert(importing||evaluated.some(r=>r.eligible),'No eligible recipients');
   const entries=evaluated.map(r=>({...r,id:id(),reference:r.eligible?ref():null,filename:r.eligible?fileName(v.naming,r.name,title,used):null,course_key:key,batch_id:ident,issues:JSON.stringify(r.issues)}));
   // One SQL insert via JSON avoids a statement per spreadsheet row; unique indexes protect concurrency.
   try{await db.batch([
    stmt('INSERT INTO certificate_batches(id,event_id,course_key,title,course_date,hours,threshold,template_id,naming,state,created_at,actor_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,?'+(linked?' WHERE EXISTS (SELECT 1 FROM documents WHERE event_id=? AND kind=\'ملف الحضور\' AND present=1 AND approved=1 AND url=?)':''),ident,event_id,key,title,date,hours,threshold,v.template_id,v.naming,importing?'importing':'draft',stamp(),user.id,...(linked?[event_id,approvedRaw]:[])),
    stmt(rowInsert,JSON.stringify(entries)),
    audit('create','certificate_batch',ident),...(v.manual_entry===true?[audit('manual_entry','certificate_batch',ident)]:[]),...(approvedList?[audit('approved_attendance_list_without_percentage','certificate_batch',ident)]:[]),...(linked?[audit('approved_attendance_link','certificate_batch',ident),...(importing?[audit('attendance_link_hash:'+await sourceHash(linked),'certificate_batch',ident)]:[])]:[])
   ]);}catch(e){if(String(e).includes('UNIQUE'))throw new CertError(409,'Duplicate records found. Refresh and retry.');if(linked&&String(e).includes('FOREIGN KEY'))throw new CertError(409,'Linked document approval changed. Refresh and import again.');throw e;}
   return json({id:ident},201);
  }
  const bm=path.match(/^\/api\/certificates\/batches\/([a-f0-9]{32})(?:\/(approve|simulate|audit|delete|append|finish-import))?$/);
  if(bm){
   const b=await batch(bm[1]),action=bm[2];
   if(method==='GET'&&!action)return json({batch:{...b,operation_type:b.template_id===externalTemplate?'signed':await get("SELECT id FROM audit_logs WHERE entity='certificate_batch' AND entity_id=? AND action='manual_entry' LIMIT 1",b.id)?'manual':'issued'},rows:await all("SELECT r.*, 1 AS can_delete, (SELECT package_id FROM certificate_outlook_jobs j WHERE j.row_id=r.id AND j.version=r.version AND j.state='queued' ORDER BY j.created_at DESC LIMIT 1) AS outlook_package, (SELECT package_id FROM certificate_outlook_jobs j WHERE j.row_id=r.id AND j.version=r.version AND j.state IN ('flow_exported','flow_review','flow_submitted') ORDER BY j.created_at DESC LIMIT 1) AS flow_package FROM certificate_rows r WHERE batch_id=? ORDER BY row_no",b.id)});
   if(method==='GET'&&action==='audit')return json(await all("SELECT action,entity,entity_id,created_at,actor_name FROM audit_logs WHERE (entity='certificate_batch' AND entity_id=?) OR (entity='certificate_row' AND entity_id IN (SELECT id FROM certificate_rows WHERE batch_id=?)) ORDER BY id",b.id,b.id));
   if(method==='POST'&&['append','finish-import'].includes(action)){
    assert(b.state==='importing'&&(user.role==='admin'||b.actor_id===user.id),'This attendance import is not open to you',409);
    const linkAudit=await get("SELECT action FROM audit_logs WHERE entity='certificate_batch' AND entity_id=? AND action LIKE 'attendance_link_hash:%' LIMIT 1",b.id);
    let approvedRaw=null;
    if(linkAudit){
     assert(typeof v.attendance_document_url==='string'&&linkAudit.action==='attendance_link_hash:'+await sourceHash(v.attendance_document_url),'Attendance source changed. Restart the import.',409);
     approvedRaw=await approvedSource(b.event_id,v.attendance_document_url);
    }
    const linkGuard=linkAudit?" AND EXISTS (SELECT 1 FROM documents WHERE event_id=? AND kind='ملف الحضور' AND present=1 AND approved=1 AND url=?)":'';
    const linkArgs=linkAudit?[b.event_id,approvedRaw]:[];
    assert(Number.isSafeInteger(v.offset)&&v.offset>=0,'Invalid attendance import position');
    if(action==='finish-import'){
     const result=await stmt("UPDATE certificate_batches SET state='draft' WHERE id=? AND state='importing' AND (SELECT COUNT(*) FROM certificate_rows WHERE batch_id=?)=? AND EXISTS(SELECT 1 FROM certificate_rows WHERE batch_id=? AND eligible=1)"+linkGuard,b.id,b.id,v.offset,b.id,...linkArgs).run();
     assert(result.meta.changes,'Attendance import is incomplete, no recipients are eligible, or the approval changed.',409);
     await audit('finish_attendance_import','certificate_batch',b.id).run();return json({ok:true});
    }
    assert(Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500,'Invalid internal attendance group');
    const approvedList=Boolean(await get("SELECT action FROM audit_logs WHERE entity='certificate_batch' AND entity_id=? AND action='approved_attendance_list_without_percentage' LIMIT 1",b.id));
    if(approvedList)assert(v.rows.every(r=>r.attendance===null),'Approved-list mode must not contain recorded percentages');
    const previous=await all('SELECT name_key,email_key FROM certificate_rows WHERE course_key=? AND eligible=1',b.course_key);
    const used=new Set((await all('SELECT filename FROM certificate_rows WHERE batch_id=? AND filename IS NOT NULL',b.id)).map(x=>x.filename.toLowerCase()));
    const entries=evaluateRows(v.rows,b.threshold,previous,approvedList).map(r=>({...r,row_no:r.row_no+v.offset,id:id(),reference:r.eligible?ref():null,filename:r.eligible?fileName(b.naming,r.name,b.title,used):null,course_key:b.course_key,batch_id:b.id,issues:JSON.stringify(r.issues)}));
    // Materialize the position and approval check once, so concurrent appends cannot overlap.
    try{
     const result=await stmt("WITH guard AS MATERIALIZED (SELECT id FROM certificate_batches WHERE id=? AND state='importing' AND (SELECT COUNT(*) FROM certificate_rows WHERE batch_id=?)=?"+linkGuard+") "+rowInsert+" CROSS JOIN guard",b.id,b.id,v.offset,...linkArgs,JSON.stringify(entries)).run();
     assert(result.meta.changes===entries.length,'Attendance import position or approval changed. Reload before retrying.',409);
    }catch(e){if(String(e).includes('UNIQUE'))throw new CertError(409,'Attendance records changed during import. Restart or refresh.');throw e;}
    return json({count:v.offset+entries.length});
   }
   if(method==='POST'&&action==='delete'){
    assert(b.template_id!==externalTemplate||user.role==='admin','Signing batch deletion requires Admin',403);
    assert(user.role==='admin'||b.state==='draft'||(b.state==='importing'&&b.actor_id===user.id),'Deleting from an approved batch requires Admin',403);
    assert(v&&['selected','failed','batch'].includes(v.mode)&&v.confirm===true,'Confirm the deletion');
    assert(Array.isArray(v.rows)&&v.rows.every(x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x))&&new Set(v.rows).size===v.rows.length,'Invalid certificate list');
    const ids=JSON.stringify(v.rows),n=v.rows.length,whole=v.mode==='batch';
    assert(n>0||whole,'Select certificates to delete');
    // All delivery statuses may be deleted after explicit confirmation. Materialize
    // the matching set first so a stale or cross-batch selection cannot partially delete.
    const marker='deleting:'+id(),created=stamp();
    const roleGuard=user.role==='admin'?'1=1':"b.state IN ('draft','importing')";
    const modeGuard=v.mode==='failed'?"AND r.status='outlook_failed'":'';
    const fullGuard=whole?"AND (SELECT COUNT(*) FROM certificate_rows WHERE batch_id=?)=?":'';
    const marked=await db.batch([
     stmt(`WITH candidates AS MATERIALIZED (
      SELECT r.id FROM certificate_rows r JOIN certificate_batches b ON b.id=r.batch_id
      WHERE r.batch_id=? AND r.id IN (SELECT value FROM json_each(?)) AND ${roleGuard} ${modeGuard} ${fullGuard}
     ) UPDATE certificate_rows SET status=?||':'||status WHERE id IN (SELECT id FROM candidates) AND (SELECT COUNT(*) FROM candidates)=?`,b.id,ids,...(whole?[b.id,n]:[]),marker,n),
     stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'delete_certificate','certificate_row',id,?,?,? FROM certificate_rows WHERE batch_id=? AND status LIKE ?",created,user.id,user.name,b.id,marker+':%'),
     stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'delete_certificate:'||id||':'||substr(status,?)||':'||?,'certificate_batch',batch_id,?,?,? FROM certificate_rows WHERE batch_id=? AND status LIKE ?",marker.length+2,marker,created,user.id,user.name,b.id,marker+':%'),
     stmt("DELETE FROM certificate_outlook_jobs WHERE row_id IN (SELECT id FROM certificate_rows WHERE batch_id=? AND status LIKE ?)",b.id,marker+':%'),
     stmt("DELETE FROM certificate_files WHERE row_id IN (SELECT id FROM certificate_rows WHERE batch_id=? AND status LIKE ?)",b.id,marker+':%'),
     stmt("DELETE FROM certificate_rows WHERE batch_id=? AND status LIKE ?",b.id,marker+':%'),
     ...(whole?[
      stmt(`INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'delete_batch','certificate_batch',id,?,?,? FROM certificate_batches b WHERE id=? AND ${roleGuard} AND NOT EXISTS (SELECT 1 FROM certificate_rows WHERE batch_id=b.id) AND (SELECT COUNT(*) FROM audit_logs WHERE entity='certificate_batch' AND entity_id=b.id AND action LIKE ?)=?`,created,user.id,user.name,b.id,'%:'+marker,n),
      stmt(`DELETE FROM certificate_batches AS b WHERE id=? AND ${roleGuard} AND NOT EXISTS (SELECT 1 FROM certificate_rows WHERE batch_id=b.id) AND (SELECT COUNT(*) FROM audit_logs WHERE entity='certificate_batch' AND entity_id=b.id AND action LIKE ?)=?`,b.id,'%:'+marker,n)
     ]:[])
    ]);
    assert(marked[0].meta.changes===n&&(!whole||marked[marked.length-1].meta.changes===1),'The selected certificates have changed or are no longer in this batch. Refresh and try again.',409);
    return json({deleted:n,batch_deleted:whole});
   }
   if(method==='POST'&&action==='approve'){
    assert(user.role==='admin','Final approval requires Admin',403);
    const result=await stmt("UPDATE certificate_batches SET state='approved',approved_at=?,approved_by=? WHERE id=? AND state='draft' AND NOT EXISTS (SELECT 1 FROM certificate_rows WHERE batch_id=? AND eligible=1 AND status='pending')",stamp(),user.id,b.id,b.id).run();
    assert(result.meta.changes,'Generate all eligible PDFs before approval',409);await audit('approve','certificate_batch',b.id).run();return json({ok:true});
   }
   if(method==='POST'&&action==='simulate'){
    assert(user.role==='admin','Sending requires Admin',403);assert(b.state==='approved','Approve the batch first',409);
    const result=await stmt("UPDATE certificate_rows SET status='simulated' WHERE batch_id=? AND eligible=1 AND status='issued' AND email_key IS NOT NULL",b.id).run();await audit('simulate_email','certificate_batch',b.id).run();return json({simulated:result.meta.changes,actual_sent:0});
   }
  }
  const rm=path.match(/^\/api\/certificates\/rows\/([a-f0-9]{32})(?:\/(file|original|correct|manual|versions)(?:\/(\d+))?)?$/);
  if(rm){
   const r=await get('SELECT * FROM certificate_rows WHERE id=?',rm[1]);assert(r,'Certificate not found',404);const b=await batch(r.batch_id),action=rm[2];
   if(method==='GET'&&action==='versions')return json(await all('SELECT version,filename,created_at FROM certificate_files WHERE row_id=? ORDER BY version DESC',r.id));
   if(method==='GET'&&action==='file'){const f=await get('SELECT * FROM certificate_files WHERE row_id=? AND version=?',r.id,rm[3]?Number(rm[3]):r.version);assert(f,'PDF not generated',404);return json(f);}
   if(method==='POST'&&action==='original'){
    assert(user.role==='admin'&&b.template_id===externalTemplate&&r.status==='pending'&&b.state==='draft','Signing requires a pending external certificate',403);
    assert(base64(v.data)&&v.data.startsWith('JVBERi0'),'Original PDF too large or invalid');
    await stmt("INSERT INTO certificate_files(row_id,version,filename,data,created_at) VALUES(?,0,?,?,?) ON CONFLICT(row_id,version) DO NOTHING",r.id,'original - '+r.filename,v.data,stamp()).run();
    const saved=await get('SELECT data FROM certificate_files WHERE row_id=? AND version=0',r.id);
    assert(saved.data===v.data,'Original PDF differs from stored original',409);
    return json({ok:true});
   }
   if(method==='POST'&&action==='file'){
    if(b.template_id===externalTemplate){assert(user.role==='admin','Signing requires Admin',403);assert(await get('SELECT row_id FROM certificate_files WHERE row_id=? AND version=0',r.id),'Store original PDF first',409);}
    assert(r.eligible&&r.status==='pending'&&b.state==='draft','Certificate cannot be overwritten',409);
    assert(base64(v.data)&&v.data.startsWith('JVBERi0'),'PDF too large or invalid');
    try{await db.batch([stmt('INSERT INTO certificate_files VALUES(?,?,?,?,?)',r.id,r.version,r.filename,v.data,stamp()),stmt("UPDATE certificate_rows SET status='issued' WHERE id=? AND version=? AND status='pending'",r.id,r.version),audit(b.template_id===externalTemplate?'sign_and_stamp':r.version>1?'reissue':'issue','certificate_row',r.id)]);}catch(e){if(String(e).includes('UNIQUE'))throw new CertError(409,'PDF already exists');throw e;}return json({ok:true});
   }
   if(method==='POST'&&action==='correct'){
    assert(b.template_id!==externalTemplate,'External certificates must be corrected by their source and signed again',409);
    assert(r.eligible&&r.status!=='pending','Generate the certificate first',409);assert(!['outlook_queued','outlook_claimed','outlook_review','flow_exported','flow_review'].includes(r.status),'Resolve the Outlook sending attempt before correction',409);assert(!await get("SELECT id FROM certificate_rows WHERE batch_id=? AND status IN ('flow_exported','flow_review') LIMIT 1",b.id),'Reconcile the Power Automate sending register first',409);const name=bounded(v.name,200);
    const used=new Set((await all('SELECT filename FROM certificate_rows WHERE batch_id=? AND filename IS NOT NULL',b.id)).map(x=>x.filename.toLowerCase()));const version=r.version+1,filename=fileName(b.naming,name,b.title,used,version);
    try{await db.batch([stmt("UPDATE certificate_rows SET name=?,name_key=?,version=?,filename=?,status='pending' WHERE id=? AND version=?",name,norm(name),version,filename,r.id,r.version),stmt("UPDATE certificate_batches SET state='draft',approved_at=NULL,approved_by=NULL WHERE id=?",b.id),audit('correct','certificate_row',r.id)]);}catch(e){if(String(e).includes('UNIQUE'))throw new CertError(409,'Duplicate name');throw e;}return json({ok:true});
   }
   if(method==='POST'&&action==='manual'){
    assert(user.role==='admin'&&b.state==='approved','Admin approval required',403);assert(mailOk(r.email),'Invalid email');const allowed="id=? AND version=? AND status IN ('issued','simulated','outlook_failed','outlook_review','flow_review') AND EXISTS (SELECT 1 FROM certificate_batches WHERE id=? AND state='approved')";
    const result=await db.batch([
     stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT 'manual_sent','certificate_row',id,?,?,? FROM certificate_rows WHERE "+allowed,stamp(),user.id,user.name,r.id,r.version,b.id),
     stmt("UPDATE certificate_rows SET status='manual_sent' WHERE "+allowed,r.id,r.version,b.id)
    ]);assert(result[1].meta.changes,'Already recorded or not issued',409);return json({ok:true});
   }
  }
  return json({detail:'Not found'},404);
 }catch(e){if(e instanceof CertError)return json({detail:e.message},e.status);throw e;}
}

