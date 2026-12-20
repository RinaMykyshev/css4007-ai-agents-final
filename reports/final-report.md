# Final Report

## Fork URL and Final Commit Hash

Fork URL: fill in your GitHub fork link before submitting.
Final commit hash: fill in the output of `git rev-parse HEAD` before submitting.

## Demonstrated Level and Functionality

Level A. One autonomous agent (StudyPilot) pursues a multi-step goal: plan, select tools, execute, observe, update state, replan once on permanent failure, stop, and verify the result. Five tools; outcomes completed / partial / unverified / failed; execution trace per run.

## Setup and Execution

Node.js 22+, no dependencies. `npm test` runs all tests. `npm run demo` runs an offline scripted demo (not LLM tool selection). For the real agent copy `.env.example` to `.env`, set `LLM_PROVIDER`, `LLM_API_KEY` (and optionally `LLM_MODEL`), then `npm start -- "<goal>"`. Flags: `--read-only`, `--auto-approve`. See README.md.

## Architecture and Decisions

Planner → bounded loop (LLM selects tool call → whitelist → permission policy → schema validation → human approval → execution with retries → observation → state update) → output verification. Key decisions: the LLM never sorts or merges data (code does, so results are verifiable); every guardrail is enforced in code, not in the prompt; one provider-independent message format with adapters; a scripted fake model only for deterministic tests; zero dependencies to keep the project simple to run and explain.

## Evaluation Results and Limitations

`npm test`: all tests pass, including the four mandatory guardrail scenarios (G1 prompt injection, G2 repeated tool failure, G3 unapproved action, G4 execution limits) and extra checks (violation budget, read-only policy, secret redaction, provider adapters, retries, replanning, output verification). Limitations: data is mock; unit tests use a scripted model, so real-LLM behaviour must be shown in the live demo; the injection scanner is pattern-based and is only a signal, the real protection is the code-enforced tool restrictions; adapters were unit-tested with fake HTTP, live API behaviour depends on the chosen provider and model.

## Tool Selection Evidence (C/A)

Tools are registered with names, descriptions and JSON schemas and passed to the LLM on every step; the model returns tool calls which the agent executes. Evidence is stored in traces (`logs/run-*.jsonl`: `tool_requested`, `tool_result`, `state_update`). Attach one trace from a real-LLM run of the first example request.

## State, Multi-step Trace, and Guardrails (A)

State: goal, plan, courses, deadlines per course, failures, counters, stop reason. Trace events: goal, plan, model_response, tool_requested, guardrail_blocked, approval, tool_result, tool_error, state_update, replan, injection_detected, stop. Guardrails are listed in README.md with their tests (G1–G6).

## Research Paper and Presentation (A)

NetInjectBench (Shayoni, Shoaib, Hossain, Mridha), arXiv 2607.10490, 11 July 2026. Details in `reports/paper-selection.md`. Connection to the project: execution-time authorization gates plus untrusted-content separation.

## AI Assistance Disclosure

I used Claude (Anthropic, claude.ai) to generate the initial implementation, tests and documentation of this project from the course requirements. I then ran the test suite, read and studied the code, and I can explain its architecture and decisions. Edit this statement so that it accurately describes what you personally did.
