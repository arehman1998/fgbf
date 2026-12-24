const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
let now=1000000,held=false,free=true;
const values=new Map([['PIN_AR','123'],['PIN_HUQ','456']]), cache=new Map();
const props={getProperty:k=>values.get(k)||null,setProperty:(k,v)=>values.set(k,v)};
const c={console:{log(){}},Date:{now:()=>now},PropertiesService:{getScriptProperties:()=>props},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
  LockService:{getUserLock:()=>({tryLock:()=>free&&!held&&(held=true),releaseLock(){held=false}})},
  Utilities:{getUuid:crypto.randomUUID,DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},
    computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),base64EncodeWebSafe:b=>b.toString('base64url')}};
vm.runInNewContext(fs.readFileSync('feed/Lineups.gs','utf8'),c);
const issue=(pin='123',remember=true)=>c.ownerSessionAction_({action:'owner_session_login',team:'ar',pin,remember,entropy:crypto.randomBytes(32).toString('hex')});
const resume=(session,team='ar')=>c.ownerSessionAction_({action:'owner_session_resume',team,session});
assert.equal(issue('999').ok,false);
const a=issue();assert.equal(a.ok,true);assert.equal(a.until-now,14*86400000);
assert.match(a.session,/^[a-f0-9]{96}$/);assert.equal(resume(a.session).ok,true);
assert.equal(resume(a.session,'huq').ok,false);assert.equal(resume(a.session.slice(1)).ok,false);
assert.equal(c.checkOwnerCredential_('ar',{session:a.session}),null);
assert.match(c.checkOwnerCredential_('huq',{session:a.session}),/expired/);
assert.match(c.checkOwnerCredential_('ar',{session:'bad',pin:'123'}),/expired/);
assert.equal(c.checkOwnerCredential_('ar',{pin:'123'}),null);
assert.ok(!values.get('owner:sessions:ar').includes(a.session));
const short=issue('123',false);assert.equal(short.until-now,1800000);
now+=1800001;assert.equal(resume(short.session).ok,false);assert.equal(resume(a.session).ok,true);
assert.equal(c.ownerSessionAction_({action:'owner_session_logout',team:'ar',session:a.session}).ok,true);
assert.equal(resume(a.session).ok,false);
const b=issue();values.set('PIN_AR','789');assert.equal(resume(b.session).ok,false);
assert.equal(c.checkOwnerCredential_('constructor',{pin:'123'}),'Unknown team.');
values.set('PIN_AR','123');
for(let i=0;i<8;i++)assert.ok(issue().ok);assert.equal(JSON.parse(values.get('owner:sessions:ar')).length,6);
// Each PIN check takes the lock and gives it back (the mock refuses a second take, so sign-in never nests it).
cache.clear();assert.equal(c.checkPin_('ar','123'),null);assert.equal(held,false);
// No lock, no guess: nothing is compared or counted.
cache.clear();free=false;assert.match(c.checkPin_('ar','123'),/busy/);assert.equal(cache.size,0);free=true;
for(let i=0;i<5;i++)assert.equal(c.checkPin_('ar','999'),'Wrong PIN.');
assert.match(c.checkPin_('ar','123'),/paused/);assert.equal(held,false);
console.log('PASS remembered and short sessions, owner isolation, expiry, PIN reset, legacy PIN, logout, bounded digest storage');
