const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const values=new Map([['PIN_AR','123'],['PIN_HUQ','456'],['PIN_TAN','789']]), cache=new Map(), rows=[];
let created=0, now=Date.parse('2026-12-24T12:00:00-05:00');
const sheet={appendRow:r=>rows.push(r.map(v=>typeof v==='string'&&v[0]==="'"?v.slice(1):v)),setName(){return sheet;},
  getLastRow:()=>rows.length,getRange:(r,_,n)=>({getValues:()=>rows.slice(r-1,r-1+n)})};
const file={getSheets:()=>[sheet],getSheetByName:()=>sheet,getId:()=>'chat-file'};
const c={console:{log(){},error(){}},TZ:'America/New_York',Date:Object.assign(function(){return new Date(now);},{now:()=>now}),
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>values.get(k)||null,getKeys:()=>[...values.keys()],setProperty:(k,v)=>values.set(k,v)})},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
  LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},
  SpreadsheetApp:{create:()=>{created++;return file;},openById:id=>{assert.equal(id,'chat-file');return file;},flush(){}},
  ContentService:{MimeType:{JSON:1},createTextOutput:body=>({setMimeType:()=>JSON.parse(body)})},
  Utilities:{getUuid:crypto.randomUUID,formatDate:d=>d.toISOString()}};
vm.createContext(c);
for(const f of ['feed/Lineups.gs','feed/Push.gs','feed/Chat.gs']) vm.runInContext(fs.readFileSync(f,'utf8'),c);
const post=b=>c.doPost({postData:{contents:JSON.stringify(b)}});
const pins={ar:'123',huq:'456',tan:'789'};
const load=(team,rev)=>post({action:'chat_load',team,pin:pins[team],rev});
const send=(team,to,text,requestId=crypto.randomUUID())=>post({action:'chat_send',team,pin:pins[team],to,text,requestId});

assert.equal(post({action:'chat_load',team:'ar',pin:'000'}).error,'Wrong PIN.');
assert.equal(post({action:'chat_send',team:'ar',to:'league',text:'x',requestId:crypto.randomUUID()}).ok,false);
assert.equal(load('ar').view.rooms.league.length,0);assert.equal(created,0);
assert.equal(send('ar','league','  =IMPORTRANGE("x")  ').view.rooms.league[0].text,'=IMPORTRANGE("x")');
assert.equal(created,1);
assert.equal(send('ar','huq','private hello').view.rooms.huq[0].from,'ar');
assert.equal(load('huq').view.rooms.ar[0].text,'private hello');
const other=load('tan').view;assert.equal(other.rooms.league.length,1);
assert.ok(!JSON.stringify(other).includes('private hello'),'a third owner never receives a direct message');
assert.equal(load('tan',other.rev).view.unchanged,true);
send('huq','ar','reply');assert.equal(load('tan',other.rev).view.unchanged,undefined);
for(const bad of ['ar','nobody','constructor','dm:ar:huq',''])assert.equal(send('ar',bad,'x').ok,false,bad);
assert.equal(send('ar','league','   ').ok,false);
assert.equal(send('ar','league','a'.repeat(501)).ok,false);
assert.equal(send('ar','league','a','nope').ok,false);
const id=crypto.randomUUID(),before=rows.length;
send('ar','league','once',id);assert.equal(send('ar','league','once',id).ok,true);assert.equal(rows.length,before+1);
now+=60000;
for(let i=0;i<15;i++)assert.equal(send('tan','league','n'+i).ok,true);
assert.match(send('tan','league','too many').error,/Slow down/);
now+=60000;
for(let i=0;i<15;i++){send('ar','league','m'+i);} now+=60000;
for(let r=0;r<7;r++){for(let i=0;i<15;i++)send('huq','league','k'+i);now+=60000;}
assert.equal(load('ar').view.rooms.league.length,100);
assert.equal(load('ar').view.rooms.huq.length,2,'a busy league room does not push out direct messages');
// Phone alerts: everyone but the sender, private ones only to the other person, no text or names, quiet between bursts.
const sent=[];
values.set('PUSH_MODE','live');values.set('ONESIGNAL_APP_ID','11111111-1111-1111-1111-111111111111');values.set('ONESIGNAL_REST_API_KEY','k');
const dev={ar:'aaaaaaaa-0000-0000-0000-000000000001',huq:'aaaaaaaa-0000-0000-0000-000000000002',tan:'aaaaaaaa-0000-0000-0000-000000000003'};
for(const [o,d] of Object.entries(dev))values.set('push:device:'+d,o);
c.UrlFetchApp={fetch:(_,o)=>{sent.push(JSON.parse(o.payload));return {getResponseCode:()=>200,getContentText:()=>'{"id":"x"}'};}};
cache.clear();now+=60000;
const to=()=>sent.at(-1).include_subscription_ids.sort().join();
send('ar','huq','secret plan');assert.equal(sent.length,1);assert.equal(to(),dev.huq);
assert.ok(!/secret|Huq|AR\b/.test(JSON.stringify([sent[0].headings,sent[0].contents,sent[0].url])));
send('ar','huq','again');assert.equal(sent.length,1,'quiet period');
send('huq','ar','reply');assert.equal(to(),dev.ar);
send('ar','huq','and back');assert.equal(to(),dev.huq,'someone who just replied is alerted again');
send('ar','league','hi');assert.equal(to(),[dev.huq,dev.tan].sort().join());
const count=sent.length,dup=crypto.randomUUID();
send('tan','league','one',dup);assert.equal(to(),dev.ar);send('tan','league','one',dup);assert.equal(sent.length,count+1,'a retry never alerts twice');
c.UrlFetchApp.fetch=()=>{throw Error('down');};cache.clear();
assert.equal(send('ar','huq','still saved').ok,true);
console.log('PASS chat sign-in, direct message privacy, plain-text storage, retries, rate and length limits');
