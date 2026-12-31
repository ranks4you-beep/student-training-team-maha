function isLeader(){return currentUser?.role==='admin';}
function canManage(){return ['admin','coordinator'].includes(currentUser?.role);}
function canUpdateTasks(){return ['admin','coordinator','member'].includes(currentUser?.role);}
function syncAuthShell(){
  translateAccountText();
  document.getElementById('sessionName').textContent=currentUser?.name||'';
  document.getElementById('sessionRole').textContent=currentUser?roleLabel(currentUser.role):'';
  if(typeof renderTopBar==='function'&&M.programs)renderTopBar();
}
function applyPermissions(){
  document.querySelectorAll('#content button[onclick],#modalBody button[onclick]').forEach(button=>{
    const action=button.getAttribute('onclick');
    if(/eventForm\(|removeEvent\(|taskForm\(|deleteTask\(/.test(action)&&!canManage())button.hidden=true;
    if(/userForm\(|assignPrograms\(|closeActivity\(/.test(action)&&!isLeader())button.hidden=true;
    if(button.hidden)button.classList.add('auth-forbidden');

  });
  document.querySelectorAll('#content select[onchange*="setTaskStatus"]').forEach(select=>select.disabled=!canUpdateTasks());

}
function onLanguageChanged(){syncAuthShell();applyPermissions();}
async function logout(){
  const button=document.getElementById('logoutButton');button.disabled=true;
  try{await api('/auth/logout','POST');trainingClearSession();location.replace(trainingPage('login.html'));}
  catch(error){alert(error.message);button.disabled=false;}
}

