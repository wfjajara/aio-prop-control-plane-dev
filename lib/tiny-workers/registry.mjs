export const WORKER_REGISTRY = Object.freeze([
  {
    worker_id: 'TW-01-LEGAL-ENTITY',
    blocker: 'legal_entity',
    fact_key: 'legal_entity',
    capability: 'Validate the legal entity claim and its evidence.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'MEDIUM',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-02-PRIMARY-AUTHORITY',
    blocker: 'primary_authority',
    fact_key: 'primary_authority',
    capability: 'Validate that primary Authority-A evidence exists.',
    authority_requirement: 'A_REQUIRED',
    risk_class: 'HIGH',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-03-JURISDICTION-ACCESS',
    blocker: 'jurisdiction_access',
    fact_key: 'jurisdiction_access',
    capability: 'Validate country/jurisdiction access without inferring from silence.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'HIGH',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-04-PROGRAM-AVAILABILITY',
    blocker: 'program_availability',
    fact_key: 'program_availability',
    capability: 'Validate that a program is currently available.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'HIGH',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-05-RULE-EXTRACTOR',
    blocker: 'material_rule',
    fact_key: 'material_rule',
    capability: 'Validate one material rule claim and provenance.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'MEDIUM',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-06-PAYMENT-IN',
    blocker: 'payment_in',
    fact_key: 'payment_in',
    capability: 'Validate purchase/payment-in evidence.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'MEDIUM',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-07-PAYOUT-OUT',
    blocker: 'payout_out',
    fact_key: 'payout_out',
    capability: 'Validate payout-out evidence and known conditions.',
    authority_requirement: 'A_PREFERRED',
    risk_class: 'HIGH',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  },
  {
    worker_id: 'TW-08-EVIDENCE-VALIDATOR',
    blocker: '__evidence_validation__',
    fact_key: null,
    capability: 'Validate evidence binding across all worker outputs.',
    authority_requirement: 'INTERNAL_VALIDATION',
    risk_class: 'HIGH',
    cost_class: 'LOW',
    timeout_ms: 5000,
    version: '1.0.0'
  }
]);

export const REGISTRY_BY_BLOCKER = Object.freeze(
  Object.fromEntries(WORKER_REGISTRY.map((worker) => [worker.blocker, worker]))
);

export function getWorkerForBlocker(blocker) {
  return REGISTRY_BY_BLOCKER[blocker] || null;
}

export function publicRegistrySnapshot() {
  return WORKER_REGISTRY.map(({ worker_id, blocker, capability, authority_requirement, risk_class, cost_class, timeout_ms, version }) => ({
    worker_id,
    blocker,
    capability,
    authority_requirement,
    risk_class,
    cost_class,
    timeout_ms,
    version,
    lifecycle: 'REGISTERED'
  }));
}
