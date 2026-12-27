// Small standards-based file helpers; no remote service receives attendance or PDFs.
const CF=new TextEncoder(), CD=new TextDecoder();
const bytes=s=>CF.encode(s), concat=parts=>{let result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0)),i=0;for(const p of parts){result.set(p,i);i+=p.length;}return result;};
function crc32(a){let n=0xffffffff;for(const x of a){n^=x;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return(n^0xffffffff)>>>0;}
function zipFiles(files){
 const pieces=[], central=[];let offset=0;
 for(const [name,content] of files){const nm=bytes(name),data=typeof content==='string'?bytes(content):content,crc=crc32(data);
  const h=new Uint8Array(30+nm.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,2048,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,nm.length,true);h.set(nm,30);
  const ch=new Uint8Array(46+nm.length),c=new DataView(ch.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,2048,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,nm.length,true);c.setUint32(42,offset,true);ch.set(nm,46);pieces.push(h,data);central.push(ch);offset+=h.length+data.length;
 }
 const cp=concat(central),e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,cp.length,true);v.setUint32(16,offset,true);return concat([...pieces,cp,e]);
}
async function unzipFiles(buffer){
 const a=new Uint8Array(buffer),v=new DataView(buffer);let end=-1;
 for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw Error('Invalid XLSX archive');let p=v.getUint32(end+16,true),count=v.getUint16(end+10,true),total=0;const out={};
 if(count>3000)throw Error('Workbook too large');
 for(let i=0;i<count;i++){
  if(v.getUint32(p,true)!==0x02014b50)throw Error('Invalid workbook');
  const compression=v.getUint16(p+10,true),len=v.getUint32(p+20,true),size=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),el=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true),name=CD.decode(a.slice(p+46,p+46+nl));p+=46+nl+el+cl;
  if(!name.endsWith('.xml')&&!name.endsWith('.rels'))continue;
  total+=size;if(total>30_000_000)throw Error('Workbook too large');if(v.getUint32(off,true)!==0x04034b50)throw Error('Invalid ZIP entry');
  const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);let data=a.slice(start,start+len);
  if(compression===8){const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let n=0;while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>size||n>30_000_000){await reader.cancel();throw Error('Invalid ZIP size');}chunks.push(x.value);}data=concat(chunks);}
  else if(compression!==0)throw Error('Unsupported compression');
  if(data.length!==size)throw Error('Invalid ZIP size');out[name]=CD.decode(data);
 }return out;
}
const xmlDoc=s=>{const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('Invalid spreadsheet XML');return d;};
function parseCSV(s){let rows=[],row=[],value='',quoted=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(value);value='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&s[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value='';}else value+=c;}if(quoted)throw Error('Invalid CSV quotes');if(value||row.length){row.push(value);rows.push(row);}return rows;}
async function readAttendance(file){
 if(file.size>12_000_000)throw Error('Workbook exceeds 12 MB');
 if(file.name.toLowerCase().endsWith('.csv'))return parseCSV((await file.text()).replace(/^\uFEFF/,''));
 const z=await unzipFiles(await file.arrayBuffer()),book=xmlDoc(z['xl/workbook.xml']),sheet=book.getElementsByTagNameNS('*','sheet')[0];if(!sheet)throw Error('No worksheet');
 const rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');const rel=Array.from(xmlDoc(z['xl/_rels/workbook.xml.rels']).getElementsByTagNameNS('*','Relationship')).find(r=>r.getAttribute('Id')===rid);
 const target=rel?.getAttribute('Target');if(!target)throw Error('Worksheet missing');const path=target.startsWith('/')?target.slice(1):new URL(target,'https://x.invalid/xl/').pathname.slice(1);
 const ss=z['xl/sharedStrings.xml']?Array.from(xmlDoc(z['xl/sharedStrings.xml']).getElementsByTagNameNS('*','si')).map(s=>Array.from(s.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join('')):[];
 const doc=xmlDoc(z[path]);return Array.from(doc.getElementsByTagNameNS('*','row')).map(row=>{const result=[];for(const c of row.getElementsByTagNameNS('*','c')){const letters=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0]||'A';let idx=0;for(const k of letters)idx=idx*26+k.charCodeAt(0)-64;if(idx<1||idx>16384)continue;const val=c.getElementsByTagNameNS('*','v')[0]?.textContent??'',type=c.getAttribute('t');result[idx-1]=type==='s'?ss[Number(val)]??'':type==='inlineStr'?Array.from(c.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join(''):val;}return result;});
}
const xesc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
function makeXlsx(sheets){
 const h='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const types=h+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 const book=h+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+xesc(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 const relDoc=(rows)=>h+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.join('')+'</Relationships>';
 const files=[['[Content_Types].xml',types],['_rels/.rels',relDoc(['<Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/>'])],['xl/workbook.xml',book],['xl/_rels/workbook.xml.rels',relDoc(sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>'))]];
 for(let i=0;i<sheets.length;i++){const rows=sheets[i][1];const body=rows.map((r,j)=>'<row r="'+(j+1)+'">'+r.map((v,k)=>{let c='',n=k+1;while(n){n--;c=String.fromCharCode(65+n%26)+c;n=Math.floor(n/26);}return '<c r="'+c+(j+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xesc(v)+'</t></is></c>';}).join('')+'</row>').join('');files.push(['xl/worksheets/sheet'+(i+1)+'.xml',h+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>'+body+'</sheetData></worksheet>']);}
 return zipFiles(files);
}
function decode64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function encode64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
function jpegPdf(jpeg,w,h,reference){
 const pageW=842,pageH=pageW*h/w,stream=bytes('q '+pageW+' 0 0 '+pageH.toFixed(3)+' 0 0 cm /Im0 Do Q\n'),parts=[bytes('%PDF-1.4\n')],offsets=[0];let total=parts[0].length;
 const object=(pieces)=>{offsets.push(total);const data=concat([bytes((offsets.length-1)+' 0 obj\n'),...pieces,bytes('\nendobj\n')]);parts.push(data);total+=data.length;};
 object([bytes('<< /Type /Catalog /Pages 2 0 R >>')]);object([bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')]);object([bytes('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pageW+' '+pageH.toFixed(3)+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>')]);object([bytes('<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n'),jpeg,bytes('\nendstream')]);object([bytes('<< /Length '+stream.length+' >>\nstream\n'),stream,bytes('endstream')]);object([bytes('<< /Subject ('+String(reference||'').replace(/[^a-zA-Z0-9-]/g,'')+') >>')]);const xref=total;parts.push(bytes('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 6 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'));return concat(parts);
}
function downloadBytes(name,data,type='application/octet-stream'){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
