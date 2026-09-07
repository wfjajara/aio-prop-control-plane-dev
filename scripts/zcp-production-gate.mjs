import assert from 'node:assert/strict';
import { POLICY_CLASS, TERMINAL_STATE, ZcpMissionEngine, createMission } from '../lib/zcp/mission-engine.mjs';
import { validateExecutiveExplanation } from '../lib/jarvis/executive-explanation.mjs';

const explain = (policy_class, objective, command) => ({
  executive_objective: objective,
  behind_the_scenes: 'Jarvis executa a etapa técnica, registra evidência e atualiza o estado da missão automaticamente.',
  why_required: 'Esta etapa é necessária para avançar a missão com evidência verificável e sem depender de um comando manual de continuação.',
  expected_result: 'A missão avança para a próxima etapa somente depois que o resultado técnico for validado e persistido.',
  consequence_if_skipped: 'A cadeia ficaria incompleta e o próximo passo poderia ser executado sem a evidência necessária.',
  action_class: policy_class,
  technical_command: command,
  user_intervention: policy_class === POLICY_CLASS.HUMAN_APPROVAL
});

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
    { action_id: 'a1', action_type: 'DISCOVER', policy_class: POLICY_CLASS.AUTO_EXECUTE, idempotency_key: 'zcp-a1', ...explain(POLICY_CLASS.AUTO_EXECUTE, 'Descobrir os itens necessários para iniciar a cadeia autorizada.', 'discover --scope authorized') },
    { action_id: 'a2', action_type: 'VALIDATE', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-a2', ...explain(POLICY_CLASS.GATE_CONTROLLED, 'Validar a evidência antes de permitir qualquer persistência.', 'validate --evidence required') },
    { action_id: 'a3', action_type: 'PERSIST', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-a3', ...explain(POLICY_CLASS.GATE_CONTROLLED, 'Persistir somente resultados que passaram pelos gates objetivos.', 'persist --only-gated-results') },
    { action_id: 'a4', action_type: 'RECALCULATE', policy_class: POLICY_CLASS.AUTO_EXECUTE, idempotency_key: 'zcp-a4', ...explain(POLICY_CLASS.AUTO_EXECUTE, 'Recalcular o estado final e concluir a missão sem intervenção manual.', 'recalculate --final-state') }
  ]
});

assert.equal(mission.contract, 'ZCP-PC-v1+JEEL-v1');
assert.equal(mission.next_action_contract, 'JEEL-NEXT-ACTION-v1');
const result = await engine.run(mission);
assert.equal(result.state, TERMINAL_STATE.MISSION_COMPLETE);
assert.equal(result.cursor, 4);
assert.equal(result.metrics.manual_continuations, 0);
assert.equal(result.metrics.duplicate_executions, 0);
assert.ok(audit.some((x) => x.state === 'EXECUTIVE_EXPLANATION_READY'));
assert.ok(audit.some((x) => x.state === 'NEXT_ACTION_SELECTED'));
assert.ok(audit.some((x) => x.state === TERMINAL_STATE.MISSION_COMPLETE));
assert.equal(result.results.a1.executive_view.user_intervention_required, false);
assert.equal(result.results.a1.executive_view.action_class, POLICY_CLASS.AUTO_EXECUTE);
assert.equal(result.results.a1.technical_view.technical_command, 'discover --scope authorized');
assert.equal(result.results.a1.technical_view.action_class, POLICY_CLASS.AUTO_EXECUTE);

const badExplanation = {
  action_id: 'bad-jeel',
  action_type: 'DISCOVER',
  policy_class: POLICY_CLASS.AUTO_EXECUTE,
  idempotency_key: 'bad-jeel-key'
};
const invalidJeel = validateExecutiveExplanation(badExplanation);
assert.equal(invalidJeel.pass, false);
assert.equal(invalidJeel.reason, 'JEEL_EXECUTIVE_EXPLANATION_INCOMPLETE');
assert.ok(invalidJeel.missing.includes('technical_command'));
assert.ok(invalidJeel.missing.includes('action_class'));

const mismatch = validateExecutiveExplanation({
  action_id: 'mismatch', action_type: 'DISCOVER', policy_class: POLICY_CLASS.AUTO_EXECUTE, idempotency_key: 'mismatch-key',
  ...explain(POLICY_CLASS.GATE_CONTROLLED, 'Testar divergência entre classe e política.', 'noop')
});
assert.equal(mismatch.pass, false);
assert.equal(mismatch.reason, 'JEEL_ACTION_CLASS_POLICY_MISMATCH');

const failingEngine = new ZcpMissionEngine({
  handlers: { BAD: async () => null },
  persistence: { async save() {} },
  auditSink: { async append() {} },
  gateEvaluator: async ({ evidence }) => evidence ? { pass: true } : { pass: false, critical: true, reason: 'INSUFFICIENT_EVIDENCE' }
});
const failing = createMission({
  mission_id: 'ZCP-E2E-FAIL-CLOSED-001',
  actions: [{ action_id: 'f1', action_type: 'BAD', policy_class: POLICY_CLASS.GATE_CONTROLLED, idempotency_key: 'zcp-f1', ...explain(POLICY_CLASS.GATE_CONTROLLED, 'Bloquear uma etapa que não produza evidência suficiente.', 'bad --expect-fail-closed') }]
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
  actions: [{ action_id: 'h1', action_type: 'APPLY', policy_class: POLICY_CLASS.HUMAN_APPROVAL, idempotency_key: 'zcp-h1', ...explain(POLICY_CLASS.HUMAN_APPROVAL, 'Aplicar uma mudança estrutural somente depois da aprovação explícita do usuário.', 'apply --structural-change') }]
});
const held = await approvalEngine.run(approvalMission);
assert.equal(held.state, TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED);
assert.equal(held.current_executive_view.user_intervention_required, true);
assert.equal(held.current_technical_view.technical_command, 'apply --structural-change');
const resumed = await approvalEngine.run(held, { approvals: { h1: true } });
assert.equal(resumed.state, TERMINAL_STATE.MISSION_COMPLETE);
assert.equal(resumed.metrics.manual_continuations, 0);

console.log(JSON.stringify({
  status: 'ZCP_PRODUCTION_GATE_PASS',
  contract: 'ZCP-PC-v1+JEEL-v1',
  next_action_contract: 'JEEL-NEXT-ACTION-v1',
  authorized_chain: {
    terminal_state: result.state,
    actions_executed: result.cursor,
    manual_continuation_rate_pct: 0,
    duplicate_execution_count: result.metrics.duplicate_executions,
    audited_transitions: audit.length
  },
  executive_explanation_layer: {
    contract: 'JEEL-v1',
    required_fields_enforced: true,
    missing_explanation_fail_closed: true,
    action_classes: Object.values(POLICY_CLASS),
    action_class_policy_consistency_enforced: true,
    technical_command_separated: true,
    user_intervention_explicit: true
  },
  fail_closed: true,
  approval_resume: {
    held_state: held.trace.find((x) => x.state === TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED)?.state || TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED,
    final_state: resumed.state,
    manual_continue_command_required: false
  }
}));
