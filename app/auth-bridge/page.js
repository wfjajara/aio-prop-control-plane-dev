'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

const BRIDGE_VERSION = 'AIO-PROP-AUTH-BRIDGE-v1.1';
const ALLOWED_RESOURCES = new Set([
  'session_context', 'cockpit_profile_get', 'cockpit_profile_put',
  'passport_append', 'outcome_append', 'lifecycle_append',
  'decision_pro_entitlements', 'capability_contracts', 'api_contract_registry'
]);

async function parseResponse(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text || null; }
}

export default function AuthBridgePage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('SIGNED_OUT');
  const [memberships, setMemberships] = useState([]);
  const [origin, setOrigin] = useState('');
  const [approved, setApproved] = useState(false);
  const [message, setMessage] = useState('Entre para conectar o AIO Prop com uma sessão segura.');
  const approvedOrigin = useRef('');
  const openerRef = useRef(null);
  const tenant = useMemo(() => memberships?.[0]?.tenant_id || '', [memberships]);

  function post(type, payload = {}) {
    // Never post to '*' before manual approval (2026-12-13): pre-approval
    // messages carry session state/memberships. UI updates still happen;
    // only the opener notification is suppressed until approved.
    if (!approvedOrigin.current) return;
    const target = openerRef.current || window.opener;
    if (target) target.postMessage({ type, bridge_version: BRIDGE_VERSION, ...payload }, approvedOrigin.current);
  }

  async function refreshSession(notify = true) {
    try {
      const res = await fetch('/api/a2-session/session_context', { method: 'POST', credentials: 'include', cache: 'no-store' });
      const data = await parseResponse(res);
      if ((res.ok || res.status === 403) && data?.authenticated) {
        const rows = Array.isArray(data.memberships) ? data.memberships : [];
        setStatus(rows.length ? 'AUTHENTICATED' : 'NO_TENANT_MEMBERSHIP');
        setMemberships(rows);
        setMessage(rows.length ? 'Sessão ativa. Tenant verificado pelo backend.' : 'Sessão ativa, sem tenant elegível.');
        if (notify) post('AIO_PROP_AUTH_STATE', { authenticated: true, memberships: rows, tenant_id: rows?.[0]?.tenant_id || null, tenant_ready: !!rows.length });
        return { ok: !!rows.length, authenticated: true, data, status: res.status };
      }
      setStatus('SIGNED_OUT'); setMemberships([]);
      if (notify) post('AIO_PROP_AUTH_STATE', { authenticated: false, memberships: [], reason: data?.status || 'SIGNED_OUT' });
      return { ok: false, authenticated: false, data, status: res.status };
    } catch (error) {
      setStatus('AUTH_UNAVAILABLE');
      if (notify) post('AIO_PROP_AUTH_STATE', { authenticated: false, memberships: [], reason: 'AUTH_UNAVAILABLE' });
      return { ok: false, authenticated: false, error: String(error?.message || error) };
    }
  }

  async function signIn(e) {
    e?.preventDefault(); setMessage('Autenticando…');
    try {
      const res = await fetch('/api/auth/sign-in/email', {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await parseResponse(res);
      setPassword('');
      if (!res.ok) { setStatus('SIGN_IN_FAILED'); setMessage(data?.message || data?.error || `Falha de autenticação (${res.status}).`); return false; }
      setMessage('Login aceito. Validando tenant…');
      await refreshSession(true);
      return true;
    } catch (error) {
      setPassword(''); setStatus('AUTH_UNAVAILABLE'); setMessage(String(error?.message || error)); return false;
    }
  }

  async function signOut() {
    try { await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' }); } catch {}
    setStatus('SIGNED_OUT'); setMemberships([]); setMessage('Sessão encerrada.');
    post('AIO_PROP_AUTH_STATE', { authenticated: false, memberships: [], reason: 'SIGNED_OUT' });
    return true;
  }

  function approveConnection() {
    if (!origin || !openerRef.current) return;
    approvedOrigin.current = origin;
    setApproved(true);
    setMessage(origin === 'null' ? 'Conexão aprovada para arquivo local nesta janela.' : `Conexão aprovada para ${origin}.`);
    post('AIO_PROP_BRIDGE_READY', { approved: true, authenticated: status === 'AUTHENTICATED' || status === 'NO_TENANT_MEMBERSHIP', memberships, tenant_id: tenant || null, tenant_ready: !!tenant });
  }

  useEffect(() => {
    refreshSession(false);
    const timer = setInterval(() => refreshSession(true), 4 * 60 * 1000);
    function onMessage(event) {
      if (event.source !== window.opener) return;
      const data = event.data || {};
      if (data.type === 'AIO_PROP_BRIDGE_HELLO') {
        openerRef.current = event.source;
        setOrigin(event.origin || 'null');
        if (approvedOrigin.current && approvedOrigin.current === event.origin) post('AIO_PROP_BRIDGE_READY', { approved: true, authenticated: status === 'AUTHENTICATED' || status === 'NO_TENANT_MEMBERSHIP', memberships, tenant_id: tenant || null, tenant_ready: !!tenant });
        return;
      }
      if (!approvedOrigin.current || event.origin !== approvedOrigin.current) return;
      if (data.type === 'AIO_PROP_BRIDGE_REFRESH') { refreshSession(true); return; }
      if (data.type === 'AIO_PROP_BRIDGE_SIGN_OUT') { signOut().then(()=>post('AIO_PROP_BRIDGE_SIGNED_OUT', { ok:true })); return; }
      if (data.type !== 'AIO_PROP_BRIDGE_CALL') return;
      const id = String(data.id || '');
      const resource = String(data.resource || '');
      const method = String(data.method || 'GET').toUpperCase();
      if (!id || !ALLOWED_RESOURCES.has(resource) || !['GET','POST'].includes(method)) {
        event.source.postMessage({ type: 'AIO_PROP_BRIDGE_RESULT', id, ok: false, status: 400, data: { status: 'BRIDGE_REQUEST_REJECTED', fail_closed: true } }, event.origin);
        return;
      }
      (async () => {
        try {
          const query = data.query && typeof data.query === 'object' ? `?${new URLSearchParams(data.query).toString()}` : '';
          const res = await fetch(`/api/a2-session/${encodeURIComponent(resource)}${query}`, {
            method, credentials: 'include', headers: { 'content-type': 'application/json', 'prefer': 'return=representation' },
            body: method === 'POST' ? JSON.stringify(data.payload || {}) : undefined,
            cache: 'no-store'
          });
          const payload = await parseResponse(res);
          event.source.postMessage({ type: 'AIO_PROP_BRIDGE_RESULT', id, ok: res.ok, status: res.status, data: payload, fail_closed: !res.ok }, event.origin);
        } catch (error) {
          event.source.postMessage({ type: 'AIO_PROP_BRIDGE_RESULT', id, ok: false, status: 0, data: { status: 'BRIDGE_UNAVAILABLE', reason: String(error?.message || error), fail_closed: true } }, event.origin);
        }
      })();
    }
    window.addEventListener('message', onMessage);
    return () => { clearInterval(timer); window.removeEventListener('message', onMessage); };
  }, [status, tenant, memberships]);

  const authenticated = status === 'AUTHENTICATED' || status === 'NO_TENANT_MEMBERSHIP';
  return <main style={{maxWidth:720,margin:'48px auto',padding:24,fontFamily:'Inter,system-ui,sans-serif',color:'#eaf4f3',background:'#0b1316',border:'1px solid #26363b',borderRadius:18}}>
    <div style={{fontSize:12,color:'#72e3d5',fontWeight:800}}>AIO PROP · SESSÃO SEGURA</div>
    <h1 style={{fontSize:26,margin:'8px 0'}}>Conectar ao AIO Prop</h1>
    <p style={{color:'#9eadaf'}}>O token JWT permanece no Control Plane. O HTML do AIO Prop recebe apenas estado de sessão, tenant e resultados das operações autorizadas.</p>
    <div style={{padding:12,border:'1px solid #26363b',borderRadius:10,margin:'14px 0',background:'#101b1f'}}><b>{status}</b><div style={{fontSize:12,color:'#aab7b9',marginTop:4}}>{message}</div>{tenant && <div style={{fontSize:12,marginTop:6}}>Tenant: <code>{tenant}</code></div>}</div>
    {!authenticated && <form onSubmit={signIn} style={{display:'grid',gap:10}}>
      <input aria-label="Email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" autoComplete="username" style={{padding:11,borderRadius:9,border:'1px solid #31454a',background:'#0f1b1f',color:'#fff'}} />
      <input aria-label="Senha" type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Senha" autoComplete="current-password" style={{padding:11,borderRadius:9,border:'1px solid #31454a',background:'#0f1b1f',color:'#fff'}} />
      <button type="submit" style={{padding:11,borderRadius:9,border:0,background:'#58d5c6',color:'#061513',fontWeight:800}}>Entrar</button>
    </form>}
    {authenticated && <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button onClick={()=>refreshSession(true)}>Atualizar sessão</button><button onClick={signOut}>Sair</button></div>}
    <hr style={{border:0,borderTop:'1px solid #26363b',margin:'20px 0'}} />
    <div style={{fontSize:12,color:'#aab7b9'}}>Origem solicitante: <code>{origin || 'aguardando AIO Prop…'}</code></div>
    {!approved && origin && <button onClick={approveConnection} style={{marginTop:10,padding:'10px 12px',borderRadius:9,border:'1px solid #58d5c6',background:'transparent',color:'#72e3d5'}}>Conectar esta janela ao AIO Prop</button>}
    {approved && <div style={{marginTop:10,color:'#78d5a4',fontSize:12}}>Conexão aprovada. Mantenha esta janela aberta enquanto usar recursos autenticados.</div>}
  </main>;
}
