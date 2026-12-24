const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const c=vm.createContext({console,statsKey_:s=>String(s||'').toLowerCase()});
for(const f of ['NewAm','NewAmDiscovery','NewAmQualification','NewAmStructure','NewAmRegistration'])vm.runInContext(fs.readFileSync('feed/'+f+'.gs','utf8'),c);
const names=Array.from({length:12},(_,i)=>'Pro '+i),ams=Array.from({length:4},(_,i)=>'AM '+i);
const html='<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{blocks:[{cdlContainerBlockList:{items:[{key:'2027',blocks:[{tabs:{tabs:[{title:'Regular Season',blocks:[{cdlProStandings:{standings:names.map(name=>({teamCard:{name}}))}}]}]}}]}]}}]}}})+'</script>';
const pro=c.newAmOfficialPros_(html),target={id:'future-am',ev:'1250',start:'2027-04-01',end:'2027-04-03',status:'Active'};
const matches=names.concat(ams).map((name,i)=>({event_id:1250,team_1_id:i+1,team1:{name},team_2_id:1,team2:{name:names[0]}}));
const bracket=c.newAmBracketTeams_(target,matches,pro);
assert.equal(bracket.pro.length,12);assert.equal(bracket.am.length,4);
assert.equal(bracket.complete,true);
assert.throws(()=>c.newAmBracketTeams_(target,matches.slice(0,-4),pro),/Awaiting first AM/);
assert.throws(()=>c.newAmBracketTeams_(target,matches.filter((_,i)=>i!==11),pro),/12-pro/);
{const partial=c.newAmBracketTeams_(target,matches.slice(0,-1),pro);assert.equal(partial.am.length,3);assert.equal(partial.complete,false);}
const official='<h2>FUTURE PRO-AM</h2>'+ams.map(n=>'<div>'+n+'</div>').join('')+'<h2>Other event</h2>';
assert.equal(c.newAmCdlBracketProof_(official,'FUTURE PRO-AM',bracket.am).length,4);
assert.equal(c.newAmCdlBracketProof_('<h2>FUTURE PRO-AM</h2><h2>Wrong tournament</h2>'+official.split('</h2>')[1],'FUTURE PRO-AM',bracket.am).length,0);
assert.deepEqual(Array.from(c.newAmCdlBracketProof_('<h2>FUTURE PRO-AM</h2><div>AM 2</div><div>TBD</div><h2>Other</h2>','FUTURE PRO-AM',bracket.am),t=>t.name),['AM 2']);
assert.throws(()=>c.newAmCdlBracketProof_('<h2>Other</h2>','FUTURE PRO-AM',bracket.am),/uniquely/);
const rosterHtml='<img alt="AM 0 logo" src="https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/am.png"><h1>AM 0</h1>'+[1,2,3,4].map(i=>'<a href="/players/'+(100+i)+'/Player'+i+'">Player'+i+'</a>').join('')+'<p>Last 5 Matches</p><a href="/players/999/Old">Old player</a>';
const team=c.newAmBpActiveRoster_(rosterHtml,bracket.am[0]);assert.equal(team.players.length,4);assert.equal(team.players[0].bpPlayerId,'101');assert.ok(team.logoUrl);
assert.throws(()=>c.newAmBpActiveRoster_(rosterHtml.replace('/players/104/Player4','/players/Player4'),bracket.am[0]),/stable player/);
const route={eventId:'1250',cdlUrl:'https://callofdutyleague.com/en-us/schedule?stage=major-3&tab=proam',heading:'FUTURE PRO-AM',placeholders:['A','B','C','D']};
const routes={'future-am':route};
assert.equal(c.newAmRoute_(target,routes),route);
assert.equal(c.newAmScheduledTarget_([target],routes,'2027-03-15').id,'future-am');
assert.equal(c.newAmScheduledTarget_([target],routes,'2027-02-01'),null);
assert.equal(c.newAmScheduledTarget_([{...target,status:'Final'}],routes,'2027-03-15'),null);
assert.throws(()=>c.newAmRoute_({...target,ev:'1251'},routes),/Unverified/);
console.log('PASS official pro classification, target bracket/active roster verification, future event routing, pre-event selection and fail-closed source guards (synthetic HTML)');
// Actual visible Huntsmen team page markup observed Dec 17, 2026.
const observed='<img alt="Huntsmen logo" src="https://wsrv.nl/?url=https%3A%2F%2Fdfpiiufxcciujugzjvgx.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2Fteams%2FTeam%2520Logos%2FOpen%2FHuntsmenlogo_square.webp&w=256&n=-1"><h1>HUNTSMEN</h1><a href="/players/656/Mince">Mince</a><a href="/players/98/Purj">Purj</a><a href="/players/250/Swooty">Swooty</a><a href="/players/705/Tkay">Tkay</a><p>Last 5 Matches</p>';
const real=c.newAmBpActiveRoster_(observed,{id:'744',name:'Huntsmen'});
assert.deepEqual(Array.from(real.players,p=>p.bpPlayerId).sort(),['250','656','705','98']);
assert.match(real.logoUrl,/Team%20Logos\/Open\/Huntsmenlogo_square\.webp$/);
assert.equal(c.newAmDirectLogo_('https://wsrv.nl/?url=https%3A%2F%2Fevil.test%2Flogo.png'),null);
console.log('PASS captured live Huntsmen visible roster links and direct logo extraction');
// Existing scheduler orchestration, not a live trigger or native write.
const state=new Map(),lock={tryLock:()=>true,releaseLock(){}};
const fakeSheet={getId:()=> 'isolated-copy'},roster=Array.from({length:16},(_,i)=>({player:'P'+i,team:'T'+(i>>2),period:target.id})),fullTeams=[0,1,2,3].map(i=>({team:'T'+i}));
let sourceCalls=0,installs=0,registrations=0,publishes=0,layoutReady=false,rows=[];
c.PropertiesService={getScriptProperties:()=>({getProperty:k=>state.get(k),setProperty:(k,v)=>state.set(k,v)})};
c.Utilities={formatDate:()=> '2027-03-15'};c.PERIOD_TZ='America/New_York';
c.seasonPeriods_=()=>[target];c.LockService={getUserLock:()=>lock,getScriptLock:()=>lock};
c.SpreadsheetApp={openById:()=>fakeSheet};
const realAutomatic=c.newAmAutomaticQualification_;
c.newAmAutomaticQualification_=()=>{sourceCalls++;return {period:target.id,roster,candidates:[roster[0]],teams:fullTeams};};
c.movesCtx_=()=>({ss:fakeSheet,rows,phase:{kind:'fa',firstKnown:true,lockAt:new Date('2027-04-01T19:00:00Z')}});
c.newAmLayoutProof_=()=>layoutReady?null:'missing';
c.newAmInstallStructure_=()=>{installs++;layoutReady=true;return {status:'STAGING_LAYOUT_INSTALLED'};};
c.newAmRegisterBatch_=(_,es)=>{if(rows.length)return {requests:0,results:[]};registrations++;rows=[{id:'N-1',add:es[0].player,status:'AM open'}];return {requests:3,results:[{ok:true}]};};
c.newAmPublish_=()=>publishes++;
state.set('NEW_AM_EVENT_ROUTES',JSON.stringify(routes));state.set('SHEET_ID','isolated-copy');
c.newAmDiscoveryTick_();assert.equal(sourceCalls,0);
state.set('NEW_AM_DISCOVERY_ENABLED','true');assert.throws(()=>c.newAmDiscoveryTick_(),/structural installation disabled/);assert.equal(installs,0);
state.delete('newAm:lastDiscovery:'+target.id);state.set('NEW_AM_STRUCTURE_ENABLED','true');
c.newAmDiscoveryTick_();assert.equal(installs,1);assert.equal(registrations,1);assert.equal(publishes,1);
state.delete('newAm:lastDiscovery:'+target.id);c.newAmDiscoveryTick_();assert.equal(installs,1);assert.equal(registrations,1);
state.delete('newAm:lastDiscovery:'+target.id);state.set('newAm:structureUnconfirmed:isolated-copy:'+target.id,'true');
assert.throws(()=>c.newAmDiscoveryTick_(),/reconciliation/);assert.equal(registrations,1);
console.log('PASS scheduler opt-in, pre-event structural install, registration, idempotent retry and unreconciled-write guard');
// Exercise the real source pipeline, not a prebuilt qualification report.
// Four published teams, no played maps; historical identities from the
// verified Kickoff audit mixed with synthetic first-appearance players.
{
 c.newAmAutomaticQualification_=realAutomatic;
 const historical={player:'Purj',id:'98'}, rosterNames=ams.map((_,i)=>Array.from({length:4},(_,j)=>i===0&&j===0?historical.player:'Synthetic'+i+j));
 const rosterIds=ams.map((_,i)=>Array.from({length:4},(_,j)=>i===0&&j===0?historical.id:String(90000+i*4+j)));
 const history={complete:true,ids:{98:true},tags:{purj:true},byTag:{purj:'98'},byId:{98:{purj:true}}};
 let warmed=0,rosterReads=0,fixtureMatches=matches.slice(0,-4),clock=Date.parse('2027-01-05T20:00:00Z'),seenStore={};
 const adapters={schedule:()=>fixtureMatches,history:()=>{warmed++;return history;},now:()=>clock,seen:v=>v===undefined?seenStore:(seenStore=v),html:url=>{
   if(url.endsWith('/standings'))return html;
   assert.ok(!url.includes('callofdutyleague.com/en-us/schedule'),'CDL bracket not used by default');
   const i=Number(url.split('/').pop())-13;assert.ok(i>=0&&i<4);rosterReads++;
   return '<img alt="'+ams[i]+' logo" src="https://dfpiiufxcciujugzjvgx.supabase.co/storage/v1/object/public/teams/am'+i+'.png"><h1>'+ams[i]+'</h1>'+rosterNames[i].map((n,j)=>'<a href="/players/'+rosterIds[i][j]+'/'+n+'">'+n+'</a>').join('')+'<p>Last 5 Matches</p>';
 }};
 const auto=()=>c.newAmAutomaticQualification_([],target,route,adapters);
 // No AM berth on BP yet: prewarm history only, no team calls.
 assert.throws(auto,/Awaiting first AM/);assert.equal(warmed,1);assert.equal(rosterReads,0);
 // AM 0 appears: first sighting only, then confirmed 10 minutes later.
 fixtureMatches=matches.slice(0,-3);assert.throws(auto,/stable/);assert.equal(rosterReads,0);
 clock+=9*60000;assert.throws(auto,/stable/);
 clock+=60000;let result=auto();
 assert.equal(result.teams.length,1);assert.equal(result.roster.length,4);assert.equal(result.candidates.length,3);assert.equal(result.fieldComplete,false);
 assert.equal(result.roster.find(p=>p.player==='Purj').returning,true);assert.equal(rosterReads,1);
 assert.equal(result.roster[0].source,'BP event field (stable across polls) and BP active roster');
 // A listing that vanishes resets: it must be seen twice again.
 fixtureMatches=matches.slice(0,-4);assert.throws(auto,/Awaiting first AM/);assert.equal(Object.keys(seenStore).length,0);
 fixtureMatches=matches.slice(0,-3);assert.throws(auto,/stable/);
 // Full field: AM 0 already stable, the other three need their second poll.
 clock+=10*60000;fixtureMatches=matches;rosterReads=0;
 result=auto();assert.equal(result.teams.length,1);
 clock+=10*60000;rosterReads=0;result=auto();
 assert.equal(result.roster.length,16);assert.equal(result.candidates.length,15);assert.equal(result.fieldComplete,true);
 assert.equal(result.candidates.some(p=>p.player==='Purj'),false);assert.equal(rosterReads,4);
 // One team page without a full roster is skipped, the others still go through; all four incomplete still fails.
 {const gap=n=>({...adapters,html:u=>/teams\/(\d+)$/.test(u)&&Number(u.split('/').pop())-13<n?'<h1>'+ams[Number(u.split('/').pop())-13]+'</h1><p>Last 5 Matches</p>':adapters.html(u)});
  const part=c.newAmAutomaticQualification_([],target,route,gap(1));
  assert.deepEqual(Array.from(part.teams,t=>t.team),ams.slice(1));assert.equal(part.roster.length,12);assert.equal(part.fieldComplete,false);assert.deepEqual(Array.from(part.reserved),[ams[0]]);
  assert.throws(()=>c.newAmAutomaticQualification_([],target,route,gap(4)),/exactly four stable player links/);}
 // Optional official-HTML route still fails closed on a wrong bracket.
 assert.throws(()=>c.newAmAutomaticQualification_([],target,{...route,evidence:'cdl-html'},{...adapters,html:u=>u===route.cdlUrl?'<h2>OTHER</h2>':adapters.html(u)}),/target bracket/);
 // Scheduler with real source adapters, simulated per-team native writer.
 seenStore={};fixtureMatches=matches.slice(0,-4);
 rows=[];installs=0;registrations=0;publishes=0;const installed=new Set(),registered=[];
 c.newAmLayoutProof_=(_,e)=>installed.has(e.team)?null:'missing';
 c.newAmInstallStructure_=(ss,apply,report)=>{installs++;report.teams.forEach(t=>installed.add(t.team));return {status:'STAGING_LAYOUT_INSTALLED',teams:report.teams.map(t=>t.team)};};
 c.newAmAutomaticQualification_=((real)=>function(p,t,r){return real(p,t,r,adapters)})(realAutomatic);
 state.delete('newAm:structureUnconfirmed:isolated-copy:'+target.id);
 c.newAmRegisterBatch_=(_,es)=>{assert.ok(es.every(p=>p.priorAppearances===0));const fresh=es.filter(e=>!rows.some(r=>r.add===e.player));
   fresh.forEach(e=>rows.push({id:'N-'+rows.length,add:e.player,status:'AM open'}));if(fresh.length)registrations++;registered.push(fresh.length);return{requests:fresh.length*3,results:[]};};
 function tick(){state.delete('newAm:lastDiscovery:'+target.id);clock+=10*60000;return c.newAmDiscoveryTick_();}
 fixtureMatches=matches.slice(0,-3);assert.throws(tick,/stable/);
 let run=tick();assert.equal(run.status,'INTAKE_PARTIAL');assert.deepEqual(Array.from(run.teams),['AM 0']);assert.equal(rows.length,3);
 fixtureMatches=matches.slice(0,-1);run=tick();assert.equal(run.status,'INTAKE_PARTIAL');assert.equal(rows.length,3);
 run=tick();assert.equal(run.teams.length,3);assert.equal(rows.length,11);
 fixtureMatches=matches;run=tick();assert.equal(run.status,'INTAKE_PARTIAL');
 run=tick();assert.equal(run.status,'INTAKE_COMPLETE');assert.equal(rows.length,15);assert.deepEqual(registered,[3,0,8,0,4]);
 run=tick();assert.equal(run.status,'INTAKE_COMPLETE');assert.equal(registrations,3);
 // Throttle: 15 min before the 4-day window; 5 min inside it.
 state.set('newAm:lastDiscovery:'+target.id,String(Date.now()-6*60000));assert.equal(c.newAmDiscoveryTick_(),undefined);
 c.Utilities.formatDate=()=> '2027-03-29';
 state.set('newAm:lastDiscovery:'+target.id,String(Date.now()-2*60000));assert.equal(c.newAmDiscoveryTick_(),undefined);
 state.set('newAm:lastDiscovery:'+target.id,String(Date.now()-5*60000));assert.equal(c.newAmDiscoveryTick_().status,'INTAKE_COMPLETE');
 console.log('PASS pre-match automatic source-to-scheduler run (BP seen twice), mixed historical/synthetic roster, 15 fresh waivers, returning exclusion, vanished-listing reset, repeat poll, optional CDL route');
 console.log('PASS incremental intake: team 1 registered alone (3 fresh + returning Purj kept), then 2 more, then the last; no re-registration, no install for installed teams');
}
