using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Student Training Certificate Sender")]
[assembly: System.Reflection.AssemblyVersion("1.0.2.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.2.0")]
namespace CertificateSender {
 public class Participant { public string id {get;set;} public string name {get;set;} public string email {get;set;} public string filename {get;set;} }
 public class Manifest { public string package_id {get;set;} public string token {get;set;} public string sender {get;set;} public string title {get;set;} public string expires_at {get;set;} public Participant[] rows {get;set;} }
 public class Result { public string id {get;set;} public string status {get;set;} public string diagnostic {get;set;} }
 public class Receipt { public string package_id {get;set;} public List<Result> results {get;set;} public string generated_at {get;set;} }
 public class Batch : IDisposable {
  public Manifest Data; public string Pathname; public string WorkDir; public Dictionary<string,string> Files = new Dictionary<string,string>();
  public static readonly JavaScriptSerializer Json = new JavaScriptSerializer {MaxJsonLength=2000000};
  public static bool Id(string s) {return s!=null&&Regex.IsMatch(s,@"\A[a-f0-9]{32}\z");}
  static bool Email(string s) {return s!=null&&s.Length<=254&&Regex.IsMatch(s,@"\A[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+\z");}
  static bool SafeName(string s) {return !String.IsNullOrEmpty(s)&&s.Length<=160&&s.IndexOfAny(Path.GetInvalidFileNameChars())<0&&s.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)&&s==Path.GetFileName(s)&&!Regex.IsMatch(s,@"\A(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)",RegexOptions.IgnoreCase);}
  public static string Digest(string path) {using(var sha=SHA256.Create())using(var fs=File.OpenRead(path))return BitConverter.ToString(sha.ComputeHash(fs)).Replace("-","").ToLowerInvariant();}
  static byte[] Read(ZipArchiveEntry entry, int maximum) {
   if(entry==null||entry.Length<1||entry.Length>maximum)throw new InvalidDataException("A batch entry is missing or too large.");
   using(var input=entry.Open())using(var output=new MemoryStream()) {byte[] buf=new byte[16384]; int n; while((n=input.Read(buf,0,buf.Length))>0){if(output.Length+n>maximum)throw new InvalidDataException("Batch entry exceeds the permitted size.");output.Write(buf,0,n);}return output.ToArray();}
  }
  public static Batch Open(string path) {
   var b=new Batch {Pathname=System.IO.Path.GetFullPath(path)};
   try {
    if(new FileInfo(path).Length>350L*1024*1024)throw new InvalidDataException("Batch is too large.");
    using(var z=ZipFile.OpenRead(path)) {
     if(z.Entries.Count>510)throw new InvalidDataException("Too many files in the batch.");
     var index=new Dictionary<string,ZipArchiveEntry>(StringComparer.Ordinal);
     foreach(var e in z.Entries){if(index.ContainsKey(e.FullName))throw new InvalidDataException("Duplicate entry.");index.Add(e.FullName,e);}
     ZipArchiveEntry m; if(!index.TryGetValue("manifest.json",out m))throw new InvalidDataException("No batch manifest.");
     b.Data=Json.Deserialize<Manifest>(Encoding.UTF8.GetString(Read(m,2000000)).TrimStart('\uFEFF'));
     DateTimeOffset expiry;
     if(b.Data==null||!Id(b.Data.package_id)||!Regex.IsMatch(b.Data.token??"",@"\A[a-f0-9]{64}\z")||!Email(b.Data.sender)||String.IsNullOrWhiteSpace(b.Data.title)||b.Data.title.Length>200||!DateTimeOffset.TryParse(b.Data.expires_at,out expiry)||expiry<=DateTimeOffset.UtcNow||b.Data.rows==null||b.Data.rows.Length<1||b.Data.rows.Length>500)
      throw new InvalidDataException("Invalid or expired batch. Cancel unclaimed packages in the platform and download a new one.");
     b.WorkDir=Path.Combine(Path.GetTempPath(),"TrainingCertificates-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(b.WorkDir);
     var seen=new HashSet<string>();
     foreach(var r in b.Data.rows) {
      if(r==null||!Id(r.id)||!seen.Add(r.id)||!Email(r.email)||!SafeName(r.filename)||String.IsNullOrWhiteSpace(r.name)||r.name.Length>200)throw new InvalidDataException("Invalid recipient or attachment.");
      ZipArchiveEntry e;if(!index.TryGetValue("pdf/"+r.id+"/"+r.filename,out e))throw new InvalidDataException("A certificate PDF is missing.");
      var bytes=Read(e,850000);if(bytes.Length<5||Encoding.ASCII.GetString(bytes,0,5)!="%PDF-")throw new InvalidDataException("Invalid PDF.");
      var folder=Path.Combine(b.WorkDir,r.id);Directory.CreateDirectory(folder);var dest=Path.Combine(folder,r.filename);File.WriteAllBytes(dest,bytes);b.Files.Add(r.id,dest);
     }
    }
    return b;
   }catch {b.Dispose();throw;}
  }
  public void Dispose(){if(WorkDir!=null)try{Directory.Delete(WorkDir,true);}catch{}}
 }
 // Explicit IDispatch property access avoids C# dynamic binder failures on Outlook COM objects.
 public static class OutlookDispatch {
  const BindingFlags Common=BindingFlags.Public|BindingFlags.Instance|BindingFlags.OptionalParamBinding;
  public static object Get(object target,string name,params object[] args){
   if(target==null)throw new InvalidOperationException("Outlook returned no object for "+name+".");
   return target.GetType().InvokeMember(name,Common|BindingFlags.GetProperty,null,target,args);
  }
  public static object Call(object target,string name,params object[] args){
   if(target==null)throw new InvalidOperationException("Outlook returned no object for "+name+".");
   return target.GetType().InvokeMember(name,Common|BindingFlags.InvokeMethod,null,target,args);
  }
  public static void Set(object target,string name,object value){
   target.GetType().InvokeMember(name,Common|BindingFlags.SetProperty,null,target,new[]{value});
  }
  public static void AssignAccount(object mail,object account){
   // COM SetProperty supports both PROPERTYPUT and PROPERTYPUTREF.
   Set(mail,"SendUsingAccount",account);
  }
  public static Exception Root(Exception error){
   while(error is TargetInvocationException && error.InnerException!=null)error=error.InnerException;
   return error;
  }
  public static string Diagnostic(string stage,Exception error){
   var e=Root(error);return stage+" | "+e.GetType().Name+" | 0x"+e.HResult.ToString("X8");
  }
  public static void VerifyAccount(object mail,string sender){
   object selected=Get(mail,"SendUsingAccount");
   if(selected==null||!String.Equals(Convert.ToString(Get(selected,"SmtpAddress")),sender,StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("The selected sender account could not be verified.");
  }
 }
 public class SenderForm : Form {
  readonly Label intro=new Label(), summary=new Label(), message=new Label();
  readonly ListView rows=new ListView(); readonly Button open=new Button(), send=new Button(), receipt=new Button();
  readonly ProgressBar progress=new ProgressBar(); Batch batch; bool running;
  Receipt results; string receiptPath;
  static readonly HttpClient http=new HttpClient(new HttpClientHandler {AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(30)};
  static readonly string Endpoint="https://student-training-team-maha.student-training.workers.dev/api/certificates/outlook-helper";
  readonly Color teal=Color.FromArgb(22,91,85);
  public SenderForm(string initial) {
   Text="Certificate Sender v1.0.2 | وحدة الدعم والتدريب الطلابي"; Size=new Size(1120,570); MinimumSize=new Size(660,480); StartPosition=FormStartPosition.CenterScreen; BackColor=Color.White; Font=new Font("Segoe UI",10);
   var layout=new TableLayoutPanel {Dock=DockStyle.Fill,Padding=new Padding(22),ColumnCount=1,RowCount=7};Controls.Add(layout);
   layout.RowStyles.Add(new RowStyle(SizeType.Absolute,42));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,60));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,44));layout.RowStyles.Add(new RowStyle(SizeType.Percent,100));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,28));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,64));layout.RowStyles.Add(new RowStyle(SizeType.Absolute,52));
   intro.Text="Certificate Sender  |  إرسال الشهادات";intro.Font=new Font("Segoe UI",17,FontStyle.Bold);intro.ForeColor=teal;intro.Dock=DockStyle.Fill;layout.Controls.Add(intro);
   summary.Text="Open a batch downloaded from the platform. Review the sender and recipients before sending.\nافتحي دفعة الشهادات من المنصة ثم راجعي المستلمين قبل الإرسال.";summary.Dock=DockStyle.Fill;layout.Controls.Add(summary);
   open.Text="Open sending batch / فتح الدفعة";open.AutoSize=true;open.Padding=new Padding(8,3,8,3);open.Click+=delegate{Choose();};layout.Controls.Add(open);
   rows.Dock=DockStyle.Fill;rows.View=View.Details;rows.FullRowSelect=true;rows.GridLines=true;rows.ShowItemToolTips=true;rows.Columns.Add("Participant / المتدرب",230);rows.Columns.Add("Email",270);rows.Columns.Add("Status / الحالة",180);rows.Columns.Add("Diagnostic / سبب الخطأ",370);layout.Controls.Add(rows);
   progress.Dock=DockStyle.Fill;layout.Controls.Add(progress);message.Dock=DockStyle.Fill;message.Text="No batch loaded.";layout.Controls.Add(message);
   var buttons=new FlowLayoutPanel {Dock=DockStyle.Fill};send.Text="Confirm and send / تأكيد الإرسال";send.BackColor=teal;send.ForeColor=Color.White;send.FlatStyle=FlatStyle.Flat;send.AutoSize=true;send.Enabled=false;send.Padding=new Padding(10,5,10,5);send.Click+=async delegate{await SendBatch();};buttons.Controls.Add(send);
   receipt.Text="Save receipt / حفظ النتيجة";receipt.AutoSize=true;receipt.Enabled=false;receipt.Click+=delegate{SaveCopy();};buttons.Controls.Add(receipt);layout.Controls.Add(buttons);
   AllowDrop=true;DragEnter+=delegate(object s,DragEventArgs e){if(!running&&e.Data.GetDataPresent(DataFormats.FileDrop))e.Effect=DragDropEffects.Copy;};DragDrop+=delegate(object s,DragEventArgs e){var paths=(string[])e.Data.GetData(DataFormats.FileDrop);if(paths.Length==1)LoadBatch(paths[0]);};
   FormClosing+=delegate(object s,FormClosingEventArgs e){if(running){e.Cancel=true;message.Text="Please wait for the current operation to finish.";}else if(batch!=null)batch.Dispose();};
   Shown+=delegate{if(!String.IsNullOrWhiteSpace(initial))LoadBatch(initial);else Choose();};
  }
  void Choose(){if(running)return;using(var dialog=new OpenFileDialog{Title="Choose certificate sending batch",Filter="Certificate batch (*.certbatch;*.zip)|*.certbatch;*.zip",InitialDirectory=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads")})if(dialog.ShowDialog(this)==DialogResult.OK)LoadBatch(dialog.FileName);}
  void LoadBatch(string path){
   if(running)return;
   try {
    var candidate=Batch.Open(path);
    var rp=Path.Combine(Path.GetDirectoryName(path),Path.GetFileNameWithoutExtension(path)+".receipt.json");
    Receipt previous=new Receipt{package_id=candidate.Data.package_id,results=new List<Result>()};
    try{
     if(File.Exists(rp)){previous=Batch.Json.Deserialize<Receipt>(File.ReadAllText(rp));if(previous==null||previous.package_id!=candidate.Data.package_id||previous.results==null||previous.results.Any(r=>r==null||!candidate.Files.ContainsKey(r.id)||!new[]{"submitted","failed","review"}.Contains(r.status))||previous.results.Select(r=>r.id).Distinct().Count()!=previous.results.Count)throw new InvalidDataException("Receipt does not match the batch.");}
    }catch{candidate.Dispose();throw;}
    if(batch!=null)batch.Dispose();batch=candidate;results=previous;receiptPath=rp;
    rows.Items.Clear();foreach(var r in batch.Data.rows){var existing=results.results.FirstOrDefault(x=>x.id==r.id);rows.Items.Add(new ListViewItem(new[]{r.name,r.email,existing==null?"Ready":existing.status,existing==null?"":existing.diagnostic??""}));}
    summary.Text="From: "+batch.Data.sender+"\nCourse: "+batch.Data.title;
    progress.Maximum=batch.Data.rows.Length;progress.Value=results.results.Count;
    message.Text=batch.Data.rows.Length+" certificates. Confirm only after reviewing the list.";
    send.Enabled=results.results.Count<batch.Data.rows.Length;receipt.Enabled=results.results.Count>0;
   }catch(Exception ex){MessageBox.Show(this,ex.Message,"Cannot open batch",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
  }
  void Save(){results.generated_at=DateTime.UtcNow.ToString("o");var tmp=receiptPath+".tmp";File.WriteAllText(tmp,Batch.Json.Serialize(results),new UTF8Encoding(false));if(File.Exists(receiptPath))File.Replace(tmp,receiptPath,null);else File.Move(tmp,receiptPath);}
  void SaveCopy(){if(results==null)return;using(var d=new SaveFileDialog{Filter="JSON receipt (*.json)|*.json",FileName="sending-receipt.json"})if(d.ShowDialog(this)==DialogResult.OK)try{File.WriteAllText(d.FileName,Batch.Json.Serialize(results),new UTF8Encoding(false));}catch(Exception ex){MessageBox.Show(this,ex.Message);}}
  async Task<Dictionary<string,object>> Call(string action,string id,string status=null,string hash=null){
   var input=new Dictionary<string,string>{{"action",action},{"package_id",batch.Data.package_id},{"token",batch.Data.token},{"row_id",id}};
   if(status!=null)input["status"]=status;if(hash!=null){input["sha256"]=hash;input["sender"]=batch.Data.sender;}
   using(var content=new StringContent(Batch.Json.Serialize(input),Encoding.UTF8,"application/json"))
   using(var response=await http.PostAsync(Endpoint,content)){
    if(!response.IsSuccessStatusCode)throw new IOException("Server rejected the "+action+" ("+(int)response.StatusCode+").");
    return Batch.Json.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
   }
  }
  static string Field(Dictionary<string,object> d,string k){object v;return d.TryGetValue(k,out v)?Convert.ToString(v):"";}
  async Task SendBatch(){
   if(running||batch==null)return;
   if(MessageBox.Show(this,"Send "+batch.Data.rows.Length+" individual certificate messages from "+batch.Data.sender+"? Already processed messages will not be sent again.","Confirm sending",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
   running=true;send.Enabled=false;open.Enabled=false;receipt.Enabled=false;
   int skipped=0,syncErrors=0;
   try {
    // Verify a receipt can be saved before requesting any one-use server claim.
    Save();
    var type=Type.GetTypeFromProgID("Outlook.Application");
    if(type==null)throw new InvalidOperationException("Classic Outlook is not installed. Open the desktop Classic Outlook application.");
    object outlook=Activator.CreateInstance(type),account=null;int found=0;
    object accounts=OutlookDispatch.Get(OutlookDispatch.Get(outlook,"Session"),"Accounts");
    int count=Convert.ToInt32(OutlookDispatch.Get(accounts,"Count"));
    for(int n=1;n<=count;n++){
     object a=OutlookDispatch.Call(accounts,"Item",n);
     if(String.Equals(Convert.ToString(OutlookDispatch.Get(a,"SmtpAddress")),batch.Data.sender,StringComparison.OrdinalIgnoreCase)){account=a;found++;}
    }
    if(found!=1)throw new InvalidOperationException("The exact sender account was not found in Classic Outlook. Sign in with the training unit account.");
    // Preflight with an unsaved message: no recipient, no attachments, no Send.
    // If account verification fails, stop before consuming any server claims.
    if(results.results.Count<batch.Data.rows.Length){
     string preflight="Create Outlook message";
     try{
      object probe=OutlookDispatch.Call(outlook,"CreateItem",0);
      preflight="Assign sender account";OutlookDispatch.AssignAccount(probe,account);
      preflight="Verify selected sender";OutlookDispatch.VerifyAccount(probe,batch.Data.sender);
     }catch(Exception ex){throw new InvalidOperationException(OutlookDispatch.Diagnostic(preflight,ex)+" (no new messages submitted).");}
    }
    foreach(var prior in results.results){try{await Call("report",prior.id,prior.status);}catch{syncErrors++;}}
    for(int i=0;i<batch.Data.rows.Length;i++){
     var r=batch.Data.rows[i];if(results.results.Any(x=>x.id==r.id))continue;
     message.Text="Processing "+(i+1)+" of "+batch.Data.rows.Length;rows.Items[i].SubItems[2].Text="Checking";
     await Task.Yield();
     Dictionary<string,object> auth;
     try{auth=await Call("claim",r.id,null,Batch.Digest(batch.Files[r.id]));}
     catch{skipped++;rows.Items[i].SubItems[2].Text="Not authorised / check platform";continue;}
     string status="failed";bool attempted=false;string stage="Verify approved data",diagnostic="";
     try{
      if(Field(auth,"filename")!=r.filename||Field(auth,"email")!=r.email||Field(auth,"name")!=r.name||Field(auth,"sender")!=batch.Data.sender||Field(auth,"title")!=batch.Data.title)throw new InvalidDataException("Batch data changed.");
      stage="Create Outlook message";object mail=OutlookDispatch.Call(outlook,"CreateItem",0);
      stage="Assign sender account";OutlookDispatch.AssignAccount(mail,account);
      stage="Verify selected sender";OutlookDispatch.VerifyAccount(mail,batch.Data.sender);
      stage="Resolve recipient";object recipients=OutlookDispatch.Get(mail,"Recipients");
      OutlookDispatch.Call(recipients,"Add",r.email);if(!Convert.ToBoolean(OutlookDispatch.Call(recipients,"ResolveAll")))throw new InvalidOperationException("Recipient could not be resolved.");
      stage="Set message subject and body";OutlookDispatch.Set(mail,"Subject","شهادة حضور دورة / Training attendance certificate - "+Regex.Replace(batch.Data.title,@"[\r\n]"," "));
      OutlookDispatch.Set(mail,"Body","عزيزي/عزيزتي "+r.name+"،\r\nمرفق شهادة حضور دورة "+batch.Data.title+".\r\nوحدة الدعم والتدريب الطلابي\r\n\r\nDear "+r.name+",\r\nPlease find attached your attendance certificate for "+batch.Data.title+".\r\nStudent Training and Support Unit");
      stage="Attach issued PDF";OutlookDispatch.Call(OutlookDispatch.Get(mail,"Attachments"),"Add",batch.Files[r.id],1,Type.Missing,Type.Missing);
      stage="Recheck selected sender";OutlookDispatch.VerifyAccount(mail,batch.Data.sender);
      stage="Submit message to Outlook";attempted=true;OutlookDispatch.Call(mail,"Send");status="submitted";
     }catch(Exception ex){if(attempted)status="review";diagnostic=OutlookDispatch.Diagnostic(stage,ex);}
     results.results.Add(new Result{id=r.id,status=status,diagnostic=diagnostic});rows.Items[i].SubItems[2].Text=status;rows.Items[i].SubItems[3].Text=diagnostic;rows.Items[i].ToolTipText=diagnostic;progress.Value=results.results.Count;
     Save(); // If interrupted here, the server claim prevents an automatic resend.
     try{await Call("report",r.id,status);}catch{syncErrors++;}
    }
    message.Text="Submitted: "+results.results.Count(r=>r.status=="submitted")+" | failed: "+results.results.Count(r=>r.status=="failed")+" | review: "+results.results.Count(r=>r.status=="review")+" | not authorised: "+skipped+".  Check Outlook Sent Items.";
    if(syncErrors>0)message.Text+=" Some results need receipt import in the platform.";
    if(results.results.Any(r=>!String.IsNullOrEmpty(r.diagnostic)))message.Text+=" See Diagnostic column (or save receipt) for exact failure stage and code.";
    MessageBox.Show(this,message.Text,"Batch completed",MessageBoxButtons.OK,MessageBoxIcon.Information);
   }catch(Exception ex){message.Text="Stopped. "+ex.Message+" Check Outlook and the platform before retrying.";MessageBox.Show(this,message.Text,"Sending stopped",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
   finally{running=false;open.Enabled=true;send.Enabled=results!=null&&batch!=null&&results.results.Count<batch.Data.rows.Length;receipt.Enabled=results!=null&&results.results.Count>0;}
  }
 }
 public class FakeSenderAccount { public string SmtpAddress {get;set;} }
 public class FakeOutlookMail { public FakeSenderAccount SendUsingAccount {get;set;} public bool ResolveAll(){return true;} }
 static class Program {
  [STAThread] static int Main(string[] args) {
   if(args.Length==1&&args[0]=="--self-test")return SelfTest();
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new SenderForm(args.Length>0?args[0]:null));return 0;
  }
  static int SelfTest(){
   string root=Path.Combine(Path.GetTempPath(),"cert-sender-test-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);
   try{
    var probe=new FakeOutlookMail();
    OutlookDispatch.AssignAccount(probe,new FakeSenderAccount{SmtpAddress="unit@example.invalid"});
    OutlookDispatch.VerifyAccount(probe,"UNIT@example.invalid");
    if(!Convert.ToBoolean(OutlookDispatch.Call(probe,"ResolveAll")))return 4;
    try{OutlookDispatch.VerifyAccount(probe,"other@example.invalid");return 5;}catch(InvalidOperationException){}
    var m=new Manifest{package_id=new string('a',32),token=new string('b',64),sender="unit@example.invalid",title="Test",expires_at=DateTime.UtcNow.AddHours(1).ToString("o"),rows=new[]{new Participant{id=new string('c',32),name="Test",email="test@example.invalid",filename="شهادة.pdf"}}};
    string file=Path.Combine(root,"test.certbatch");
    using(var z=ZipFile.Open(file,ZipArchiveMode.Create)){
     using(var w=new StreamWriter(z.CreateEntry("manifest.json").Open()))w.Write(Batch.Json.Serialize(m));
     using(var w=new StreamWriter(z.CreateEntry("pdf/"+m.rows[0].id+"/"+m.rows[0].filename).Open()))w.Write("%PDF-1.4 test");
    }
    using(var b=Batch.Open(file)){if(b.Data.rows.Length!=1||Batch.Digest(b.Files[m.rows[0].id]).Length!=64)return 1;}
    m.rows[0].filename="../escape.pdf";
    string bad=Path.Combine(root,"bad.certbatch");using(var z=ZipFile.Open(bad,ZipArchiveMode.Create)){using(var w=new StreamWriter(z.CreateEntry("manifest.json").Open()))w.Write(Batch.Json.Serialize(m));}
    try{using(var b=Batch.Open(bad)){}return 2;}catch(InvalidDataException){}
    return 0;
   }catch{return 3;}finally{try{Directory.Delete(root,true);}catch{}}
  }
 }
}
