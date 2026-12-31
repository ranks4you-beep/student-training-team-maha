// Certificate workspace integrated into the existing navigation and authenticated API.
const certBase='/certificates',certAssetBase=new URL('.',document.currentScript.src).href,certSenderDownload='https://github.com/ranks4you-beep/student-training-team-maha/releases/download/certificate-sender-v1.0.2/CertificateSender.exe';
const cp=()=>({name:{x:.5,y:.48,size:45,color:'#185b55'},title:{x:.5,y:.64,size:32,color:'#185b55'},hours:{x:.5,y:.76,size:25,color:'#185b55'},date:{x:.5,y:.83,size:25,color:'#185b55'}});
const C={tab:'overview',batches:[],templates:[],loaded:false,busy:false,selected:null,course:{event_id:'',title:'',course_date:'',hours:3,threshold:80,naming:'both'},pos:cp(),image:'',templateId:'',templateName:'',field:'name',raw:[],rows:[],mapping:[-1,-1,-1],format:'percent',sourceName:'',sourceLink:null,importStatus:null,reviewPage:0,attendanceDoc:{eventId:'',status:'idle'},importSeq:0,attendanceSeq:0,detail:null,showCompleted:false,deliveryMarkers:new Map(),deliveryScan:0,deliveryScanStarted:false};
const ct=(a,b)=>L(a,b), cTitle=()=>ct('الشهادات التدريبية','Training certificates');
const txt=(a,b)=>esc(ct(a,b)),cStatus=s=>ct(({flow_exported:'حزمة Power Automate جاهزة – لم يثبت الإرسال',flow_submitted:'تم التسليم عبر Power Automate',flow_review:'تحقق من سجل الإرسال',outlook_queued:'حزمة جاهزة – لم تُرسل',outlook_claimed:'قيد الإرسال – تحقق',outlook_submitted:'تم التسليم إلى Outlook',outlook_failed:'تعذر الإرسال',outlook_review:'تحقق قبل إعادة الإرسال',pending:'بانتظار الإصدار',issued:'صادرة',simulated:'محاكاة الإرسال',manual_sent:'إرسال موثق يدويًا',approved:'معتمدة',draft:'مسودة',importing:'استيراد غير مكتمل'})[s]||s,({flow_exported:'Power Automate batch prepared – not confirmed sent',flow_submitted:'Submitted via Power Automate',flow_review:'Check sending register',outlook_queued:'Package prepared – not sent',outlook_claimed:'Sending claim – check Outlook',outlook_submitted:'Submitted to Outlook',outlook_failed:'Not sent – retry allowed',outlook_review:'Review before retry',pending:'Pending PDF',issued:'Issued',simulated:'Simulated',manual_sent:'Manually recorded',approved:'Approved',draft:'Draft',importing:'Incomplete import'})[s]||s);
const ci=s=>ct(({missing_name:'اسم ناقص',invalid_email:'بريد غير صالح',invalid_attendance:'نسبة حضور غير صالحة',below_threshold:'أقل من الحد',duplicate:'تكرار محتمل'})[s]||s,({missing_name:'Missing name',invalid_email:'Invalid email',invalid_attendance:'Invalid attendance',below_threshold:'Below threshold',duplicate:'Potential duplicate'})[s]||s);
function certOpen(eventId=''){if(!canManage()||C.busy)return;certSignClear();C.showCompleted=false;C.tab=eventId?'new':'overview';C.loaded=false;if(eventId){C.course={event_id:'',title:'',course_date:todayIso(),hours:3,threshold:80,naming:'both'};certClearAttendance();certEvent(eventId);}navigate('certificates');}
function certEvent(id){if(C.busy){const input=$('#cc-event');if(input)input.value=C.course.event_id;return;}if(C.course.event_id!==id){certClearAttendance();C.attendanceDoc={eventId:id,status:'idle'};}C.course.event_id=id;const e=events.find(x=>x.id===id);if(e){const minutes=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};C.course.title=e.name;C.course.course_date=e.start===e.end?e.start:e.start+' – '+e.end;C.course.hours=Number(((minutes(e.time_end)-minutes(e.time_start))*e.sessions.length/60).toFixed(2));}}
function certResetCourse(){C.course={event_id:'',title:'',course_date:todayIso(),hours:3,threshold:80,naming:'both'};certClearAttendance();C.attendanceDoc={eventId:'',status:'idle'};}
function certNew(){C.showCompleted=false;C.loaded=false;C.tab='new';certResetCourse();C.image='';C.pos=cp();C.templateId='';C.templateName='';certRender();}
async function certLoad(){[C.batches,C.templates]=await Promise.all([api(certBase+'/batches'),api(certBase+'/templates')]);C.deliveryScan++;C.deliveryScanStarted=false;C.deliveryMarkers=new Map();C.loaded=true;}
// Event progress is aggregated by event identity, never by the title.
const certEventStates={
 not_started:{dot:'⚪',color:'#4b5563',background:'#f3f4f6',ar:'لم يبدأ الإصدار',en:'Not started'},
 issuing:{dot:'🟡',color:'#854d0e',background:'#fef9c3',ar:'الإصدار غير مكتمل',en:'Issuance incomplete'},
 awaiting:{dot:'🔵',color:'#1e40af',background:'#dbeafe',ar:'صادرة – بانتظار الإرسال',en:'Issued, awaiting sending'},
 sending:{dot:'🟠',color:'#9a3412',background:'#ffedd5',ar:'إرسال جزئي أو متعذر',en:'Sending incomplete or failed'},
 complete:{dot:'🟢',color:'#166534',background:'#dcfce7',ar:'مكتملة الإصدار والإرسال',en:'Issuance and sending complete'}
};
function certEventProgress(){
 const summary=new Map();
 for(const b of C.batches){
  if(!b.event_id)continue;
  const v=summary.get(b.event_id)||{eligible:0,issued:0,submitted:0,incomplete:false,issuanceIncomplete:false,deliveryIssue:false};
  const eligible=Number(b.eligible),issued=Number(b.issued),submitted=Number(b.submitted);
  const invalid=!['draft','approved'].includes(b.state)||!Number.isFinite(eligible)||!Number.isFinite(issued)||!Number.isFinite(submitted);
  if(invalid||issued<eligible)v.issuanceIncomplete=true;
  if(invalid||issued<eligible||submitted<eligible)v.incomplete=true;
  v.eligible+=Number.isFinite(eligible)?eligible:0;
  v.issued+=Number.isFinite(issued)?issued:0;
  v.submitted+=Number.isFinite(submitted)?submitted:0;
  if(C.deliveryMarkers.get(b.id))v.deliveryIssue=true;
  summary.set(b.event_id,v);
 }
 return summary;
}
function certProgressState(v){
 if(!v)return 'not_started';
 if(v.issuanceIncomplete)return 'issuing';
 if(!v.eligible)return 'not_started';
 if(!v.incomplete)return 'complete';
 if(v.submitted>0||v.deliveryIssue)return 'sending';
 return 'awaiting';
}
function certCompletedEvents(){
 return new Set([...certEventProgress()].filter(([,v])=>certProgressState(v)==='complete').map(([id])=>id));
}
function certEventStateLabel(key){const p=certEventStates[key];return p.dot+' '+ct(p.ar,p.en);}
function certEventOptionText(e,key){const p=certEventStates[key];return p.dot+' '+e.name+' — '+ct(p.ar,p.en);}
function certEventOption(e,summary,a){
 const key=certProgressState(summary.get(e.id)),p=certEventStates[key];
 return '<option value="'+esc(e.id)+'" '+(a.event_id===e.id?'selected':'')+' style="color:'+p.color+';background-color:'+p.background+'">'+esc(certEventOptionText(e,key))+'</option>';
}
function certEventStatusHtml(summary=certEventProgress()){
 if(!C.loaded||!C.course.event_id)return '';
 const v=summary.get(C.course.event_id),key=certProgressState(v),p=certEventStates[key];
 return '<div style="padding:8px 10px;border-radius:8px;color:'+p.color+';background:'+p.background+'"><strong>'+esc(certEventStateLabel(key))+'</strong>'+(v&&v.eligible?'<div class="tiny" style="color:inherit;margin-top:4px">'+txt('الصادرة','Issued')+': '+v.issued+'/'+v.eligible+' · '+txt('المرسلة / الموثقة','Submitted / recorded')+': '+v.submitted+'/'+v.eligible+'</div>':'')+'</div>';
}
// The existing batch-list API provides counts but no failure count. Only inspect
// approved zero-submission batches in the background, with bounded concurrency.
async function certScanDeliveryMarkers(){
 if(!C.loaded||C.busy||C.deliveryScanStarted||C.tab!=='new')return;
 C.deliveryScanStarted=true;const scan=C.deliveryScan;
 const summary=certEventProgress();
 const candidates=C.batches.filter(b=>b.id&&b.event_id&&b.state==='approved'&&Number(b.eligible)>0&&Number(b.submitted)===0&&certProgressState(summary.get(b.event_id))==='awaiting');
 let next=0;
 const worker=async()=>{while(scan===C.deliveryScan&&C.tab==='new'&&next<candidates.length){
  const b=candidates[next++];
  try{
   const detail=await api(certBase+'/batches/'+b.id);
   if(scan!==C.deliveryScan)return;
   C.deliveryMarkers.set(b.id,Array.isArray(detail.rows)&&detail.rows.some(r=>r.eligible&&['outlook_failed','outlook_review','outlook_claimed','flow_review'].includes(r.status)));
   if(view==='certificates'&&C.tab==='new')certRefreshEventMarkers();
  }catch{/* The count-based status remains valid if detail is temporarily unavailable. */}
 }};
 await Promise.all(Array.from({length:Math.min(3,candidates.length)},worker));
 if(scan===C.deliveryScan&&next<candidates.length)C.deliveryScanStarted=false;
}
function certRefreshEventMarkers(){
 const summary=certEventProgress(),select=$('#cc-event');
 if(select)for(const option of select.options){
  const e=events.find(item=>item.id===option.value);if(!e)continue;
  const key=certProgressState(summary.get(e.id)),p=certEventStates[key];
  option.textContent=certEventOptionText(e,key);option.style.color=p.color;option.style.backgroundColor=p.background;
 }
 const status=$('#cert-event-status');if(status)status.innerHTML=certEventStatusHtml(summary);
}
function certHideCompletedSelection(){
 if(C.loaded&&!C.busy&&!C.showCompleted&&C.course.event_id&&certCompletedEvents().has(C.course.event_id))certResetCourse();
}
function certShowCompleted(value){if(C.busy)return;C.showCompleted=value;certHideCompletedSelection();certRender();}
function certRender(){
 if(!canManage()){navigate('dashboard');return;}
 if(!C.loaded&&!C.busy){C.busy=true;certLoad().then(()=>{C.busy=false;if(view==='certificates')certRender()}).catch(e=>{C.busy=false;$('#content').innerHTML='<div class="notice">'+esc(e.message)+'</div>';});}
 if(C.tab==='new')certHideCompletedSelection();
 const tabs=[['overview','نظرة عامة','Overview'],['new','إصدار الشهادات','Issue certificates'],['templates','القوالب','Templates'],...(isLeader()?[['sign','التوقيع والختم','Sign & stamp']]:[]),['archive','الأرشيف والإرسال','Archive & delivery']];
 const nav='<div class="cert-tabs">'+tabs.map(([key,a,b])=>'<button class="cert-tab '+(C.tab===key?'selected':'')+'" onclick="certTab(\''+key+'\')">'+txt(a,b)+'</button>').join('')+'</div>';
 let content=C.tab==='sign'?certSigningHtml():C.tab==='new'?certEditor():C.tab==='templates'?certTemplates():C.tab==='detail'?certDetailHtml():C.tab==='archive'?certList():certOverview();
 setContent('<div class="cert-wrap"><div class="cert-top"><div><h2>'+txt('إدارة الشهادات','Certificate management')+'</h2><p>'+txt('إصدار الشهادات وتوثيقها للدورات التدريبية','Issue, review and archive training certificates')+'</p></div><span class="tag warning">'+txt('Outlook Classic','Outlook Classic')+'</span></div>'+nav+'<div id="cert-message" role="status"></div>'+content+'</div>',cTitle());
 if(C.tab==='new'||C.tab==='templates')certPaint();if(C.tab==='sign')certSignPreview();
 if(C.tab==='new'&&C.course.event_id&&C.attendanceDoc.status==='idle')certLoadAttendance();
 if(C.tab==='new')certScanDeliveryMarkers();
 if(C.busy)$('#cert-message').textContent=ct('جارٍ العمل…','Working…');
}
function certTab(t){if(C.busy)return;if(C.tab==='sign'&&t!=='sign'){if(S.batchId&&!confirm(ct('توجد دفعة توقيع غير مكتملة في الأرشيف. هل تريدين مغادرة الشاشة؟','An incomplete signing batch is in the archive. Leave this screen?')))return;certSignClear();}if(t==='new'&&C.tab!=='new'&&!C.busy){C.showCompleted=false;C.loaded=false;}C.tab=t;certRender();}
function certSet(k,v){C.course[k]=['hours','threshold'].includes(k)?Number(v):v;C.rows=certEvaluate();certPaint();certReviewHtml();}
function certOverview(){
 const count=k=>C.batches.reduce((n,b)=>n+Number(b[k]||0),0);
 return '<div class="cert-stats">'+[[C.batches.length,'الدفعات','Batches'],[count('eligible'),'المستحقون','Eligible'],[count('issued'),'الشهادات الصادرة','Issued'],[count('submitted'),'سُلّمت إلى Outlook','Submitted to Outlook']].map(([n,a,b])=>'<div class="cert-stat"><span>'+txt(a,b)+'</span><strong>'+n+'</strong></div>').join('')+'</div><section class="card cert-intro"><div><h3>'+txt('إصدار دفعة جديدة','Create a certificate batch')+'</h3><p>'+txt('اختر فعالية أو أدخل دورة مستقلة، ثم ارفع القالب وملف الحضور.','Select an event or enter a standalone course, then upload the template and attendance file.')+'</p></div><button class="btn" onclick="certNew()">'+txt('إصدار جديد','New batch')+'</button></section>'+certList();
}
let certArchiveFilter='all';
const certOp=b=>b.template_id==='00000000000000000000000000000001'?'signed':b.operation_type||'issued';
function certOpBadge(b){const t=certOp(b);return '<span class="tag '+(t==='signed'?'success':'')+'" style="background:'+(t==='signed'?'#dcfce7':'#dbeafe')+';color:'+(t==='signed'?'#166534':'#1e40af')+'">'+(t==='signed'?txt('توقيع وختم','Sign & stamp'):t==='manual'?txt('إصدار يدوي','Manual issuance'):txt('إصدار','Issuance'))+'</span>'+(Number(b.corrected)>0?' <span class="tag warning">'+txt('تعديل','Edited')+' ('+Number(b.corrected)+')</span>':'');}
function certList(){return '<section class="card tablewrap"><h3>'+txt('أرشيف الدفعات','Batch archive')+'</h3><label>'+txt('نوع العملية','Operation type')+'<select onchange="certArchiveFilter=this.value;certRender()">'+[['all','الكل','All'],['issued','إصدار','Issuance'],['manual','إصدار يدوي','Manual issuance'],['signed','توقيع وختم','Sign & stamp'],['corrected','تعديل','Edited']].map(([k,a,b])=>'<option value="'+k+'" '+(certArchiveFilter===k?'selected':'')+'>'+txt(a,b)+'</option>').join('')+'</select></label><table><thead><tr>'+[['الدورة','Course'],['التاريخ','Date'],['المستحقون','Eligible'],['الصادرة','Issued'],['الحالة','Status'],['','']].map(([a,b])=>'<th>'+txt(a,b)+'</th>').join('')+'</tr></thead><tbody>'+C.batches.filter(b=>certArchiveFilter==='all'||(certArchiveFilter==='corrected'?Number(b.corrected)>0:certArchiveFilter===certOp(b))).map(b=>'<tr><td><b>'+esc(b.title)+'</b><div>'+certOpBadge(b)+'</div></td><td>'+esc(b.course_date)+'</td><td>'+b.eligible+'/'+b.total+'</td><td>'+b.issued+'</td><td><span class="tag">'+esc(cStatus(b.state))+'</span></td><td><button class="small-btn" onclick="certDetail(\''+b.id+'\')">'+txt('فتح','Open')+'</button></td></tr>').join('')+'</tbody></table>'+(!C.batches.length?'<p class="muted">'+txt('لا توجد دفعات بعد.','No batches yet.')+'</p>':'')+'</section>';}
function certEditor(){const a=C.course,summary=certEventProgress(),completed=certCompletedEvents(),available=events.filter(e=>e.status!=='ملغاة'),hiddenCount=available.filter(e=>completed.has(e.id)).length;const inp=(key,ar,en,type='text',extra='')=>'<label>'+txt(ar,en)+'<input id="cc-'+key+'" type="'+type+'" value="'+esc(a[key])+'" '+extra+' oninput="certSet(\''+key+'\',this.value)"></label>';
 return '<div class="cert-grid"><section class="card"><h3>'+txt('بيانات الدورة','Course details')+'</h3><label>'+txt('الفعالية المرتبطة','Linked event')+'<select id="cc-event" '+(!C.loaded||C.busy?'disabled':'')+' onchange="certEvent(this.value);certRender()"><option value="">'+txt('دورة مستقلة','Standalone course')+'</option>'+available.filter(e=>C.showCompleted||!completed.has(e.id)).map(e=>certEventOption(e,summary,a)).join('')+'</select></label><div id="cert-event-status" aria-live="polite">'+certEventStatusHtml(summary)+'</div>'+(C.loaded&&hiddenCount?'<label class="tiny"><input type="checkbox" style="width:auto" onchange="certShowCompleted(this.checked)" '+(C.showCompleted?'checked ':'')+(C.busy?'disabled':'')+'> '+txt('إظهار الدورات المكتملة الإرسال','Show courses with completed sending')+' ('+hiddenCount+')</label>':'')+inp('title','عنوان الدورة','Course title')+inp('course_date','التاريخ','Date')+'<div class="grid2">'+inp('hours','عدد الساعات','Hours','number','min="0.01" max="1000" step="0.01"')+inp('threshold','نسبة الاستحقاق %','Eligibility %','number','min="0" max="100" step="1"')+'</div><label>'+txt('اسم ملف PDF','PDF filename')+'<select id="cc-naming" onchange="certSet(\'naming\',this.value)">'+[['name','اسم المتدرب','Participant name'],['certificate','شهادة حضور دورة','Attendance certificate'],['both','شهادة حضور - الاسم','Certificate - name'],['course','عنوان الدورة - الاسم','Course - name']].map(([key,ar,en])=>'<option value="'+key+'" '+(a.naming===key?'selected':'')+'>'+txt(ar,en)+'</option>').join('')+'</select></label><hr><h3>'+txt('قائمة الحضور','Attendance list')+'</h3><div id="cert-import-status" role="status" aria-live="polite">'+certImportStatusHtml()+'</div><div id="cert-attendance-link">'+certAttendanceHtml()+'</div><label>'+txt('رفع يدوي: Excel أو CSV','Manual upload: Excel or CSV')+'<input id="cert-excel" type="file" accept=".xlsx,.csv" onchange="certImport(this.files[0])" '+(C.busy?'disabled':'')+'></label><button class="small-btn" onclick="certSample()">'+txt('تحميل نموذج تجريبي','Download sample workbook')+'</button><button class="small-btn" onclick="certManualEntry()">'+txt('إدخال الأسماء يدويًا','Enter participants manually')+'</button>'+(C.raw.length?certMappings():'')+'</section>'+certTemplatePanel()+'</div><section class="card"><h3>'+txt('مراجعة الاستحقاق','Eligibility review')+'</h3><div id="cert-review">'+certReview()+'</div><div class="controls"><button class="btn" id="cert-issue" onclick="certIssue()">'+txt('اعتماد القائمة وبدء الإصدار','Confirm list & generate PDFs')+'</button></div></section>';
}
function certTemplatePanel(){return '<section class="card cert-designer"><h3>'+txt('قالب الشهادة والمعاينة','Template & preview')+'</h3><div class="grid2"><label>'+txt('رفع PNG أو JPG أو PDF','Upload PNG, JPG or PDF')+'<input id="cert-image" type="file" accept="image/png,image/jpeg,application/pdf" onchange="certImage(this.files[0])"></label><label>'+txt('قالب محفوظ','Saved template')+'<select onchange="certApplyTemplate(this.value)"><option value="">'+txt('اختيار قالب','Select template')+'</option>'+C.templates.map(t=>'<option value="'+t.id+'" '+(C.templateId===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label></div><button class="small-btn" onclick="certDemoTemplate()">'+txt('استخدام قالب تجريبي','Use demo template')+'</button><div class="cert-canvas"><canvas id="cert-canvas" width="1200" height="800" aria-label="'+txt('معاينة الشهادة','Certificate preview')+'"></canvas></div><div class="cert-field-controls"><label>'+txt('الحقل','Field')+'<select id="cert-field" onchange="C.field=this.value;certPaint();certSyncFields()">'+[['name','اسم المتدرب','Participant'],['title','العنوان','Title'],['hours','الساعات','Hours'],['date','التاريخ','Date']].map(([k,a,b])=>'<option value="'+k+'" '+(C.field===k?'selected':'')+'>'+txt(a,b)+'</option>').join('')+'</select></label><label>'+txt('حجم الخط','Font size')+'<input id="cert-size" type="number" min="10" max="100" value="'+C.pos[C.field].size+'" oninput="certFieldEdit()"></label><label>'+txt('اللون','Color')+'<input id="cert-color" type="color" value="'+C.pos[C.field].color+'" oninput="certFieldEdit()"></label></div><p class="tiny">'+txt('انقر أو اسحب الحقل المحدد فوق القالب لتغيير موضعه.','Click or drag on the template to position the selected field.')+'</p><div class="controls"><input id="cert-template-name" placeholder="'+txt('اسم القالب','Template name')+'" value="'+esc(C.templateName)+'" oninput="C.templateName=this.value"><button class="small-btn" onclick="certSaveTemplate().catch(e=>alert(e.message))">'+txt('حفظ قالب جديد','Save new template')+'</button></div></section>';}
function certTemplates(){return '<div class="cert-grid">'+certTemplatePanel()+'<section class="card"><h3>'+txt('القوالب المحفوظة','Saved templates')+'</h3>'+C.templates.map(t=>'<div class="entry row"><b>'+esc(t.name)+'</b><button class="small-btn" onclick="certApplyTemplate(\''+t.id+'\')">'+txt('معاينة','Preview')+'</button></div>').join('')+'</section></div>';}
function certClearAttendance(){C.manualEntry=false;C.importSeq++;C.raw=[];C.rows=[];C.sourceName='';C.sourceLink=null;C.importStatus=null;C.reviewPage=0;C.mapping=[-1,-1,-1];C.format='percent';}
function certAttendanceHtml(){
 if(!C.course.event_id)return '';
 const d=C.attendanceDoc;
 if(d.eventId!==C.course.event_id||['idle','loading'].includes(d.status))return '<p class="tiny">'+txt('جارٍ التحقق من ملف الحضور المعتمد…','Checking approved attendance file…')+'</p>';
 const refresh='<button class="small-btn" onclick="certLoadAttendance()">'+txt('تحديث','Refresh')+'</button>';
 if(d.status!=='approved'){
  const message=({missing:ct('لا يوجد رابط محفوظ لملف الحضور. أضيفيه في المستندات والموافقات.','No attendance file link is saved in Documents & Approvals.'),unapproved:ct('ملف الحضور غير معتمد؛ لن يظهر خيار الاستيراد حتى اعتماده.','Attendance file is not approved; import is unavailable until approval.'),unsupported:ct('الرابط المعتمد ليس رابط OneDrive أو SharePoint آمنًا.','The approved link is not a supported HTTPS OneDrive or SharePoint link.'),error:ct('تعذر التحقق من اعتماد الملف. أعيدي المحاولة.','Could not verify approval. Please retry.')})[d.status]||'';
  return '<div class="entry"><p class="tiny">'+esc(message)+'</p>'+refresh+'</div>';
 }
 return '<div class="entry"><div class="row"><b>'+txt('ملف الحضور المرتبط','Linked attendance file')+'</b><span class="tag success">'+txt('معتمد','Approved')+'</span></div><div class="controls" style="flex-wrap:wrap"><button class="btn" onclick="certImportLinked()" '+(C.busy?'disabled':'')+'>'+txt('استيراد ملف الحضور','Import attendance file')+'</button><a class="small-btn" href="'+esc(d.url)+'" target="_blank" rel="noopener noreferrer">'+txt('فتح في OneDrive / تنزيل','Open in OneDrive / download')+'</a>'+refresh+'</div><label>'+txt('إذا نزّلتِ الملف المعتمد، اختاريه هنا','If you downloaded the approved file, select it here')+'<input type="file" accept=".xlsx,.csv" onchange="certImport(this.files[0],true)" '+(C.busy?'disabled':'')+'></label><p class="tiny">'+txt('إذا منع OneDrive الاستيراد المباشر، افتحي الملف ونزّليه باستخدام حساب الجامعة.','If OneDrive blocks direct import, open the file and download it using your university account.')+'</p></div>';
}
async function certLoadAttendance(){
 const eventId=C.course.event_id;if(!eventId||C.busy)return;const request=++C.attendanceSeq;
 C.attendanceDoc={eventId,status:'loading'};
 const refresh=()=>{const el=$('#cert-attendance-link');if(el)el.innerHTML=certAttendanceHtml();};
 refresh();
 try{
  const d=await api(certBase+'/attendance/'+eventId);
  if(C.course.event_id!==eventId||request!==C.attendanceSeq)return;
  C.attendanceDoc={eventId,...d};
 }catch{if(C.course.event_id===eventId&&request===C.attendanceSeq)C.attendanceDoc={eventId,status:'error'};}
 if(C.course.event_id===eventId&&request===C.attendanceSeq)refresh();
}
async function certApprovedLink(eventId){
 const d=await api(certBase+'/attendance/'+eventId);
 if(C.course.event_id!==eventId||d.status!=='approved'||!d.url)throw Error(ct('ملف الحضور غير معتمد حالياً أو تغيرت الدورة.','Attendance file is not approved or the event changed.'));
 return d.url;
}
// Select participant columns by their headings, never by their position.
function certHeader(value){return String(value??'').normalize('NFKC').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\p{N}%٪]+/gu,' ').trim().replace(/\s+/g,' ');}
function certHeaderScore(value,kind){
 const h=certHeader(value);if(!h)return 0;
 if(kind===0){
  if(/(?:^| )(?:course|workshop|trainer|instructor|program|programme|event|college|department|faculty|supervisor|دوره|الدوره|ورشه|الورشه|مدرب|المدرب|مدربه|المدربه|برنامج|البرنامج|فعاليه|الفعاليه|كليه|الكليه|قسم|القسم|مشرف|المشرف)(?: |$)/.test(h))return 0;
  if(/^(?:full name|student full name|participant full name|trainee full name|الاسم الكامل|الاسم الثلاثي|الاسم الرباعي|اسم الطالب الكامل|اسم الطالبه الكامل|اسم المتدرب الكامل)$/.test(h))return 100;
  if(/(?:^| )(?:student|participant|trainee|attendee) (?:full )?name(?: |$)|(?:^| )name of (?:the )?(?:student|participant|trainee|attendee)(?: |$)|(?:^| )(?:اسم|الاسم) (?:الطالب|الطالبه|الطلبه|المتدرب|المتدربه|المشارك|المشاركه|الحاضر|الحاضره)(?: |$)/.test(h))return 90;
  if(/^(?:name|full name|اسم|الاسم|اسمك|الاسم بالكامل)(?: (?:arabic|english|العربيه|الانجليزيه|باللغه العربيه|باللغه الانجليزيه))?$/.test(h))return 75;
  if(/^(?:اسم|الاسم) (?:الجامعه|جامعه)$|^(?:university name|name of university)$/.test(h))return 0;
  if(/(?:^| )(?:full name|اسمك|الاسم الكامل|الاسم الثلاثي|الاسم الرباعي)(?: |$)/.test(h))return 65;
 }else if(kind===1){
  if(/(?:^| )(?:trainer|instructor|supervisor|المدرب|المدربه|المشرف|المشرفه)(?: |$)/.test(h))return 0;
  if(/^(?:email|e mail|email address|e mail address|البريد الالكتروني|بريد الكتروني|الايميل|ايميل|البريد الجامعي|بريد جامعي)$/.test(h))return 95;
  if(/(?:^| )(?:email|e mail|البريد|بريد|الايميل|ايميل)(?: |$)/.test(h))return 75;
 }else{
  if(/(?:^| )(?:time|date|duration|hours|minutes|وقت|تاريخ|ساعات|دقائق|مده)(?: |$)/.test(h))return 0;
  if(/(?:^| )(?:attendance percentage|attendance percent|attendance rate|attendance %|نسبه الحضور|نسبه حضور|النسبه المئويه للحضور|معدل الحضور|الحضور %|الحضور ٪)(?: |$)/.test(h))return 100;
  if(/^(?:attendance|attendance %|الحضور|حضور)$/.test(h))return 65;
 }
 return 0;
}
function certDetectColumns(headers){
 const used=new Set();return [0,1,2].map(kind=>{let index=-1,score=0;headers.forEach((h,i)=>{const n=certHeaderScore(h,kind);if(n>score&&!used.has(i)){index=i;score=n;}});if(index>=0)used.add(index);return index;});
}
function certUseApprovedList(){return C.mapping[2]===-1&&C.mapping[0]>=0;}
function certChangeMapping(kind,value){const index=Number(value);if(index>=0&&C.mapping.some((v,i)=>i!==kind&&v===index)){alert(ct('لا يمكن استخدام العمود نفسه لأكثر من حقل.','The same column cannot be used for multiple fields.'));certRender();return;}C.mapping[kind]=index;C.reviewPage=0;C.rows=certEvaluate();certRender();}
async function certParseImport(file,seq,eventId,link=null){
 const source=await readAttendance(file),raw=source.filter(r=>Array.isArray(r)&&r.some(v=>String(v??'').trim()));if(raw.length<2)throw Error(ct('الملف فارغ','Workbook is empty'));
 if(seq!==C.importSeq||eventId!==C.course.event_id)return;
 C.raw=raw;C.sourceName=file.name+(link?ct(' — ملف حضور معتمد',' — approved attendance file'):'');C.sourceLink=link;
 C.mapping=certDetectColumns(raw[0]);C.rows=certEvaluate();C.reviewPage=0;C.importStatus={kind:'success',name:file.name};
}
async function certImport(file,linked=false){
 if(!file)return;if(C.busy){alert(ct('انتظري انتهاء العملية الحالية ثم اختاري الملف مجدداً.','Wait for the current operation to finish, then select the file again.'));return;}const eventId=C.course.event_id,seq=certImportBegin(file.name);
 try{
  let link=null;
  if(linked){link=await certApprovedLink(eventId);if(link!==C.attendanceDoc.url)throw Error(ct('تغير رابط الملف. حدّثي الرابط ونزّلي الملف الجديد.','The link changed. Refresh and download the new file.'));}
  await certParseImport(file,seq,eventId,link);
 }catch(e){if(seq===C.importSeq){certImportFailure(file.name,e);alert(e.message);}}finally{C.busy=false;if(view==='certificates'){certRender();if(C.tab==='new'&&C.importStatus?.kind==='success')certShowReview();}}
}
async function certImportLinked(){
 if(C.busy||!C.course.event_id)return;
 const eventId=C.course.event_id,seq=certImportBegin(ct('ملف الحضور المعتمد','Approved attendance file'));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const link=await certApprovedLink(eventId);
  // No app tokens, no server proxy, and no attempt to bypass university sign-in.
  const url=new URL(link);url.searchParams.set('download','1');
  const response=await fetch(url.href,{mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!response.ok||!response.body||/text\/html/i.test(response.headers.get('Content-Type')||''))throw Error('File download unavailable');
  if(Number(response.headers.get('Content-Length')||0)>12000000)throw Error('Workbook exceeds 12 MB');
  const reader=response.body.getReader(),chunks=[];let total=0;
  while(true){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>12000000){await reader.cancel();throw Error('Workbook exceeds 12 MB');}chunks.push(part.value);}
  const blob=new Blob(chunks),signature=new Uint8Array(await blob.slice(0,4).arrayBuffer());
  if(signature.join(',')!=='80,75,3,4')throw Error('Response is not an XLSX file');
  await certParseImport(new File([blob],'attendance.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),seq,eventId,link);
 }catch(e){if(seq===C.importSeq)certImportFailure(ct('ملف الحضور المعتمد','Approved attendance file'),Error(ct('تعذر الاستيراد المباشر؛ نزّلي الملف من OneDrive ثم اختاريه في الخانة المخصصة.','Direct import unavailable. Download the file from OneDrive and select it in the approved-file field.')));alert(ct('لم يسمح الرابط بالاستيراد المباشر. افتحي ملف الحضور في OneDrive، نزّليه ثم اختاري الملف المعتمد في الخانة المخصصة.','Direct import was unavailable. Open the attendance file in OneDrive, download it, then select it in the approved-file field.'));}finally{clearTimeout(timer);C.busy=false;if(view==='certificates'){certRender();if(C.tab==='new'&&C.importStatus?.kind==='success')certShowReview();}}
}
function certImportStatusHtml(){
 const state=C.importStatus;
 if(!state)return '<p class="tiny">'+txt('الصف الأول عناوين الأعمدة. تتم معالجة القوائم الكبيرة تلقائياً.','First row contains headings. Large lists are processed automatically.')+'</p>';
 if(state.kind==='loading')return '<div class="notice"><b>'+txt('جارٍ قراءة ملف الحضور…','Reading attendance file…')+'</b><p>'+esc(state.name)+'</p></div>';
 if(state.kind==='error')return '<div class="notice" role="alert"><b>'+txt('تعذر استيراد ملف الحضور','Unable to import attendance file')+'</b><p>'+esc(state.name)+'</p><p>'+esc(state.message)+'</p><p>'+txt('اختاري الملف مرة أخرى أو أعيدي حفظه بصيغة Excel (.xlsx).','Select the file again or save it as an Excel (.xlsx) workbook.')+'</p></div>';
 const n=C.rows.filter(r=>r.eligible).length;
 return '<div class="entry"><span class="tag success">'+txt('تم استيراد الملف','File imported')+'</span><p><b>'+esc(C.sourceName)+'</b></p><p>'+txt('عدد السجلات المقروءة','Records imported')+': <b>'+C.rows.length+'</b> · '+txt('المستحقون','Eligible')+': <b>'+n+'</b></p>'+(C.mapping[0]<0?'<p class="notice">'+txt('لم نتعرف على عمود اسم الطالب. حدديه من القائمة أدناه.','Student name column not recognized. Select it below.')+'</p>':'')+(!n?'<p class="notice">'+txt('تمت قراءة الملف ولكن لا يوجد مستحقون. تحققي من أعمدة الاسم والبريد ونسبة الحضور في الأسفل.','File read successfully, but no recipients are eligible. Check the name, email and attendance column mappings below.')+'</p>':'')+'<button class="small-btn" onclick="certShowReview()">'+txt('عرض أسماء الطلبة','View participant list')+'</button></div>';
}
function certShowReview(){const el=$('#cert-review');if(el)el.scrollIntoView({behavior:'smooth',block:'start'});}
function certImportStatusRefresh(){const el=$('#cert-import-status');if(el)el.innerHTML=certImportStatusHtml();}
function certImportBegin(name){certClearAttendance();C.importStatus={kind:'loading',name};C.busy=true;if(view==='certificates')certRender();return C.importSeq;}
function certImportFailure(name,error){C.raw=[];C.rows=[];C.sourceName='';C.sourceLink=null;C.reviewPage=0;C.importStatus={kind:'error',name,message:error?.message||String(error)};}
function certMappings(){
 const label=(i)=>i===2?ct('غير موجود – القائمة المعتمدة','Not present – approved list'):ct('غير محدد','Not selected');
 return '<div class="grid2">'+[['الاسم','Name'],['البريد','Email'],['نسبة الحضور','Attendance percentage']].map(([a,b],i)=>'<label>'+txt(a,b)+'<select onchange="certChangeMapping('+i+',this.value)"><option value="-1" '+(C.mapping[i]===-1?'selected':'')+'>'+esc(label(i))+'</option>'+C.raw[0].map((h,j)=>String(h??'').trim()?'<option value="'+j+'" '+(C.mapping[i]===j?'selected':'')+'>'+esc(h)+'</option>':'').join('')+'</select></label>').join('')+(C.mapping[2]>=0?'<label>'+txt('تنسيق النسبة','Percentage format')+'<select onchange="C.format=this.value;C.rows=certEvaluate();certReviewHtml()"><option value="percent" '+(C.format==='percent'?'selected':'')+'>0–100</option><option value="fraction" '+(C.format==='fraction'?'selected':'')+'>0–1 (Excel %)</option></select></label>':'')+'</div>'+ (certUseApprovedList()?'<p class="notice">'+txt('لا يوجد عمود نسبة الحضور: تعتمد الأهلية على القائمة المعتمدة بعد تأكيدها، دون تسجيل نسبة افتراضية.','No attendance percentage column: eligibility is based on the confirmed approved list; no percentage is assumed.')+'</p>':'');
}
function certEvaluate(){
 let names=new Set(),emails=new Set(),approved=certUseApprovedList();
 const digits=s=>s.replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)).replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-1776)).replace(/٫/g,'.').replace(/٪/g,'%');
 return C.raw.slice(1).filter(r=>C.mapping.some(i=>i>=0&&String(r[i]??'').trim())).map(r=>{
  let [name,email,raw]=C.mapping.map(i=>i<0?'':String(r[i]??'').trim());raw=digits(raw);
  let a=approved||raw===''?null:Number(raw.replace('%',''));if(a!==null&&C.format==='fraction'&&!raw.endsWith('%'))a*=100;if(!Number.isFinite(a)||a<0||a>100)a=null;
  const issues=[],n=name.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),e=email.toLowerCase(),valid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if(!name)issues.push('missing_name');if(!valid)issues.push('invalid_email');
  if(!approved){if(a===null)issues.push('invalid_attendance');else if(a<C.course.threshold)issues.push('below_threshold');}
  if(names.has(n)||(valid&&emails.has(e)))issues.push('duplicate');
  const eligible=!issues.some(i=>i!=='invalid_email');if(eligible){names.add(n);if(valid)emails.add(e);}return{name,email,attendance:a,eligible,issues};
 });
}
const certReviewSize=100;
function certReviewPage(step){C.reviewPage=Math.max(0,Math.min(Math.ceil(C.rows.length/certReviewSize)-1,C.reviewPage+step));certReviewHtml();}
function certReview(){let n=C.rows.filter(r=>r.eligible).length;const pages=Math.max(1,Math.ceil(C.rows.length/certReviewSize));C.reviewPage=Math.min(C.reviewPage,pages-1);const start=C.reviewPage*certReviewSize;return '<p>'+txt('الإجمالي','Total')+': <b>'+C.rows.length+'</b> · '+txt('المستحقون','Eligible')+': <b>'+n+'</b> · '+txt('الموقوفون','Blocked')+': <b>'+(C.rows.length-n)+'</b></p><p class="tiny">'+txt('يتم التحقق النهائي من التكرار بين الدفعات على الخادم.','Cross-batch duplicates are checked again on the server.')+'</p>'+(C.rows.length?'<div class="tablewrap cert-scroll"><table><thead><tr><th>'+txt('الاسم','Name')+'</th><th>'+txt('البريد','Email')+'</th><th>%</th><th>'+txt('الاستحقاق','Eligibility')+'</th><th>'+txt('الملاحظات','Notes')+'</th></tr></thead><tbody>'+C.rows.slice(start,start+certReviewSize).map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.email)+'</td><td>'+esc(r.attendance??'—')+'</td><td><span class="tag '+(r.eligible?'success':'warning')+'">'+(r.eligible?txt('مستحق','Eligible'):txt('موقوف','Blocked'))+'</span></td><td>'+esc(r.issues.map(ci).join(' · '))+'</td></tr>').join('')+'</tbody></table></div>'+(pages>1?'<div class="controls"><button class="small-btn" '+(!C.reviewPage?'disabled':'')+' onclick="certReviewPage(-1)">'+txt('السابق','Previous')+'</button><span>'+txt('عرض','Showing')+' '+(start+1)+'–'+Math.min(start+certReviewSize,C.rows.length)+' / '+C.rows.length+'</span><button class="small-btn" '+(C.reviewPage===pages-1?'disabled':'')+' onclick="certReviewPage(1)">'+txt('التالي','Next')+'</button></div>':''):'');}
function certReviewHtml(){const e=$('#cert-review');if(e)e.innerHTML=certReview();certImportStatusRefresh();}
function certSample(){downloadBytes('sample-attendance.xlsx',makeXlsx([['Attendance',[['اسم الطالب','البريد الإلكتروني','نسبة الحضور'],['سارة عبدالله','sara@example.invalid','95'],['أحمد محمد','ahmad@example.invalid','85'],['خالد علي','khalid@example.invalid','70']]]]),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}
async function certImage(file){if(!file)return;try{if(file.size>15_000_000)throw Error('File exceeds 15 MB');let canvas=document.createElement('canvas');if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){const pdf=await import(certAssetBase+'pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=certAssetBase+'pdf.worker.min.mjs';const doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;if(doc.numPages!==1)throw Error('PDF template must be one page');const page=await doc.getPage(1),v0=page.getViewport({scale:1}),v=page.getViewport({scale:Math.min(2.5,1800/Math.max(v0.width,v0.height))});canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise;await doc.destroy();}else{const im=await createImageBitmap(file);const ratio=Math.min(1,1800/Math.max(im.width,im.height));canvas.width=Math.round(im.width*ratio);canvas.height=Math.round(im.height*ratio);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);im.close();}C.image=certJpeg(canvas,550000);C.templateId='';certPaint();}catch(e){alert(e.message);}}
function certJpeg(canvas,limit){for(let q=.91;q>=.31;q-=.1){const s=canvas.toDataURL('image/jpeg',q).split(',')[1];if(s.length<limit)return s;}throw Error('Image is too large; use a smaller template.');}
function certDemoTemplate(){const c=document.createElement('canvas');c.width=1400;c.height=950;const x=c.getContext('2d');x.fillStyle='#fffdf8';x.fillRect(0,0,c.width,c.height);x.strokeStyle='#185b55';x.lineWidth=10;x.strokeRect(35,35,1330,880);x.strokeStyle='#bc9b59';x.lineWidth=2;x.strokeRect(53,53,1294,844);x.fillStyle='#185b55';x.font='bold 55px Arial';x.textAlign='center';x.fillText('شهادة حضور • Certificate of Attendance',700,200);x.font='24px Arial';x.fillText('نموذج تجريبي – غير معتمد',700,260);C.image=certJpeg(c,550000);C.templateId='';C.templateName='Demo template';certRender();}
function certSyncFields(){if($('#cert-size'))$('#cert-size').value=C.pos[C.field].size;if($('#cert-color'))$('#cert-color').value=C.pos[C.field].color;}
function certFieldEdit(){let x=Number($('#cert-size').value);if(x>=10&&x<=100)C.pos[C.field].size=x;C.pos[C.field].color=$('#cert-color').value;C.templateId='';certPaint();}
function certLoadImg(base64){return new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src='data:image/jpeg;base64,'+base64;});}
async function certDraw(canvas,image,pos,course,name){const im=await certLoadImg(image);canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;const c=canvas.getContext('2d');c.drawImage(im,0,0);const values={name,title:course.title,hours:String(course.hours),date:course.course_date};for(const k of ['name','title','hours','date']){let p=pos[k],s=String(values[k]??''),size=p.size*canvas.width/1000;c.font=size+'px Arial';while(c.measureText(s).width>canvas.width*.9&&size>8){size--;c.font=size+'px Arial';}c.fillStyle=p.color;c.textAlign='center';c.textBaseline='middle';c.direction=/[\u0600-\u08ff]/.test(s)?'rtl':'ltr';c.fillText(s,p.x*canvas.width,p.y*canvas.height);}return canvas;}
let certPaintRev=0;
async function certPaint(){const canvas=$('#cert-canvas'),rev=++certPaintRev;if(!canvas)return;if(!C.image){const x=canvas.getContext('2d');x.fillStyle='#f6f8fa';x.fillRect(0,0,canvas.width,canvas.height);x.fillStyle='#6b7480';x.font='32px Arial';x.textAlign='center';x.fillText(ct('ارفع قالبًا أو اختر قالبًا محفوظًا','Upload or select a template'),canvas.width/2,canvas.height/2);return;}try{const tmp=document.createElement('canvas');await certDraw(tmp,C.image,C.pos,C.course,C.rows.find(r=>r.eligible)?.name||ct('اسم المتدرب','Participant name'));if(rev!==certPaintRev||!canvas.isConnected)return;canvas.width=tmp.width;canvas.height=tmp.height;canvas.getContext('2d').drawImage(tmp,0,0);const p=C.pos[C.field],x=canvas.getContext('2d');x.strokeStyle='#738acc';x.lineWidth=2;x.setLineDash([8,6]);x.strokeRect(Math.max(0,p.x*canvas.width-canvas.width*.22),p.y*canvas.height-30,canvas.width*.44,60);canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);certMove(e,canvas);};canvas.onpointermove=e=>{if(e.buttons===1)certMove(e,canvas);};}catch(e){console.error(e);}}
function certMove(e,canvas){const r=canvas.getBoundingClientRect();C.pos[C.field].x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));C.pos[C.field].y=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));C.templateId='';certPaint();}
async function certApplyTemplate(id){if(!id)return;try{const t=await api(certBase+'/templates/'+id);C.image=t.image;C.pos=JSON.parse(t.positions);C.templateId=id;C.templateName=t.name;certRender();}catch(e){alert(e.message);}}
async function certSaveTemplate(silent=false){if(!C.image)throw Error(ct('ارفع قالبًا أولًا','Upload a template first'));const name=C.templateName.trim()||C.course.title||ct('قالب شهادة','Certificate template');const result=await api(certBase+'/templates','POST',{name,image:C.image,positions:C.pos});C.templateId=result.id;C.templateName=name;await certLoad();if(!silent)certRender();return result.id;}
// A single logical batch, with bounded API requests for large workbooks.
const certImportGroup=300,certOutlookGroup=500;
async function certIssue(){
 if(C.busy)return;let created=null;
 try{
  const approvedList=certUseApprovedList(),a={...C.course},rows=C.rows.map(({name,email,attendance})=>({name,email,attendance})),source=C.sourceLink?{attendance_document_url:C.sourceLink}:{};
  if(!a.title.trim()||!a.course_date.trim()||!(a.hours>0)||a.threshold<0||a.threshold>100||!C.rows.some(r=>r.eligible)||!C.image)throw Error(ct('أكمل البيانات والقالب وقائمة المستحقين','Complete the course, template and eligible list'));
  if(!confirm(approvedList?ct('لا توجد نسبة حضور. هل تؤكدين أن هذه قائمة الحضور المعتمدة وأن جميع الأسماء المستوفية للضوابط تستحق الشهادة؟','No attendance percentage. Confirm this is the approved attendance list and all valid listed names are eligible?'):ct('تأكيد إصدار الشهادات للمستحقين؟','Confirm issuance for eligible participants?')))return;
  C.busy=true;const button=$('#cert-issue');if(button)button.disabled=true;
  const tid=C.templateId||await certSaveTemplate(true),large=rows.length>certImportGroup;
  const progress=n=>{const msg=$('#cert-message');if(msg)msg.textContent=ct('حفظ سجلات الحضور ','Importing attendance ')+n+' / '+rows.length;};
  progress(0);
  created=await api(certBase+'/batches','POST',{...a,template_id:tid,rows:rows.slice(0,certImportGroup),...source,manual_entry:C.manualEntry===true,...(approvedList?{approved_attendance_list:true}:{}),...(large?{importing:true}:{})});
  if(large){
   const path=certBase+'/batches/'+created.id;
   for(let offset=certImportGroup;offset<rows.length;offset+=certImportGroup){progress(offset);await api(path+'/append','POST',{offset,rows:rows.slice(offset,offset+certImportGroup),...source});}
   progress(rows.length);await api(path+'/finish-import','POST',{offset:rows.length,...source});
  }
  await certGenerate(created.id);await certLoad();await certDetail(created.id);
 }catch(e){
  alert(e.message);
  if(created){try{await certLoad();await certDetail(created.id);}catch{}}
 }finally{C.busy=false;if(view==='certificates')certRender();}
}
async function certGenerate(id){const {batch,rows}=await api(certBase+'/batches/'+id);const t=await api(certBase+'/templates/'+batch.template_id),pos=JSON.parse(t.positions);const pending=rows.filter(r=>r.eligible&&r.status==='pending');let i=0;for(const r of pending){const msg=$('#cert-message');if(msg)msg.textContent=ct('إصدار الشهادة ','Generating ')+(++i)+' / '+pending.length;const canvas=await certDraw(document.createElement('canvas'),t.image,pos,batch,r.name);const pdf=jpegPdf(decode64(certJpeg(canvas,750000)),canvas.width,canvas.height,r.reference);await api(certBase+'/rows/'+r.id+'/file','POST',{data:encode64(pdf)});}}
async function certDetail(id){try{C.detail=await api(certBase+'/batches/'+id);C.tab='detail';certRender();}catch(e){alert(e.message);}}
function certDetailHtml(){if(!C.detail)return certList();const {batch:b,rows}=C.detail;const canDelete=isLeader()||(certOp(b)!=='signed'&&(b.state==='draft'||(b.state==='importing'&&b.actor_id===currentUser?.id)));let n=rows.filter(r=>r.eligible).length,issued=rows.filter(r=>r.eligible&&r.status!=='pending').length;
 return '<section class="card"><div class="row"><div><h3>'+esc(b.title)+'</h3>'+certOpBadge({...b,corrected:rows.filter(r=>r.version>1).length})+'<p>'+esc(b.course_date)+' · '+b.hours+' '+txt('ساعة','hours')+' · '+n+' '+txt('مستحق','eligible')+' · '+issued+' '+txt('صادرة','issued')+'</p></div><span class="tag">'+esc(cStatus(b.state))+'</span></div><div class="controls"><button class="small-btn" onclick="certTab(\'archive\')">'+txt('عودة للأرشيف','Back to archive')+'</button>'+(b.state==='draft'&&issued<n&&certOp(b)!=='signed'?'<button class="btn" onclick="certResume(\''+b.id+'\')">'+txt('استئناف الإصدار','Resume generation')+'</button>':'')+(isLeader()&&b.state==='draft'&&issued===n?'<button class="btn" onclick="certAction(\''+b.id+'\',\'approve\')">'+txt('اعتماد الدفعة','Approve batch')+'</button>':'')+(isLeader()&&b.state==='approved'?'<button class="btn" onclick="certOutlookReview()">'+txt('إرسال عبر Outlook Classic','Send via Outlook Classic')+'</button><a class="small-btn" href="'+certSenderDownload+'" target="_blank" rel="noopener noreferrer">'+txt('تحميل تطبيق الإرسال v1.0.2','Download sender app v1.0.2')+'</a><button class="small-btn" onclick="certDetail(\''+b.id+'\')">'+txt('تحديث حالة الإرسال','Refresh sending status')+'</button>':'')+'<button class="small-btn" onclick="certZip()">'+txt('تنزيل ZIP','Download ZIP')+'</button><button class="small-btn" onclick="certReport()">'+txt('تقرير Excel','Excel report')+'</button>'+ (isLeader()?certOutlookTools():'')+'</div>'+(b.state==='importing'?'<p class="notice">'+txt('لم يكتمل استيراد الحضور. احذفي الدفعة غير المكتملة وأعيدي استيراد الملف قبل إصدار الشهادات.','Attendance import is incomplete. Delete the incomplete batch and import again before issuing certificates.')+'</p>':'')+certDeliverySummary(rows)+'<p class="tiny">'+txt('يتطلب الإرسال تطبيق Certificate Sender وOutlook Classic على Windows. التسليم إلى Outlook لا يؤكد وصول البريد إلى الطالب.','Sending requires Certificate Sender and Classic Outlook on Windows. Submitted to Outlook does not confirm recipient delivery.')+'</p>'+certDeleteTools(b,rows,canDelete)+'<div class="tablewrap cert-scroll"><table><thead><tr>'+(canDelete?'<th><input type="checkbox" aria-label="'+txt('تحديد الشهادات المتاحة للحذف','Select deletable certificates')+'" onchange="certSelectAll(this.checked)"></th>':'')+[['الاسم','Name'],['البريد','Email'],['المرجع','Reference'],['الحالة','Status'],['الملاحظات','Notes'],['إجراءات','Actions']].map(([a,b])=>'<th>'+txt(a,b)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+(canDelete?'<td>'+(r.can_delete===1?'<input type="checkbox" class="cert-delete-row" value="'+esc(r.id)+'" aria-label="'+txt('تحديد','Select')+' '+esc(r.name)+'">':'<span class="muted" title="'+txt('محمي من الحذف','Protected from deletion')+'">—</span>')+'</td>':'')+'<td>'+esc(r.name)+'</td><td>'+esc(r.email)+'</td><td class="cert-ref">'+esc(r.reference||'—')+'</td><td>'+esc(r.eligible?cStatus(r.status):ct('موقوف','Blocked'))+'</td><td>'+esc(JSON.parse(r.issues).map(ci).join(' · '))+'</td><td>'+(r.eligible&&r.status!=='pending'?'<button class="small-btn" onclick="certDownload(\''+r.id+'\')">PDF</button> '+(certOp(b)!=='signed'?'<button class="small-btn" onclick="certCorrect(\''+r.id+'\')">'+txt('تصحيح','Correct')+'</button>':'')+(r.version>1||certOp(b)==='signed'?' <button class="small-btn" onclick="certVersions(\''+r.id+'\')">'+txt('الإصدارات','Versions')+'</button>':''):'')+(isLeader()&&b.state==='approved'&&['issued','simulated','outlook_failed','outlook_review','flow_review'].includes(r.status)&&r.email_key?'<button class="small-btn" onclick="certManual(\''+r.id+'\')">'+txt('توثيق الإرسال','Record sent')+'</button>':'')+(canDelete&&r.can_delete===1?' <button class="btn danger" onclick="certDelete(\'selected\',\''+r.id+'\')">'+txt('حذف','Delete')+'</button>':'')+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function certDeleteTools(b,rows,canDelete){
 const removable=rows.filter(r=>r.can_delete===1);
 const retry=rows.filter(r=>r.eligible&&r.email_key&&r.status==='outlook_failed');
 if(!canDelete&&!isLeader())return '';
 const button=(ar,en,call,style='small-btn')=>'<button class="'+style+'" onclick="'+call+'">'+txt(ar,en)+'</button>';
 return '<div class="controls" style="margin:14px 0;flex-wrap:wrap">'+
 (canDelete&&removable.length?button('حذف المحدد','Delete selected','certDelete(\'selected\')','btn danger'):'')+
 (canDelete&&rows.every(r=>r.can_delete===1)?button('حذف الدفعة','Delete batch','certDelete(\'batch\')','btn danger'):'')+
 (isLeader()&&b.state==='approved'&&retry.length?button('إعادة محاولة الفاشلة','Retry failed emails','certOutlookReview(true)','small-btn'):'')+
 '</div>'+(canDelete?'<p class="tiny">'+txt('يمكن حذف أي شهادة بغض النظر عن حالة الإرسال. الحذف لا يسترجع رسائل البريد المرسلة.','You can delete any certificate regardless of delivery status. Deleting does not recall emails already sent.')+'</p>':'');
}
function certSelectAll(checked){document.querySelectorAll('.cert-delete-row').forEach(x=>x.checked=checked);}
async function certDelete(mode,rowId=null){
 if(C.busy||!C.detail)return;
 const {batch:b,rows}=C.detail;
 const chosen=mode==='batch'?rows:mode==='failed'?rows.filter(r=>r.can_delete===1&&r.status==='outlook_failed'):rows.filter(r=>r.can_delete===1&&(rowId?r.id===rowId:Array.from(document.querySelectorAll('.cert-delete-row:checked')).some(x=>x.value===r.id)));
 if(!chosen.length&&mode!=='batch'){alert(ct('حددي شهادة أولاً','Select at least one certificate'));return;}
 const label=mode==='batch'?ct('حذف الدفعة بالكامل','Delete entire batch'):ct('حذف الشهادات المحددة','Delete certificates');
 if(!confirm(label+' ('+chosen.length+')? '+ct('سيتم حذف الشهادات وجميع إصداراتها نهائياً. لن تُسترجع الرسائل المرسلة؛ أوقفي أي إرسال جارٍ أولاً. يُسجل الإجراء ولا يمكن التراجع.','All PDF versions and selected records will be permanently removed. Already sent emails cannot be recalled. Stop any running sending job first. This action is logged and cannot be undone.')))return;
 C.busy=true;
 try{
  await api(certBase+'/batches/'+b.id+'/delete','POST',{mode,rows:chosen.map(r=>r.id),confirm:true});
  await certLoad();
  if(mode==='batch'){C.detail=null;C.tab='archive';}else await certDetail(b.id);
  alert(ct('تم الحذف بنجاح','Deleted successfully'));
 }catch(e){alert(e.message);await certLoad();await certDetail(b.id);}finally{C.busy=false;certRender();}
}
async function certResume(id){if(C.busy)return;C.busy=true;try{await certGenerate(id);await certLoad();await certDetail(id);}catch(e){alert(e.message);}finally{C.busy=false;certRender();}}
async function certAction(id,a){if(C.busy||!confirm(a==='approve'?ct('اعتماد الدفعة بعد مراجعة الشهادات؟','Approve the reviewed batch?'):ct('تشغيل محاكاة فقط؟ لن يرسل بريد فعلي.','Run simulation only? No actual email.')))return;C.busy=true;try{await api(certBase+'/batches/'+id+'/'+a,'POST',{});await certLoad();await certDetail(id);}catch(e){alert(e.message);}finally{C.busy=false;certRender();}}
async function certDownload(id){try{const f=await api(certBase+'/rows/'+id+'/file');downloadBytes(f.filename,decode64(f.data),'application/pdf');}catch(e){alert(e.message);}}
async function certZip(){if(C.busy)return;try{const rows=C.detail.rows.filter(r=>r.eligible&&r.status!=='pending');if(!rows.length){alert(ct('لا توجد شهادات صادرة','No issued certificates'));return;}let start=0;const group=200,total=Math.ceil(rows.length/group);if(total>1){const choice=prompt(ct('عدد أجزاء ZIP: ','Number of ZIP parts: ')+total+' — '+ct('اختاري رقم الجزء للتنزيل (كل جزء حتى 200 شهادة).','Enter the part number to download (up to 200 certificates per part).'),'1');if(choice===null)return;const part=Number(choice);if(!Number.isInteger(part)||part<1||part>total)throw Error(ct('رقم جزء غير صحيح','Invalid part number'));start=(part-1)*group;}C.busy=true;const files=[];for(const r of rows.slice(start,start+group)){const f=await api(certBase+'/rows/'+r.id+'/file');files.push([f.filename,decode64(f.data)]);const msg=$('#cert-message');if(msg)msg.textContent=ct('تجهيز ZIP ','Preparing ZIP ')+files.length+' / '+Math.min(group,rows.length-start);}downloadBytes(total>1?'certificates-'+(start/group+1)+'-of-'+total+'.zip':'certificates.zip',zipFiles(files),'application/zip');}catch(e){alert(e.message);}finally{C.busy=false;if(view==='certificates')certRender();}}
async function certReport(){try{const {batch:b,rows}=C.detail,a=await api(certBase+'/batches/'+b.id+'/audit');const sheets=[['الشهادات',[['الاسم','البريد','نسبة الحضور','الاستحقاق','المرجع','الحالة','الملاحظات'],...rows.map(r=>[r.name,r.email,r.attendance,r.eligible?'نعم':'لا',r.reference,cStatus(r.status),JSON.parse(r.issues).map(ci).join('؛ ')])]],['سجل العمليات',[['التاريخ','الإجراء','المستخدم','المرجع'],...a.map(r=>[r.created_at,r.action,r.actor_name,r.entity_id])]],['الملخص',[['الدورة','التاريخ','الساعات','إجمالي','مستحق','صادر','محاكاة','سُلّمت إلى Outlook'],[b.title,b.course_date,b.hours,rows.length,rows.filter(r=>r.eligible).length,rows.filter(r=>r.eligible&&r.status!=='pending').length,rows.filter(r=>r.status==='simulated').length,rows.filter(r=>['outlook_submitted','flow_submitted','manual_sent'].includes(r.status)).length]]]];downloadBytes('certificate-report.xlsx',makeXlsx(sheets),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}catch(e){alert(e.message);}}
async function certCorrect(id){const row=C.detail.rows.find(r=>r.id===id),name=prompt(ct('الاسم الصحيح (سيعاد اعتماد الدفعة)','Corrected name (batch approval will reset)'),row.name);if(!name||name.trim()===row.name)return;if(!confirm(ct('الاحتفاظ بالإصدار السابق وإعادة إصدار الشهادة؟','Keep prior PDF and reissue?')))return;try{await api(certBase+'/rows/'+id+'/correct','POST',{name});await certDetail(C.detail.batch.id);await certResume(C.detail.batch.id);}catch(e){alert(e.message);}}
async function certManual(id){if(!confirm(ct('هل تحققت من الإرسال الفعلي؟','Have you verified actual sending?')))return;try{await api(certBase+'/rows/'+id+'/manual','POST',{});await certLoad();await certDetail(C.detail.batch.id);}catch(e){alert(e.message);}}

async function certVersions(id){try{const versions=await api(certBase+'/rows/'+id+'/versions');modal('<h3>'+txt('الإصدارات المحفوظة','Saved versions')+'</h3>'+versions.map(v=>'<div class="entry row"><b>'+esc(v.filename)+'</b><button class="small-btn" onclick="certDownloadVersion(\''+id+'\','+v.version+')">PDF</button></div>').join('')+'<button class="small-btn" onclick="closeModal()">'+txt('إغلاق','Close')+'</button>');}catch(e){alert(e.message);}}
async function certDownloadVersion(id,v){try{const f=await api(certBase+'/rows/'+id+'/file/'+v);downloadBytes(f.filename,decode64(f.data),'application/pdf');}catch(e){alert(e.message);}}

function certOutlookTools(){
 const packages=[...new Set(C.detail.rows.map(r=>r.outlook_package).filter(Boolean))];
 return '<label class="small-btn">'+txt('استيراد نتيجة Outlook','Import Outlook receipt')+'<input type="file" accept=".json,application/json" style="width:145px" onchange="certOutlookImport(this.files[0]);this.value=\'\'"></label>'+ (packages.length?'<button class="small-btn" onclick="certOutlookCancel()">'+txt('إلغاء الحزم غير المرسلة','Cancel unclaimed packages')+'</button>':'');
}
function certOutlookReview(failedOnly=false){
 const allRows=C.detail.rows.filter(r=>r.eligible&&r.email_key&&(failedOnly?r.status==='outlook_failed':['issued','simulated','outlook_failed'].includes(r.status)));
 const rows=allRows.slice(0,certOutlookGroup);
 if(!rows.length){alert(ct('لا يوجد مستحقون غير مرسل لهم. إذا كانت هناك حزمة جاهزة، افتحيها في تطبيق الإرسال أو ألغِي الحزم غير المطالب بها.','No unsent eligible recipients. If a batch is already reserved, open it in Certificate Sender or cancel unclaimed packages.'));return;}
 modal('<h3>'+txt('مراجعة إرسال الشهادات','Review certificate delivery')+'</h3><p>'+esc(C.detail.batch.title)+'</p><label>'+txt('البريد الرسمي المسجل في Outlook Classic','Official sender email configured in Classic Outlook')+'<input id="outlook-sender" type="email" placeholder="unit@university.edu.sa"></label><p class="tiny">'+txt('حمّلي تطبيق Certificate Sender مرة واحدة. افتحي ملف الدفعة مباشرة في التطبيق، ثم راجعي القائمة وأكدي الإرسال. تحميل الملف لا يعني الإرسال. لا حاجة لفك الضغط أو PowerShell.','Download Certificate Sender once. Open the batch file directly in the app, review the list, and confirm sending. Downloading the batch does NOT send email. No extraction or PowerShell required.')+'</p><p><a class="small-btn" href="'+certSenderDownload+'" target="_blank" rel="noopener noreferrer">'+txt('تحميل تطبيق إرسال الشهادات v1.0.2','Download Certificate Sender v1.0.2')+'</a></p><div class="tablewrap cert-scroll"><table><thead><tr><th>'+txt('اسم المتدرب','Name')+'</th><th>'+txt('البريد','Email')+'</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.email)+'</td></tr>').join('')+'</tbody></table></div><p>'+txt('عدد الرسائل','Messages')+': <b>'+rows.length+'</b></p>'+(allRows.length>rows.length?'<p class="notice">'+txt('هذه الحزمة تشمل أول 500 مستحق. بعد إرسالها، كرري الإرسال لتجهيز بقية المستحقين.','This package includes the first 500 recipients. After sending it, repeat to prepare the remaining recipients.')+' ('+allRows.length+' '+txt('إجمالي المستحقين','total recipients')+')</p>':'')+'<button class="btn" id="outlook-export" onclick="certOutlookExport('+Boolean(failedOnly)+')">'+txt('تحميل دفعة الإرسال','Download sending batch')+'</button> <button class="small-btn" onclick="closeModal()">'+txt('إلغاء','Cancel')+'</button>');
}
async function certOutlookExport(failedOnly=false){
 const input=$('#outlook-sender'),sender=input.value.trim().toLowerCase();
 if(!input.checkValidity()||!sender){alert(ct('أدخل بريد الوحدة الرسمي','Enter the official sender email'));return;}
 if(C.busy)return;C.busy=true;$('#outlook-export').disabled=true;
 const {batch:b,rows}=C.detail;let reservation=null;
 try{
 const candidates=rows.filter(r=>r.eligible&&r.email_key&&(failedOnly?r.status==='outlook_failed':['issued','simulated','outlook_failed'].includes(r.status))).slice(0,certOutlookGroup),files=new Map();
 for(const r of candidates){const f=await api(certBase+'/rows/'+r.id+'/file');files.set(r.id,{filename:f.filename,version:f.version,bytes:decode64(f.data)});}
 reservation=await api(certBase+'/batches/'+b.id+'/outlook/prepare','POST',{sender,rows:candidates.map(r=>r.id)});
 const selected=reservation.rows.map(r=>{const local=candidates.find(c=>c.id===r.id),file=files.get(r.id);if(!local||file.version!==r.version)throw Error('Certificate changed. Cancel the package and retry.');return {id:r.id,name:local.name,email:local.email,filename:file.filename};});
 const manifest={package_id:reservation.package_id,token:reservation.token,sender:reservation.sender,expires_at:reservation.expires_at,title:b.title,rows:selected};
 const parts=[['manifest.json',JSON.stringify(manifest)]];
 for(const r of selected)parts.push(['pdf/'+r.id+'/'+r.filename,files.get(r.id).bytes]);
 downloadBytes('outlook-certificates-'+reservation.package_id.slice(0,8)+'.certbatch',zipFiles(parts),'application/zip');closeModal();alert(ct('تم تجهيز الدفعة فقط. لم ترسل رسائل بعد. افتحي ملف الدفعة في Certificate Sender وأكدي الإرسال.','Batch prepared only. No email has been sent. Open the batch in Certificate Sender and confirm sending.'));
 await certLoad();await certDetail(b.id);
 }catch(e){if(reservation){try{await api(certBase+'/batches/'+b.id+'/outlook/cancel','POST',{package_id:reservation.package_id});}catch{}}alert(e.message);}finally{C.busy=false;if($('#outlook-export'))$('#outlook-export').disabled=false;certRender();}
}
async function certOutlookCancel(){
 const b=C.detail.batch,packages=[...new Set(C.detail.rows.map(r=>r.outlook_package).filter(Boolean))];
 if(!confirm(ct('إلغاء الحزم غير المطالب بها فقط؟ لن يتم إعادة إرسال الرسائل قيد المعالجة.','Cancel unclaimed packages only? In-progress messages will not be retried.')))return;
 try{for(const package_id of packages)await api(certBase+'/batches/'+b.id+'/outlook/cancel','POST',{package_id});await certLoad();await certDetail(b.id);}catch(e){alert(e.message);}
}
async function certOutlookImport(file){
 if(!file)return;try{if(file.size>500000)throw Error('Receipt too large');const report=JSON.parse((await file.text()).replace(/^\uFEFF/,''));const b=C.detail.batch;const r=await api(certBase+'/batches/'+b.id+'/outlook/import','POST',report);await certLoad();await certDetail(b.id);alert(ct('تمت قراءة النتيجة: ','Receipt processed: ')+r.recorded);}catch(e){alert(e.message);}
}

function certDeliverySummary(rows){
 const valid=rows.filter(r=>r.eligible&&r.email_key);
 const counts=[['issued','simulated','outlook_failed'],['outlook_queued','flow_exported'],['outlook_claimed','outlook_review','flow_review'],['outlook_submitted','flow_submitted','manual_sent']].map(states=>valid.filter(r=>states.includes(r.status)).length);
 return '<div class="cert-stats">'+[[counts[0],'جاهز أو يحتاج إعادة محاولة','Ready / retryable'],[counts[1],'حزمة جاهزة (لم يثبت الإرسال)','Prepared, not confirmed sent'],[counts[2],'يحتاج تحقق','Needs review'],[counts[3],'تم التسليم لخدمة البريد / موثق','Submitted / recorded']].map(([n,a,b])=>'<div class="card"><b>'+n+'</b><span>'+txt(a,b)+'</span></div>').join('')+'</div><p class="tiny">'+txt('الإرسال لا يبدأ بمجرد تحميل ملف. يلزم تشغيل التطبيق أو التدفق. لا يعني التسليم لخدمة البريد تأكيد الاستلام.','Downloading a file does not send email. Run the app or flow. Submitted is not proof of inbox delivery.')+' '+txt('الربط المباشر Microsoft Graph غير مفعّل: مطلوب تصريح الجامعة.','Direct Microsoft Graph: unavailable until university authorization.')+'</p>';
}


// Manual entry uses the same eligibility review and issuance path as spreadsheets.
let certManualRows=[];
function certManualEntry(){
 if(C.busy)return;
 certManualRows=C.manualEntry?C.raw.slice(1).map(r=>[...r]):[['','']];
 certManualDialog();
}
function certManualDialog(){
 modal('<h3>'+txt('إدخال أسماء المستحقين يدويًا','Manual eligible participant entry')+'</h3><p>'+txt('أضيفي اسمًا واحدًا أو عدة أسماء وبريدهم. سيتم اعتماد القائمة دون نسبة حضور بعد تأكيدك.','Add one or several names and emails. Eligibility uses the confirmed list without a percentage.')+'</p><div class="cert-scroll">'+certManualRows.map((r,i)=>'<div class="grid2"><label>'+txt('الاسم','Name')+'<input value="'+esc(r[0])+'" oninput="certManualRows['+i+'][0]=this.value"></label><label>'+txt('البريد','Email')+'<input type="email" value="'+esc(r[1])+'" oninput="certManualRows['+i+'][1]=this.value"></label><button class="small-btn" onclick="certManualRows.splice('+i+',1);certManualDialog()">'+txt('حذف السطر','Remove row')+'</button></div>').join('')+'</div><div class="controls"><button class="small-btn" onclick="certManualRows.push([\'\',\'\']);certManualDialog()">'+txt('إضافة اسم','Add participant')+'</button><button class="btn" onclick="certManualUse()">'+txt('مراجعة القائمة','Review list')+'</button></div>');
}
function certManualUse(){
 const rows=certManualRows.filter(r=>r.some(x=>x.trim()));
 if(!rows.length||rows.some(r=>!r[0].trim())){alert(ct('أدخلي الأسماء أولًا','Enter participant names first'));return;}
 certClearAttendance();C.manualEntry=true;C.raw=[['Name','Email'],...rows];C.mapping=[0,1,-1];C.rows=certEvaluate();C.importStatus={kind:'success',name:ct('إدخال يدوي','Manual entry')};closeModal();certRender();
}
// Signing images are encrypted in the browser with AES-GCM and a password-derived key.
// Only the authenticated administrator can retrieve ciphertext. No image or password is put in storage or source.
const S={files:[],images:null,positions:{signature:{x:.24,y:.82,w:.18},stamp:{x:.75,y:.82,w:.14}},field:'signature',index:0,title:'',date:'',hours:3,batchId:null,rev:0};
function certSignClear(){S.images=null;S.files=[];S.batchId=null;S.index=0;S.rev++;}
function certSigningHtml(){
 if(!isLeader())return '';
 const t=(a,b)=>txt(a,b);
 return '<div class="cert-grid"><section class="card"><h3>'+t('التوقيع والختم المحفوظان','Saved signature and stamp')+'</h3><p>'+t('صورا PNG أو JPG مشفرتان بكلمة مرور مستقلة. لا يمكن استعادتها عند نسيانها.','PNG or JPG images encrypted with a separate password. A forgotten password cannot be recovered.')+'</p><label>'+t('صورة التوقيع','Signature image')+'<input id="sign-image" type="file" accept="image/png,image/jpeg"></label><label>'+t('صورة الختم','Stamp image')+'<input id="stamp-image" type="file" accept="image/png,image/jpeg"></label><label>'+t('كلمة مرور التوقيع (12 حرفًا على الأقل)','Signing password (at least 12 characters)')+'<input id="sign-password" type="password" autocomplete="off"></label><div class="controls"><button class="small-btn" onclick="certVault(true)">'+t('حفظ مشفر / استبدال','Encrypt & save / replace')+'</button><button class="small-btn" onclick="certVault(false)">'+t('فتح المحفوظ','Unlock saved images')+'</button><button class="small-btn" onclick="S.images=null;certSignPreview();certSignStatus()">'+t('قفل','Lock')+'</button></div><p id="sign-lock">'+(S.images?t('مفتوح لهذه الجلسة','Unlocked for this session'):t('مقفل','Locked'))+'</p><hr><label>'+t('عنوان الدورة أو وصف الشهادات','Course title or certificate description')+'<input value="'+esc(S.title)+'" oninput="S.title=this.value"></label><label>'+t('تاريخ الدورة','Course date')+'<input value="'+esc(S.date||todayIso())+'" oninput="S.date=this.value"></label><label>'+t('الساعات','Hours')+'<input type="number" min=".01" step=".01" value="'+S.hours+'" oninput="S.hours=Number(this.value)"></label><label>'+t('رفع PDF (صفحة واحدة لكل شهادة، حتى 600 كيلوبايت للملف)','Upload PDFs (one page per certificate, up to 600 KB each)')+'<input type="file" accept=".pdf,application/pdf" multiple onchange="certSignFiles(this.files)"></label><div id="sign-list">'+certSignList()+'</div><button class="btn" onclick="certSignCommit()">'+t('اعتماد التوقيع والختم والأرشفة','Confirm sign, stamp & archive')+'</button></section><section class="card"><h3>'+t('المعاينة والموضع','Preview & placement')+'</h3><p>'+t('اختاري الشهادة لمراجعتها، ثم حددي موضع الصورة وحجمها. يطبق الموضع النسبي على جميع الملفات.','Review each certificate, then position and size each image. Relative placement applies to all files.')+'</p><label>'+t('العنصر','Element')+'<select onchange="S.field=this.value;document.getElementById(\'sign-size\').value=S.positions[S.field].w;certSignPreview()"><option value="signature" '+(S.field==='signature'?'selected':'')+'>'+t('التوقيع','Signature')+'</option><option value="stamp" '+(S.field==='stamp'?'selected':'')+'>'+t('الختم','Stamp')+'</option></select></label><label>'+t('الحجم','Size')+'<input id="sign-size" type="range" min=".03" max=".5" step=".01" value="'+S.positions[S.field].w+'" oninput="S.positions[S.field].w=Number(this.value);certSignPreview()"></label><div class="cert-canvas"><canvas id="sign-canvas" width="1000" height="700" style="width:100%;touch-action:none" onclick="certSignMove(event,this)"></canvas></div></section></div>';
}
function certSignStatus(){const e=$('#sign-lock');if(e)e.textContent=S.images?ct('مفتوح لهذه الجلسة','Unlocked for this session'):ct('مقفل','Locked');}
async function certSignImage(f){if(!f||!['image/png','image/jpeg'].includes(f.type)||f.size>5000000)throw Error(ct('اختاري صورة PNG أو JPG','Choose a PNG or JPG image'));const im=await createImageBitmap(f),c=document.createElement('canvas'),scale=Math.min(1,450/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close();return c.toDataURL('image/png');}
async function certVaultKey(password,salt){if(password.length<12)throw Error(ct('كلمة المرور 12 حرفًا على الأقل','Use at least 12 characters'));const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function certVault(save){
 if(!isLeader()||C.busy)return;const input=$('#sign-password'),password=input.value;input.value='';C.busy=true;
 try{if(save){if(!confirm(ct('حفظ أو استبدال التوقيع والختم المحفوظين؟ احفظي كلمة المرور في مكان آمن.','Save or replace the stored images? Keep the password somewhere safe.')))return;const images={signature:await certSignImage($('#sign-image').files[0]),stamp:await certSignImage($('#stamp-image').files[0])};const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await certVaultKey(password,salt);const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(images))));if(cipher.length>630000)throw Error(ct('الصور كبيرة؛ استخدمي صورًا أصغر','Images too large; use smaller images'));await api(certBase+'/signing-vault','POST',{version:1,salt:encode64(salt),iv:encode64(iv),ciphertext:encode64(cipher)});S.images=images;$('#sign-image').value='';$('#stamp-image').value='';}
 else{const payload=await api(certBase+'/signing-vault');if(!payload)throw Error(ct('لا يوجد توقيع وختم محفوظان','No saved signature and stamp'));const key=await certVaultKey(password,decode64(payload.salt));const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode64(payload.iv)},key,decode64(payload.ciphertext));const obj=JSON.parse(new TextDecoder().decode(bytes));if(!['signature','stamp'].every(k=>typeof obj[k]==='string'&&obj[k].startsWith('data:image/png;base64,')))throw Error('Invalid signing images');S.images=obj;}
 certSignStatus();await certSignPreview();
 }catch(e){S.images=null;certSignStatus();alert(e.message);}finally{C.busy=false;}
}
function certSignList(){return S.files.map((r,i)=>'<div class="entry"><button class="small-btn" onclick="S.index='+i+';certSignPreview()">'+txt('معاينة','Preview')+' · '+esc(r.file.name)+'</button><label>'+txt('اسم المستحق (كما في PDF)','Recipient name (as on PDF)')+'<input value="'+esc(r.name)+'" oninput="S.files['+i+'].name=this.value"></label><label>'+txt('البريد للإرسال','Email for delivery')+'<input type="email" value="'+esc(r.email)+'" oninput="S.files['+i+'].email=this.value"></label></div>').join('');}
async function certSignFiles(files){if(!isLeader()||C.busy)return;if(S.batchId){alert(ct('أكملي الدفعة الحالية أولًا','Finish the current batch first'));return;}try{if(files.length>500)throw Error('Maximum 500 PDFs per signing batch');const next=Array.from(files).map(file=>{if(!/\.pdf$/i.test(file.name)||file.size>600000)throw Error(ct('ملف غير صالح أو أكبر من 600 كيلوبايت: ','Invalid or oversized PDF: ')+file.name);return {file,name:'',email:''};});C.busy=true;for(const r of next){const c=await certSignCanvas(r.file,false);r.ratio=c.width/c.height;}if(next.some(r=>Math.abs(r.ratio-next[0].ratio)>.03))throw Error(ct('اختاري شهادات متشابهة في الاتجاه والأبعاد','Choose certificates with matching orientation and dimensions'));S.files=next;S.index=0;$('#sign-list').innerHTML=certSignList();await certSignPreview();}catch(e){alert(e.message);}finally{C.busy=false;}}
function certSignLoadImage(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src;});}
async function certSignCanvas(file,overlay=true){
 const pdf=await import(certAssetBase+'pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=certAssetBase+'pdf.worker.min.mjs';const doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;
 try{if(doc.numPages!==1)throw Error(ct('يجب أن تكون كل شهادة صفحة واحدة','Each certificate must be a single page'));const page=await doc.getPage(1),v0=page.getViewport({scale:1}),v=page.getViewport({scale:Math.min(3,2000/Math.max(v0.width,v0.height))}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);const x=c.getContext('2d');await page.render({canvasContext:x,viewport:v}).promise;
 if(overlay&&S.images)for(const field of ['signature','stamp']){const img=await certSignLoadImage(S.images[field]),p=S.positions[field],w=c.width*p.w,h=w*img.height/img.width; x.drawImage(img,Math.max(0,Math.min(c.width-w,p.x*c.width-w/2)),Math.max(0,Math.min(c.height-h,p.y*c.height-h/2)),w,h);}
 return c;}finally{await doc.destroy();}
}
async function certSignPreview(){const c=$('#sign-canvas'),r=S.files[S.index],rev=++S.rev;if(!c)return;if(!r){c.getContext('2d').clearRect(0,0,c.width,c.height);return;}try{const tmp=await certSignCanvas(r.file);if(rev!==S.rev||!c.isConnected)return;c.width=tmp.width;c.height=tmp.height;c.getContext('2d').drawImage(tmp,0,0);}catch(e){alert(e.message);}}
function certSignMove(e,c){if(C.busy||S.batchId)return;const b=c.getBoundingClientRect(),p=S.positions[S.field];p.x=Math.max(0,Math.min(1,(e.clientX-b.left)/b.width));p.y=Math.max(0,Math.min(1,(e.clientY-b.top)/b.height));certSignPreview();}
async function certSignCommit(){
 if(C.busy||!isLeader())return;if(!S.images||!S.files.length||!S.title.trim()||!(S.hours>0)||S.files.some(r=>!r.name.trim())){alert(ct('أكملي البيانات وأسماء المستحقين وافتحي التوقيع والختم','Complete details and recipients; unlock signature and stamp'));return;}
 if(!confirm(ct('تأكيد اعتماد '+S.files.length+' شهادة؟ راجعي جميع الملفات والمواضع. لن ترسل الرسائل قبل اختيار الإرسال.','Confirm signing '+S.files.length+' certificates? Review all files and placement. Emails are not sent yet.')))return;
 C.busy=true;document.querySelectorAll('.cert-wrap input,.cert-wrap select,.cert-wrap button').forEach(e=>e.disabled=true);try{const out=[];for(const r of S.files){const c=await certSignCanvas(r.file);out.push(encode64(jpegPdf(decode64(certJpeg(c,750000)),c.width,c.height,'')));}
 if(!S.batchId){const b=await api(certBase+'/signing-batches','POST',{title:S.title,course_date:S.date||todayIso(),hours:S.hours,rows:S.files.map(({name,email})=>({name,email}))});S.batchId=b.id;}
 const {rows}=await api(certBase+'/batches/'+S.batchId);if(rows.length!==S.files.length||rows.some((r,i)=>r.name!==S.files[i].name.trim()||r.email!==S.files[i].email.trim()))throw Error(ct('تغيرت بيانات الدفعة؛ احذفي المسودة من الأرشيف وابدئي مجددًا.','Batch data changed; delete the draft from the archive and start again.'));
 for(let i=0;i<rows.length;i++){const r=rows[i];if(r.status!=='pending')continue;$('#cert-message').textContent=ct('توقيع وأرشفة ','Signing & archiving ')+(i+1)+' / '+rows.length;const path=certBase+'/rows/'+r.id;await api(path+'/original','POST',{data:encode64(new Uint8Array(await S.files[i].file.arrayBuffer()))});await api(path+'/file','POST',{data:out[i]});}
 await api(certBase+'/batches/'+S.batchId+'/approve','POST',{});const id=S.batchId;certSignClear();await certLoad();await certDetail(id);
 }catch(e){alert(e.message); }finally{C.busy=false;if(view==='certificates')certRender();}
}
