import { ScriptedModel, call, say } from './llm/scripted.mjs';
import { renderPlanText } from './schedule.mjs';

// OFFLINE DEMO ONLY: a scripted "model" that replays a sensible tool sequence so the project
// can be shown without an API key. Real runs use createModel() and the LLM chooses the tools.
export function demoModel(studentId = 'S001') {
  const lastResult = (messages, name) => {
    const m = [...messages].reverse().find((x) => x.role === 'tool' && x.name === name);
    return m ? JSON.parse(m.content).result : null;
  };
  return new ScriptedModel({
    plans: [{ text: JSON.stringify({ steps: ['Get courses', 'Get deadlines per course', 'Build schedule', 'Write plan'] }), toolCalls: [] }],
    steps: [
      call('get_student_courses', { student_id: studentId }),
      (m) => { const c = lastResult(m, 'get_student_courses')?.courses ?? []; return { text: '', toolCalls: c.map((id, i) => ({ id: `d${i}`, name: 'get_course_deadlines', arguments: { course_id: id } })) }; },
      call('build_schedule', { student_id: studentId }),
      (m) => { const s = lastResult(m, 'build_schedule'); return say(renderPlanText(s.items, s.missing_courses)); },
    ],
  });
}
