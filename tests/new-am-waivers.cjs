const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const context={Date,console,OWNER_NAMES:{ar:'AR',huq:'Huq'},key_:s=>String(s).toLowerCase(),
  statsKey_:s=>({nemensions:'nemi',tjhaly:'teej'}[String(s).toLowerCase()]||String(s).toLowerCase()),
  fmtEt_:d=>d.toISOString(),amPlayers_:()=>({nemi:true,otheram:true}),iso_:d=>d.toISOString()};
vm.createContext(context);
vm.runInContext(fs.readFileSync('feed/NewAm.gs','utf8')+'\n'+fs.readFileSync('feed/Moves.gs','utf8'),context);
const d=h=>new Date(Date.UTC(2026,11,17)+h*3600000), now=d(0);
const fa=(h,known=true)=>({kind:'fa',lockAt:d(h),firstKnown:known,periodId:'min1.1',claimsFrom:d(-48),claimsTo:d(-24)});
const deadline=(p,t=now)=>context.newAmDeadline_(now,t,p,false);
assert.equal(+deadline(fa(100)).deadline,+d(48));
assert.equal(+deadline(fa(48)).deadline,+d(42));
assert.equal(+deadline(fa(36)).deadline,+d(30));
assert.equal(deadline(fa(5)).deferred,true);
assert.equal(deadline(fa(6)).deferred,true);
assert.equal(deadline(fa(50,false)).deadline,null);
assert.equal(deadline({kind:'locked'}).deferred,true);
assert.equal(deadline({kind:'unknown'}).deadline,null);
const record={id:'N-001',add:'Nemi',entered:now,status:'AM open',until:d(30)};
const state=(h,p=fa(36),r=record)=>context.newAmState_(r,d(h),p);
assert.equal(state(29).phase,'claim');
assert.equal(state(30).phase,'due');
assert.equal(state(31).phase,'due');
assert.equal(state(31,fa(35)).defer,true); // rescheduled cap already passed
assert.equal(+state(10,fa(100)).deadline,+d(48)); // rescheduled later
assert.equal(state(36,{kind:'locked'}).defer,true);
const deferred={...record,status:'AM deferred',processed:d(36)};
assert.equal(state(40,fa(100),deferred).phase,'locked');
const regular={kind:'claims',claimsFrom:d(70),claimsTo:d(94),lockAt:d(200),firstKnown:true};
assert.equal(state(75,regular,deferred).phase,'claim');
assert.equal(state(94,{...regular,kind:'running'},deferred).phase,'due');
const evidence={player:'Nemi',team:'AM team',period:'min1.2',qualificationVerified:true,activeRosterVerified:true,classification:'AM',seasonHistoryComplete:true,priorAppearances:0,layoutVerified:true};
const plan=e=>context.newAmRegistrationPlan_(e,[],[],now,fa(100));
assert.equal(plan(evidence).ok,true);
for(const field of ['qualificationVerified','activeRosterVerified','seasonHistoryComplete','layoutVerified']) assert.equal(plan({...evidence,[field]:false}).ok,false);
assert.equal(plan({...evidence,classification:'Pro'}).ok,false);
assert.equal(plan({...evidence,priorAppearances:1}).ok,false);
assert.equal(context.newAmRegistrationPlan_(evidence,[{...record,add:'Nemensions',status:'AM cleared'}],[],now,fa(100)).ok,false);
assert.equal(context.newAmRegistrationPlan_(evidence,[],['Nemensions'],now,fa(100)).ok,false);
const rosters={ar:['A','B','C','D','E','OtherAM'].map(name=>({name})),huq:['F','G','H','I','J','K'].map(name=>({name}))};
const claim=(team,drop,rank=1)=>({id:'W-'+team,team,period:'N-001',add:'Nemi',drop,status:'Pending',rank});
const ctx={now:d(20),phase:fa(36),rows:[record],rosters,pool:[{name:'Nemi',status:'Waivers'}],waivers:['Nemi'],am:{nemi:true,otheram:true}};
assert.ok(context.moveCheck_(ctx,'ar','Nemi','A',false).error);
assert.equal(context.moveCheck_(ctx,'ar','Nemi','OtherAM',false).add,'Nemi');
{ // The AM spot takes only an AM; a Pro still swaps for a Pro.
  const plain={...ctx,rows:[],pool:[{name:'Pro1',status:'Free agent'}],waivers:[]};
  assert.match(context.moveCheck_(plain,'ar','Pro1','OtherAM',true).error,/only be filled by another AM/);
  assert.match(context.moveCheck_(plain,'ar','Pro1','OtherAM',false).error,/only be filled by another AM/);
  assert.equal(context.moveCheck_(plain,'ar','Pro1','A',true).add,'Pro1');
}
assert.ok(context.moveCheck_(ctx,'huq','Nemi','F',true).error);
assert.equal(context.newAmAvailable_(ctx,'Nemensions').phase,'claim');
ctx.rows.push(claim('ar','OtherAM'),claim('huq','F'));
ctx.now=d(30); context.waiverOrder_=()=>['huq','ar'];
const result=context.runClaims_(ctx,true,['N-001']);
assert.equal(result.won.length,1);
assert.equal(result.won[0].team,'huq');
assert.equal(result.lost.length,1);
assert.deepEqual(Array.from(result.order),['AR','Huq']);
const notice=context.newAmNotice_(record,ctx.rows,'clear');
assert.match(notice,/Huq/);assert.doesNotMatch(notice,/OtherAM|AR/);
console.log('PASS new AM timing, reschedule, fail-closed evidence, alias, ownership, one-AM and rolling claims');
