import fs from 'node:fs';
import path from 'node:path';

function walk(dir){
  if(!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
}
function assert(v,m){if(!v) throw new Error(m)}

const launchFiles=walk('app/api').filter(f=>/\.(js|mjs)$/.test(f) && !f.includes('wave2-auth-closure'));
const findings=[];
for(const file of launchFiles){
  const s=fs.readFileSync(file,'utf8');
  const asyncCollection=/\.(map|forEach)\s*\(\s*async\b/s.test(s);
  const rowLoopFetch=/(for\s*\([^)]*(?:of|in)[^)]*\)|while\s*\([^)]*\))\s*\{[\s\S]{0,1200}?await\s+fetch\s*\(/m.test(s);
  const boundedCanary=file.endsWith('app/api/ops/canary/route.js');
  if(asyncCollection || (rowLoopFetch && !boundedCanary)) findings.push({file,asyncCollection,rowLoopFetch});
}
assert(findings.length===0,`POTENTIAL_N_PLUS_ONE_${JSON.stringify(findings)}`);

const sql=fs.readFileSync('governance/sql/governance-wave-d-audit-search-probes.sql','utf8');
assert(/audit_search_probe/.test(sql),'SEARCH_PROBE_MISSING');
assert(/LIMIT\s+LEAST\(GREATEST\(p_limit,1\),100\)/i.test(sql),'SEARCH_LIMIT_BOUND_MISSING');
assert(/OFFSET\s+GREATEST\(p_offset,0\)/i.test(sql),'SEARCH_OFFSET_MISSING');
const fnBody=sql.split('CREATE OR REPLACE FUNCTION api_d2.audit_search_probe')[1]?.split('CREATE OR REPLACE FUNCTION api_d2.audit_integrity_probe')[0]||'';
assert((fnBody.match(/RETURN QUERY/gi)||[]).length===1,'SEARCH_NOT_SINGLE_QUERY_PATH');
assert(!/\bLOOP\b|\bFOR\s+/i.test(fnBody),'SEARCH_PROBE_CONTAINS_ROW_LOOP');

console.log(JSON.stringify({
  status:'GOVERNANCE_WAVE_D_QUERY_REVIEW_PASS',
  reviewed_launch_api_files:launchFiles.length,
  material_n_plus_one_findings:0,
  bounded_canary_exception:'app/api/ops/canary/route.js uses fixed sample loop, not row-driven fan-out',
  search_query_path:'single RETURN QUERY',
  pagination:{limit_cap:100,offset_floor:0}
}));
