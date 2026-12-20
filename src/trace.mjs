import fs from 'node:fs';
import path from 'node:path';
import { redact } from './guardrails.mjs';

// Execution trace: ONLY observable actions and short summaries (no hidden reasoning, no secrets).
export class Trace {
  constructor() { this.events = []; }
  add(type, data = {}) {
    const event = { seq: this.events.length + 1, ts: new Date().toISOString(), type, ...redact(data) };
    this.events.push(event);
    return event;
  }
  of(type) { return this.events.filter((e) => e.type === type); }
  save(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, this.events.map((e) => JSON.stringify(e)).join('\n') + '\n');
    return file;
  }
}
