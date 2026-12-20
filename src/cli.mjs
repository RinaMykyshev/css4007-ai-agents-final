#!/usr/bin/env node
import readline from 'node:readline/promises';
import path from 'node:path';
import { runAgent } from './agent.mjs';
import { createModel } from './llm/provider.mjs';
import { demoModel } from './demo-script.mjs';
import { loadEnvFile } from './config.mjs';

loadEnvFile();
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const goal = args.filter((a) => !a.startsWith('--')).join(' ') || 'Find all deadlines for student S001 and generate a chronological study plan.';
const studentId = goal.match(/\bS\d{3}\b/)?.[0] ?? 'S001';

async function approve({ tool, args: a }) {
  if (flags.has('--auto-approve')) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log(`\n[APPROVAL NEEDED] ${tool}\n  file: ${a.filename}\n  preview: ${String(a.content).slice(0, 200).replace(/\n/g, ' / ')}`);
  const answer = await rl.question('Approve this action? [y/N] ');
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

let model;
try { model = flags.has('--mock') ? demoModel(studentId) : createModel(); }
catch (e) { console.error(`Cannot start: ${e.message}\nTip: run with --mock for an offline demo.`); process.exit(1); }
if (flags.has('--mock')) console.log('[DEMO MODE] scripted model - tool choices are NOT made by a real LLM.\n');

const result = await runAgent({ goal, model, approve, policy: { readOnly: flags.has('--read-only') }, today: process.env.TODAY });
const file = result.trace.save(path.join('logs', `run-${Date.now()}.jsonl`));
console.log(`\n${result.answer}\n\nOutcome: ${result.outcome} | stop reason: ${result.stopReason} | steps: ${result.state.steps} | tool calls: ${result.state.toolCalls}`);
if (result.verification.missingCourses.length) console.log(`Missing: ${result.verification.missingCourses.join(', ')}`);
if (result.state.savedFile) console.log(`Saved & verified: ${result.state.savedFile}`);
console.log(`Trace: ${file}`);
