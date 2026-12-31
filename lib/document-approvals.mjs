// Document approval for administrators and coordinators across all programs.
const kinds=['التقرير الختامي','الشواهد','ملف الحضور','ملف التقييم'];
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export async function approvalRoute(db,user,path,method,v){
 const doc=path.match(/^\/api\/documents\/([a-f0-9]{32})(?:\/(.+))?$/);
 if(!doc)return null;
 const stmt=(q,...p)=>db.prepare(q).bind(...p),get=(q,...p)=>stmt(q,...p).first(),all=async(q,...p)=>(await stmt(q,...p).all()).results;
 if(!user)return response({detail:'Please log in to continue.'},401);
 const id=doc[1],kind=doc[2]?decodeURIComponent(doc[2]):null;
 const scope="(?='admin' OR ?='coordinator')";
 const scopeArgs=[user.role,user.role];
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
  // Guard on the current role and open event; no program assignment is required. The audit and update share one transaction.
  const allowed="event_id=? AND kind=? AND EXISTS(SELECT 1 FROM events e WHERE e.id=documents.event_id AND e.status<>'مغلقة' AND "+scope+")";
  const params=[id,kind,...scopeArgs],at=new Date().toISOString();
  const action=v.approved?'approve_document':'review_document';
  const result=await db.batch([
   stmt("INSERT INTO audit_logs(action,entity,entity_id,created_at,actor_id,actor_name) SELECT CASE WHEN approved=1 AND ?=0 THEN 'revoke_document_approval' ELSE ? END,'document',event_id||':'||kind,?,?,? FROM documents WHERE "+allowed,Number(v.approved),action,at,user.id,user.name,...params),
   stmt("UPDATE documents SET present=?,approved=?,url=? WHERE "+allowed,Number(v.present),Number(v.approved),link,...params)
  ]);
  if(result[1].meta.changes!==1)return response({detail:'Document is closed or your role cannot modify it.'},403);
  return response({ok:true});
 }
 return response({detail:'Not found.'},404);
}

