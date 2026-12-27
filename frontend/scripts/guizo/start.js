import {supabase} from '@/integrations/supabase/client';
import './start.css';

const root=document.getElementById('root');
const main='https://pwri-plantmonitoring.vercel.app/';
const url='/api/access';
const fallback='<a href="'+main+'">Open the regular PWRI app</a>';
const message={
  scheduled:'Opens 28 December 2026 at 7 am Manila time. Use the regular app until then.',
  finished:'The pilot has ended. Check for unsynced records before entering anything again.',
  paused:'The pilot is paused. Check for unsynced records before switching sites.',
  denied:'This pilot is limited to four assigned Guizo operators.',
  unavailable:'Unable to check access. Check your connection and retry.',
};
function card(body){
  root.innerHTML='<main class="guizo"><p>PWRI &nbsp; / &nbsp; Guizo</p><h1>Operator pilot</h1>'+body+fallback+'</main>';
}
function retry(state){
  card('<p role="alert">'+(message[state]||message.unavailable)+'</p><button>Check again</button>');
  root.querySelector('button').onclick=()=>location.reload();
}
async function check(token){
  const r=await fetch(url,{cache:'no-store',method:token?'POST':'GET',headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(16000)});
  const data=await r.json();
  return data.state;
}
function login(){
  card('<form><label>Email<input required type=email autocomplete=username></label><label>Password<input required type=password autocomplete=current-password></label><p role="alert"></p><button>Sign in</button></form>');
  const form=root.querySelector('form');
  form.onsubmit=async e=>{
    e.preventDefault();
    const [email,password]=form.querySelectorAll('input');
    form.querySelector('button').disabled=true;
    try{
      const result=await supabase.auth.signInWithPassword({email:email.value.trim(),password:password.value});
      if(result.error||!result.data.session)throw new Error();
      location.replace('/shift');
    }catch{
      password.value='';
      form.querySelector('p').textContent='Sign-in failed. Check your details or connection.';
      form.querySelector('button').disabled=false;
    }
  };
}
async function start(){
  card('<p role="status">Checking pilot availability…</p>');
  const phase=await check();
  if(phase!=='open')return retry(phase);
  const {data:{session}}=await supabase.auth.getSession();
  if(!session)return login();
  const state=await check(session.access_token);
  if(state!=='admitted'){
    if(state==='denied')await supabase.auth.signOut({scope:'local'});
    return retry(state);
  }
  if(location.pathname==='/'||location.pathname==='/auth')history.replaceState(null,'','/shift');
  const userId=session.user.id;
  const halt=reason=>{
    if(document.getElementById('pilot-stop'))return;
    const dialog=document.createElement('dialog');
    dialog.id='pilot-stop';
    dialog.className='guizo';
    dialog.innerHTML='<h1>Entry paused</h1><p>'+(message[reason]||message.unavailable)+'</p><p>Keep this tab open if you have pending changes. Check saved readings before re-entry.</p><button>Recheck access</button>'+fallback;
    dialog.oncancel=e=>e.preventDefault();
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('button').onclick=async()=>{
      if(await verify())dialog.remove();
    };
  };
  async function verify(){
    try{
      const {data:{session:current}}=await supabase.auth.getSession();
      if(current?.user.id!==userId){location.replace('/');return false;}
      const status=await check(current.access_token);
      if(status==='admitted')return true;
      halt(status);
    }catch{halt('unavailable');}
    return false;
  }
  supabase.auth.onAuthStateChange((_,s)=>{if(s?.user.id!==userId)location.replace('/')});
  window.setInterval(verify,60000);
  window.addEventListener('focus',verify);
  // Validate the caller again before sending a mutation. Never proxy plant payloads.
  window.guizoWrite=async token=>{
    try{
      const state=token?await check(token):'denied';
      if(state==='admitted')return true;
      halt(state);
    }catch{halt('unavailable');}
    return false;
  };
  root.replaceChildren();
  await import('../../src/main.tsx');
}
start().catch(()=>retry('unavailable'));
