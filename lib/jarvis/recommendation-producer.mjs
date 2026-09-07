import { buildExecutiveView, buildTechnicalView, validateExecutiveExplanation } from './executive-explanation.mjs';

export const JEEL_CONTRACT = 'JEEL-NEXT-ACTION-v1';

export const RECOMMENDATION_SURFACE = Object.freeze({
  CONTROL_PLANE: 'CONTROL_PLANE',
  ORCHESTRATOR: 'ORCHESTRATOR',
  AGENT: 'AGENT',
  CENTRAL_OPERACIONAL: 'CENTRAL_OPERACIONAL',
  WORKSTREAM: 'WORKSTREAM'
});

export const REQUIRED_ROLLOUT_SURFACES = Object.freeze(Object.values(RECOMMENDATION_SURFACE));

export function produceJarvisRecommendation({ surface, workstream = null, action }) {
  if (!REQUIRED_ROLLOUT_SURFACES.includes(surface)) {
    throw new Error('JEEL_RECOMMENDATION_SURFACE_INVALID');
  }
  const validation = validateExecutiveExplanation(action);
  if (!validation.pass) {
    const error = new Error(validation.reason);
    error.details = validation;
    throw error;
  }

  return {
    contract: JEEL_CONTRACT,
    surface,
    workstream,
    action_id: action.action_id,
    action_type: action.action_type,
    action_class: action.action_class,
    policy_class: action.policy_class,
    user_intervention: action.user_intervention,
    executive_view: buildExecutiveView(action),
    technical_view: buildTechnicalView(action)
  };
}

export function validateRolloutCoverage(registrations) {
  if (!Array.isArray(registrations)) {
    return { pass: false, reason: 'JEEL_ROLLOUT_REGISTRY_INVALID', missing_surfaces: REQUIRED_ROLLOUT_SURFACES };
  }
  const registered = new Set(registrations.map((item) => item?.surface));
  const missingSurfaces = REQUIRED_ROLLOUT_SURFACES.filter((surface) => !registered.has(surface));
  if (missingSurfaces.length) {
    return { pass: false, reason: 'JEEL_ROLLOUT_SURFACE_MISSING', missing_surfaces: missingSurfaces };
  }
  return { pass: true, registered_surfaces: [...registered] };
}
