/* Private GitHub repository storage. Token stays in memory and is never published. */
window.privateSync=(()=>{
  const owner='Fariba9919', repo='fariba-private-data', path='class-data.json';
  const endpoint=`https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
  let token='', sha=null, pending=Promise.resolve(), blocked=false;
  const mask=()=>document.getElementById('accessGate');
  const status=(message,error=false)=>{const el=document.getElementById('accessStatus');el.textContent=message;el.style.color=error?'#a02020':'#225549'};
  function encode(value){let bytes=new TextEncoder().encode(JSON.stringify(value));let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary)}
  function decode(value){const binary=atob(value.replace(/\s/g,'')),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));return JSON.parse(new TextDecoder().decode(bytes))}
  async function api(url,options={}){
    const response=await fetch(url,{...options,headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28',...options.headers},cache:'no-store'});
    if(response.status===404)return {missing:true};
    if(!response.ok)throw new Error(`GitHub returned ${response.status}`);
    return response.json();
  }
  async function read(){const file=await api(endpoint+'?t='+Date.now());return file.missing?null:file}
  function showApp(data){state={...base(),...data};render();mask().hidden=true;document.getElementById('syncBar').hidden=false;document.getElementById('syncStatus').textContent='Connected · saved in your private GitHub repository'}
  function localCopy(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null}}
  function downloadCopy(data){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='fariba-unsynced-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
  async function connect(){
    const input=document.getElementById('accessToken');token=input.value.trim();input.value='';
    if(!token){status('Paste your own token here.',true);return}
    status('Checking your account…');
    try{
      const user=await api('https://api.github.com/user');
      if(user.login?.toLowerCase()!==owner.toLowerCase())throw new Error('This token belongs to another GitHub account.');
      const repository=await api(`https://api.github.com/repos/${owner}/${repo}`);
      if(repository.missing||!repository.private)throw new Error('The private data repository is unavailable.');
      const file=await read();
      if(file){sha=file.sha;showApp(decode(file.content));return}
      const old=localCopy();
      if(old&&(old.students?.length||old.sessions?.length||old.grades?.length)){
        status('Old records found on this device. Choose “Move my old records” to keep them.');
        document.getElementById('migrationButtons').hidden=false;
      }else{
        status('No saved records yet. Choose “Start empty” to create your private file.');
        document.getElementById('migrationButtons').hidden=false;
      }
    }catch(error){token='';status(error.message||'Connection failed.',true)}
  }
  async function initialize(move){
    if(!token)return status('Connect first.',true);
    const value=move?localCopy():null;
    try{
      const current=await read();
      if(current){sha=current.sha;showApp(decode(current.content));return}
      const first=value?{...base(),...value}:base();
      const result=await api(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Initialize private class records',content:encode(first)})});
      sha=result.content.sha;showApp(first);if(move)localStorage.removeItem(KEY);
    }catch(error){status(`Could not create private records: ${error.message}`,true)}
  }
  async function write(snapshot){
    const current=await read();
    if((current?.sha||null)!==sha)throw new Error('Records changed on another device. Download your unsaved backup before refreshing.');
    const result=await api(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Update class records',content:encode(snapshot),...(sha?{sha}:{})})});
    sha=result.content.sha;
  }
  function save(snapshot){
    if(blocked)return;
    document.getElementById('syncStatus').textContent='Saving…';
    pending=pending.then(()=>write(snapshot)).then(()=>{document.getElementById('syncStatus').textContent='Saved privately'}).catch(error=>{
      blocked=true;document.getElementById('syncStatus').textContent='Save failed — download an emergency backup';
      document.getElementById('emergencyBackup').hidden=false;
      document.getElementById('emergencyBackup').onclick=()=>downloadCopy(state);
      alert(`Your latest change was NOT saved online. ${error.message}`);
    });
  }
  function start(){document.getElementById('connectButton').onclick=connect;document.getElementById('moveButton').onclick=()=>initialize(true);document.getElementById('emptyButton').onclick=()=>initialize(false)}
  return {start,save};
})();
