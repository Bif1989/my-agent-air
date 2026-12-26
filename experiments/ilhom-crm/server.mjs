import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {validateDeal,stats} from './public/core.mjs';
const root=fileURLToPath(new URL('./public/',import.meta.url));
const env=process.env;
const url=env.CRM_STAGING_SUPABASE_URL||'';
const key=env.CRM_STAGING_SUPABASE_PUBLISHABLE_KEY||'';
const staging=Boolean(url&&key);
if(staging&&(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||/fsemjqlreuzvpyvbmxzt|zpitcgerutxdyryfwilt/.test(url)||!key.startsWith('sb_publishable_'))) throw Error('Use a new isolated staging project and publishable key');
const aiLast=new Map();
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const send=(res,status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data));};
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>16000)throw Error('Payload too large');}return JSON.parse(s||'{}');}
async function sb(path,token,method='GET',data){const r=await fetch(url+path,{method,headers:{apikey:key,...(token!==key?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Supabase request rejected ('+r.status+')');return r.json();}
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/api/config')return send(res,200,{staging,ai:staging&&Boolean(env.OPENAI_API_KEY&&env.OPENAI_AI_MODEL)});
  if(path.startsWith('/api/')){
   if(!staging)return send(res,503,{error:'Staging not configured'});
   if(path==='/api/login'&&req.method==='POST'){const b=await body(req);const r=await sb('/auth/v1/token?grant_type=password',key,'POST',{email:b.email,password:b.password});return send(res,200,{token:r.access_token});}
   const token=req.headers.authorization?.match(/^Bearer ([\w.-]+)$/)?.[1];if(!token)return send(res,401,{error:'Sign in first'});
   const user=await sb('/auth/v1/user',token);if(!user.id||user.is_anonymous)return send(res,403,{error:'Permanent account required'});
   if(path==='/api/data'&&req.method==='GET'){const [deals,tasks]=await Promise.all([sb('/rest/v1/ilhom_crm_deals?select=*&order=created_at.desc&limit=1000',token),sb('/rest/v1/ilhom_crm_tasks?select=*&order=due.asc&limit=1000',token)]);return send(res,200,{deals,tasks});}
   const m=path.match(/^\/api\/(deals|tasks)(?:\/([0-9a-f-]{36}))?$/i);
   if(m&&((req.method==='POST'&&!m[2])||(req.method==='PATCH'&&m[2]))){const b=await body(req);let data;
    if(m[1]==='deals')data=validateDeal(b);else {if(!/^[0-9a-f-]{36}$/i.test(b.deal_id)||!String(b.title).trim()||!/^\d{4}-\d{2}-\d{2}$/.test(b.due)||typeof b.done!=='boolean')throw Error('Invalid task');data={title:String(b.title).trim().slice(0,200),due:b.due,done:b.done};if(req.method==='POST')data.deal_id=b.deal_id;}
    const out=await sb('/rest/v1/ilhom_crm_'+m[1]+(m[2]?'?id=eq.'+m[2]:''),token,req.method,data);if(!out.length)return send(res,404,{error:'Record not found'});return send(res,200,out[0]);}
   if(path==='/api/ai'&&req.method==='POST'){
    if(!env.OPENAI_API_KEY||!env.OPENAI_AI_MODEL)return send(res,503,{error:'AI not configured'});
    const now=Date.now();if(now-(aiLast.get(user.id)||0)<60000)return send(res,429,{error:'Повторите через минуту'});for(const [id,ts] of aiLast)if(now-ts>60000)aiLast.delete(id);aiLast.set(user.id,now);
    const [deals,tasks]=await Promise.all([sb('/rest/v1/ilhom_crm_deals?select=stage,amount,currency&limit=1000',token),sb('/rest/v1/ilhom_crm_tasks?select=done,due&limit=1000',token)]);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_AI_MODEL,store:false,max_output_tokens:350,input:'Составь 3 коротких рекомендации по работе туристической CRM на русском. Только анализ, не утверждай, что действия совершены. Агрегаты: '+JSON.stringify(stats(deals,tasks,today))}),signal:AbortSignal.timeout(25000)});
    if(!r.ok)throw Error('AI provider rejected request');const j=await r.json();return send(res,200,{text:j.output?.flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('\n')||'Нет ответа'});
   }
   return send(res,404,{error:'Not found'});
  }
  if(req.method!=='GET')return send(res,405,{error:'Method not allowed'});
  const files={'/':'index.html','/app.mjs':'app.mjs','/core.mjs':'core.mjs','/style.css':'style.css'};
  if(!files[path])return send(res,404,{error:'Not found'});
  res.writeHead(200,{'Content-Type':path==='/'?'text/html; charset=utf-8':path.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
  res.end(await readFile(root+files[path]));
 }catch(e){if(!res.headersSent)send(res,400,{error:e.message});else res.end();}
});
server.listen(Number(env.PORT||4173),'127.0.0.1',()=>console.log('CRM on http://127.0.0.1:'+(env.PORT||4173)));
