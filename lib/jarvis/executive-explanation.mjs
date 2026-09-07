export const ACTION_CLASS_LABEL = Object.freeze({
  AUTO_EXECUTE: '🟢 Execução técnica — AUTO_EXECUTE',
  GATE_CONTROLLED: '🟡 Decisão recomendada — GATE_CONTROLLED',
  HUMAN_APPROVAL: '🔴 Decisão estrutural — HUMAN_APPROVAL'
});

export const REQUIRED_EXECUTIVE_FIELDS = Object.freeze([
  'executive_objective',
  'behind_the_scenes',
  'why_required',
  'expected_result',
  'user_intervention'
]);

export function validateExecutiveExplanation(action) {
  const missing = REQUIRED_EXECUTIVE_FIELDS.filter((field) => {
    const value = action?.[field];
    if (field === 'user_intervention') return typeof value !== 'boolean';
    return typeof value !== 'string' || value.trim().length < 8;
  });

  if (action?.consequence_if_skipped != null) {
    if (typeof action.consequence_if_skipped !== 'string' || action.consequence_if_skipped.trim().length < 8) {
      missing.push('consequence_if_skipped');
    }
  }

  if (missing.length) {
    return { pass: false, reason: 'JEEL_EXECUTIVE_EXPLANATION_INCOMPLETE', missing };
  }

  if (action.policy_class === 'HUMAN_APPROVAL' && action.user_intervention !== true) {
    return { pass: false, reason: 'JEEL_HUMAN_APPROVAL_REQUIRES_USER_INTERVENTION', missing: ['user_intervention'] };
  }

  if (action.policy_class !== 'HUMAN_APPROVAL' && action.user_intervention === true) {
    return { pass: false, reason: 'JEEL_USER_INTERVENTION_POLICY_MISMATCH', missing: [] };
  }

  return { pass: true };
}

export function buildExecutiveView(action) {
  const validation = validateExecutiveExplanation(action);
  if (!validation.pass) throw new Error(validation.reason);

  return {
    action_class: ACTION_CLASS_LABEL[action.policy_class] || action.policy_class,
    objective: action.executive_objective,
    behind_the_scenes: action.behind_the_scenes,
    why_required: action.why_required,
    expected_result: action.expected_result,
    consequence_if_skipped: action.consequence_if_skipped || null,
    user_intervention_required: action.user_intervention
  };
}
