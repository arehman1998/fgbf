const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const values=new Map([['PIN_AR','123'],['PIN_HUQ','456'],['PIN_TAN','789']]);
const c={console:{log(){},error(){}},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>values.get(k)??null,getKeys:()=>[...values.keys()],setProperty:(k,v)=>values.set(k,v),deleteProperty:k=>values.delete(k)})},
  CacheService:{getScriptCache:()=>({get:()=>null,put(){},remove(){}})},
  LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}})},
  ContentService:{MimeType:{JSON:1},createTextOutput:body=>({setMimeType:()=>JSON.parse(body)})}};
vm.createContext(c);
for(const f of ['feed/Lineups.gs','feed/Teams.gs']) vm.runInContext(fs.readFileSync(f,'utf8'),c);
const pins={ar:'123',huq:'456',tan:'789'};
const post=(team,body)=>c.doPost({postData:{contents:JSON.stringify({team,pin:pins[team],...body})}});
const save=(team,name,logo)=>post(team,{action:'team_save',name,logo});

assert.equal(post('huq',{action:'team_save',pin:'000',name:'X1'}).error,'Wrong PIN.');
assert.equal(save('huq','  Huq   <b>Squad  ','g:crown').view.looks.huq.name,'Huq bSquad');
assert.equal(save('huq','New name').view.looks.huq.logo,'g:crown','no logo sent keeps the picture');
assert.equal(save('tan','new NAME').ok,false,'duplicate name');
assert.equal(save('tan','Lij').ok,false,'another owner name');
assert.equal(save('tan','a').ok,false);
assert.equal(save('tan','x'.repeat(21)).ok,false);
for(const bad of ['https://x/y.png','data:image/svg+xml;base64,AAAA','data:image/png;base64,AA"onerror=','data:image/jpeg;base64,'+'A'.repeat(9000)])
  assert.equal(save('tan','Tans',bad).ok,false,bad.slice(0,30));
assert.equal(save('tan','Tans','data:image/jpeg;base64,/9j/AAAA').ok,true);
assert.equal(post('tan',{action:'team_reset',target:'huq'}).ok,false,'only the commissioner resets others');
assert.ok(post('ar',{action:'team_reset',target:'huq'}).ok);
const pub=c.publicTeamLooks_();
assert.deepEqual(Object.keys(pub.looks),['tan']);assert.ok(pub.rev>0);
assert.equal(save('tan','','').view.looks.tan,undefined,'both blank clears');
console.log('team look: ok');
