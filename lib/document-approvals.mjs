// Scoped document approval and administrator-only program assignments.
const kinds=['التقرير الختامي','الشواهد','ملف الحضور','ملف التقييم'];
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export async function approvalRoute(db,user,path,method,v){
 const doc=path.match(/^\/api\/documents\/([a-f0-9]{32})(?:\/(.+))?$/),assignment=path.match(/^\/api\/program-coordinators\/([a-f0-9]{32})$/);
 if(!doc&&!assignment)return null;
 const stmt=(q,...p)=>db.prepare(q).bind(...p),get=(q,...p)=>stmt(q,...p).first(),all=async(q,...p)=>(await stmt(q,...p).all()).results;
 const log=(action,entity,ident)=>stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) VALUES(?,?,?,?,?,?)",action,entity,ident,new Date().toISOString(),user.id,user.name);
 if(!user)return response({detail:'Please log in to continue.'},401);
 if(assignment){
  if(user.role!=='admin')return response({detail:'Only administrators can assign programs.'},403);
  const uid=assignment[1],target=await get("SELECT id FROM users WHERE id=? AND role='coordinator'",uid);
  if(!target)return response({detail:'Coordinator account not found.'},404);
  if(method==='GET')return response({program_ids:(await all('SELECT program_id FROM program_coordinators WHERE user_id=? ORDER BY program_id',uid)).map(r=>r.program_id)});
  if(method==='PUT'){
   const ids=v.program_ids;
   if(!Array.isArray(ids)||ids.length>100||!ids.every(Number.isSafeInteger)||new Set(ids).size!==ids.length)return response({detail:'Invalid program selection.'},400);
   const found=await all('SELECT id FROM programs WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(ids));
   if(found.length!==ids.length)return response({detail:'Program not found.'},400);
   await db.batch([stmt('DELETE FROM program_coordinators WHERE user_id=?',uid),stmt('INSERT INTO program_coordinators(user_id,program_id) SELECT ?,id FROM programs WHERE id IN (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM users WHERE id=? AND role=\'coordinator\')',uid,JSON.stringify(ids),uid),log('assign_programs','user',uid)]);
   return response({ok:true});
  }
  return response({detail:'Not found.'},404);
 }
 const id=doc[1],kind=doc[2]?decodeURIComponent(doc[2]):null;
 const scope="(?='admin' OR (?='coordinator' AND EXISTS(SELECT 1 FROM program_coordinators pc WHERE pc.user_id=? AND pc.program_id=e.program_id)))";
 const scopeArgs=[user.role,user.role,user.id];
 if(method==='GET'&&!kind){
  const event=await get('SELECT id,status,'+scope+' AS in_scope FROM events e WHERE e.id=?',...scopeArgs,id);
  if(!event)return response({detail:'Event not found.'},404);
  const rows=await all(`SELECT d.*,
    CASE WHEN d.approved=1 THEN (SELECT actor_name FROM audit_logs a WHERE a.entity='document' AND a.entity_id=d.event_id||':'||d.kind AND a.action='approve_document' ORDER BY a.id DESC LIMIT 1) END AS approved_by,
    CASE WHEN d.approved=1 THEN (SELECT created_at FROM audit_logs a WHERE a.entity='document' AND a.entity_id=d.event_id||':'||d.kind AND a.action='approve_document' ORDER BY a.id DESC LIMIT 1) END AS approved_at
   FROM documents d WHERE d.event_id=?`,id);
  return response(rows.map(d=>({...d,can_edit:Boolean(event.in_scope&&event.status!=='مغلقة')})));
 }
 if(method==='PUT'&&kind){
  if(!['admin','coordinator'].includes(user.role))return response({detail:'Your role cannot modify documents.'},403);
  if(!kinds.includes(kind)||typeof v.present!=='boolean'||typeof v.approved!=='boolean'||(v.approved&&!v.present)||typeof (v.url??'')!=='string'||(v.url??'').length>2048)return response({detail:'Check document fields; a missing file cannot be approved.'},400);
  let link=(v.url??'').trim();if(link){try{if(!['https:','http:'].includes(new URL(link).protocol))throw Error();}catch{return response({detail:'Use a valid HTTP or HTTPS file link.'},400);}}
  if(!v.present)link='';
  // Guard on the live program, current role, and open event. The audit and update share one transaction.
  const allowed="event_id=? AND kind=? AND EXISTS(SELECT 1 FROM events e WHERE e.id=documents.event_id AND e.status<>'مغلقة' AND "+scope+")";
  const params=[id,kind,...scopeArgs],at=new Date().toISOString();
  const action=v.approved?'approve_document':'review_document';
  const result=await db.batch([
   stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT CASE WHEN approved=1 AND ?=0 THEN 'revoke_document_approval' ELSE ? END,'document',event_id||':'||kind,?,?,? FROM documents WHERE "+allowed,Number(v.approved),action,at,user.id,user.name,...params),
   stmt("UPDATE documents SET present=?,approved=?,url=? WHERE "+allowed,Number(v.present),Number(v.approved),link,...params)
  ]);
  if(result[1].meta.changes!==1)return response({detail:'Document is closed or this program is not assigned to your account.'},403);
  return response({ok:true});
 }
 return response({detail:'Not found.'},404);
}
