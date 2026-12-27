import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {phase,member,valid} from './access.mjs';
const host='pwri-guizo-pilot.vercel.app';
const at=Date.parse('2026-12-28T07:00:00+08:00');
const finish=at+7*86400000;
test('Guizo opens only on the public pilot host for seven Manila days',()=>{
  assert.equal(phase(host,at-1,true),'scheduled');
  assert.equal(phase(host,at,true),'open');
  assert.equal(phase(host,finish-1,true),'open');
  assert.equal(phase(host,finish,true),'finished');
  assert.equal(phase(host,at,false),'paused');
  assert.equal(phase('preview.vercel.app',at,true),'paused');
});
test('Only the four assigned active personal accounts are admitted',()=>{
  const people=['one','two','three','four'];
  const roster=people.map(id=>createHash('sha256').update('guizo:'+id).digest('hex'));
  function admitted(id,changes={},roles=['Operator']){
    const p={id,status:'Active',confirmed:true,profile_complete:true,plant_assignments:['guizo'],...changes};
    return member(id,[p],roles.map(role=>({role})),roster);
  }
  for(const id of people)assert.ok(admitted(id));
  assert.ok(!admitted('another'));
  for(const changes of [{status:'Suspended'},{confirmed:false},{profile_complete:false},{plant_assignments:['other']},{plant_assignments:['guizo','other']},{id:'two'}])assert.ok(!admitted('one',changes));
  assert.ok(!admitted('one',{},['Operator','Admin']));
  assert.ok(!admitted('one',{},['Manager']));
});
test('entry grants expire and cannot be reused across deployments',()=>{
  const expiry=at+90000;
  const ticket=expiry+'.'+createHmac('sha256','example').update(host+':'+expiry).digest('hex');
  assert.ok(valid(ticket,'example',at));
  assert.ok(!valid(ticket,'example',expiry));
  assert.ok(!valid(ticket,'next',at));
  assert.ok(!valid('','example',at));
});
