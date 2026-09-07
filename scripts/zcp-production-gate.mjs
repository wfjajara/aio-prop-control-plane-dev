import assert from 'node:assert/strict';
import { POLICY_CLASS, TERMINAL_STATE, ZcpMissionEngine, createMission } from '../lib/zcp/mission-engine.mjs';

const persisted = [];
const audit = [];
const handlers = {
  DISCOVER: async () => ({ status: 'DISCOVERED', count: 3 }),
  VALIDATE: async () => ({ status: 'VALIDATED', evidence_count: 3 }),
  PERSIST: async () => ({ status: 'PERSISTED', rows: 3 }),
  RECALCULATE: async () => ({ status: 'RECALCULATED', rank_count: 3 })
};

const engine = new ZcpMissionEngine({
  handlers,
  persistence: { async save(mission) { persisted.push({ state: mission.state, cursor: mission.cursor }); } },
  auditSink: { async append(event) { audit.push(event); } },
  gateEvaluator: async ({ action, evidence }) => {
    if (!evidence || !evidence.status) return { pass: false, critical: true, reason: 'INSUFFICIENT_EVIDENCE' };
    if (action.policy_class === POLICY_CLASS.GATE_CONTROLLED && evidence.status === 'INVALID') {
      return { pass: false, critical: true, reason: 'OBJECTIVE_GATE_FAILED' };
    }
    return { pass: true, contract: 'ZCP-PC-v1' };
  }
});

const mission = createMission({
  mission_id: 'ZCP-E2E-AUTHORIZED-CHAIN-001',
  actions: [
    { action_id: 'a1', action_type: 'DISCOVER', policy_class: POLICY_CLASS.AUTO_EXECUTE, idempotency_key: 'zcp-a1' },
    { action_id: 'a2', action_type: 'VALIDATE', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-a2' },
    { action_id: 'a3', action_type: 'PERSIST', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-a3' },
    { action_id: 'a4', action_type: 'RECALCULATE', policy_class: POLICY_CLASS.AUTO_EXECUTE, idempotency_key: 'zcp-a4' }
  ]
});

const result = await engine.run(mission);
assert.equal(result.state, TERMINAL_STATE.MISSION_COMPLETE);
assert.equal(result.cursor, 4);
assert.equal(result.metrics.manual_continuations, 0);
assert.equal(result.metrics.duplicate_executions, 0);
assert.ok(audit.some((x) => x.state === 'NEXT_ACTION_SELECTED'));
assert.ok(audit.some((x) => x.state === TERMINAL_STATE.MISSION_COMPLETE));

const failingEngine = new ZcpMissionEngine({
  handlers: { BAD: async () => null },
  persistence: { async save() {} },
  auditSink: { async append() {} },
  gateEvaluator: async ({ evidence }) => evidence ? { pass: true } : { pass: false, critical: true, reason: 'INSUFFICIENT_EVIDENCE' }
});
const failing = createMission({
  mission_id: 'ZCP-E2E-FAIL-CLOSED-001',
  actions: [{ action_id: 'f1', action_type: 'BAD', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-f1' }]
});
const failed = await failingEngine.run(failing);
assert.equal(failed.state, TERMINAL_STATE.FAILED_CRITICAL_GATE);

const approvalEngine = new ZcpMissionEngine({
  handlers: { APPLY: async () => ({ status: 'APPLIED' }) },
  persistence: { async save() {} },
  auditSink: { async append() {} }
});
const approvalMission = createMission({
  mission_id: 'ZCP-E2E-APPROVAL-001',
  actions: [{ action_id: 'h1', action_type: 'APPLY', policy_class: POLICY_CLASS.HUMAN_APPROVAL, idempotency_key: 'zcp-h1' }]
});
const held = await approvalEngine.run(approvalMission);
assert.equal(held.state, TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED);
const resumed = await approvalEngine.run(held, { approvals: { h1: true } });
assert.equal(resumed.state, TERMINAL_STATE.MISSION_COMPLETE);
assert.equal(resumed.metrics.manual_continuations, 0);

console.log(JSON.stringify({
  status: 'ZCP_PRODUCTION_GATE_PASS',
  contract: 'ZCP-PC-v1',
  authorized_chain: {
    terminal_state: result.state,
    actions_executed: result.cursor,
    manual_continuation_rate_pct: 0,
    duplicate_execution_count: result.metrics.duplicate_executions,
    audited_transitions: audit.length
  },
  fail_closed: true,
  approval_resume: {
    held_state: held.trace.find((x) => x.state === TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED)?.state || TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED,
    final_state: resumed.state,
    manual_continue_command_required: false
  }
}));
