import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
test('standalone demo serves assets and refuses database actions without config',async()=>{
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'24173',CRM_STAGING_SUPABASE_URL:'',CRM_STAGING_SUPABASE_PUBLISHABLE_KEY:'',OPENAI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('server exited')})]);
  const base='http://127.0.0.1:24173';
  for(const path of ['/','/app.mjs','/core.mjs','/style.css'])assert.equal((await fetch(base+path)).status,200);
  assert.deepEqual(await (await fetch(base+'/api/config')).json(),{staging:false,ai:false});
  assert.equal((await fetch(base+'/api/data')).status,503);
  assert.equal((await fetch(base+'/api/ai',{method:'POST'})).status,503);
  assert.equal((await fetch(base+'/server.mjs')).status,404);
 }finally{child.kill();await once(child,'exit')}
});
test('known production projects rejected before server starts',async()=>{
 for(const ref of ['fsemjqlreuzvpyvbmxzt','zpitcgerutxdyryfwilt']){
  const c=spawn(process.execPath,['server.mjs'],{env:{...process.env,CRM_STAGING_SUPABASE_URL:'https://'+ref+'.supabase.co',CRM_STAGING_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'},stdio:'ignore'});
  assert.notEqual((await once(c,'exit'))[0],0);
 }
});
