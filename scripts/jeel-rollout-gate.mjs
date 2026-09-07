import assert from 'node:assert/strict';
import {
  JEEL_CONTRACT,
  RECOMMENDATION_SURFACE,
  REQUIRED_ROLLOUT_SURFACES,
  produceJarvisRecommendation,
  validateRolloutCoverage
} from '../lib/jarvis/recommendation-producer.mjs';

const makeAction = (policyClass, id) => ({
  action_id: id,
  action_type: 'NEXT_ACTION',
  policy_class: policyClass,
  action_class: policyClass,
  idempotency_key: `jeel-rollout-${id}`,
  technical_command: `jarvis --execute ${id}`,
  executive_objective: `Executar ${id} com objetivo claro para supervisão.`,
  behind_the_scenes: 'Jarvis roteia a tarefa para a superfície responsável, preserva o comando técnico e registra a explicação executiva.',
  why_required: 'A recomendação precisa usar o mesmo contrato em qualquer origem para evitar formatos inconsistentes entre workstreams.',
  expected_result: 'Toda próxima ação é apresentada com contexto executivo e comando técnico separado, independentemente da superfície de origem.',
  consequence_if_skipped: 'Uma superfície legada poderia voltar a emitir apenas comando técnico sem explicação executiva.',
  user_intervention: policyClass === 'HUMAN_APPROVAL'
});

const registrations = REQUIRED_ROLLOUT_SURFACES.map((surface, index) => ({
  surface,
  recommendation: produceJarvisRecommendation({
    surface,
    workstream: surface === RECOMMENDATION_SURFACE.WORKSTREAM ? 'ACTIVE_WORKSTREAM_GENERIC' : null,
    action: makeAction(index === 4 ? 'GATE_CONTROLLED' : 'AUTO_EXECUTE', `surface-${index + 1}`)
  })
}));

const coverage = validateRolloutCoverage(registrations);
assert.equal(coverage.pass, true);
assert.deepEqual(new Set(coverage.registered_surfaces), new Set(REQUIRED_ROLLOUT_SURFACES));

for (const { recommendation } of registrations) {
  assert.equal(recommendation.contract, JEEL_CONTRACT);
  assert.ok(recommendation.executive_view.objective.length > 8);
  assert.ok(recommendation.executive_view.behind_the_scenes.length > 8);
  assert.ok(recommendation.executive_view.why_required.length > 8);
  assert.ok(recommendation.executive_view.expected_result.length > 8);
  assert.ok(recommendation.technical_view.technical_command.startsWith('jarvis --execute'));
  assert.equal(recommendation.action_class, recommendation.policy_class);
}

const missingCoverage = validateRolloutCoverage(registrations.filter((x) => x.surface !== RECOMMENDATION_SURFACE.AGENT));
assert.equal(missingCoverage.pass, false);
assert.equal(missingCoverage.reason, 'JEEL_ROLLOUT_SURFACE_MISSING');
assert.ok(missingCoverage.missing_surfaces.includes(RECOMMENDATION_SURFACE.AGENT));

assert.throws(() => produceJarvisRecommendation({
  surface: RECOMMENDATION_SURFACE.ORCHESTRATOR,
  action: {
    action_id: 'legacy-no-jeel',
    action_type: 'NEXT_ACTION',
    policy_class: 'AUTO_EXECUTE',
    action_class: 'AUTO_EXECUTE',
    idempotency_key: 'legacy-no-jeel',
    technical_command: 'legacy command',
    user_intervention: false
  }
}), /JEEL_EXECUTIVE_EXPLANATION_INCOMPLETE/);

console.log(JSON.stringify({
  status: 'JEEL_ROLLOUT_PASS',
  contract: JEEL_CONTRACT,
  registered_surfaces: REQUIRED_ROLLOUT_SURFACES,
  all_registered_surfaces_enforced: true,
  missing_surface_fail_closed: true,
  legacy_recommendation_fail_closed: true,
  technical_command_separated: true,
  executive_explanation_required: true,
  workstream_policy: 'ALL_ACTIVE_WORKSTREAMS_USE_GENERIC_WORKSTREAM_ADAPTER'
}));
