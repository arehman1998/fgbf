const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.join(__dirname,'..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const props = new Map();
const service = {getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k),getKeys:()=>[...props.keys()]};
const requests=[];
let responses=[];
const ctx=vm.createContext({
  OWNER_NAMES:{ar:'AR',huq:'Huq',chin:'Chin'},
  PropertiesService:{getScriptProperties:()=>service},
  LockService:{getUserLock:()=>({releaseLock(){}})},ownerLock_:()=>true,
  Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'SHA_256'},
    computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),
    base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url')},
  UrlFetchApp:{fetch:(url,opts)=>{
    requests.push({url,body:JSON.parse(opts.payload),auth:opts.headers.Authorization});
    const next=responses.shift()||{status:200,body:{id:'accepted'}};
    if(next.throw)throw Error('ambiguous timeout');
    return {getResponseCode:()=>next.status,getContentText:()=>JSON.stringify(next.body||{}),getHeaders:()=>next.headers||{}};
  }},
  console:{log(){},error(){}},Logger:{log(){}}
});
vm.runInContext(read('feed/Push.gs'),ctx);
const A='11111111-1111-4111-8111-111111111111', H='22222222-2222-4222-8222-222222222222', C='33333333-3333-4333-8333-333333333333';
const enroll=(team,id,action='push_register')=>ctx.pushDevice_({action,subscriptionId:id},team);
const events=()=>[...props.entries()].filter(([k])=>k.startsWith('push:event:')).map(([k,v])=>[k,JSON.parse(v)]);
props.set('ONESIGNAL_APP_ID','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
props.set('ONESIGNAL_REST_API_KEY','mock-secret');
assert.equal(ctx.pushConfig_().available,false);
ctx.pushQueue_('final','off',null);ctx.pushFlush_();assert.equal(events().length,0);assert.equal(requests.length,0);
props.set('PUSH_MODE','test');
assert.equal(ctx.pushConfig_().testOnly,true);assert(!JSON.stringify(ctx.pushConfig_()).includes('mock-secret'));
assert.equal(enroll('huq',H).ok,false);assert.equal(enroll('ar',A).registered,true);
assert.equal(enroll('ar','invalid id').ok,false);
ctx.pushQueue_('final','test',null);ctx.pushFlush_();assert.equal(events().length,0);
ctx.sendFgbfPushTest();assert.deepEqual(requests.at(-1).body.include_subscription_ids,[A]);
props.set('PUSH_MODE','live');assert.equal(enroll('huq',H).registered,true);assert.equal(enroll('chin',C).registered,true);
assert.equal(enroll('unknown',H).ok,false);
ctx.pushQueue_('tradeOffer','T-new',['huq']);ctx.pushQueue_('tradeOffer','T-new',['huq']);
ctx.pushQueue_('waiver','no-audience',[]);ctx.pushQueue_('roster','bad-owner',['other']);
assert.equal(events().length,1);
ctx.pushFlush_();let body=requests.at(-1).body;assert.deepEqual(body.include_subscription_ids,[H]);
assert.equal(body.url,'https://arehman1998.github.io/fgbf/#trades');
assert(!JSON.stringify(body).includes('huq'));assert(!JSON.stringify(body).includes('mock-secret'));
assert.equal(requests.at(-1).auth,'Key mock-secret');assert.equal(events()[0][1].status,'accepted');
let n=requests.length;ctx.pushFlush_();assert.equal(requests.length,n);
ctx.pushQueue_('final','week-new',null);
responses.push({throw:true});ctx.pushFlush_();let attempt=requests.at(-1).body;
const [k,e]=events().find(([,v])=>v.kind==='final');assert.equal(e.status,'pending');assert.equal(e.uuid,attempt.idempotency_key);
e.after=0;props.set(k,JSON.stringify(e));ctx.pushFlush_();body=requests.at(-1).body;
assert.deepEqual(body.include_subscription_ids.sort(),[A,H,C].sort());assert.equal(body.idempotency_key,attempt.idempotency_key);
ctx.pushQueue_('tradeOffer','retry-owner',['huq']);responses.push({status:429,headers:{'Retry-After':'900'}});ctx.pushFlush_();
let [rk,re]=events().find(([,v])=>v.kind==='tradeOffer'&&v.status==='pending');assert(re.after-Date.now()>890000);
assert.equal(enroll('ar',H,'push_unregister').registered,false);assert.equal(props.get('push:device:'+H),'huq');
assert.equal(enroll('chin',H).registered,true);re.after=0;props.set(rk,JSON.stringify(re));
n=requests.length;ctx.pushFlush_();assert.equal(requests.length,n);assert.equal(JSON.parse(props.get(rk)).status,'audience changed');
ctx.pushQueue_('lock','expired',null);let [ek,ee]=events().find(([,v])=>v.kind==='lock');ee.created-=31*60000;props.set(ek,JSON.stringify(ee));ctx.pushFlush_();assert.equal(JSON.parse(props.get(ek)).status,'expired');
ctx.pushQueue_('fa','off-before-flush',null);props.set('PUSH_MODE','off');n=requests.length;ctx.pushFlush_();assert.equal(requests.length,n);
assert(read('feed/Lineups.gs').indexOf("if (bad) return { ok: false, error: bad };")<read('feed/Lineups.gs').indexOf("req.action === 'push_register'"));
assert(read('feed/Discord.gs').includes("if (typeof pushFlush_ === 'function') pushFlush_()"));
assert(read('js/push.js').includes('autoPrompt:false'));assert(read('js/push.js').includes('requestPermission()'));
assert(read('js/push.js').includes("serviceWorkerParam:{scope:dir}"));
assert(!read('js/push.js').includes('ONESIGNAL_REST_API_KEY'));
assert(!read('sw.js').includes('OneSignalSDK.sw.js'));assert(read('push/onesignal/OneSignalSDKWorker.js').includes('OneSignalSDK.sw.js'));
console.log('Push tests passed: off/test/live gates, AR test only, private/public recipient routing, dedupe, retry/backoff, audience reassignment, expiry, auth routing, and worker isolation.');
