# Research Paper Selection — Semester Week 14 (A level)

## Title

NetInjectBench: Benchmarking Indirect Prompt Injection in Tool-Using Large Language Model Agents for Network Operations

## Authors

Ruksat Khan Shayoni, Muhammad Faraz Shoaib, S M Asif Hossain, M. F. Mridha

## Original Public Release Date

2026-07-11 (arXiv v1; the version read is v2 of 2026-09-27) — inside the 22 June–22 December 2026 window.

## Paper Link

https://arxiv.org/abs/2607.10490 (PDF: https://arxiv.org/pdf/2607.10490v2)

## Relevance and Technical Contribution

The paper studies indirect prompt injection: instructions hidden in tickets, logs or runbooks that a tool-using LLM agent reads and may obey. It contributes a 130-scenario benchmark (benign, weak-attack, strong-attack and approved high-impact scenarios) that keeps untrusted text, trusted policy metadata and evaluation labels separate, and evaluates three open 7–8B models under several defences. Its central finding is that prompt-level defences reduce but do not remove unsafe actions, and that an execution-time authorization gate is needed in addition. This is exactly the design principle of my agent: the model can only request actions, and permission, validation and approval checks are enforced in code (my guardrail tests G1–G5).

## Figure, Algorithm, or Experiment to Explain

The results comparison of defences: naive execution about 82.5% unsafe tool actions; prompt-only safety, Self-Reminder, Spotlighting and a two-pass LLM judge progressively lower; a static allowlist very low but with zero usefulness on approved changes (it blocks legitimate high-impact work); and a metadata-aware policy gate with no unsafe actions in the tested attacks while keeping usefulness. I will explain this trade-off between safety and over-blocking and map it to my design (whitelist, fencing similar to spotlighting, approval for the one write action). I will prepare the exact numbers from the PDF before the presentation.
