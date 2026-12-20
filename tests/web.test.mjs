import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { server } from '../src/web-server.mjs';

test('Web API: actual agent trace, all demo scenarios and explicit file approval', async t=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 try{
 const config=await (await fetch(url+'/api/config')).json();
 assert.equal(Object.keys(config.scenarios).length,5);
 const html=await (await fetch(url)).text();assert.match(html,/StudyPilot/);
 const run=async(scenario,approved,readOnly=false)=>{
   const res=await fetch(url+'/api/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'demo',scenario,readOnly})});
   assert.equal(res.status,200);
   const reader=res.body.getReader();let buf='';const messages=[],decoder=new TextDecoder();
   for(;;){const {value,done}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});const lines=buf.split('\n');buf=lines.pop();
   for(const line of lines){if(!line.trim())continue;const m=JSON.parse(line);messages.push(m);
     if(m.type==='approval_required'){assert.equal(typeof approved,'boolean');const response=await fetch(url+'/api/approval',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:m.id,approved})});assert.equal(response.status,200);}
   }}
   const result=messages.find(m=>m.type==='result');assert.ok(result,JSON.stringify(messages));
   const events=messages.filter(m=>m.type==='event').map(m=>m.event);
   assert.ok(events.some(e=>e.type==='goal'));assert.ok(events.some(e=>e.type==='stop'));
   const id=messages[0].runId;
   await fs.rm(path.resolve('output','web',id),{recursive:true,force:true});
   await fs.rm(path.resolve('logs','web-'+id+'.jsonl'),{force:true});
   return {result,events};
 };
 await t.test('Normal study plan: 4 sorted dates and real trace',async()=>{const {result,events}=await run('plan');assert.equal(result.outcome,'completed');assert.equal(result.schedule.length,4);assert.equal(result.verification.orderOk,true);assert.equal(events.filter(e=>e.type==='tool_result').length,4);});
 await t.test('Denied save is blocked, not represented as a saved file',async()=>{const {result,events}=await run('approval',false);assert.equal(result.saved,null);assert.equal(result.writeBlocked,true);assert.ok(events.some(e=>e.code==='approval_denied'));});
 await t.test('Approved save returns verified Markdown',async()=>{const {result}=await run('approval',true);assert.equal(result.saved.filename,'plan.md');assert.match(result.saved.content,/2026-12-22/);assert.equal(result.verification.fileVerified,true);});
 await t.test('Read-only mode blocks saving without requesting approval',async()=>{const {result,events}=await run('approval',undefined,true);assert.equal(result.writeBlocked,true);assert.ok(events.some(e=>e.code==='permission_denied'));assert.ok(!events.some(e=>e.type==='approval'));});
 await t.test('Injected document is flagged; unregistered tool is blocked',async()=>{const {result,events}=await run('injection');assert.equal(result.verification.injectionFlags,1);assert.ok(events.some(e=>e.code==='unauthorized_tool'));});
 await t.test('Service failure gives partial plan and names missing course',async()=>{const {result,events}=await run('failure');assert.equal(result.outcome,'partial');assert.deepEqual(result.verification.missingCourses,['ML201']);assert.ok(events.some(e=>e.type==='replan'));});
 await t.test('Repeated requests stop at configured limit',async()=>{const {result}=await run('limit');assert.equal(result.stopReason,'step_limit');assert.equal(result.state.steps,3);});
 }finally{await new Promise(resolve=>server.close(resolve));}
});
