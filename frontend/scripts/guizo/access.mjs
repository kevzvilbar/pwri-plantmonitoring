import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';

const primary='pwri-guizo-pilot.vercel.app';
const start=Date.parse('2026-12-28T07:00:00+08:00');
const end=start+7*86400000;
const digest = (value)=>createHash('sha256').update(value).digest('hex');

export function phase(host,now,enabled) {
  if (!enabled || host!==primary) return 'paused';
  return now<start?'scheduled':now>=end?'finished':'open';
}
export function member(uid,profiles,roles,roster){
  const p=profiles?.[0];
  return !!uid && profiles?.length===1 && p?.id===uid && p.status==='Active' && p.confirmed===true &&
    p.profile_complete===true && roles?.length===1 && roles[0].role==='Operator' &&
    Array.isArray(p.plant_assignments) && p.plant_assignments.length===1 &&
    new Set(roster).size===4 && roster.includes(digest(p.plant_assignments[0]+':'+uid));
}
function sign(time,secret){
  return createHmac('sha256',secret).update(primary+':'+time).digest('hex');
}
export function valid(ticket,secret,now){
  const [time,mac]=ticket.split('.');
  if (!/^\d{13}$/.test(time)||! /^[a-f0-9]{64}$/.test(mac)||now>=Number(time)||Number(time)>now+90000) return false;
  return timingSafeEqual(Buffer.from(mac),Buffer.from(sign(time,secret)));
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,state)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({state,start,end}))};
  try{
    const cfg=JSON.parse(readFileSync('private/config.json','utf8'));
    const state=phase(req.headers.host,Date.now(),cfg.enabled);
    const wantsModule=new URL(req.url,'https://'+primary).searchParams.get('entry')==='1' || req.url.split('?')[0]===cfg.entry;
    if(req.method==='GET'&&!wantsModule)return send(200,state);
    if(state!=='open')return send(403,state);
    if(req.method==='GET'){
      const ticket=req.headers.cookie?.match(/(?:^|; )__Host-pwri=([^;]+)/)?.[1]??'';
      if(!valid(ticket,cfg.secret,Date.now()))return send(403,'denied');
      res.setHeader('Content-Type','text/javascript; charset=utf-8');
      return res.end(readFileSync('private/entry.js'));
    }
    if(req.method!=='POST')return send(405,'denied');
    const auth=req.headers.authorization;
    if(!auth?.startsWith('Bearer '))return send(401,'denied');
    async function read(path){
      const r=await fetch(cfg.url+path,{headers:{apikey:cfg.key,Authorization:auth},redirect:'error',signal:AbortSignal.timeout(6000)});
      if(r.status===401||r.status===403)return null;
      if(!r.ok)throw new Error('Verification failed');
      return r.json();
    }
    const user=await read('/auth/v1/user');
    if(!user?.id)return send(401,'denied');
    const id=encodeURIComponent(user.id);
    const [profiles,roles]=await Promise.all([
      read('/rest/v1/user_profiles?select=id,plant_assignments,confirmed,profile_complete,status&id=eq.'+id),
      read('/rest/v1/user_roles?select=role&user_id=eq.'+id),
    ]);
    if(!member(user.id,profiles,roles,cfg.roster))return send(403,'denied');
    if(Date.now()>=end)return send(403,'finished');
    const time=String(Date.now()+90000);
    res.setHeader('Set-Cookie','__Host-pwri='+time+'.'+sign(time,cfg.secret)+'; HttpOnly; Path=/; Max-Age=90; SameSite=Strict; Secure');
    return send(200,'admitted');
  }catch{ return send(503,'unavailable'); }
}
