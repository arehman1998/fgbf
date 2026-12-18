const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const store=new Map(), props={getProperty:k=>store.get(k),setProperty:(k,v)=>store.set(k,v),deleteProperty:k=>store.delete(k)};
let queue=0, discord=0, invalidations=0, queueOk=false;
const c={console:{log(){},error(){}},PropertiesService:{getScriptProperties:()=>props},CacheService:{getScriptCache:()=>({remove(){invalidations++;}})},statsKey_:x=>String(x||'').toLowerCase(),
  fmtEt_:d=>d.toISOString(),OWNER_NAMES:{ar:'AR'},pushQueue_:()=>{queue++;return queueOk;},post_:()=>{discord++;throw Error('transport timeout');},
  periodEventIds_:ps=>[...new Set(ps.map(x=>x.ev))],periodForMatch_:(ps,ev)=>ps.find(p=>p.ev===String(ev))?.id};
vm.createContext(c);
for(const f of ['NewAm','NewAmDiscovery','NewAmRegistration'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
const t=new Date('2027-01-08T20:00:00Z'), r={id:'N-1',add:'Rookie',entered:t,status:'AM deferred'},ctx={now:t,rows:[r],phase:{kind:'locked'}};
store.set('DISCORD_WEBHOOK','configured');
c.newAmNotify_(ctx);assert.equal(queue,1);assert.equal(discord,1);
queueOk=true;c.newAmNotify_(ctx);assert.equal(queue,2);assert.equal(discord,1);
c.newAmNotify_(ctx);assert.equal(queue,2);assert.equal(discord,1);
c.newAmPublish_(ctx);c.newAmPublish_(ctx);assert.equal(invalidations,1);
assert.equal(c.readNewAmPublic_()[0].name,'Rookie');assert.equal(c.readNewAmPublic_()[0].phase,'locked');assert.equal(c.readNewAmPublic_()[0].id,undefined);
const req=c.newAmAtomicPlan_({add:'Rookie',period:'min1.2',entered:t,status:'AM deferred',note:'locked'},3,4,7,9,'N-1');
assert.equal(req.length,3);assert.equal(req[0].updateCells.start.columnIndex,17);assert.equal(req[1].updateCells.start.columnIndex,20);assert.equal(req[2].appendCells.sheetId,4);
const m={id:1,event_id:1246,datetime:t.toISOString(),team_1_id:26,team_2_id:999,team1:{name:'Pro'},team2:{name:'AM'},team_1_score:3,team_2_score:0};
const roster=Array.from({length:8},(_,i)=>({player_tag:'P'+i,player_id:100+i,team_id:i<4?26:999,kills:10,deaths:10}));
const state={id:1,team_1_id:26,team_2_id:999,games:[1,2,3].map(n=>({game_num:n,winner_id:26,player_stats:roster}))};
assert.equal(c.newAmMatchRosters_(m,state,true).length,3);
assert.equal(c.newAmMatchRosters_(m,{...state,games:state.games.slice(0,2)},true),null);
assert.equal(c.newAmMapRoster_(state,{winner_id:26,player_stats:roster.map((x,i)=>i?x:{...x,player_id:null})}),null);
assert.throws(()=>c.newAmStrictMatches_(['1246'],'completed',(_,__,cursor)=>cursor?null:{data:[m],nextCursor:'more'}),/unavailable/);
assert.throws(()=>c.newAmStrictMatches_(['1246'],'completed',()=>({data:[m],nextCursor:'more'})),/duplicated/);
const prior={id:'min1.1',ev:'1245',start:'2026-12-04'},target={id:'min1.2',ev:'1246',start:'2027-01-08'};
const historical={...m,id:2,event_id:1245,datetime:'2026-12-05T20:00:00Z'};
const report=c.newAmSourceReport_([prior,target],target,t,(_,status)=>({data:status==='completed'?[historical,m]:[]}),x=>x.id===2?[{'99':[{id:'104',name:'OLD_ALIAS'},{id:'900',name:'P5'}]}]:c.newAmMatchRosters_(m,state,true));
assert.deepEqual(Array.from(report.candidates,x=>x.player),['P6','P7']);
assert.throws(()=>c.newAmSourceReport_([prior,target],target,t,(_,status)=>({data:status==='completed'?[m]:[]}),()=>[]),/earlier/);
assert.equal(c.newAmSourceReport_([prior],prior,t,()=>{},()=>{}).status,'BLOCKED');
console.log('PASS independent notices, sanitized public snapshot, atomic registration plan, strict pagination, appearance/identity checks and event classification');

{
  // One bounded per-context read is reusable for all players, but a new
  // context observes new errors (no process-wide or persistent sheet cache).
  let reads=0,bad=false;
  const roster=['Alpha','Beta','Gamma','Delta'],players=roster.map(name=>({key:name.toLowerCase()}));
  const block={names:Object.fromEntries(players.map(p=>[p.key,true])),sections:{HP:{header:10,players},SnD:{header:20,players},HJ:{header:30,players}}};
  c.statsLayout_=()=>{reads++;return {teams:[block]}};
  c.statsLogoRows_=()=>({'test team':29});
  const rows=(n,m,f)=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>f(i,j)));
  const sheet=(name)=>({getMaxRows:()=>420,getRange:(a,b,n,m)=>({
    getFormulas:()=>rows(n,m,(i,j)=>name==='score'&&[8,18,28].includes(i)?"='Season Setup'!$B$29":name==='logos'&&i===28?'=IMAGE("test")':name==='avg'&&i<4&&j===1?'=1':name==='list'&&i<4&&[1,2].includes(j)?'=1':''),
    getDisplayValues:()=>rows(n,m,(i,j)=>name==='mapping'&&i<4?(j===0?roster[i]:'Test Team'):name==='avg'&&i<4&&j===0?roster[i]:name==='list'&&i<4&&[1,10].includes(j)?roster[i]:name==='list'&&i<4&&j===13?'AM':name==='logos'&&i===28&&bad?'#REF!':'')
  })});
  const sheets={'min1.2':sheet('score'),'average2.0':sheet('avg'),'List2.0':sheet('list'),'Matchup Center':sheet('mapping'),'Season Setup':sheet('logos')};
  const ss={getSheetByName:n=>sheets[n]},ctx2={ss};
  for(const player of roster)assert.equal(c.newAmLayoutProof_(ctx2,{period:'min1.2',team:'Test Team',player}),null);
  assert.equal(reads,1);
  bad=true;
  assert.equal(c.newAmLayoutProof_({ss},{period:'min1.2',team:'Test Team',player:'Alpha'}),'Season Setup logo formula unavailable or external-image access blocked');
  assert.equal(reads,2);
  console.log('PASS per-context structural snapshot reused and fresh contexts detect logo failure');
}

