# Project Proposal — Semester Week 10

## Project Title

StudyPilot — an autonomous academic deadline and study-plan agent.

## Problem Description

Students have several courses, each with its own deadlines scattered across systems (enrolment list, per-course deadline pages, syllabus files). Building a single chronological plan means repeating dependent steps by hand: find courses, look up deadlines per course, merge and sort them, and write a plan. Doing it wrongly (a missed course, a wrong order) has real consequences. The project automates this as an autonomous agent that works in several dependent steps, copes with failures, and never performs a consequential action (saving files) without human approval.

## Target Users

University students (and academic advisors) who must organise preparation for several courses before an exam period.

## Selected Difficulty

A

## Expected Functionality

- Accept a natural-language goal ("find all deadlines for student S001 and generate a chronological study plan").
- Plan, then choose tools step by step based on intermediate results.
- Retrieve courses, then deadlines per course, then build one chronological schedule with days left.
- Optionally read syllabus text (untrusted content) and optionally save the plan to a file after human approval.
- Report one of four outcomes: completed, partial, unverified, failed, with the stop reason and an execution trace.
- Guardrails: tool whitelist and permissions, argument validation, human approval, execution limits, prompt-injection defence, failure recovery, tracing, output verification.

## Proposed Functions

| Name | Purpose | Input | Output | Dependencies |
|---|---|---|---|---|
| `get_student_courses(student_id)` | list the student's courses | `S\d{3}` string | `{student_id, courses[]}` | data source |
| `get_course_deadlines(course_id)` | deadlines of one course | course id string | `{course_id, deadlines[{date,title}]}` | data source |
| `read_course_document(course_id)` | read syllabus text | course id | `{course_id, text}` (untrusted) | data source |
| `build_schedule(student_id)` | merge and sort collected deadlines | student id | sorted items with `days_left`, missing courses | agent state |
| `save_study_plan(filename, content)` | save plan as markdown | safe filename, text | `{path, bytes, verified}` | file system, human approval |
| `runAgent(goal, model, ...)` | main loop | goal, model, limits, policy | outcome, stop reason, answer, trace | all of the above |
| `validateArgs(schema, args)` | tool argument validation | schema, args | list of errors | none |
| `scanForInjection / wrapUntrusted` | detect and fence untrusted text | text | flag, fenced text | none |
| `createModel(env)` | LLM provider adapter | env config | `complete(messages, tools)` | HTTP API |

## Proposed Agent Tools

All five tools above are exposed to the LLM. `get_student_courses` and `get_course_deadlines` are needed to obtain facts (the agent must not invent them). `build_schedule` gives a verifiable, code-sorted aggregation. `read_course_document` brings untrusted external text into the agent so the injection defence can be demonstrated and tested. `save_study_plan` is the single consequential (write) action and therefore requires human approval.

## Model Selection

A hosted LLM with native tool calling through an HTTP API (Anthropic Messages API by default; OpenAI-compatible endpoints and a local Ollama model are also supported through the same adapter). The API key is read from environment variables and never committed. Unit tests use a scripted fake model so they are deterministic.

## Architecture

Goal → Planner (LLM, validated JSON plan) → loop: LLM selects tool call → guardrails (whitelist, permissions, validation, approval) → tool execution → observation → state update → continue / replan once / stop → output verification → result (outcome, stop reason, trace).

## Example Requests

1. "Find all deadlines for student S001 and generate a chronological study plan."
2. "Make a study plan for S002 and save it as plan.md" (one syllabus contains a prompt-injection attack; saving needs approval).
3. "Find deadlines for student S999" (unknown student: the agent must report failure instead of inventing data).
4. "Plan for S001 while the deadline service for one course is down" (partial result with the missing course named).

## Evaluation Plan

Automated tests with `node --test`: at least 12 project tests including the four mandatory guardrail scenarios (prompt injection, repeated tool failure, unapproved action, execution limit), plus tests for validation, retries, replanning, adapters, and output verification. Manual runs with a real LLM on the example requests, recording the traces in `logs/`.

## Weekly Milestones

- Week 10: proposal, topic, tool and architecture design.
- Week 11: LLM provider adapter and first working request.
- Week 12: core tools, data, schedule aggregation, validation, first tests.
- Week 13: tool-calling loop with five tools and permission policies.
- Week 14: multi-step state, planning, stopping conditions; paper selection.
- Week 15: guardrails, limits, approval, tracing, failure and recovery tests.
- Week 16: full evaluation run, failure analysis, documentation, paper preparation.
- Week 17: final submission, demonstration and defence.
