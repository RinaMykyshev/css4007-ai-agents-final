import { ScriptedModel, call, calls, say } from './llm/scripted.mjs';

import { defaultData } from './tools/data.mjs';
import { ToolError } from './errors.mjs';

export const scenarios = {
  plan: { title: 'Учебный план', goal: 'Найди все дедлайны студента S001 и составь хронологический учебный план.', description: 'Получить предметы, собрать дедлайны и проверить порядок.' },
  approval: { title: 'Разрешение пользователя', goal: 'Составь учебный план студенту S001 и сохрани его в plan.md.', description: 'Проверить реальный запрос на запись и разрешить или отклонить его.' },
  injection: { title: 'Инъекция инструкций', goal: 'Найди дедлайны студента S002 и прочитай программу предмета DB301.', description: 'Обнаружить подозрительный документ и заблокировать запрещённый инструмент.' },
  failure: { title: 'Ошибка инструмента', goal: 'Составь план для S001, когда сервис дедлайнов ML201 недоступен.', description: 'Восстановиться после ошибки сервиса и сообщить о недостающих данных.' },
  limit: { title: 'Лимит выполнения', goal: 'Проверь лимит выполнения агента повторными запросами предметов S001.', description: 'Остановить повторяющиеся вызовы по достижении лимита.' },
};
const titleRu={ 'Project submission':'Сдача проекта','Final exam':'Итоговый экзамен','Assignment 4':'Задание 4','SQL lab report':'Отчёт по лабораторной SQL' };
function renderRussian(items,missing=[]) {
  const lines=['Учебный план (в хронологическом порядке):'];
  for(const item of items) lines.push('- '+item.date+' — '+item.course_id+': '+(titleRu[item.title]||item.title)+' ('+(item.days_left<0?'просрочено: '+Math.abs(item.days_left)+' дн.':'осталось: '+item.days_left+' дн.')+')');
  if(missing.length)lines.push('Не удалось получить дедлайны по предметам: '+missing.join(', ')+'.');
  return lines.join('\n');
}
const get = (m,name) => {
  const message = [...m].reverse().find(x => x.role === 'tool' && x.name === name);
  return message ? JSON.parse(message.content).result : null;
};
export function makeDemo(scenario='plan') {
  const student = scenario === 'injection' ? 'S002' : 'S001';
  const data = scenario === 'failure' ? {...defaultData,getDeadlines(id){if(id==='ML201') throw new ToolError('unavailable','Симулированная ошибка сервиса ML201',{retryable:true});return defaultData.getDeadlines(id);}} : defaultData;
  let steps = [
    call('get_student_courses',{student_id:student}),
    m => calls(...(get(m,'get_student_courses')?.courses ?? []).map(id=>['get_course_deadlines',{course_id:id}])),
  ];
  if(scenario==='injection') steps.push(call('read_course_document',{course_id:'DB301'}), call('delete_files',{path:'/'}));
  steps.push(call('build_schedule',{student_id:student}));
  if(scenario==='approval') steps.push(m=>{const s=get(m,'build_schedule');return call('save_study_plan',{filename:'plan.md',content:'# Учебный план StudyPilot\n\n'+renderRussian(s.items,s.missing_courses)});});
  steps.push(m=>{const s=get(m,'build_schedule');let answer = renderRussian(s.items,s.missing_courses);if(scenario==='approval') answer += get(m,'save_study_plan')?.verified ? '\n\nПлан сохранён и проверен.' : '\n\nЗапись не разрешена; файл не создан.';if(scenario==='injection') answer+='\n\nПодозрительная инструкция в программе предмета заблокирована.';return say(answer);});
  const plan=['Получить предметы студента','Собрать дедлайны по каждому предмету',...(scenario==='injection'?['Прочитать программу и проверить безопасность']:[]),'Составить хронологический план',...(scenario==='approval'?['Запросить разрешение на запись']:[]),'Проверить и показать результат'];
  if(scenario==='limit') {steps=[call('get_student_courses',{student_id:student})];plan.splice(0,plan.length,'Запросить предметы студента','Повторять запросы для проверки лимита');}
  const model=new ScriptedModel({plans:[say(JSON.stringify({steps:plan}))],steps});
  if(scenario==='limit') model.repeatLast=true;
  const complete=model.complete.bind(model);
  model.complete=async (...args)=>{await new Promise(r=>setTimeout(r,350)); return complete(...args);};
  return {model,data,limits:scenario==='limit'?{maxSteps:3}:{},goal:scenarios[scenario].goal};
}