{
  // Batch plans all rows before attempting one atomic native Sheets request.
  const names=Array.from({length:16},(_,i)=>'Rookie'+i),roster=names.map(player=>({player,team:'AM',period:'min1.2',qualificationVerified:true,activeRosterVerified:true,classification:'AM',seasonHistoryComplete:true,priorAppearances:0}));
  let writes=0,reads=0,last=[],fail=false,uuid=0;
  const values=Array.from({length:199},(_,i)=>[i===0?'Existing':'']);
  const sh={getSheetId:()=>3,getRange:()=>({getDisplayValues:()=>{reads++;return values;},getFormulas:()=>values.map(()=>['']),canEdit:()=>true,isPartOfMerge:()=>false})};
  const ctx={ss:{getSheetByName:()=>sh,getId:()=> 'isolated'},tab:{getSheetId:()=>4,getMaxRows:()=>1000},rosters:{ar:Array.from({length:6},(_,i)=>({name:'Owner'+i}))},rows:[],now:t,phase:{kind:'fa',firstKnown:true,lockAt:new Date(+t+7*86400000)}};
  c.newAmLayoutProof_=()=>null;c.Utilities={getUuid:()=>String(++uuid)};
  let missing=false;
  c.Sheets={Spreadsheets:{batchUpdate:({requests})=>{writes++;last=requests;if(fail)throw Error('ambiguous response');},
    Values:{get:(_,range)=>({values:range.includes('Rosters')?names.slice(missing?1:0).map(n=>[n,'','',n]):names.map((n,i)=>['N-'+i,'','','','',''+n,'','AM open'])})}}};
  c.snapDrop_=()=>{};c.CacheService={getScriptCache:()=>({removeAll(){}})};
  assert.throws(()=>c.newAmRegisterBatch_(ctx,[...roster,{...roster[0]}],false),/Duplicate/);assert.equal(writes,0);
  fail=true;assert.throws(()=>c.newAmRegisterBatch_(ctx,roster,false),/ambiguous/);assert.equal(writes,1);
  fail=false;reads=0;
  const r=c.newAmRegisterBatch_(ctx,roster,false);
  assert.equal(writes,2);assert.equal(reads,2);assert.equal(r.requests,48);
  assert.equal(r.results.length,16);assert.equal(last.filter(x=>x.appendCells).length,16);
  const addresses=last.filter(x=>x.updateCells).map(x=>JSON.stringify(x.updateCells.start));assert.equal(new Set(addresses).size,32);
  ctx.rows=names.map((add,i)=>({id:'N-'+i,add,status:'AM open'}));reads=0;
  assert.equal(c.newAmRegisterBatch_(ctx,roster,false).requests,0);assert.equal(writes,2);assert.equal(reads,0);
  missing=true;assert.throws(()=>c.newAmRegisterBatch_(ctx,roster,false),/Native registration readback mismatch/);assert.equal(writes,2);
  console.log('PASS atomic 16-player batch, unique pool slots, ambiguous response, durable ledger retry and duplicate guard');
}

