import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { runAgent } from './agent.mjs';
import { createModel } from './llm/provider.mjs';
import { loadEnvFile } from './config.mjs';
import { Trace } from './trace.mjs';
import { redact } from './guardrails.mjs';
import { makeDemo, makeLocal, scenarios } from './web-demo.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const web=path.join(root,'web');
const pending = new Map();
let running=false;
let desktopLifecycle=null;
// Desktop-only lifecycle; browser bootstrappers may exit while the app window lives.
export function setDesktopLifecycle(lifecycle) { desktopLifecycle=lifecycle; }
const MAX_BODY=16000;
loadEnvFile(path.join(root,'.env'));

let sessionEnv=null;
const currentEnv=()=>sessionEnv||process.env;
const modelDefaults={openai:'gpt-4o-mini',anthropic:'claude-haiku-4-5',ollama:'llama3.1',gemini:'gemini-3.8-flash',groq:'openai/gpt-oss-20b'};
const modelEndpoints={openai:'https://api.openai.com/v1',anthropic:'https://api.anthropic.com',ollama:'http://127.0.0.1:11434/v1',gemini:'https://generativelanguage.googleapis.com/v1beta',groq:'https://api.groq.com/openai/v1'};
function info(){
 try {const m=createModel(currentEnv());return {liveAvailable:true,provider:m.provider,model:m.model,sessionConfigured:!!sessionEnv,scenarios};}
 catch {return {liveAvailable:false,provider:'openai',model:modelDefaults.openai,sessionConfigured:!!sessionEnv,scenarios};}
}
function configureModel(body) {
 if(body.reset===true){sessionEnv=null;return info();}
 const provider=body.provider;
 if(!Object.hasOwn(modelDefaults,provider))throw Error('Выберите поддерживаемого провайдера.');
 const model=typeof body.model==='string'&&body.model.trim()?body.model.trim():modelDefaults[provider];
 if(!/^[a-zA-Z0-9_.:/-]{1,150}$/.test(model))throw Error('Некорректное имя модели.');
 let apiKey=typeof body.apiKey==='string'?body.apiKey.trim():'';
 if(provider!=='ollama'&&!apiKey&&info().liveAvailable&&info().provider===provider)apiKey=currentEnv().LLM_API_KEY||'';
 if(provider!=='ollama'&&(apiKey.length<8||apiKey.length>4096||/\s/.test(apiKey)))throw Error('Введите API-ключ провайдера.');
 const candidate={...process.env,LLM_PROVIDER:provider,LLM_MODEL:model,LLM_API_KEY:provider==='ollama'?'':apiKey,LLM_BASE_URL:modelEndpoints[provider]};
 createModel(candidate);
 sessionEnv=candidate;
 return info();
}
function json(res,status,value){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value));}
async function readJson(req){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw Error('Слишком большой запрос');chunks.push(chunk);}
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Некорректный запрос');return body;
}
const assets={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/icon.png':['icon.png','image/png']};

export const server = http.createServer(async (req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||''))return json(res,403,{error:'Доступ возможен только локально'});
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`){return json(res,403,{error:'Запрос из другого источника отклонён'});}
 if(req.method==='GET' && assets[url.pathname]){
   const [file,type]=assets[url.pathname];res.writeHead(200,{'content-type':type,'cache-control':'no-store'});return res.end(await fs.readFile(path.join(web,file)));
 }
 if(req.method==='GET'&&url.pathname==='/api/config')return json(res,200,{...info(),desktop:!!desktopLifecycle});
 if(req.method==='POST'&&url.pathname==='/api/model'){
   if(running)return json(res,409,{error:'Дождитесь завершения запуска.'});
   if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'Требуется JSON.'});
   try {const body=await readJson(req);return json(res,200,configureModel(body));}
   catch(e){return json(res,400,{error:redact(e.message,currentEnv())});}
 }
 if(req.method==='POST'&&url.pathname==='/api/desktop/heartbeat'){
   if(!desktopLifecycle)return json(res,404,{error:'Не настольный режим'});
   desktopLifecycle.heartbeat();return json(res,200,{ok:true});
 }
 if(req.method==='POST'&&url.pathname==='/api/desktop/closing'){
   if(!desktopLifecycle)return json(res,404,{error:'Не настольный режим'});
   // Give a reloaded or restored page time to reconnect before closing the server.
   desktopLifecycle.closing();return json(res,200,{ok:true});
 }
 if(req.method==='POST'&&url.pathname==='/api/approval'){
   try {const {id,approved}=await readJson(req);const resolve=pending.get(id);if(!resolve||typeof approved!=='boolean')return json(res,400,{error:'Запрос подтверждения недействителен или истёк'});resolve(approved);return json(res,200,{ok:true});}
   catch{return json(res,400,{error:'Некорректный запрос подтверждения'});}
 }
 if(req.method!=='POST'||url.pathname!=='/api/run')return json(res,404,{error:'Не найдено'});
 let body,model,goal,data,limits;
 const runEnv=currentEnv();
 try {
   body=await readJson(req);
   if(running)return json(res,409,{error:'Другой запуск ещё выполняется'});
   if(body.mode==='demo'){
     if(!Object.hasOwn(scenarios,body.scenario))throw Error('Некорректный демосценарий');
     ({model,goal,data,limits}=makeDemo(body.scenario));
   } else if(body.mode==='local'){
     if(typeof body.goal!=='string'||!body.goal.trim()||body.goal.length>4000)throw Error('Введите учебную задачу.');
     ({model,goal,data,limits}=makeLocal(redact(body.goal.trim(),runEnv)));
   } else if(body.mode==='live'){
     goal=typeof body.goal==='string'?body.goal.trim():'';
     if(!goal||goal.length>4000)throw Error('Введите задачу длиной от 1 до 4000 символов');
     model=createModel(runEnv);
     goal=redact(goal,runEnv);
     goal += '\nОтветь на русском языке. Сохрани все даты в формате YYYY-MM-DD.';
   }else throw Error('Некорректный режим выполнения');
 }catch(e){return json(res,400,{error:redact(e.message,runEnv)});}
 running=true;
 const runId=randomUUID();
 const outfile=path.join(root,'output','web',runId);
 res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store','X-Accel-Buffering':'no'});
 let closed=false, cancelApproval;
 const send=(type,payload)=>{if(!closed)res.write(JSON.stringify({type,...redact(payload,runEnv)})+'\n');};
 res.on('close',()=>{closed=true;cancelApproval?.(false);});
 const trace=new class extends Trace{add(type,data){const e=super.add(type,redact(data,runEnv));send('event',{event:e});return e;}}();
 const approve=({tool,args})=>new Promise(resolve=>{
   if(closed)return resolve(false);
   const id=randomUUID();
   const done=approved=>{clearTimeout(timer);pending.delete(id);cancelApproval=undefined;resolve(approved);};
   const timer=setTimeout(()=>done(false),90000);
   cancelApproval=done;pending.set(id,done);
   send('approval_required',{id,tool,filename:args.filename,content:args.content,expiresSeconds:90});
 });
 try{
   send('start',{runId,mode:body.mode,provider:model.provider,model:model.model,goal});
   const result=await runAgent({goal,model,data,limits,trace,approve,policy:{readOnly:body.readOnly===true},outputDir:outfile,today:process.env.TODAY||undefined});
   await fs.mkdir(path.join(root,'logs'),{recursive:true});
   const traceFile=trace.save(path.join(root,'logs',`web-${runId}.jsonl`));
   const saved=result.state.fileVerified===true&&result.state.savedFile ? {filename:path.basename(result.state.savedFile),content:await fs.readFile(result.state.savedFile,'utf8')} : null;
   // The original agent classifies dates separately from save approval; surface denied/blocked writes explicitly.
   const writeBlocked=trace.events.some(e=>e.type==='guardrail_blocked'&&e.name==='save_study_plan')&&!saved;
   send('result',{outcome:result.outcome,stopReason:result.stopReason,answer:result.answer,schedule:result.schedule,verification:result.verification,state:{steps:result.state.steps,toolCalls:result.state.toolCalls,tokens:result.state.tokens,replans:result.state.replans,violations:result.state.violations,courses:result.state.courses,failures:result.state.failures},saved,writeBlocked,traceFile:path.basename(traceFile)});
 }catch(e){send('error',{error:redact(e.message,runEnv)});}
 finally{running=false;cancelApproval?.(false);if(!closed)res.end();}
});
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||3000);
 server.listen(port,'127.0.0.1',()=>console.log(`StudyPilot running at http://127.0.0.1:${port} (local only)`));
}
