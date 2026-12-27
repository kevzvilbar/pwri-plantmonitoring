import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {createHash} from 'node:crypto';
import handler from './access.mjs';

test('scheduled → admission → private module → stop with a valid session',async t=>{
  const cwd=process.cwd();
  const dir=mkdtempSync(join(tmpdir(),'pwri-admission-test-'));
  try{
    process.chdir(dir);
    mkdirSync('private');
    const cfg={url:'https://pilot.invalid',enabled:true,secret:'fixture',entry:'/assets/main.js',key:'fixture',roster:['one','two','three','four'].map(id=>createHash('sha256').update('p:'+id).digest('hex'))};
    writeFileSync('private/config.json',JSON.stringify(cfg));
    writeFileSync('private/entry.js','entry');
    let now=Date.parse('2026-12-28T06:59:59+08:00');
    t.mock.method(Date,'now',()=>now);
    let allowed=true;
    t.mock.method(globalThis,'fetch',async(url,opts)=>{
      assert.equal(opts.headers.Authorization,'Bearer fixture');
      if(!allowed)throw Error('outage');
      const path=new URL(url).pathname;
      if(path==='/auth/v1/user')return Response.json({id:'one'});
      if(path==='/rest/v1/user_roles')return Response.json([{role:'Operator'}]);
      if(path==='/rest/v1/user_profiles')return Response.json([{id:'one',plant_assignments:['p'],status:'Active',confirmed:true,profile_complete:true}]);
      throw Error('Unexpected path');
    });
    async function run(method,url,cookie){
      const res={statusCode:200,setHeader(k,v){this[k]=v},end(body){this.body=body.toString()}};
      await handler({headers:{host:'pwri-guizo-pilot.vercel.app',authorization:'Bearer fixture',cookie},method,url},res);
      return res;
    }
    assert.equal((await run('POST','/api/access')).statusCode,403);
    now+=1000;
    const admitted=await run('POST','/api/access');
    assert.equal(JSON.parse(admitted.body).state,'admitted');
    const ticket=admitted['Set-Cookie'].split(';')[0];
    assert.equal((await run('GET',cfg.entry)).statusCode,403);
    assert.equal((await run('GET','/api/access?entry=1',ticket)).body,'entry');
    allowed=false;
    assert.equal((await run('POST','/api/access')).statusCode,503);
    cfg.enabled=false;
    writeFileSync('private/config.json',JSON.stringify(cfg));
    assert.equal((await run('GET',cfg.entry,ticket)).statusCode,403);
  }finally{
    process.chdir(cwd);
    for(const file of ['entry.js','config.json'])rmSync(join(dir,'private',file),{force:true});
  }
});
