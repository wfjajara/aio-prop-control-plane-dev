import http from 'node:http';
import { enforceSharedRateLimit } from '../lib/rate-limit.js';

const token='wave-e1-test-token';
const buckets=new Map();
const server=http.createServer(async(req,res)=>{
  if(req.method!=='POST'||req.headers.authorization!==`Bearer ${token}`){res.writeHead(401,{'content-type':'application/json'});res.end(JSON.stringify({error:'unauthorized'}));return;}
  let raw=''; for await(const chunk of req) raw+=chunk;
  const b=JSON.parse(raw||'{}');
  const key=`${b.namespace}:${b.subject_hash}`;
  const count=(buckets.get(key)||0)+1; buckets.set(key,count);
  const allowed=count<=b.limit;
  res.writeHead(200,{'content-type':'application/json'});
  res.end(JSON.stringify({allowed,remaining:Math.max(0,b.limit-count),retry_after_seconds:allowed?0:1,reset_epoch_seconds:Math.floor(Date.now()/1000)+b.window_seconds,observed_count:count}));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const {port}=server.address();
process.env.AIO_SHARED_RATE_LIMIT_URL=`http://127.0.0.1:${port}/consume`;
process.env.AIO_SHARED_RATE_LIMIT_TOKEN=token;
process.env.AIO_REQUIRE_SHARED_RATE_LIMIT='1';

try{
  const make=()=>new Request('http://localhost/api/auth/sign-in/email',{headers:{'x-forwarded-for':'203.0.113.7'}});
  const opts={namespace:'auth:POST:sign-in/email',limit:2,windowMs:60000};
  const a=await enforceSharedRateLimit(make(),opts);
  const b=await enforceSharedRateLimit(make(),opts);
  const c=await enforceSharedRateLimit(make(),opts);
  if(!a.allowed||!b.allowed||c.allowed) throw new Error('SHARED_COUNTER_CONTRACT_FAILED');
  if(a.headers['x-aio-rate-limit-mode']!=='shared-server-to-server') throw new Error('SHARED_MODE_HEADER_MISSING');
  process.env.AIO_SHARED_RATE_LIMIT_TOKEN='wrong-token';
  const failClosed=await enforceSharedRateLimit(make(),{...opts,namespace:'auth:POST:bad-token'});
  if(failClosed.allowed||!failClosed.infrastructure_error||failClosed.status!==503) throw new Error('SHARED_AUTH_FAIL_CLOSED_FAILED');
  console.log(JSON.stringify({status:'GOVERNANCE_WAVE_E1_SHARED_RATE_LIMIT_PASS',server_to_server_auth:'PASS',shared_counter:'PASS',third_request_429_contract:'PASS',bad_backend_auth_fail_closed:'PASS'}));
} finally { await new Promise(r=>server.close(r)); }
