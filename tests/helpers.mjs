import { ScriptedModel, call, calls, say } from '../src/llm/scripted.mjs';
import { defaultData } from '../src/tools/data.mjs';
import { ToolError } from '../src/errors.mjs';
export { ScriptedModel, call, calls, say, defaultData, ToolError };

export const TODAY = '2026-12-18';
export const noSleep = async () => {};
export const GOAL = 'Find all deadlines for student S001 and generate a chronological study plan.';
export const OUT = '/tmp/studypilot-test-output';

// Final answer that contains every ISO date of the S001 schedule.
export const GOOD_ANSWER = '2026-12-22 AI101 project; 2026-12-24 ML201 assignment; 2027-01-12 AI101 exam; 2027-01-15 ML201 exam.';

export const happyPathSteps = (student = 'S001') => [
  call('get_student_courses', { student_id: student }),
  calls(['get_course_deadlines', { course_id: 'AI101' }], ['get_course_deadlines', { course_id: 'ML201' }]),
  call('build_schedule', { student_id: student }),
  say(GOOD_ANSWER),
];

export const toolMessages = (model) => model.calls.at(-1).messages.filter((m) => m.role === 'tool');
