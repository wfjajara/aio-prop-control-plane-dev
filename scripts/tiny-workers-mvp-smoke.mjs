import assert from 'node:assert/strict';
import { executeMission } from '../lib/tiny-workers/orchestrator.mjs';

const now = new Date().toISOString();
const evidence = (claim, authority = 'A') => ([{
  evidence_id: `ev-${Math.random().toString(16).slice(2)}`,
  source_url: 'https://example.invalid/official',
  source_name: 'MVP fixture',
  authority,
  observed_at: now,
  claim
}]);

const completeFacts = {
  legal_entity: { value: 'Example Legal Entity Ltd', evidence: evidence('legal entity') },
  primary_authority: { value: 'Registry Record 123', evidence: evidence('primary authority') },
  jurisdiction_access: { value: 'ALLOWED', evidence: evidence('Brazil explicitly allowed') },
  program_availability: { value: 'AVAILABLE', evidence: evidence('program live') },
  material_rule: { value: 'Max drawdown 10%', evidence: evidence('material rule') },
  payment_in: { value: 'SUPPORTED', evidence: evidence('payment in') },
  payout_out: { value: 'SUPPORTED', evidence: evidence('payout out') }
};

const allBlockers = [
  'legal_entity',
  'primary_authority',
  'jurisdiction_access',
  'program_availability',
  'material_rule',
  'payment_in',
  'payout_out'
];

async function testCompleteMission() {
  const trace = await executeMission({
    objective: 'MVP complete-evidence acceptance case',
    blockers: allBlockers,
    known_facts: completeFacts
  });
  assert.equal(trace.unresolved_blockers.length, 0);
  assert.equal(trace.evidence_validation.status, 'PASS');
  assert.equal(trace.telemetry.resolver_workers_run, 7);
  assert.equal(trace.telemetry.workers_run, 8);
  assert.equal(trace.gate_packet.promotion_permitted, false);
  assert.equal(trace.gate_packet.ready_now, null);
  assert.equal(trace.gate_packet.strict, 'NOT_EVALUATED_BY_TINY_WORKERS');
}

async function testMissingPayoutFailsClosed() {
  const known_facts = { ...completeFacts };
  delete known_facts.payout_out;
  const trace = await executeMission({
    objective: 'MVP missing-payout case',
    blockers: allBlockers,
    known_facts
  });
  assert.ok(trace.unresolved_blockers.includes('payout_out'));
  assert.equal(trace.evidence_validation.status, 'PARTIAL');
  assert.equal(trace.gate_packet.promotion_permitted, false);
}

async function testContradictionRemainsOpen() {
  const known_facts = {
    ...completeFacts,
    jurisdiction_access: {
      value: 'ALLOWED',
      evidence: evidence('conflicting jurisdiction evidence'),
      conflicted: true,
      contradictions: ['official terms conflict with checkout behavior']
    }
  };
  const trace = await executeMission({
    objective: 'MVP contradiction case',
    blockers: ['jurisdiction_access'],
    known_facts
  });
  assert.ok(trace.unresolved_blockers.includes('jurisdiction_access'));
  assert.equal(trace.worker_results[0].epistemic_state, 'CONFLICTED');
  assert.equal(trace.gate_packet.promotion_permitted, false);
}

async function testPrimaryAuthorityRequiresA() {
  const trace = await executeMission({
    objective: 'MVP Authority-A enforcement case',
    blockers: ['primary_authority'],
    known_facts: {
      primary_authority: {
        value: 'Secondary directory record',
        evidence: evidence('secondary record', 'B')
      }
    }
  });
  assert.ok(trace.unresolved_blockers.includes('primary_authority'));
  assert.equal(trace.worker_results[0].status, 'PARTIAL');
  assert.match(trace.worker_results[0].next_evidence[0], /Authority-A/);
}

async function testRestrictedCountrySignalsHardStopWithoutPromotion() {
  const trace = await executeMission({
    objective: 'MVP restricted-country case',
    blockers: ['jurisdiction_access'],
    known_facts: {
      jurisdiction_access: {
        value: 'RESTRICTED',
        evidence: evidence('Brazil explicitly restricted')
      }
    }
  });
  assert.equal(trace.gate_packet.hard_stop, true);
  assert.equal(trace.gate_packet.promotion_permitted, false);
  assert.equal(trace.gate_packet.ready_now, null);
}

async function testUnknownBlockerDoesNotBypass() {
  const trace = await executeMission({
    objective: 'MVP unsupported-blocker case',
    blockers: ['unknown_future_blocker'],
    known_facts: {}
  });
  assert.ok(trace.unresolved_blockers.includes('unknown_future_blocker'));
  assert.ok(trace.unregistered_blockers.includes('unknown_future_blocker'));
  assert.equal(trace.gate_packet.promotion_permitted, false);
}

await testCompleteMission();
await testMissingPayoutFailsClosed();
await testContradictionRemainsOpen();
await testPrimaryAuthorityRequiresA();
await testRestrictedCountrySignalsHardStopWithoutPromotion();
await testUnknownBlockerDoesNotBypass();

console.log('TINY_WORKERS_MVP_SMOKE_PASS', JSON.stringify({
  contract: 'AIO-TINY-WORKERS-MVP-v1',
  cases: 6,
  gate_bypass: 0,
  direct_ready_now_promotion: 0
}));
