(function(global){
  'use strict';
  const VERSION='AIO-PROP-AUTH-BRIDGE-CLIENT-v1.1';
  const DEFAULT_URL='https://aio-prop-control-plane-dev.vercel.app/auth-bridge';
  const CONTROL_ORIGIN='https://aio-prop-control-plane-dev.vercel.app';
  function id(){return 'a'+Date.now().toString(36)+Math.random().toString(36).slice(2,9)}
  function create(options){
    const cfg=Object.assign({bridgeUrl:DEFAULT_URL,timeoutMs:15000},options||{});
    let popup=null,ready=false,state={authenticated:false,memberships:[],tenant_id:null,tenant_ready:false,bridge:'CLOSED'};
    const pending=new Map(); const listeners=new Set();
    function emit(){for(const fn of listeners){try{fn({...state})}catch{}}}
    function post(message){if(!popup||popup.closed)return false;popup.postMessage(message,CONTROL_ORIGIN);return true}
    function hello(){post({type:'AIO_PROP_BRIDGE_HELLO',client_version:VERSION})}
    function open(){
      if(!popup||popup.closed){popup=global.open(cfg.bridgeUrl,'aioPropAuthBridge','width=760,height=760,resizable=yes,scrollbars=yes');state.bridge=popup?'OPENING':'POPUP_BLOCKED';emit()}
      let n=0;const t=setInterval(()=>{if(!popup||popup.closed){clearInterval(t);ready=false;state.bridge='CLOSED';state.authenticated=false;state.tenant_ready=false;emit();return}hello();if(++n>60)clearInterval(t)},500);hello();return !!popup;
    }
    function close(){if(popup&&!popup.closed)popup.close();popup=null;ready=false;state.bridge='CLOSED';state.authenticated=false;state.memberships=[];state.tenant_id=null;state.tenant_ready=false;emit()}
    function call(resource,method,payload,query){
      if(!ready||!popup||popup.closed)return Promise.resolve({ok:false,status:0,data:{status:'AUTH_BRIDGE_UNAVAILABLE',fail_closed:true},fail_closed:true});
      const req=id();
      return new Promise(resolve=>{
        const timer=setTimeout(()=>{pending.delete(req);resolve({ok:false,status:0,data:{status:'AUTH_BRIDGE_TIMEOUT',fail_closed:true},fail_closed:true})},cfg.timeoutMs);
        pending.set(req,{resolve,timer});
        post({type:'AIO_PROP_BRIDGE_CALL',id:req,resource,method:method||'GET',payload:payload||null,query:query||null});
      });
    }
    function refresh(){if(!ready)return Promise.resolve({...state});post({type:'AIO_PROP_BRIDGE_REFRESH'});return Promise.resolve({...state})}
    function signOut(){
      if(!ready||!popup||popup.closed){state.authenticated=false;state.memberships=[];state.tenant_id=null;state.tenant_ready=false;emit();return Promise.resolve({ok:false,status:'BRIDGE_UNAVAILABLE'})}
      post({type:'AIO_PROP_BRIDGE_SIGN_OUT'});return Promise.resolve({ok:true,status:'SIGN_OUT_REQUESTED'});
    }
    function onState(fn){listeners.add(fn);try{fn({...state})}catch{};return()=>listeners.delete(fn)}
    global.addEventListener('message',event=>{
      if(event.origin!==CONTROL_ORIGIN||event.source!==popup)return;
      const d=event.data||{};
      if(d.type==='AIO_PROP_BRIDGE_READY'){
        ready=!!d.approved;state.bridge=ready?'CONNECTED':'WAITING_APPROVAL';state.authenticated=!!d.authenticated;state.memberships=Array.isArray(d.memberships)?d.memberships:[];state.tenant_id=d.tenant_id||state.memberships?.[0]?.tenant_id||null;state.tenant_ready=!!(d.tenant_ready||state.tenant_id);emit();return;
      }
      if(d.type==='AIO_PROP_AUTH_STATE'){
        state.authenticated=!!d.authenticated;state.memberships=Array.isArray(d.memberships)?d.memberships:[];state.tenant_id=d.tenant_id||state.memberships?.[0]?.tenant_id||null;state.tenant_ready=!!(d.tenant_ready||state.tenant_id);emit();return;
      }
      if(d.type==='AIO_PROP_BRIDGE_SIGNED_OUT'){
        state.authenticated=false;state.memberships=[];state.tenant_id=null;state.tenant_ready=false;emit();return;
      }
      if(d.type==='AIO_PROP_BRIDGE_RESULT'){
        const p=pending.get(String(d.id||''));if(!p)return;clearTimeout(p.timer);pending.delete(String(d.id));p.resolve({ok:!!d.ok,status:Number(d.status||0),data:d.data,fail_closed:!!d.fail_closed});
      }
    });
    return {version:VERSION,open,close,refresh,signOut,call,onState,getState:()=>({...state}),isReady:()=>ready&&!!popup&&!popup.closed};
  }
  global.AIOPropAuthBridge={create,version:VERSION};
})(window);
