import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs/promises';
import { server } from '../src/web-server.mjs';
test('Editable local planning and in-app model configuration',async t=>{
 const nativeFetch=globalThis.fetch;
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const post=(endpoint,body)=>nativeFetch(url+endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const run=async(body,approve)=>{
   const response=await post('/api/run',body);
   assert.equal(response.status,200,await (response.ok?Promise.resolve(''):response.text()));
   const messages=[];let buf='';const reader=response.body.getReader(),decoder=new TextDecoder();
   while(true){const {value,done}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});const lines=buf.split('\n');buf=lines.pop();
     for(const line of lines)if(line){const m=JSON.parse(line);messages.push(m);if(m.type==='approval_required'){assert.equal(typeof approve,'boolean');assert.equal((await post('/api/approval',{id:m.id,approved:approve})).status,200);}}
   }
   const result=messages.find(m=>m.type==='result');assert.ok(result,JSON.stringify(messages));
   const id=messages[0].runId,log=path.resolve('logs','web-'+id+'.jsonl');const logText=await fs.readFile(log,'utf8');
   await fs.rm(log,{force:true});await fs.rm(path.resolve('output','web',id),{recursive:true,force:true});
   return {result,messages,logText};
 };
 try{
   await t.test('local free-form request actually changes student and schedule',async()=>{
     const {result,messages}=await run({mode:'local',goal:'Составь план и найди дедлайны студента S002.'});
     assert.equal(messages[0].provider,'rule-based');assert.equal(result.outcome,'completed');assert.ok(result.schedule.some(x=>x.course_id==='DB301'));assert.ok(!result.schedule.some(x=>x.course_id==='ML201'));assert.equal(result.state.tokens,0);
   });
   await t.test('S003 empty and unknown students are handled',async()=>{
     const empty=await run({mode:'local',goal:'Найди дедлайны S003'});assert.equal(empty.result.schedule.length,0);assert.match(empty.result.answer,/нет зарегистрированных/);
     const unknown=await run({mode:'local',goal:'Найди дедлайны S999'});assert.equal(unknown.result.outcome,'failed');
   });
   await t.test('local editable save still requires approval',async()=>{
     const {result}=await run({mode:'local',goal:'Составь учебный план S001 и сохрани как newplan.md'},true);assert.equal(result.saved.filename,'newplan.md');assert.equal(result.verification.fileVerified,true);
   });
   await t.test('unsupported local request receives useful error',async()=>{
     const response=await post('/api/run',{mode:'local',goal:'Привет как дела'});assert.equal(response.status,400);assert.match((await response.json()).error,/ID студента/);
   });
   await t.test('configured OpenAI model uses selected provider and model, with mocked upstream, never returns key',async()=>{
     const key='sk-test-interactive-secret-123456';
     const configured=await post('/api/model',{provider:'openai',model:'gpt-4o-mini',apiKey:key});
     assert.equal(configured.status,200);const config=await configured.json();assert.equal(config.liveAvailable,true);assert.equal(config.provider,'openai');assert.ok(!JSON.stringify(config).includes(key));
     let count=0;
     const call=(name,args,id)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
     const responses=[
       {content:JSON.stringify({steps:['Получить предметы','Получить дедлайны','Составить план']})},
       {tool_calls:[call('get_student_courses',{student_id:'S002'},'c1')]},
       {tool_calls:[call('get_course_deadlines',{course_id:'AI101'},'c2'),call('get_course_deadlines',{course_id:'DB301'},'c3')]},
       {tool_calls:[call('build_schedule',{student_id:'S002'},'c4')]},
       {content:'2026-12-22 — проект AI101\n2026-12-28 — отчёт DB301\n2027-01-10 — экзамен DB301\n2027-01-12 — экзамен AI101'}
     ];
     globalThis.fetch=async (request,init)=>{
       assert.equal(request,'https://api.openai.com/v1/chat/completions');
       assert.equal(init.headers.authorization,'Bearer '+key);
       assert.equal(JSON.parse(init.body).model,'gpt-4o-mini');
       return new Response(JSON.stringify({choices:[{message:responses[count++]}],usage:{total_tokens:20}}),{headers:{'content-type':'application/json'}});
     };
     try{
       const {result,messages,logText}=await run({mode:'live',goal:'Найди дедлайны S002'});
       assert.equal(result.outcome,'completed');assert.equal(result.state.tokens,100);assert.equal(count,5);
       assert.ok(!JSON.stringify(messages).includes(key));assert.ok(!logText.includes(key));
     }finally{globalThis.fetch=nativeFetch;await post('/api/model',{reset:true});}
   });
   await t.test('Gemini native tool calling replays signatures and grouped results without exposing secrets',async()=>{
     const key='gemini-test-secret-123456', secret='opaque-test-signature', privateThought='private-test-thought';
     const configured=await post('/api/model',{provider:'gemini',apiKey:key});
     assert.equal(configured.status,200);const cfg=await configured.json();
     assert.equal(cfg.provider,'gemini');assert.equal(cfg.model,'gemini-3.8-flash');assert.ok(!JSON.stringify(cfg).includes(key));
     let count=0;
     let checkedHistory=false;
     const answers=[
       [{text:JSON.stringify({steps:['Получить предметы','Составить план']})}],
       [{text:privateThought,thought:true},{functionCall:{name:'get_student_courses',args:{student_id:'S002'},id:'g1'},thoughtSignature:secret}],
       [{functionCall:{name:'get_course_deadlines',args:{course_id:'AI101'}},thoughtSignature:'sig-two'},{functionCall:{name:'get_course_deadlines',args:{course_id:'DB301'}}}],
       [{functionCall:{name:'build_schedule',args:{student_id:'S002'},id:'g4'},thoughtSignature:'sig-three'}],
       [{text:'2026-12-22 — проект AI101\n2026-12-28 — отчёт DB301\n2027-01-10 — экзамен DB301\n2027-01-12 — экзамен AI101'}]
     ];
     globalThis.fetch=async (request,init)=>{
       assert.equal(request,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
       assert.equal(init.headers['x-goog-api-key'],key);
       const b=JSON.parse(init.body);
       assert.ok(b.systemInstruction.parts[0].text);
       if(count===0)assert.equal(b.tools,undefined);
       if(count===1)assert.ok(b.tools[0].functionDeclarations.some(t=>t.name==='get_student_courses'&&t.parametersJsonSchema.properties.student_id));
       if(count===2){
         assert.deepEqual(b.contents.at(-2).parts,answers[1]);
         assert.equal(b.contents.at(-1).parts[0].functionResponse.id,'g1');
         assert.equal(b.contents.at(-1).parts[0].functionResponse.response.result.student_id,'S002');
       }
       if(count===3){
         assert.deepEqual(b.contents.at(-2).parts,answers[2]);
         const grouped=b.contents.at(-1).parts;
         assert.equal(grouped.length,2);assert.ok(grouped.every(p=>p.functionResponse.response.ok));
         assert.ok(grouped.every(p=>!Object.hasOwn(p.functionResponse,'id')));
         checkedHistory=true;
       }
       return new Response(JSON.stringify({candidates:[{content:{role:'model',parts:answers[count++]}}],usageMetadata:{totalTokenCount:21}}));
     };
     try{
       const {result,messages,logText}=await run({mode:'live',goal:'Найди дедлайны S002'});
       assert.equal(result.outcome,'completed');assert.equal(result.state.tokens,105);assert.equal(count,5);assert.ok(checkedHistory);
       for(const value of [key,secret,privateThought]){assert.ok(!JSON.stringify(messages).includes(value));assert.ok(!logText.includes(value));}
       const wrong=await post('/api/model',{provider:'groq'});assert.equal(wrong.status,400);
       const same=await post('/api/model',{provider:'gemini',model:'gemini-3.8-flash'});assert.equal(same.status,200);
     }finally{globalThis.fetch=nativeFetch;await post('/api/model',{reset:true});}
   });
   await t.test('Groq selected provider actually runs OpenAI-compatible tools',async()=>{
     const key='gsk-test-private-123456';
     const configured=await post('/api/model',{provider:'groq',apiKey:key});assert.equal(configured.status,200);
     const cfg=await configured.json();assert.equal(cfg.provider,'groq');assert.equal(cfg.model,'openai/gpt-oss-20b');assert.ok(!JSON.stringify(cfg).includes(key));
     const call=(name,args,id)=>({id,type:'function',function:{name,arguments:JSON.stringify(args)}});
     let count=0;
     const responses=[
       {content:JSON.stringify({steps:['Получить предметы','Составить план']})},
       {tool_calls:[call('get_student_courses',{student_id:'S002'},'c1')]},
       {tool_calls:[call('get_course_deadlines',{course_id:'AI101'},'c2')]},
       {tool_calls:[call('get_course_deadlines',{course_id:'DB301'},'c3')]},
       {tool_calls:[call('build_schedule',{student_id:'S002'},'c4')]},
       {content:'2026-12-22 — проект AI101\n2026-12-28 — отчёт DB301\n2027-01-10 — экзамен DB301\n2027-01-12 — экзамен AI101'}
     ];
     globalThis.fetch=async (request,init)=>{
       assert.equal(request,'https://api.groq.com/openai/v1/chat/completions');
       assert.equal(init.headers.authorization,'Bearer '+key);
       const b=JSON.parse(init.body);assert.equal(b.model,'openai/gpt-oss-20b');
       if(count===2){assert.equal(b.messages.at(-1).role,'tool');assert.equal(b.messages.at(-1).tool_call_id,'c1');}
       return new Response(JSON.stringify({choices:[{message:responses[count++]}],usage:{total_tokens:25}}));
     };
     try{
       const {result,messages,logText}=await run({mode:'live',goal:'Найди дедлайны S002'});
       assert.equal(result.outcome,'completed');assert.equal(result.state.tokens,150);assert.equal(count,6);assert.equal(result.state.toolCalls,4);
       assert.ok(!JSON.stringify(messages).includes(key));assert.ok(!logText.includes(key));
     }finally{globalThis.fetch=nativeFetch;await post('/api/model',{reset:true});}
   });
 }finally{globalThis.fetch=nativeFetch;await new Promise(resolve=>server.close(resolve));}
});
