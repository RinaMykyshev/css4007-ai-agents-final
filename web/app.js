const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x;};
let config,mode='local',scenario='plan',events=[],filter='all',busy=false,approvalId=null,result=null,toastTimer,latestLimits=null;
const statuses={completed:'Завершено',partial:'Частично',unverified:'Не проверено',failed:'Ошибка'};
const stopLabels={goal_completed:'Цель достигнута',step_limit:'Лимит шагов',tool_call_limit:'Лимит вызовов',token_limit:'Лимит токенов',repeated_tool_failure:'Повторяющиеся ошибки',repeated_violations:'Повторяющиеся нарушения',llm_error:'Ошибка ИИ-модели'};
const titlesRu={'Project submission':'Сдача проекта','Final exam':'Итоговый экзамен','Assignment 4':'Задание 4','SQL lab report':'Отчёт по лабораторной SQL'};
const outcomeRu=v=>statuses[v]||v;
const stopRu=v=>stopLabels[v]||v;
function prettyError(message=''){
 if(/HTTP 400|HTTP 401|HTTP 403/.test(message))return 'API отклонил запрос. Проверь ключ, ID модели и доступ к API. Для Gemini проверь доступность бесплатного тарифа в Google AI Studio.';
 if(/HTTP 402/.test(message))return 'Проверь баланс и настройки тарифа у провайдера.';
 if(/HTTP 429/.test(message))return 'API вернул ограничение запросов или квоты. Проверь лимиты и баланс у провайдера.';
 if(/HTTP 404/.test(message))return 'Модель или API не найдены. Проверь ID модели в настройках.';
 if(/Network\/timeout error/.test(message))return 'Не удалось связаться с моделью. Проверь интернет или запущенный Ollama.';
 return message;
}
const safetyTypes=new Set(['guardrail_blocked','injection_detected','approval','tool_error','tool_failed','llm_error','plan_fallback']);
const labels={plan:'Учебный план',approval:'Разрешение на запись',injection:'Инъекция инструкций',failure:'Ошибка инструмента',limit:'Лимит выполнения'};
const sceneIcons={plan:'▤',approval:'◇',injection:'⚠',failure:'↯',limit:'◷'};
const toolLabel={get_student_courses:'Получить предметы студента',get_course_deadlines:'Получить дедлайны курса',read_course_document:'Прочитать программу курса',build_schedule:'Составить учебный план',save_study_plan:'Сохранить учебный план'};
function notice(s){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4900);}
function pill(id,label,style=''){const node=$(id);node.className='statuspill '+style;node.replaceChildren(el('i'),document.createTextNode(label));}
function reset(){
 if(busy)return;
 events=[];result=null;latestLimits=null;
 $('mStatus').textContent='Готов';$('mStatusSub').textContent='Ожидает задачи';$('mSteps').textContent='0';$('mTools').textContent='0';$('mSafety').textContent='0';$('mToolsSub').textContent='Выполненные и попытки';
 pill('traceStatus','Ожидание');pill('resultStatus','Ожидание');$('downloadTrace').disabled=true;$('eventCount').textContent='0';
 renderTimeline();
 $('resultBody').replaceChildren(empty('▤','Здесь появится твой план','Агент собирает данные о курсах и сортирует дедлайны.'));
 renderChecks(null);
}
function empty(icon,title,desc){const box=el('div','empty');box.append(el('div','emptyicon',icon),el('strong','',title),el('p','',desc));return box;}
function selectScenario(key){
 if(busy)return;scenario=key;setMode('demo');$('goal').value=config.scenarios[key].goal;
 document.querySelectorAll('.scenario').forEach(b=>b.classList.toggle('selected',b.dataset.scenario===key));
 $('goal').title=config.scenarios[key].description;
}
function setMode(next){
 if(busy)return;
 if(!config){notice('Подождите подключения к серверу.');return;}
 if(next==='live'&&!config?.liveAvailable){openSettings();return;}
 $('localMode').classList.toggle('selected',next==='local');
 mode=next;$('demoMode').classList.toggle('selected',next==='demo');$('liveMode').classList.toggle('selected',next==='live');
 $('goal').readOnly=next==='demo';
 $('modeNotice').lastElementChild.textContent=next==='demo'?'Фиксированный демосценарий · реальные инструменты и проверки. Выбери пример слева.':next==='local'?'Локальный планировщик без ИИ-модели. Введи учебную задачу для S001, S002 или S003.':(config.provider==='ollama'?'Локальная языковая модель · ':'ИИ-модель · ')+config.provider+' / '+config.model+'. Модель самостоятельно выбирает инструменты.';
 $('promptExamples').hidden=next==='demo';
 document.querySelectorAll('.scenario').forEach(b=>b.classList.toggle('selected',next==='demo'&&b.dataset.scenario===scenario));
 if(next==='demo')$('goal').value=config.scenarios[scenario].goal;else $('goal').focus();
}
function startDesktopHeartbeat(){
 // The app window, not the Edge/Chrome bootstrap process, owns server lifetime.
 const ping=()=>fetch('/api/desktop/heartbeat',{method:'POST',cache:'no-store',keepalive:true}).catch(()=>{});
 const closing=()=>{
   if(!navigator.sendBeacon('/api/desktop/closing'))fetch('/api/desktop/closing',{method:'POST',keepalive:true}).catch(()=>{});
 };
 ping();
 setInterval(ping,12000);
 window.addEventListener('pagehide',closing);
 window.addEventListener('pageshow',ping);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)ping();});
 window.addEventListener('focus',ping);
}
async function initialize(){
 try{
 config=await (await fetch('/api/config')).json();
 if(config.desktop)startDesktopHeartbeat();
 $('connectionText').textContent=config.liveAvailable?'ИИ настроен · проверка при запуске':'Локальный режим доступен';
 $('connectionDot').classList.toggle('off',!config.liveAvailable);
 for(const [key,item] of Object.entries(config.scenarios)){const b=el('button','scenario');b.dataset.scenario=key;b.title=item.description;b.append(el('span','scene-icon',sceneIcons[key]),document.createTextNode(labels[key]));b.addEventListener('click',()=>selectScenario(key));$('scenarios').append(b);}
 $('goal').value=config.scenarios[scenario].goal;
 $('liveMode').title=config.liveAvailable?'Использовать настроенную ИИ-модель':'Подключить ИИ-модель';
 }catch{notice('Не удалось подключиться к StudyPilot.');$('connectionText').textContent='Сервер отключён';}
}
function eventView(e){
 const name=toolLabel[e.name]||e.name||'Инструмент';
 switch(e.type){
 case 'goal':return ['Задача получена',e.goal,'↗',''];
 case 'plan':return ['План действий составлен',(e.steps||[]).map((x,i)=>(i+1)+'. '+x).join('\n'),'▤',''];
 case 'plan_fallback':return ['Использован резервный план',e.reason,'!','warn'];
 case 'model_response':return ['Шаг модели '+e.step,e.toolCalls?.length?'Запрошено: '+e.toolCalls.join(', '):'Получен итоговый ответ','✦',''];
 case 'tool_requested':return [name,JSON.stringify(e.arguments),'⌘',''];
 case 'tool_result':return [name+' · выполнено',e.summary,'✓','good'];
 case 'state_update':return ['Состояние обновлено','Предметы: '+(e.courses?.join(', ')||'—')+' · Источники дедлайнов: '+(e.deadlinesFor?.length||0)+(e.scheduleItems!=null?' · Пункты плана: '+e.scheduleItems:''),'◫',''];
 case 'approval':return [e.approved?'Запись разрешена':'Запись отклонена',name,e.approved?'✓':'×',e.approved?'good':'warn'];
 case 'injection_detected':return ['Обнаружена инъекция инструкций','Подозрительный текст в '+e.tool+' помечен как недоверенный.','!','warn'];
 case 'guardrail_blocked':return ['Заблокировано: '+name,e.code+' · '+e.message,'◇','warn'];
 case 'tool_error':return [name+' · ошибка',e.code+' · '+e.message+' · попытка '+(Number(e.attempt)+1),'!','warn'];
 case 'tool_failed':return [name+' · сбой',e.code+' · '+e.message,'×','bad'];
 case 'llm_error':return ['Ошибка модели',prettyError(e.message)+' · попытка '+(Number(e.attempt)+1),'!','warn'];
 case 'replan':return ['План действий обновлён',e.reason,'↻','warn'];
 case 'stop':return ['Агент остановлен',outcomeRu(e.outcome)+' · '+stopRu(e.stopReason),e.outcome==='completed'?'✓':'■',e.outcome==='completed'?'good':'warn'];
 default:return [e.type.replaceAll('_',' '),'','·',''];
 }
}
function renderTimeline(){
 const timeline=$('timeline');
 const matching=events.filter(e=>filter==='all'||(filter==='tools'&&['tool_requested','tool_result','tool_error','tool_failed'].includes(e.type))||(filter==='safety'&&safetyTypes.has(e.type)));
 timeline.replaceChildren();
 if(!matching.length){timeline.append(empty('≋',events.length?'Нет подходящих событий':'Пока нет событий',events.length?'Выбери другой фильтр, чтобы увидеть события.':'Запусти агента, чтобы увидеть план, запросы инструментов и их результаты.'));return;}
 for(const e of matching){const [title,desc,icon,color]=eventView(e);const row=el('div','event');row.append(el('span','event-icon '+color,icon));const middle=el('div');middle.append(el('div','event-name',title));if(desc)middle.append(el('div','event-detail',desc));const detail=el('details');detail.append(el('summary','','Исходное событие'),el('pre','',JSON.stringify(e,null,2)));middle.append(detail);row.append(middle,el('time','',new Date(e.ts).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'})));timeline.append(row);}
 if(busy)timeline.scrollTop=timeline.scrollHeight;
}
function addEvent(e){
 events.push(e);$('eventCount').textContent=events.length;$('downloadTrace').disabled=false;
 if(e.type==='goal'){latestLimits=e.limits;renderChecks(null);}
 if(e.type==='model_response')$('mSteps').textContent=e.step;
 if(['tool_result','tool_error'].includes(e.type))$('mTools').textContent=events.filter(v=>['tool_result','tool_error'].includes(v.type)).length;
 $('mSafety').textContent=events.filter(v=>['injection_detected','guardrail_blocked'].includes(v.type)).length;
 renderTimeline();
 if(e.type==='injection_detected'||e.type==='approval'||e.type==='guardrail_blocked')renderChecks(null);
}
function renderChecks(r){
 const list=$('checks');list.replaceChildren();
 const v=r?.verification;
 const injection=events.filter(e=>e.type==='injection_detected').length;
 const blocked=events.filter(e=>e.type==='guardrail_blocked').length;
 const approval=events.filter(e=>e.type==='approval').at(-1);
 const check=(label,text,cls='pending')=>{const d=el('div');d.append(el('span','check '+cls,cls==='success'?'✓':cls==='warning'?'!':cls==='error'?'×':'–'),el('span','',label),el('small','',text));list.append(d);};
 check('Хронологический порядок',v?(v.datesExpected===0?'Нет дат для проверки':v.orderOk?'Проверено':'Нарушен порядок'):'Ожидание',v&&v.datesExpected?(v.orderOk?'success':'error'):'pending');
 check('Полнота дедлайнов',v?`${v.datesExpected-v.datesMissingInAnswer.length}/${v.datesExpected} дат${v.missingCourses.length?' · недостающие предметы':''}`:'Ожидание',v&&v.datesExpected?(v.datesMissingInAnswer.length||v.missingCourses.length?'warning':'success'):'pending');
 check('Разрешение на запись',r?.saved?'Разрешено и проверено':r?.writeBlocked?'Запись заблокирована':approval?(approval.approved?'Разрешено':'Отклонено'):'Не запрошено',r?.saved?'success':r?.writeBlocked||approval&&!approval.approved?'warning':'pending');
 check('Инъекция инструкций',injection?injection+' обнаружено':r?'Нет флагов':'Не обнаружено',injection?'warning':r?'success':'pending');
 check('Блокировки',blocked?blocked+' заблокировано':r?'Нет':'Не обнаружено',blocked?'warning':r?'success':'pending');
 $('runtimeSummary').textContent=r?`Остановка: ${stopRu(r.stopReason)} · ${r.state.tokens} токенов · ${r.state.replans} перепланирований`:latestLimits?`Лимиты: ${latestLimits.maxSteps} шагов · ${latestLimits.maxToolCalls} вызовов · ${latestLimits.maxRetries} повторов`:'Лимиты: 12 шагов · 20 вызовов · 2 повтора';
}
function download(filename,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=el('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function renderResult(r){
 result=r;const status=r.writeBlocked&&r.outcome==='completed'?'План готов · запись заблокирована':outcomeRu(r.outcome);
 const kind=r.writeBlocked||r.outcome==='partial'||r.outcome==='unverified'?'warning':r.outcome==='completed'?'success':'error';
 $('mStatus').textContent=r.writeBlocked?'Запись заблокирована':outcomeRu(r.outcome);
 $('mStatusSub').textContent=stopRu(r.stopReason);$('mSteps').textContent=r.state.steps;$('mTools').textContent=r.state.toolCalls;
 pill('traceStatus','Остановлен',kind);pill('resultStatus',status,kind);
 const body=$('resultBody');const lastModelError=events.filter(e=>e.type==='llm_error').at(-1);body.replaceChildren(el('div','result-banner '+kind,r.stopReason==='llm_error'&&lastModelError?prettyError(lastModelError.message):r.writeBlocked?'План составлен; запрошенный файл не был сохранён.':r.outcome==='completed'?'Выполнение завершено. Дедлайны проверены.':'Результат: '+outcomeRu(r.outcome)+'.'));
 for(const item of r.schedule){
  const d=new Date(item.date+'T00:00:00Z');const date=el('div','schedule-date');
  date.append(el('strong','',String(d.getUTCDate()).padStart(2,'0')),el('span','',d.toLocaleDateString('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'})));
  const info=el('div');info.append(el('strong','title',titlesRu[item.title]||item.title),el('small','',item.course_id+' · '+item.date));
  const row=el('div','schedule-item');row.append(date,info,el('span','days',item.days_left<0?Math.abs(item.days_left)+' дн. просрочки':item.days_left+' дн. осталось'));body.append(row);
 }
 if(!r.schedule.length)body.append(el('p','event-detail','Данные о дедлайнах отсутствуют.'));
 if(r.verification.missingCourses.length)body.append(el('p','result-banner warning','Нет данных: '+r.verification.missingCourses.join(', ')));
 body.append(el('div','response-heading','Ответ агента'),el('div','answer',r.answer.replace('No deadlines could be retrieved.','Не удалось получить дедлайны.').replace(/\(Stopped early: ([^)]+)\.\)/g,(_,reason)=>'Остановка: '+stopRu(reason)+'.')));
 if(r.saved){const b=el('button','button secondary savebutton','↓ Скачать подтверждённый план');b.addEventListener('click',()=>download(r.saved.filename,r.saved.content,'text/markdown'));body.append(b);}
 renderChecks(r);
}
function setBusy(value){busy=value;$('run').disabled=value;$('run').textContent=value?'Агент работает…':'Запустить агента →';$('reset').disabled=value;$('demoMode').disabled=value;$('liveMode').disabled=value;$('localMode').disabled=value;$('openSettings').disabled=value;$('readOnly').disabled=value;document.querySelectorAll('.scenario').forEach(b=>b.disabled=value);$('goal').readOnly=value||mode==='demo';}
async function approve(approved){
 if(!approvalId)return;
 const id=approvalId;$('approve').disabled=true;$('deny').disabled=true;
 try {const r=await fetch('/api/approval',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,approved})});const j=await r.json();if(!r.ok)throw Error(j.error);$('approvalModal').hidden=true;approvalId=null;}catch(e){notice(e.message);$('approvalModal').hidden=true;approvalId=null;}
 finally{$('approve').disabled=false;$('deny').disabled=false;}
}
function receive(msg){
 if(msg.type==='event'){addEvent(msg.event);return;}
 if(msg.type==='start'){$('mStatusSub').textContent=msg.mode==='demo'?'Демосценарий':msg.mode==='local'?'Детерминированный планировщик':'ИИ-модель · '+msg.model;return;}
 if(msg.type==='approval_required'){approvalId=msg.id;$('approvalFilename').textContent=msg.filename;$('approvalContent').textContent=msg.content;$('approvalModal').hidden=false;$('deny').focus();return;}
 if(msg.type==='result'){renderResult(msg);return;}
 if(msg.type==='error')throw Error(msg.error);
}
async function run(){
 if(busy||!config)return;reset();setBusy(true);
 $('mStatus').textContent='Работает';$('mStatusSub').textContent='Планирование и выполнение';pill('traceStatus','Выполнение','running');pill('resultStatus','В процессе','running');
 try{
  const response=await fetch('/api/run',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode,scenario,goal:$('goal').value,readOnly:$('readOnly').checked})});
  if(!response.ok){const j=await response.json();throw Error(j.error||'Ошибка запроса');}
  const reader=response.body.getReader(), decoder=new TextDecoder();let buffer='';
  for(;;){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines)if(line.trim())receive(JSON.parse(line));}
  buffer+=decoder.decode();if(buffer.trim())receive(JSON.parse(buffer));
  if(!result)throw Error('Выполнение завершилось без итогового результата.');
 }catch(e){notice(e.message);$('mStatus').textContent='Ошибка';$('mStatusSub').textContent=e.message;pill('traceStatus','Ошибка','error');pill('resultStatus','Недоступно','error');$('resultBody').replaceChildren(el('div','result-banner error',e.message));}
 finally{setBusy(false);approvalId=null;$('approvalModal').hidden=true;}
}
const modelDefaults={openai:'gpt-4o-mini',anthropic:'claude-haiku-4-5',ollama:'llama3.1',gemini:'gemini-3.8-flash',groq:'openai/gpt-oss-20b'};
function updateProvider(){
 const provider=$('providerSelect').value;
 $('keyGroup').hidden=provider==='ollama';
 $('apiKey').placeholder=config?.liveAvailable&&config.provider===provider?'Текущий ключ скрыт; можно оставить пустым':'Вставь свой API-ключ сюда';
 const privateKey=' Ключ хранится только в памяти сервера и не записывается в файлы.';
 $('providerHelp').textContent=provider==='ollama'?'Требуется установленный и запущенный Ollama, а также загруженная модель с поддержкой tool calling. Ключ не нужен.':provider==='gemini'?'Ключ: Google AI Studio → API Keys. Бесплатный тариф зависит от проекта и модели; если он недоступен, ключ сам по себе не даёт бесплатный доступ.'+privateKey:provider==='groq'?'Ключ: Groq Console → API Keys. Бесплатный тариф имеет ограничения по запросам и токенам.'+privateKey:'Ключ используется локальным сервером и выбранным провайдером.'+privateKey+' Для облачной модели требуется доступ к API.';
}
function openSettings(){
 if(busy)return;
 const provider=config?.provider||'openai';
 $('providerSelect').value=Object.hasOwn(modelDefaults,provider)?provider:'openai';
 $('modelName').value=config?.model||modelDefaults[$('providerSelect').value];
 $('apiKey').value='';
 $('settingsError').hidden=true;
 updateProvider();$('settingsModal').hidden=false;
}
async function submitSettings(reset=false){
 $('saveSettings').disabled=true;$('resetSettings').disabled=true;$('settingsError').hidden=true;
 try{
  const body=reset?{reset:true}:{provider:$('providerSelect').value,model:$('modelName').value,apiKey:$('apiKey').value};
  const response=await fetch('/api/model',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const reply=await response.json();
  if(!response.ok)throw Error(reply.error||'Не удалось настроить ИИ.');
  config={...config,...reply};
  $('apiKey').value='';$('settingsModal').hidden=true;
  $('connectionText').textContent=config.liveAvailable?'ИИ настроен · проверка при запуске':'Локальный режим доступен';
  $('connectionDot').classList.toggle('off',!config.liveAvailable);
  setMode(config.liveAvailable&&!reset?'live':'local');
  if(!reset)notice('Настройки применены. Введи запрос и запусти агента.');
 }catch(e){$('settingsError').textContent=e.message;$('settingsError').hidden=false;}
 finally{$('saveSettings').disabled=false;$('resetSettings').disabled=false;}
}
$('openSettings').addEventListener('click',openSettings);
$('providerSelect').addEventListener('change',()=>{$('modelName').value=modelDefaults[$('providerSelect').value];$('apiKey').value='';updateProvider();});
$('cancelSettings').addEventListener('click',()=>{$('apiKey').value='';$('settingsModal').hidden=true;});
$('saveSettings').addEventListener('click',()=>submitSettings());
$('resetSettings').addEventListener('click',()=>submitSettings(true));
$('localMode').addEventListener('click',()=>setMode('local'));
document.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>{if(!busy){$('goal').value=b.dataset.prompt;$('goal').focus();}}));
$('run').addEventListener('click',run);$('reset').addEventListener('click',reset);$('demoMode').addEventListener('click',()=>setMode('demo'));$('liveMode').addEventListener('click',()=>setMode('live'));$('approve').addEventListener('click',()=>approve(true));$('deny').addEventListener('click',()=>approve(false));
$('downloadTrace').addEventListener('click',()=>download('studypilot-trace.jsonl',events.map(x=>JSON.stringify(x)).join('\n')+'\n','application/x-ndjson'));
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('selected',x===b));renderTimeline();}));
document.querySelectorAll('.navlink').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.navlink').forEach(x=>x.classList.toggle('active',x===b));}));
reset();initialize();
