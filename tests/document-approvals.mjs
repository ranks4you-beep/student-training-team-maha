import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {approvalRoute} from '../lib/document-approvals.mjs';
const db=new DatabaseSync(':memory:');
for(const file of ['0000_powerful_randall_flagg.sql','0004_program_coordinators.sql'])db.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
const admin={id:'a'.repeat(32),role:'admin',name:'Administrator'},co={id:'b'.repeat(32),role:'coordinator',name:'Assigned Coordinator'},other={id:'c'.repeat(32),role:'coordinator',name:'Other Coordinator'},viewer={id:'d'.repeat(32),role:'viewer',name:'Viewer'};
for(const u of [admin,co,other,viewer])db.prepare("INSERT INTO users(id,name,email,role,password_hash,created_at) VALUES(?,?,?,?,?,?)").run(u.id,u.name,u.id+'@example.invalid',u.role,'test','2026-12-31');
db.exec("INSERT INTO paths VALUES(1,'Path');INSERT INTO programs VALUES(1,1,'One'),(2,1,'Two');");
const e1='1'.repeat(32),e2='2'.repeat(32),kind='ملف الحضور';
for(const [id,program] of [[e1,1],[e2,2]]){db.prepare("INSERT INTO events(id,name,program_id,start,end,schedule,days,custom_dates,time_start,time_end,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(id,'Event',program,'2026-12-31','2026-12-31','single','[]','[]','10:00','11:00','منتهية','2026-12-31');for(const k of ['ملف الحضور','ملف التقييم','التقرير الختامي','الشواهد'])db.prepare('INSERT INTO documents(event_id,kind) VALUES(?,?)').run(id,k);}
const adapter={prepare(sql){return{bind(...p){return{first:async()=>db.prepare(sql).get(...p)||null,all:async()=>({results:db.prepare(sql).all(...p)}),run:async()=>({meta:db.prepare(sql).run(...p)})};}}},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
const call=async(u,path,method='GET',value={})=>{const r=await approvalRoute(adapter,u,'/api/'+path,method,value);return [r.status,await r.json()];};
const doc=id=>'documents/'+id+'/'+encodeURIComponent(kind),data={present:true,approved:true,url:'https://example.invalid/attendance'};
assert.equal((await call(co,doc(e1),'PUT',{...data,approved:false}))[0],200);
assert.equal((await call(co,doc(e1),'PUT',data))[0],200);
assert.equal((await call(co,doc(e2),'PUT',data))[0],200);
assert.equal((await call(other,doc(e1),'PUT',data))[0],200);
assert.equal((await call(viewer,doc(e1),'PUT',data))[0],403);
let d=(await call(co,'documents/'+e1))[1].find(x=>x.kind===kind);
assert.equal(d.can_edit,true);assert.equal(d.approved_by,other.name);assert.ok(d.approved_at);
assert.equal((await call(co,'documents/'+e2))[1][0].can_edit,true);
assert.equal((await call(co,doc(e1),'PUT',{...data,approved:false}))[0],200);
assert.equal((await call(co,'documents/'+e1))[1].find(x=>x.kind===kind).approved_at,null);
assert.equal((await call(co,doc(e1),'PUT',{...data,present:false}))[0],400);
assert.equal((await call(admin,doc(e2),'PUT',data))[0],200);
db.prepare("UPDATE events SET status='مغلقة' WHERE id=?").run(e1);
assert.equal((await call(co,doc(e1),'PUT',data))[0],403);
assert.equal((await call(admin,doc(e1),'PUT',data))[0],403);
assert.equal((await call(co,'documents/'+e1))[1][0].can_edit,false);
db.prepare("UPDATE events SET status='منتهية' WHERE id=?").run(e1);
assert.equal((await call(co,doc(e1),'PUT',data))[0],200);
// Existing assignment data remains intact but does not constrain access.
db.prepare('INSERT INTO program_coordinators(user_id,program_id) VALUES(?,?)').run(co.id,1);
assert.equal((await call(co,doc(e2),'PUT',data))[0],200);
assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='revoke_document_approval'").get().n,1);
console.log('PASS all-program coordinator approval without assignment, revoke, audit, viewer restrictions, closed event, admin access.');

