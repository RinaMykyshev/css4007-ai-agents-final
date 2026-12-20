import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { scenarios } from '../src/web-demo.mjs';
class Element {
 constructor(){this.children=[];this.classList={toggle(){}};this.dataset={};this.listeners={};this.value='';this.textContent='';}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 addEventListener(name,fn){this.listeners[name]=fn;}
 get lastElementChild(){return this.children.at(-1);}
 focus(){}
}
test('Russian UI script initializes, renders trace and verified study plan',async()=>{
 const html=await fs.readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const source=await fs.readFile(new URL('../web/app.js',import.meta.url),'utf8');
 assert.match(html,/lang="ru"/);assert.match(html,/Запустить агента/);assert.doesNotMatch(html,/id="localMode"/);assert.doesNotMatch(source,/localMode/);
 const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 elements.modeNotice.append(new Element(),new Element());
 const document={getElementById:id=>{assert.ok(elements[id],'Missing element '+id);return elements[id];},createElement:()=>new Element(),createTextNode:text=>text,querySelectorAll:()=>[],body:new Element()};
 const context=vm.createContext({document,fetch:async()=>({json:async()=>({liveAvailable:false,scenarios})}),setTimeout,clearTimeout,TextDecoder,URL,Blob});
 vm.runInContext(source,context);
 await new Promise(r=>setImmediate(r));
 assert.equal(elements.mStatus.textContent,'Готов');
 assert.equal(elements.scenarios.children.length,5);
 assert.equal(elements.goal.readOnly,true);
 assert.equal(elements.promptExamples.hidden,true);
 assert.equal(vm.runInContext('mode',context),'demo');
 vm.runInContext("setMode('local')",context);assert.equal(vm.runInContext('mode',context),'demo');
 vm.runInContext("setMode('live')",context);assert.equal(elements.settingsModal.hidden,false);
 vm.runInContext("config.liveAvailable=true;config.provider='openai';config.model='gpt-4o-mini';setMode('live')",context);assert.equal(elements.goal.readOnly,false);assert.equal(elements.promptExamples.hidden,false);
 vm.runInContext("addEvent({type:'goal',goal:'Учебный план',ts:'2026-12-20T12:00:00Z',limits:{maxSteps:12,maxToolCalls:20,maxRetries:2}});addEvent({type:'injection_detected',tool:'read_course_document',ts:'2026-12-20T12:00:01Z'});",context);
 assert.equal(elements.mSafety.textContent,1);
 vm.runInContext("renderResult({outcome:'completed',stopReason:'goal_completed',answer:'2026-12-22 — сдача проекта',schedule:[{date:'2026-12-22',days_left:2,course_id:'AI101',title:'Project submission'}],verification:{datesExpected:1,datesMissingInAnswer:[],missingCourses:[],orderOk:true},state:{steps:4,toolCalls:4,tokens:200,replans:0},saved:null});",context);
 assert.equal(elements.mStatus.textContent,'Завершено');assert.equal(elements.mTools.textContent,4);
 vm.runInContext("setBusy(true);setBusy(false);setMode('demo')",context);assert.equal(elements.goal.readOnly,true);assert.equal(elements.promptExamples.hidden,true);
 assert.ok(elements.resultBody.children.length>=4);
});

test('An already configured LLM opens editable Live AI on startup',async()=>{
 const html=await fs.readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const source=await fs.readFile(new URL('../web/app.js',import.meta.url),'utf8');
 const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 elements.modeNotice.append(new Element(),new Element());
 const document={getElementById:id=>{assert.ok(elements[id],'Missing element '+id);return elements[id];},createElement:()=>new Element(),createTextNode:text=>text,querySelectorAll:()=>[],body:new Element()};
 const context=vm.createContext({document,fetch:async()=>({json:async()=>({liveAvailable:true,provider:'openai',model:'gpt-4o-mini',scenarios})}),setTimeout,clearTimeout,TextDecoder,URL,Blob});
 vm.runInContext(source,context);
 await new Promise(r=>setImmediate(r));
 assert.equal(vm.runInContext('mode',context),'live');
 assert.equal(elements.goal.readOnly,false);
 assert.equal(elements.promptExamples.hidden,false);
 assert.match(elements.modeNotice.lastElementChild.textContent,/openai/);
});
