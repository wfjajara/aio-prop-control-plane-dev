# Jarvis Executive Explanation Layer (JEEL) v1

## Purpose
JEEL is the permanent communication contract between Jarvis, the Control Plane, Orchestrator, agents, the future Central Operacional, active workstreams, and the user. Technical execution remains fully detailed for agents, while every user-facing NEXT_ACTION also carries a plain-language executive explanation.

## Required fields for every technical NEXT_ACTION
- `executive_objective` — what we are trying to achieve.
- `behind_the_scenes` — what Jarvis/agents will do technically behind the scenes.
- `why_required` — why the step is necessary now.
- `expected_result` — what changes if the step succeeds.
- `consequence_if_skipped` — material consequence of skipping the step; optional only when there is no material consequence.
- `action_class` — canonical class matching `policy_class`.
- `policy_class` — `AUTO_EXECUTE`, `GATE_CONTROLLED`, or `HUMAN_APPROVAL`.
- `technical_command` — full technical instruction kept separate from the executive explanation.
- `user_intervention` — explicit boolean indicating whether the user must intervene.

## Action classes
- 🟢 `AUTO_EXECUTE` — technical execution already authorized; Jarvis may execute and continue automatically.
- 🟡 `GATE_CONTROLLED` — Jarvis may execute, but continuation is controlled by objective gates and remains fail-closed.
- 🔴 `HUMAN_APPROVAL` — structural/material decision; execution pauses until explicit approval. After approval, ZCP resumes automatically from the saved checkpoint.

## Cross-surface rollout contract
Every Jarvis recommendation producer must route through `JEEL-NEXT-ACTION-v1`. The canonical registered surfaces are:
- `CONTROL_PLANE`
- `ORCHESTRATOR`
- `AGENT`
- `CENTRAL_OPERACIONAL`
- `WORKSTREAM`

`WORKSTREAM` is the mandatory generic adapter for all active project workstreams and chats. A workstream does not get a legacy or reduced recommendation format merely because it predates JEEL. New recommendations in existing/open workstreams must use the canonical JEEL presentation contract. Historical messages are not rewritten retroactively.

Any future recommendation-producing surface must be added to the rollout registry and pass the JEEL Rollout Gate before being treated as canonical.

## Fail-closed rules
An action must not execute or be emitted as a canonical user-facing NEXT_ACTION if the required executive explanation is incomplete or inconsistent with its policy class. `HUMAN_APPROVAL` requires `user_intervention=true`. Non-human classes require `user_intervention=false`. Missing registered rollout surfaces also fail closed.

## Separation of concerns
The executive layer never replaces, shortens, or weakens the underlying technical command. The technical instruction remains available separately for execution and audit. JEEL exists so a non-technical supervisor can understand purpose, activity, result, consequence, and intervention requirements.

## Central Operacional contract
Future Central Operacional views should render, at minimum: action class, objective, behind-the-scenes activity, why required, expected result, consequence if skipped when material, current status, whether user intervention is required, and the technical command in a separate technical view.

## Compatibility
JEEL must not weaken ZCP-PC, Golden Dataset, Strict Gate, Evidence Contract, Auth/RLS, tenant isolation, or any other canonical gate. It is an explanatory and supervisory layer over the existing execution contracts.
