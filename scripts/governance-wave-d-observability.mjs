import fs from 'node:fs';

const BASE=process.env.AIO_E2E_BASE_URL||'http://localhost:3000';
function assert(v,m){if(!v) throw new Error(m)}
const contract=JSON.parse(fs.readFileSync('governance/observability-slo-dashboard-contract-wave-d.json','utf8'));
assert(contract.contract==='GOVERNANCE-WAVE-D-OBS-v1','WRONG_OBSERVABILITY_CONTRACT');
assert(contract.production_credit===false,'VALIDATION_CONTRACT_MUST_NOT_CLAIM_PRODUCTION');
const ids=new Set(contract.panels.map(p=>p.id));
for(const required of ['canary_availability','canary_error_rate','canary_p95','admin_p95','search_p95','load_error_rate','audit_chain','synthetic_paging']) assert(ids.has(required),`MISSING_PANEL_${required}`);
for(const dim of ['commit_sha','deployment_id','correlation_id','tenant_scope','cohort']) assert(contract.required_dimensions.includes(dim),`MISSING_DIM_${dim}`);
const res=await fetch(`${BASE}/api/ops/canary?samples=10`,{cache:'no-store'});
const body=await res.json();
assert(res.ok&&body.status==='CANARY_PASS',`NORMAL_CANARY_FAIL_${res.status}_${JSON.stringify(body)}`);
assert(body.availability_pct>=99.5,'CANARY_AVAILABILITY_FAIL');
assert(body.error_rate_pct<=1.0,'CANARY_ERROR_RATE_FAIL');
assert(body.p95_ms<=1500,'CANARY_P95_FAIL');
assert(body.commit_sha,'CANARY_COMMIT_SHA_MISSING');
assert(body.deployment_id,'CANARY_DEPLOYMENT_ID_MISSING');
assert(body.correlation_id,'CANARY_CORRELATION_ID_MISSING');
console.log(JSON.stringify({status:'GOVERNANCE_WAVE_D_OBSERVABILITY_CONTRACT_PASS',contract:contract.contract,panels:contract.panels.length,normal_canary:{availability_pct:body.availability_pct,error_rate_pct:body.error_rate_pct,p95_ms:body.p95_ms,commit_sha:body.commit_sha,deployment_id:body.deployment_id,correlation_id:body.correlation_id},materialized_validation_domains:contract.coverage.materialized_validation_domains,provider_or_launch_domains_still_open:contract.coverage.provider_or_launch_domains_still_open}));