{
 const ctx={ss:{getId:()=> 'waiver-stage'},now:t,rows:[{id:'N-fail',add:'Rookie',status:'AM open'}],phase:{kind:'fa'},rosters:{ar:Array.from({length:6},(_,i)=>({name:'P'+i}))}};
 let attempts=0,cleared=0;
 c.newAmDue_=()=>['N-fail'];c.runClaims_=()=>{attempts++;throw Error('partial legacy award')};c.clearNewAm_=()=>{cleared++};
 assert.throws(()=>c.settleNewAm_(ctx),/partial legacy award/);assert.ok(store.get('newAm:claimUnconfirmed:waiver-stage'));
 assert.throws(()=>c.settleNewAm_(ctx),/requires reconciliation/);assert.equal(attempts,1);assert.equal(cleared,0);
 store.delete('newAm:claimUnconfirmed:waiver-stage');c.runClaims_=()=>({ok:true});c.settleNewAm_(ctx);assert.equal(cleared,1);assert.equal(store.has('newAm:claimUnconfirmed:waiver-stage'),false);
 console.log('PASS durable guard prevents a blind retry following an ambiguous individual AM claim award');
}
{
 const ctx={ss:{getId:()=> 'combined-stage'},now:t,rows:[{id:'N-recover',add:'Rookie',status:'AM open'}],phase:{kind:'running'},rosters:{}};
 let awards=0,clear=0;
 c.runClaims_=(_,dry,ids)=>{awards++;assert.deepEqual(Array.from(ids),['min1.1','N-recover']);return {ok:true};};
 c.clearNewAm_=()=>{clear++;throw Error('interrupted clearance');};
 assert.throws(()=>c.newAmRunGuardedClaims_(ctx,['min1.1','N-recover'],['N-recover']),/interrupted clearance/);
 assert.equal(JSON.parse(store.get('newAm:claimUnconfirmed:combined-stage')).stage,'awardsComplete');
 c.clearNewAm_=()=>clear++;
 assert.equal(c.newAmRecoverClearance_(ctx),true);
 assert.equal(awards,1);assert.equal(clear,2);
 assert.equal(c.newAmRecoverClearance_(ctx),false);
 c.runClaims_=()=>{awards++;throw Error('uncertain regular award');};
 assert.throws(()=>c.newAmRunGuardedClaims_(ctx,['min1.1','N-recover'],['N-recover']),/uncertain regular award/);
 assert.throws(()=>c.newAmRecoverClearance_(ctx),/requires reconciliation/);
 assert.equal(awards,2);assert.equal(clear,2);
 store.delete('newAm:claimUnconfirmed:combined-stage');
 console.log('PASS combined regular/AM claims: interrupted clearance resumes without re-award; ambiguous award stays blocked');
}
