import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {evaluateRows,fileName} from '../lib/certificates.mjs';
const port=8791, root='http://127.0.0.1:'+port,temp=mkdtempSync(join(tmpdir(),'cert-tests-')),db=join(temp,'data.sqlite');
const child=spawn(process.execPath,['--experimental-transform-types','scripts/certificate-preview.mjs'],{env:{...process.env,PORT:String(port),CERT_PREVIEW_DB:db},stdio:['ignore','pipe','pipe']});child.stderr.on('data',b=>process.stderr.write(b));
let count=0;
function check(test){assert.ok(test);count++;}
async function login(email){const r=await fetch(root+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'PreviewOnly!25'})});check(r.ok);const j=await r.json();return {cookie:r.headers.get('set-cookie').split(';')[0],csrf:j.csrf_token};}
async function api(auth,path,method='GET',body){const r=await fetch(root+'/api'+path,{method,headers:{'content-type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};}
try{
 await new Promise((res,rej)=>{child.stdout.on('data',d=>{if(String(d).includes('LOCAL DEMO'))res()});child.on('exit',()=>rej(Error('preview failed')));setTimeout(()=>rej(Error('startup timeout')),10000).unref();});
 const admin=await login('admin@example.invalid'),co=await login('coordinator@example.invalid'),viewer=await login('viewer@example.invalid');
 check((await api(null,'/certificates/batches')).status===401);
 check((await api(viewer,'/certificates/batches')).status===403);
 check((await api(co,'/events')).data.some(e=>e.id==='d'.repeat(32)));
 const csrfRejected=await fetch(root+'/api/certificates/templates',{method:'POST',headers:{cookie:co.cookie,'content-type':'application/json'},body:'{}'});check(csrfRejected.status===403);
 const positions=Object.fromEntries(['name','title','hours','date'].map(k=>[k,{x:.5,y:.5,size:25,color:'#123456'}]));
 const t=await api(co,'/certificates/templates','POST',{name:'Test',image:'/9j/AA==',positions});check(t.status===201);
 const bad=await api(co,'/certificates/templates','POST',{name:'X',image:'not-image',positions});check(bad.status===400);
 const rows=[{name:'سارة',email:'sara@example.invalid',attendance:95},{name:'أحمد',email:'a@example.invalid',attendance:85},{name:'خالد',email:'x@example.invalid',attendance:79},{name:'سارة',email:'sara2@example.invalid',attendance:100},{name:'هند',email:'invalid',attendance:93}];
 const input={event_id:'d'.repeat(32),title:'Test',course_date:'2026-12-26',hours:3,threshold:80,template_id:t.data.id,naming:'certificate',rows};
 const b=await api(co,'/certificates/batches','POST',input);check(b.status===201);
 const batchPath='/certificates/batches/'+b.data.id;
 let detail=(await api(co,batchPath)).data;check(detail.rows.filter(r=>r.eligible).length===3);check(detail.rows[0].filename==='شهادة حضور دورة.pdf');check(detail.rows[1].filename==='شهادة حضور دورة (2).pdf');check(new Set(detail.rows.filter(r=>r.eligible).map(r=>r.reference)).size===3);
 check((await api(co,batchPath+'/approve','POST',{})).status===403);
 check((await api(admin,batchPath+'/approve','POST',{})).status===409);
 check((await api(admin,batchPath+'/simulate','POST',{})).status===409);
 for(const r of detail.rows.filter(r=>r.eligible)){const path='/certificates/rows/'+r.id+'/file';check((await api(co,path,'POST',{data:'bad'})).status===400);check((await api(co,path,'POST',{data:Buffer.from('%PDF-1.4\n%%EOF').toString('base64')})).status===200);check((await api(co,path,'POST',{data:'JVBERi0='})).status===409);check((await api(co,path)).data.filename===r.filename);}
 check((await api(admin,batchPath+'/approve','POST',{})).status===200);
 let s=await api(admin,batchPath+'/simulate','POST',{});check(s.data.simulated===2&&s.data.actual_sent===0);
 check((await api(admin,batchPath+'/simulate','POST',{})).data.simulated===0);
 check((await api(co,batchPath+'/simulate','POST',{})).status===403);
 check((await api(co,'/certificates/batches','POST',input)).status===400);
 let corrected=detail.rows[0];check((await api(co,'/certificates/rows/'+corrected.id+'/correct','POST',{name:'سارة عبدالله'})).status===200);
 detail=(await api(co,batchPath)).data;check(detail.batch.state==='draft');check(detail.rows[0].reference===corrected.reference);check(detail.rows[0].version===2);check(detail.rows[0].status==='pending');check((await api(admin,batchPath+'/approve','POST',{})).status===409);
 check((await api(co,'/certificates/rows/'+corrected.id+'/file','POST',{data:'JVBERi0='})).status===200);
 check((await api(admin,batchPath+'/approve','POST',{})).status===200);
 check((await api(admin,batchPath+'/simulate','POST',{})).data.simulated===1);
 check((await api(admin,batchPath+'/audit')).data.length>=8);
 check((await api(viewer,'/certificates/templates/'+t.data.id)).status===403);
 check((await api(admin,'/certificates/batches')).data[0].issued===3);
 check((await api(co,'/events')).data.length>0);
 check((await api(co,'/certificates/rows/'+corrected.id+'/versions')).data.length===2);
 check((await api(co,'/certificates/rows/'+corrected.id+'/file/1')).data.version===1);
 check((await api(co,'/events/'+'d'.repeat(32),'DELETE')).status===200);
 check((await api(co,batchPath)).data.batch.event_id===null);
 check((await api(co,batchPath)).data.rows.length===5);
 check(fileName('name','CON','',new Set())==='_CON.pdf');
 check(evaluateRows([{name:'A',email:'',attendance:80}],80)[0].eligible===1);
 console.log('PASS:',count,'assertions');
}finally{child.kill();rmSync(temp,{recursive:true,force:true});}
