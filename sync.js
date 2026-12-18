/* Private GitHub repository storage. Token stays in memory and is never published. */
window.privateSync=(()=>{
  const owner='Fariba9919', repo='fariba-private-data', path='class-data.json';
  const endpoint=`https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
  const vaultKey='fariba-private-token-v1';
  let token='', sha=null, pending=Promise.resolve(), blocked=false;
  let pendingData=null, usingSaved=false;
  const mask=()=>document.getElementById('accessGate');
  const status=(message,error=false)=>{const el=document.getElementById('accessStatus');el.textContent=message;el.style.color=error?'#a02020':'#225549'};
  function encode(value){let bytes=new TextEncoder().encode(JSON.stringify(value));let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary)}
  function decode(value){const binary=atob(value.replace(/\s/g,'')),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));return JSON.parse(new TextDecoder().decode(bytes))}
  const bytesTo64=bytes=>btoa(String.fromCharCode(...bytes));
  const b64ToBytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  async function keyFor(password,salt){
    const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function remember(password){
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await keyFor(password,salt);
    const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token)));
    localStorage.setItem(vaultKey,JSON.stringify({v:1,salt:bytesTo64(salt),iv:bytesTo64(iv),cipher:bytesTo64(cipher)}));
  }
  async function unlock(){
    const password=document.getElementById('unlockPassword').value;
    document.getElementById('unlockPassword').value='';
    try{
      const saved=JSON.parse(localStorage.getItem(vaultKey));
      if(saved.v!==1)throw Error('Unsupported saved key');
      const key=await keyFor(password,b64ToBytes(saved.salt));
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64ToBytes(saved.iv)},key,b64ToBytes(saved.cipher));
      usingSaved=true;await connect(new TextDecoder().decode(clear));
    }catch(error){status('Wrong password, or this device cannot read the saved key.',true)}
  }
  function finish(data){
    if(!usingSaved&&!localStorage.getItem(vaultKey)){
      pendingData=data;
      document.getElementById('tokenSection').hidden=true;
      document.getElementById('setupSection').hidden=false;
      status('Connected. Choose a password for this device, or continue without saving the key.');
    }else showApp(data);
  }
  async function setPassword(){
    const one=document.getElementById('newPassword'),two=document.getElementById('confirmPassword');
    if(one.value.length<12)return status('Use at least 12 characters.',true);
    if(one.value!==two.value)return status('The two passwords do not match.',true);
    try{await remember(one.value);one.value=two.value='';showApp(pendingData);pendingData=null}
    catch(error){status('Could not save your password on this device. Try again or skip.',true)}
  }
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
  async function connect(provided){
    const input=document.getElementById('accessToken');token=typeof provided==='string'?provided.trim():input.value.trim();input.value='';
    if(!token){status('Paste your own token here.',true);return}
    status('Checking your account…');
    try{
      const user=await api('https://api.github.com/user');
      if(user.login?.toLowerCase()!==owner.toLowerCase())throw new Error('This token belongs to another GitHub account.');
      const repository=await api(`https://api.github.com/repos/${owner}/${repo}`);
      if(repository.missing||!repository.private)throw new Error('The private data repository is unavailable.');
      const file=await read();
      if(file){sha=file.sha;finish(decode(file.content));return}
      const old=localCopy();
      if(old&&(old.students?.length||old.sessions?.length||old.grades?.length)){
        status('Old records found on this device. Choose “Move my old records” to keep them.');
        document.getElementById('migrationButtons').hidden=false;
      }else{
        status('No saved records yet. Choose “Start empty” to create your private file.');
        document.getElementById('migrationButtons').hidden=false;
      }
    }catch(error){token='';usingSaved=false;status(error.message||'Connection failed. Use your GitHub token instead.',true);document.getElementById('unlockSection').hidden=true;document.getElementById('tokenSection').hidden=false}
  }
  async function initialize(move){
    if(!token)return status('Connect first.',true);
    const value=move?localCopy():null;
    try{
      const current=await read();
      if(current){sha=current.sha;finish(decode(current.content));return}
      const first=value?{...base(),...value}:base();
      const result=await api(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Initialize private class records',content:encode(first)})});
      sha=result.content.sha;finish(first);if(move)localStorage.removeItem(KEY);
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
  function start(){
    document.getElementById('connectButton').onclick=()=>connect();
    document.getElementById('moveButton').onclick=()=>initialize(true);
    document.getElementById('emptyButton').onclick=()=>initialize(false);
    document.getElementById('unlockButton').onclick=unlock;
    document.getElementById('rememberButton').onclick=setPassword;
    document.getElementById('skipButton').onclick=()=>{showApp(pendingData);pendingData=null};
    document.getElementById('tokenInstead').onclick=()=>{document.getElementById('unlockSection').hidden=true;document.getElementById('tokenSection').hidden=false;status('Paste your GitHub token to enter.')};
    document.getElementById('resetPassword').onclick=()=>{localStorage.removeItem(vaultKey);document.getElementById('unlockSection').hidden=true;document.getElementById('tokenSection').hidden=false;status('Saved password removed from this device. Enter your GitHub token.')};
    if(localStorage.getItem(vaultKey)){document.getElementById('unlockSection').hidden=false;document.getElementById('tokenSection').hidden=true}
  }
  return {start,save};
})();
