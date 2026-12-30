// Completed event filtering is UI-only and requires issuance and recorded sending for all eligible recipients.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
for(const path of ['../training-ui/certificates.js','../docs/assets/certificates.js']){
 const requests=[];
 const ctx=vm.createContext({URL,api:async path=>{requests.push(path);return {rows:[{eligible:1,status:'outlook_failed'}]};},document:{currentScript:{src:'https://example.invalid/certificates.js'}},$:()=>null,L:(a,b)=>b,esc:x=>String(x??''),todayIso:()=> '2026-12-30',view:'other',events:[
 {id:'done',name:'Same title',status:'منفذة'},{id:'new',name:'Same title',status:'منفذة'},
 {id:'pending',name:'Pending course'},{id:'import',name:'Import course'},
 {id:'empty',name:'Empty course'},{id:'cancel',name:'Cancelled',status:'ملغاة'},
 {id:'multi',name:'Multiple batches'},{id:'send',name:'Send failures'}]});
 vm.runInContext(readFileSync(new URL(path,import.meta.url),'utf8'),ctx);
 const run=code=>vm.runInContext(code,ctx);
 run(`C.loaded=true;C.batches=[
 {event_id:'done',state:'approved',eligible:10,issued:10,submitted:10},
 {event_id:'pending',state:'draft',eligible:10,issued:7,submitted:7},
 {event_id:'import',state:'importing',eligible:2,issued:2,submitted:2},
 {event_id:'empty',state:'draft',eligible:0,issued:0,submitted:0},
 {event_id:'multi',state:'approved',eligible:3,issued:3,submitted:3},{event_id:'multi',state:'approved',eligible:2,issued:2,submitted:1},
 {id:'send-batch',event_id:'send',state:'approved',eligible:9,issued:9,submitted:0},
 {event_id:null,state:'approved',eligible:1,issued:1,submitted:1}
 ];certRender=()=>{}`);
 const options=()=>run('certEditor()').match(/<select id="cc-event"[^>]*>(.*?)<\/select>/s)[1];
 assert.ok(!options().includes('value="done"'));
 assert.ok(options().includes('value="send"'));
 for(const id of ['new','pending','import','empty','multi'])assert.ok(options().includes('value="'+id+'"'),id);
 assert.ok(!options().includes('value="cancel"'));
 assert.ok(options().includes('Standalone course'));
 assert.ok(options().includes('⚪ Same title — Not started'));
 assert.ok(options().includes('🟡 Pending course — Issuance incomplete'));
 assert.ok(options().includes('🔵 Send failures — Issued, awaiting sending'));
 assert.ok(options().includes('🟠 Multiple batches — Sending incomplete or failed'));
 run("C.tab='new';C.course.event_id='send'");
 await run('certScanDeliveryMarkers()');
 assert.deepEqual(requests,['/certificates/batches/send-batch']);
 assert.ok(options().includes('🟠 Send failures — Sending incomplete or failed'));
 assert.ok(run('certEventStatusHtml()').includes('Issued: 9/9'));
 assert.ok(run('certEventStatusHtml()').includes('Submitted / recorded: 0/9'));
 run("C.course.event_id=''");

 assert.ok(run('certEditor()').includes('Show courses with completed sending'));
 run('certShowCompleted(true)');
 assert.ok(options().includes('value="done"'));
 assert.ok(options().includes('🟢 Same title — Issuance and sending complete'));
 run("C.course.event_id='done';C.course.title='Old course';C.rows=[{eligible:true}];certShowCompleted(false)");
 assert.equal(run('C.course.event_id'),'');assert.equal(run('C.course.title'),'');assert.equal(run('C.rows.length'),0);
 run("C.batches.find(b=>b.event_id==='pending').issued=10");
 assert.ok(options().includes('value="pending"')); // Issuance alone is insufficient.
 run("C.batches.find(b=>b.event_id==='pending').submitted=10;C.batches.find(b=>b.event_id==='pending').state='approved'");
 assert.ok(!options().includes('value="pending"'));
 run("C.batches.find(b=>b.event_id==='send').submitted=8");
 assert.ok(options().includes('value="send"'));
 run("C.batches.find(b=>b.event_id==='send').submitted=9");
 assert.ok(!options().includes('value="send"'));
 run("C.batches.find(b=>b.event_id==='done').issued=9");
 assert.ok(options().includes('value="done"'));
 assert.ok(run("C.batches.some(b=>b.event_id==='done')"));
}
console.log('PASS: five color-coded states, failure detection, status counts, completion filtering and safe selection');
